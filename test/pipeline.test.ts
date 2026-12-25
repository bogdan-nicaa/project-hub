import assert from "node:assert/strict";
import { it } from "node:test";
import type { Task } from "../contract.ts";
import { reserve } from "../pilot.ts";
import { advance, stages } from "../pipeline.ts";

function card(): Task {
	return {
		id: 1,
		rev: 7,
		title: "Test",
		notes: "Original",
		status: "ready",
		updatedBy: "admin",
		owner: "",
		claimedBy: "",
	};
}
function run(c: Task) {
	reserve([c], { id: c.id, rev: c.rev, stage: c.stage }, "worker", "admin");
}
function report(c: Task) {
	advance(c, { op: "report", status: "review", notes: "Evidence" }, "worker", false);
}
function approve(c: Task) {
	advance(c, { op: "approve" }, "admin", true);
}
it("only QA approval ends the pipeline; every transition preserves evidence", () => {
	const c = card();
	for (const stage of stages) {
		assert.equal(c.status, "ready");
		run(c);
		assert.equal(c.stage, stage);
		assert.throws(() => approve(c));
		assert.throws(() => advance(c, { op: "report", status: "review", notes: "wrong" }, "another", false));
		report(c);
		assert.throws(() => advance(c, { op: "approve" }, "worker", false));
		assert.throws(() => advance(c, { op: "edit", status: "done" }, "admin", true));
		approve(c);
	}
	assert.equal(c.status, "done");
	assert.equal(c.trail?.length, 12);
	assert.equal(c.notes, "Original");
	assert.throws(() => approve(c));
});
it("legacy specification resumes once; QA rejection requires new implementation and review", () => {
	const c = card();
	c.status = "done";
	assert.throws(() => advance(c, { op: "resume" }, "worker", false));
	advance(c, { op: "resume" }, "admin", true);
	assert.equal(c.stage, "implementation");
	assert.equal(c.trail?.[0].text, "Original");
	assert.throws(() => advance(c, { op: "resume" }, "admin", true));
	assert.throws(() => reserve([c], { id: 1, rev: c.rev }, "worker", "admin"));
	for (let i = 0; i < 2; i++) {
		run(c);
		report(c);
		approve(c);
	}
	run(c);
	advance(c, { op: "report", status: "blocked", notes: "Regression" }, "worker", false);
	assert.throws(() => approve(c));
	advance(c, { op: "revise", notes: "Fix regression" }, "admin", true);
	assert.equal(c.stage, "implementation");
	assert.equal(c.status, "ready");
	assert.equal(c.trail?.at(-1)?.text, "Fix regression");
});
it("existing Romanian report metadata remains approvable without translating content", () => {
	const c = card();
	run(c);
	report(c);
	const event = c.trail?.at(-1);
	assert.ok(event);
	event.action = "Raport";
	event.text = "Conținut original";
	approve(c);
	assert.equal(c.stage, "implementation");
	assert.equal(event.text, "Conținut original");
});
it("resume never silently drops a legacy label, stable assignment or claim", () => {
	for (const assignment of [{ owner: "Legacy" }, { assignee: "agent:s1" }, { claimedBy: "worker:test" }]) {
		const c = { ...card(), status: "done", ...assignment };
		const before = { ...c };
		assert.throws(() => advance(c, { op: "resume" }, "admin", true));
		assert.deepEqual(c, before);
	}
});
