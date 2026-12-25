import assert from "node:assert/strict";
import { it } from "node:test";
import type { Task } from "../contract.ts";
import { brief, lane, noteBlocks, outline, references, steps, tick } from "../hub.ts";

it("derives checklists without duplicating text or toggling code examples", () => {
	const text = "- [ ] a\n```\n- [ ] example\n```\n  * [X] b";
	assert.equal(steps(text).length, 2);
	assert.ok(steps(tick(text, 0)).every((t) => t.done));
	assert.equal(tick(tick(text, 0), 0), text);
});
it("reads only a requested heading and its children", () => {
	const h = outline("# Intro\n## API\n### Auth\n```\n## example\n```\n## Storage\nOther");
	assert.equal(h.length, 4);
	assert.match(h[1].read(), /Auth/);
	assert.doesNotMatch(h[1].read(), /Storage/);
});
it("handoff excludes raw notes, history and assignee IDs", () => {
	const c: Task = {
		id: 1,
		title: "Login",
		notes: "private full notes",
		rev: 2,
		owner: "",
		updatedBy: "",
		claimedBy: "",
		status: "doing",
		assignee: "agent:secret",
		refs: "architecture.md#api",
		checkpoint: "Check callback",
		decision: "Use OAuth",
	};
	assert.equal(lane(c), "doing");
	const text = brief([c]);
	assert.match(text, /Check callback/);
	assert.match(text, /Use OAuth/);
	assert.match(text, /architecture.md/);
	assert.doesNotMatch(text, /private|secret/);
	assert.ok(brief(Array(100).fill(c)).length <= 3200);
});
it("summarizes finished phases, the next checklist, skills and only reported validation", () => {
	const task: Task = {
		id: 1,
		title: "First",
		notes: "",
		status: "done",
		rev: 2,
		owner: "",
		claimedBy: "",
		updatedBy: "",
	};
	const cards = [
		task,
		{ ...task, id: 2, title: "Second" },
		{ ...task, id: 3, status: "todo", title: "Third", notes: "- [x] old\n- [ ] Plan A\n- [ ] Plan B" },
	];
	const text = brief(cards);
	assert.match(text, /Completed: #1 First; #2 Second/);
	assert.match(text, /Plan A · Plan B/);
	assert.doesNotMatch(text, /old|validation reported|architecture\.md/i);
	assert.match(text, /Hub skills: planning/);
	assert.match(brief(cards, "Architecture.md"), /Architecture \(local\): Architecture.md/);
	assert.doesNotMatch(brief(cards, "random.md"), /random.md/);
	const e = { stage: "plan", action: "Validation", text: "7 passed", rev: 1, at: 1, by: "someone" };
	task.activity = [e, { ...e, at: 2, text: "1 failed" }];
	const report = brief(cards);
	assert.match(report, /Last validation reported \(#1 r1, .*phase now r2\): 1 failed/);
	assert.doesNotMatch(report, /7 passed|someone/);
});
it("resolves only indexed skills and references, never supplied paths", async () => {
	const { skills, skillInfo } = await import("../hub.ts");
	const { readFile } = await import("node:fs/promises");
	for (const [name, desc, ...refs] of skills) {
		const info = skillInfo(name);
		assert.match(info, /SKILL.md/);
		const path = info.split("\n")[1];
		const md = await readFile(new URL(`../${path}`, import.meta.url), "utf8");
		assert.ok(md.includes(`description: ${desc}`));
		for (const ref of refs) {
			const link = skillInfo(name, ref);
			assert.ok(link.endsWith(`references/${ref}.md`));
			assert.ok((await readFile(new URL(`../${link}`, import.meta.url), "utf8")).trim());
		}
	}
	assert.match(skillInfo("review", "../../other"), /^Unknown extension/);
	assert.match(skillInfo("../secret"), /^Unknown skill/);
});

import { branchNote, expectedBranch, latestUpdate, nextUp, scope, suggestItem } from "../items.ts";

it("scopes checkpoints and validations to the selected ticket without silently following checkout", () => {
	const base = { rev: 1, status: "doing", claimedBy: "", owner: "", notes: "", updatedBy: "", title: "phase" };
	const cards = [
		{ ...base, id: 1, checkpoint: "original" },
		{ ...base, id: 2, workItem: "A", itemTitle: "Alpha", linkedSession: "agent:one", checkpoint: "alpha notes" },
		{
			...base,
			id: 3,
			workItem: "B",
			itemTitle: "Beta",
			activity: [{ at: 50, by: "demo", rev: 1, stage: "plan", action: "Validation", text: "private B" }],
		},
	];
	const summary = brief(scope(cards, "one"));
	assert.match(summary, /alpha notes/);
	assert.doesNotMatch(summary, /private B|original/);
	assert.match(brief(scope(cards, "two")), /original/);
	assert.match(brief(scope(cards, "one", "B")), /private B/);
	assert.throws(() => scope(cards, "one", "A", 3));
	assert.match(branchNote("A", "B"), /mismatch/);
	assert.match(branchNote("A", "A"), /matched/);
	assert.match(branchNote("A", ""), /Detached/);
	assert.match(branchNote("A", null), /No repository/);
});
it("defaults existing ticket links to their key, preserves custom and disabled checks, reports a fresh snapshot", () => {
	const root = {
		id: 1,
		title: "First",
		notes: "",
		claimedBy: "",
		updatedBy: "",
		owner: "",
		rev: 1,
		status: "todo",
		workItem: "PROJ-1",
		itemTitle: "Setup",
		linkedSession: "agent:demo",
	};
	assert.equal(expectedBranch(root), "PROJ-1");
	assert.equal(expectedBranch({ ...root, expectedBranch: "feature/abc" }), "feature/abc");
	assert.equal(expectedBranch({ ...root, expectedBranch: "" }), "");
	assert.equal(expectedBranch(), "");
	assert.equal(branchNote("", "main"), "Current branch: main");
	assert.match(brief([root]), /Expected branch \(not checked\): PROJ-1/);
	const checked = brief([root], "", branchNote("PROJ-1", "PROJ-2"));
	assert.match(checked, /Branch mismatch/);
	assert.doesNotMatch(checked, /not checked/);
});
it("shortens only generated branch suggestions, with independent chat keywords", () => {
	const title = "Autentificare biometrică pentru deblocarea aplicației";
	assert.equal(suggestItem([], title, "", "RemindMe").branch, "feature/remindme-autentificare-biometrica");
	assert.equal(suggestItem([], title, "", "RemindMe", "biometric auth").branch, "feature/remindme-biometric-auth");
	assert.equal(suggestItem([], title, "PROJ-1234", "RemindMe", "biometric auth").branch, "PROJ-1234");
	assert.equal(suggestItem([], "x".repeat(80), "", "y".repeat(40)).branch.length, 53);
	assert.equal(
		suggestItem([], "Add calendar notifications for reminders").branch,
		"feature/add-calendar-notifications",
	);
});
it("summarizes a plan row: phase in progress before planned, newest note or checkpoint, never validation", () => {
	const base = { notes: "", claimedBy: "", updatedBy: "", owner: "", rev: 1 };
	const entry = (action: string, text: string, at: number) => ({ stage: "plan", action, text, at, rev: 1, by: "x" });
	const cards = [
		{ ...base, id: 1, title: "A", status: "todo", activity: [entry("Note", "newer note", 3)] },
		{
			...base,
			id: 2,
			title: "B",
			status: "doing",
			activity: [entry("Updated", "old", 1), entry("Validation", "9/9", 9)],
		},
	];
	assert.equal(nextUp(cards)?.id, 2);
	assert.equal(nextUp(cards.slice(0, 1))?.id, 1);
	assert.deepEqual(latestUpdate(cards), { id: 1, note: true, text: "newer note", at: 3, rev: 1 });
	assert.equal(latestUpdate([{ ...base, id: 3, title: "C", status: "todo", checkpoint: "legacy" }])?.text, "legacy");
	assert.equal(latestUpdate([]), undefined);
});

it("reads notes as steps, text and code without losing lines", () => {
	const text = "Intro\n\n- [x] One\n- [ ] Two\n- plain\n# Title\n```\n- [ ] not a step\n```\nEnd";
	const blocks = noteBlocks(text);
	assert.deepEqual(
		blocks.map((b) => b.kind),
		["text", "steps", "list", "heading", "code", "text"],
	);
	const list = blocks[1];
	assert.ok(list.kind === "steps");
	assert.deepEqual(
		list.items.map((t) => [t.label, t.done]),
		[
			["One", true],
			["Two", false],
		],
	);
	assert.deepEqual(references("README.md, ARCHITECTURE.md\nhub.ts\nhub.ts\nSee the plan, part 2"), [
		"README.md",
		"ARCHITECTURE.md",
		"hub.ts",
		"See the plan, part 2",
	]);
});
