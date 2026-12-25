import { invalid } from "@earendil-works/pi-roam/v1";
import type { Edit, Task } from "./contract.ts";
import { metadata } from "./language.ts";
import { messages } from "./messages.ts";
export const stages = ["analysis", "implementation", "review", "qa"];
export const labels = ["Analysis", "Implementation", "Code Review", "QA"];
export function phase(stage?: string) {
	return labels[stages.indexOf(stage ?? "analysis")] ?? "—";
}
export function reject(): never {
	throw invalid("args", "pipeline: invalid transition", { message: messages.message("pipeline") });
}
export function log(c: Task, by: string, action: string, text = "") {
	c.trail ??= [];
	c.trail.push({ rev: c.rev, stage: c.stage ?? "analysis", action, by, text, at: Date.now() });
}
function queue(c: Task, stage: string) {
	c.stage = stage;
	c.status = "ready";
	delete c.assignee;
	c.owner = "";
	c.claimedBy = "";
}
// Called inside the same per-board transaction as ordinary card changes. The caller checked id/rev.
export function advance(c: Task, e: Edit, actor: string, admin: boolean) {
	const index = stages.indexOf(c.stage ?? "");
	if (e.op === "resume" && admin && !c.stage && c.status === "done" && c.notes.trim()) {
		if (c.assignee || c.owner || c.claimedBy) reject();
		log(c, actor, "Previously approved specification", c.notes);
		queue(c, "implementation");
	} else if (index < 0 || c.status === "done") reject();
	else if (
		e.op === "report" &&
		!admin &&
		c.claimedBy === actor &&
		c.status === "doing" &&
		(e.status === "blocked" || e.status === "review") &&
		e.notes?.trim()
	) {
		log(c, actor, e.status === "review" ? "Report" : "Blocker", e.notes);
		c.status = e.status;
	} else if (
		admin &&
		e.op === "approve" &&
		c.status === "review" &&
		metadata(c.trail?.at(-1)?.action ?? "") === "Report"
	) {
		log(c, actor, index === 3 ? "Final approval" : "Approved");
		if (index === 3) {
			c.status = "done";
			c.claimedBy = "";
		} else queue(c, stages[index + 1]);
	} else if (admin && e.op === "revise" && ["review", "blocked", "doing"].includes(c.status) && e.notes?.trim()) {
		log(c, actor, "Changes requested", e.notes);
		queue(c, index >= 2 ? "implementation" : stages[index]);
	} else reject();
	c.rev++;
	c.updatedBy = actor;
}
