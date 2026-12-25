import assert from "node:assert/strict";
import { it } from "node:test";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { candidates } from "../assignees.ts";
import { badge, column, columns } from "../columns.ts";

it("groups incoming work without losing readiness", () => {
	assert.deepEqual(
		columns.map((c) => c.title),
		["To Do", "In Progress", "Blocked", "Code Review", "QA", "Done"],
	);
	for (const status of ["ready", "todo"]) assert.equal(column({ status }), "todo");
	assert.equal(badge({ status: "ready" }), "Ready to claim");
	assert.equal(badge({ status: "todo" }), "");
});
it("routes each approval to its stage and keeps blocked and done visible", () => {
	for (const stage of ["analysis", "implementation", "review", "qa"]) {
		assert.equal(column({ stage, status: "review" }), ["qa", "review"].includes(stage) ? stage : "doing");
		for (const status of ["blocked", "done"]) assert.equal(column({ stage, status }), status);
	}
	assert.equal(column({ stage: "qa", status: "ready" }), "qa");
	assert.equal(column({ stage: "review", status: "doing" }), "review");
	assert.equal(badge({ stage: "qa", status: "review" }), "Final approval");
});
it("never offers an assigned ready card for pickup", () => {
	assert.equal(badge({ status: "ready", assignee: "agent:demo" }), "Assigned");
});
it("uses the same session key after a rename, never exposes restricted or read-only rows", async () => {
	const agent = {
		party: { kind: "agent" as const, session: ids.session("s1") },
		role: "editor" as const,
		name: "Agent",
		unnamed: false,
	};
	const key = candidates([agent])[0].key;
	const renamed = candidates([{ ...agent, name: "Renamed" }]);
	assert.equal(renamed[0].key, key);
	assert.match(renamed[0].label, /Renamed/);
	assert.deepEqual(
		candidates([
			{ ...agent, unnamed: true },
			{ ...agent, role: "viewer" },
		]),
		[],
	);
});
