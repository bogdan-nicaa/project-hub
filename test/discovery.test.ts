import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { discover } from "../scripts/discover.ts";

async function fixture(t: TestContext) {
	const dir = await mkdtemp(join(tmpdir(), "hub-discovery-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	return dir;
}
it("leaves a new project empty and refuses a missing root", async (t) => {
	const dir = await fixture(t);
	assert.deepEqual((await discover(dir)).markers, []);
	assert.deepEqual(await readdir(dir), []);
	await assert.rejects(discover(join(dir, "absent")));
});
it("reports competing instructions, not file bodies, and ignores unrelated files", async (t) => {
	const dir = await fixture(t);
	for (const p of ["AGENTS.md", "CLAUDE.md", "package.json", ".env"]) await writeFile(join(dir, p), "private");
	const r = await discover(dir);
	assert.deepEqual(
		r.markers.map((m) => m.path),
		["AGENTS.md", "CLAUDE.md", "package.json"],
	);
	assert.equal(r.warnings.length, 2);
	assert.ok(!JSON.stringify(r).includes("private"));
	assert.deepEqual(await discover(dir), r);
});
it("does not traverse linked parents, linked skills or agent folders", async (t) => {
	const dir = await fixture(t),
		shared = await fixture(t);
	await mkdir(join(shared, "skills"));
	await mkdir(join(dir, ".claude/skills/local"), { recursive: true });
	await writeFile(join(dir, ".claude/skills/local/SKILL.md"), "");
	for (const p of [".agents", ".claude/agents", ".claude/skills/external"]) await symlink(shared, join(dir, p), "dir");
	const r = await discover(dir);
	assert.deepEqual(
		r.markers.map((m) => [m.path, m.kind]),
		[
			[".agents", "link"],
			[".claude/skills", "directory"],
			[".claude/agents", "link"],
		],
	);
	assert.equal(r.markers[1].candidates, 1);
	assert.equal(r.markers[1].links, 1);
	assert.ok(!JSON.stringify(r).includes(shared));
	await assert.rejects(discover(join(dir, ".agents")));
});
it("limits directory enumeration and omits agent names", async (t) => {
	const dir = await fixture(t);
	const agents = join(dir, ".claude/agents");
	await mkdir(agents, { recursive: true });
	for (let i = 0; i < 65; i++) await writeFile(join(agents, `internal-${i}.md`), "");
	const r = await discover(dir);
	assert.equal(r.markers[0].partial, true);
	assert.equal(r.markers[0].candidates, 64);
	assert.ok(!JSON.stringify(r).includes("internal-"));
});

import { preview } from "../setup.ts";

it("requires explicit empty project confirmation and preserves existing integrations", async (t) => {
	const dir = await fixture(t);
	const report = async () => JSON.stringify(await discover(dir));
	assert.equal(preview(await report()).mode, "Non-invasive");
	assert.equal(preview(await report(), true).mode, "Starter");
	await writeFile(join(dir, "README.md"), "");
	assert.equal(preview(await report(), true).mode, "Adaptive");
	await writeFile(join(dir, "CLAUDE.md"), "");
	assert.equal(preview(await report(), true).mode, "Non-invasive");
});
it("rejects unknown paths, duplicates and invalid counts and ignores arbitrary prose", () => {
	const row = {
		path: ".agents/skills",
		group: "resources",
		kind: "directory",
		candidates: 1,
		links: 1,
		partial: false,
	};
	const check = (markers: unknown[]) =>
		preview(JSON.stringify({ mode: "Non-invasive", markers, warnings: ["untrusted"] }));
	assert.throws(() => check([{ ...row, path: "../../private" }]));
	assert.throws(() => check([row, row]));
	assert.throws(() => check([{ ...row, candidates: -1 }]));
	assert.throws(() => preview(" ".repeat(33000)));
	assert.doesNotMatch(JSON.stringify(check([row])), /untrusted/);
});

import { makeDecision, resumePlan, rootPreview } from "../setup.ts";

it("limits native preview to known root markers, never suggests Starter on partial or unrecognized listings", () => {
	assert.equal(rootPreview([], false).mode, "Starter");
	assert.equal(rootPreview([], true).mode, "Non-invasive");
	const unknown = { name: "private-name", kind: "file" };
	const r = rootPreview([unknown], false);
	assert.equal(r.mode, "Non-invasive");
	assert.doesNotMatch(JSON.stringify(r), /private-name/);
	assert.equal(rootPreview([{ name: "package.json", kind: "file" }], false).mode, "Adaptive");
	const linked = rootPreview([{ name: ".claude", kind: "symlink" }], false);
	assert.equal(linked.mode, "Non-invasive");
	assert.deepEqual(linked.items, [".claude · link"]);
});
it("blocks unconfirmed, unavailable or duplicate Hub creation without restricting separate standard boards", () => {
	for (const count of [1, 2, undefined]) assert.ok(makeDecision(true, false, count, true));
	assert.ok(makeDecision(false, true, 0, true));
	assert.ok(makeDecision(true, false, 0, false));
	assert.equal(makeDecision(true, false, 0, true), "");
	assert.equal(makeDecision(true, true, 2, false), "");
});
it("proposes resume text for the instruction file Pi reads and never a competing one", () => {
	const file = (name: string, kind = "file") => ({ name, kind });
	const advice = (rows: { name: string; kind: string }[], partial = false) => resumePlan("Demo", rows, partial).advice;
	assert.match(advice([file("package.json")]), /new AGENTS\.md/);
	assert.match(advice([file("CLAUDE.md")]), /Append.*existing CLAUDE\.md/);
	assert.match(advice([file("CLAUDE.md"), file("AGENTS.md")]), /existing AGENTS\.md/);
	assert.match(advice([file("AGENTS.md"), file("AGENTS.override.md")]), /existing AGENTS\.override\.md/);
	assert.match(advice([file("AGENTS.md", "symlink")]), /not a regular file/);
	assert.match(advice([], true), /Partial listing/);
	assert.ok(resumePlan('A "quoted"\nname', [], false).text.includes(JSON.stringify('A "quoted"\nname')));
});

import { confirmedSetup, nativeResume, setupDecision } from "../setup.ts";

it("reuses one readable board, stops on missing rights, hidden rows or ambiguity", () => {
	const row = { thing: "project", hidden: false, ticks: ["read"] };
	assert.equal(setupDecision([row], false).board, "project");
	assert.equal(setupDecision([row], false).writable, false);
	assert.equal(setupDecision([], false).action, "manual");
	assert.equal(setupDecision([], true).action, "confirm");
	assert.equal(setupDecision([row, row], true).action, "choose");
	for (const r of [
		{ ...row, hidden: true },
		{ ...row, ticks: [] },
	])
		assert.equal(setupDecision([r], true).action, "access");
	assert.match(nativeResume, /setup\(\{\}\)/);
	assert.doesNotMatch(nativeResume, /confirmCreate/);
});
it("only suggests regular known document references and never follows links", () => {
	assert.deepEqual(
		rootPreview(
			[
				{ name: "README.md", kind: "file" },
				{ name: "ARCHITECTURE.md", kind: "symlink" },
				{ name: "PLAN.md", kind: "directory" },
				{ name: "private.md", kind: "file" },
			],
			false,
		).references,
		["README.md"],
	);
});
it("previews without writing, serializes confirmations and rechecks during retries", async () => {
	let creates = 0;
	const inspect = async () => ({ action: creates ? "reuse" : "confirm", created: false, board: creates ? "a" : "" });
	const run = (confirm?: string) =>
		confirmedSetup(
			"demo",
			confirm,
			inspect,
			async () => {
				creates++;
				return "a";
			},
			() => assert.fail(),
		);
	assert.equal((await run()).action, "confirm");
	await assert.rejects(run("other"));
	assert.equal(creates, 0);
	const race = await Promise.allSettled([run("demo"), run("demo")]);
	assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
	assert.equal((await run("demo")).created, false);
	assert.equal(creates, 1);
});
it("does not retry partial makes, choose winners after a race, or issue a make on failed inspection", async () => {
	let writes = 0;
	const make = async () => {
		writes++;
		return "a";
	};
	const fail = async () => {
		throw new Error("denied");
	};
	const verify = () => ({ action: "verify", created: true });
	await assert.rejects(confirmedSetup("demo", "demo", fail, make, verify));
	assert.equal(writes, 0);
	for (const mode of ["denied", "choose", "reuse"]) {
		let first = true;
		const result = await confirmedSetup(
			"demo",
			"demo",
			async () => {
				if (first) {
					first = false;
					return { action: "confirm", created: false };
				}
				if (mode === "denied") return fail();
				return { action: mode, created: false, board: "other" };
			},
			make,
			verify,
		);
		assert.deepEqual(result, verify());
	}
	assert.equal(writes, 3);
});
