import assert from "node:assert/strict";
import { it } from "node:test";
import { catalog } from "../catalog.ts";
import { diagnose, recommend, type Sample, stats } from "../dispatch.ts";

const r = {
	role: "Developer",
	level: "Standard",
	incident: "No incident",
	escalations: 0,
	input: 10000,
	output: 2000,
	budgetMicros: 500000,
};
const cheap = catalog.find((m) => m.model === "gpt-6-luna")!;
const other = catalog.find((m) => m.model === "claude-sonnet-5")!;
const cases = (m: typeof cheap, n: number): Sample[] =>
	Array.from({ length: 5 }, (_, i) => ({
		task: i + 1,
		rev: 1,
		provider: m.provider,
		model: m.model,
		role: r.role,
		level: r.level,
		micros: 500,
		verdict: i < n ? "Accepted" : "Rejected",
	}));
it("rejects Radius, unknown prices, context overflow and insufficient evidence", () => {
	assert.equal(
		recommend(
			r,
			[],
			[
				{ ...cheap, provider: "Radius" },
				{ ...other, context: 500 },
				{ ...cheap, input: 0 },
			],
		).rows.length,
		0,
	);
	assert.equal(recommend(r, cases(cheap, 5).slice(0, 1)).choice, null);
});
it("prefers quality, respects budget and does not transfer scores between roles", () => {
	const h = [...cases(cheap, 4), ...cases(other, 5)];
	assert.equal(recommend(r, h).choice, `${other.provider} · ${other.model}`);
	assert.equal(recommend({ ...r, budgetMicros: 2000 }, h).choice, `${cheap.provider} · ${cheap.model}`);
	assert.equal(recommend({ ...r, budgetMicros: 1 }, h).choice, null);
	assert.equal(recommend({ ...r, role: "Debugger" }, h).choice, null);
});
it("distinguishes repeat incidents from operational failures", () => {
	const repeated = { ...r, incident: "Repeated error" };
	assert.equal(diagnose(repeated), "Debugger");
	assert.equal(recommend({ ...repeated, escalations: 1 }, []).rows.length, 0);
	assert.equal(recommend({ ...r, incident: "Insufficient access or budget" }, []).rows.length, 0);
});
it("charges retries without double-counting tasks", () => {
	const a = cases(cheap, 0)[0];
	assert.deepEqual(stats([a, { ...a, rev: 2, verdict: "Accepted" }, { ...a, rev: 3, verdict: "External incident" }]), {
		tasks: 1,
		attempts: 3,
		accepted: 1,
		first: 0,
		spent: 1500,
		costPerSuccess: 1500,
	});
});
it("subscription routing ignores API tariff and never assumes quota", () => {
	const req = { ...r, budgetMicros: undefined };
	const h = [...cases(cheap, 4), ...cases(other, 5)];
	assert.equal(recommend(req, h).choice, null);
	assert.equal(
		recommend({ ...req, codex: "Available", anthropic: "Available" }, h, [{ ...other, input: 50000 }, cheap]).choice,
		`${other.provider} · ${other.model}`,
	);
	const limited = recommend({ ...req, codex: "Limited", anthropic: "Exhausted" }, h);
	assert.equal(limited.choice, null);
	assert.ok(limited.rows.every((x) => x.provider === "OpenAI Codex" && x.estimate === null));
	assert.equal(
		recommend({ ...req, codex: "Available", anthropic: "Exhausted" }, h).choice,
		`${cheap.provider} · ${cheap.model}`,
	);
	assert.equal(stats([{ ...h[0], micros: -1 }]).spent, null);
});
