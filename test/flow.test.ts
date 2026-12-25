import assert from "node:assert/strict";
import { it } from "node:test";
import * as flows from "../flow.ts";

const admin = { id: "admin", humanAdmin: true };
const agent = { id: "dev", humanAdmin: false };
const env: flows.Env = { now: 1, check: () => ({ ok: true }) };
const team: flows.Team = {
	developer: { id: "dev", model: "m" },
	reviewer: { id: "rev", model: "m" },
	qa: { id: "qa", model: "m" },
};
const input = { runId: "r", specRev: 3, confirmedRev: 3, criteria: ["C1"], team };
const begin = (over: Partial<typeof input> = {}, e = env) => flows.start(undefined, { ...input, ...over }, admin, e);
function send(f: flows.Flow, outcome: flows.Outcome) {
	return flows.report(f, f.command!.id, f.command!.executor.id, outcome, env);
}
const deliver = (f: flows.Flow, version: string) => send(f, { kind: "delivered", version, evidence: "tests" });
const pass = (f: flows.Flow) => send(f, { kind: "passed", version: f.version, evidence: "proof" });
const finding = { criterion: "C1", expected: "a", observed: "b", evidence: "log" };
const defect = (f: flows.Flow) => send(f, { kind: "defect", version: f.version, findings: [finding] });

it("starts only on a human administrator's current confirmation, once", () => {
	assert.throws(() => flows.start(undefined, input, agent, env));
	assert.throws(() => begin({ confirmedRev: 2 }));
	assert.throws(() => flows.start(begin(), input, admin, env));
});
it("blocks shared identities and unavailable agents without substitution", () => {
	assert.equal(begin({ team: { ...team, qa: team.developer } }).status, "blocked");
	const f = begin({}, { now: 1, check: () => ({ ok: false, reason: "Paid service required" }) });
	assert.equal(f.status, "blocked");
	assert.equal(f.command, undefined);
	assert.equal(f.reason, "Paid service required");
});
it("runs developer, review and QA, then waits for the human", () => {
	let f = pass(pass(deliver(begin(), "v1")));
	assert.equal(f.status, "awaiting-approval");
	assert.throws(() => flows.approve(f, "v1", agent, env));
	assert.throws(() => flows.approve(f, "v0", admin, env));
	f = flows.approve(f, "v1", admin, env);
	assert.equal(f.status, "done");
	assert.ok(f.history.every((e) => e.specRev === 3));
});
it("returns review and QA defects through every check and blocks the third", () => {
	let f = defect(deliver(begin(), "v1"));
	assert.deepEqual(f.command?.findings, [finding]);
	f = defect(pass(deliver(f, "v2")));
	assert.equal(f.command?.role, "developer");
	f = deliver(f, "v3");
	assert.equal(f.command?.role, "reviewer");
	f = defect(f);
	assert.equal(f.status, "blocked");
	assert.equal(f.remediations, 2);
});
it("escalates what cannot be verified and a changed version, without spending a round", () => {
	const qa = pass(deliver(begin(), "v1"));
	for (const f of [
		send(qa, { kind: "blocked", reason: "Cannot verify C1" }),
		send(qa, { kind: "passed", version: "changed-by-qa", evidence: "x" }),
		send(qa, { kind: "defect", version: "v1", findings: [] }),
	]) {
		assert.equal(f.status, "blocked");
		assert.equal(f.remediations, 0);
	}
});
it("ignores duplicate, foreign and late reports and never relaunches an unconfirmed stop", () => {
	const first = begin();
	const next = deliver(first, "v1");
	const outcome: flows.Outcome = { kind: "delivered", version: "v2", evidence: "x" };
	assert.equal(flows.report(next, first.command!.id, "dev", outcome, env), next);
	assert.equal(flows.report(next, next.command!.id, "dev", outcome, env), next);
	for (let f of [flows.stop(next, admin, env), flows.uncertain(next, next.command!.id, env)]) {
		assert.equal(f.status, "stopping");
		assert.equal(pass(f), f);
		assert.throws(() => flows.resume(f, 3, admin, env));
		f = flows.cancelled(f, f.command!.id, env);
		assert.equal(f.status, "stopped");
		assert.throws(() => flows.resume(f, 3, agent, env));
		const resumed = flows.resume(f, 3, admin, env);
		assert.equal(resumed.command?.role, "developer");
		assert.ok(resumed.history.length > f.history.length);
	}
});
it("requires a new confirmation after the specification changes", () => {
	let f = flows.changeSpec(deliver(begin(), "v1"), 4, ["C1", "C2"], admin, env);
	f = flows.cancelled(f, f.command!.id, env);
	assert.throws(() => flows.resume(f, 3, admin, env));
	assert.equal(flows.resume(f, 4, admin, env).status, "running");
});
