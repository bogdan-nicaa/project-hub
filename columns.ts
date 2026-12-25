import type { Task } from "./contract.ts";
export const columns = [
	{ key: "todo", title: "To Do", color: "#9097ac" },
	{ key: "doing", title: "In Progress", color: "#628deb" },
	{ key: "blocked", title: "Blocked", color: "#e48052" },
	{ key: "review", title: "Code Review", color: "#ad86e5" },
	{ key: "qa", title: "QA", color: "#20a0bd" },
	{ key: "done", title: "Done", color: "#39ac88" },
];
// A pending approval stays in its actual stage, not necessarily Code Review.
export function column(c: Pick<Task, "stage" | "status">) {
	if (c.status === "blocked" || c.status === "done") return c.status;
	if (c.stage === "qa" || c.stage === "review") return c.stage;
	if (c.status === "ready") return "todo";
	if (c.stage && c.status === "review") return "doing";
	return c.status;
}
export function badge(c: Pick<Task, "stage" | "status" | "assignee">) {
	if (c.status === "ready" && c.assignee) return "Assigned";
	if (c.status === "ready") return c.stage ? "Ready to start" : "Ready to claim";
	if (c.status === "review" || (!c.stage && c.status === "qa"))
		return c.stage === "qa" ? "Final approval" : "Awaiting approval";
	if (c.status === "doing" && (c.stage === "qa" || c.stage === "review")) return "In Progress";
	return "";
}
