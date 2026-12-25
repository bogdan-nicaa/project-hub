// Automated flow rules (card #7), as a pure state machine. It starts no agent and is not wired into the board:
// Pi Roam offers no way yet to confine an agent's files and commands per role, so only the manual pipeline is live.
export const MAX_REMEDIATIONS = 2;
export type Role = "developer" | "reviewer" | "qa";
export type Executor = { id: string; model: string };
export type Team = Record<Role, Executor>;
export type Finding = { criterion: string; expected: string; observed: string; evidence: string };
export type Command = { id: string; role: Role; executor: Executor; version: string; findings: Finding[] };
export type Outcome =
	| { kind: "delivered"; version: string; evidence: string }
	| { kind: "passed"; version: string; evidence: string }
	| { kind: "defect"; version: string; findings: Finding[] }
	| { kind: "blocked"; reason: string };
export type Entry = {
	at: number;
	specRev: number;
	version: string;
	actor: string;
	model: string;
	decision: string;
	result: string;
	evidence: string[];
};
export type Flow = {
	runId: string;
	specRev: number;
	criteria: string[];
	team: Team;
	status: "running" | "blocked" | "stopping" | "stopped" | "awaiting-approval" | "done";
	reason: string;
	version: string;
	authors: string[];
	remediations: number;
	attempts: number;
	command?: Command;
	history: Entry[];
};
export type Actor = { id: string; humanAdmin: boolean };
export type Env = {
	now: number;
	check: (role: Role, executor: Executor) => { ok: true } | { ok: false; reason: string };
};

const order: Role[] = ["developer", "reviewer", "qa"];
const copy = (flow: Flow): Flow => structuredClone(flow);
function requireAdmin(actor: Actor) {
	if (!actor.humanAdmin) throw new Error("A human administrator must do this");
}
function record(
	f: Flow,
	env: Env,
	actor: string,
	model: string,
	decision: string,
	result = "",
	evidence: string[] = [],
) {
	f.history.push({ at: env.now, specRev: f.specRev, version: f.version, actor, model, decision, result, evidence });
}
function block(f: Flow, env: Env, reason: string) {
	f.status = "blocked";
	f.reason = reason;
	delete f.command;
	record(f, env, "dispatcher", "", "Blocked", reason);
}
function delegate(f: Flow, env: Env, role: Role, findings: Finding[] = []) {
	const executor = f.team[role];
	if (new Set(order.map((r) => f.team[r].id)).size !== order.length)
		return block(f, env, "Roles need three distinct agents");
	if (role !== "developer" && f.authors.includes(executor.id))
		return block(f, env, "An author cannot verify own work");
	const check = env.check(role, executor);
	if (!check.ok) return block(f, env, check.reason);
	f.attempts++;
	f.status = "running";
	f.reason = "";
	f.command = { id: `${f.runId}:${f.attempts}`, role, executor, version: f.version, findings };
	record(f, env, "dispatcher", executor.model, `Delegated to ${role}`, executor.id);
}

export function start(
	current: Flow | undefined,
	input: { runId: string; specRev: number; confirmedRev: number; criteria: string[]; team: Team },
	actor: Actor,
	env: Env,
): Flow {
	requireAdmin(actor);
	if (current) throw new Error("This card already has an automated run");
	if (input.specRev !== input.confirmedRev) throw new Error("The specification changed; confirm it again");
	if (!input.criteria.length) throw new Error("Approved criteria are required");
	const { confirmedRev: _, ...rest } = input;
	const f: Flow = structuredClone({
		...rest,
		status: "running",
		reason: "",
		version: "",
		authors: [],
		remediations: 0,
		attempts: 0,
		history: [],
	});
	record(f, env, actor.id, "", "Start authorized");
	delegate(f, env, "developer");
	return f;
}

// A duplicate, late or foreign report returns the very same object: no effect.
export function report(flow: Flow, commandId: string, executor: string, outcome: Outcome, env: Env): Flow {
	const c = flow.command;
	if (flow.status !== "running" || !c || c.id !== commandId || c.executor.id !== executor) return flow;
	const f = copy(flow);
	const note = (result: string, evidence: string[] = []) =>
		record(f, env, executor, c.executor.model, `${c.role} report`, result, evidence);
	if (outcome.kind === "blocked") {
		note("blocked", [outcome.reason]);
		block(f, env, outcome.reason);
	} else if (c.role === "developer") {
		if (outcome.kind !== "delivered" || !outcome.version || outcome.version === c.version || !outcome.evidence)
			return flow;
		f.version = outcome.version;
		if (!f.authors.includes(executor)) f.authors.push(executor);
		note("delivered", [outcome.evidence]);
		delegate(f, env, "reviewer");
	} else if (outcome.kind === "delivered") {
		return flow;
	} else if (outcome.version !== f.version) {
		block(f, env, "The verified version differs from the delivery");
	} else if (outcome.kind === "passed") {
		if (!outcome.evidence) return flow;
		note("passed", [outcome.evidence]);
		if (c.role === "reviewer") delegate(f, env, "qa");
		else {
			f.status = "awaiting-approval";
			delete f.command;
		}
	} else {
		const valid = outcome.findings.every(
			(x) => f.criteria.includes(x.criterion) && x.expected && x.observed && x.evidence,
		);
		if (!outcome.findings.length || !valid) {
			block(f, env, "Ambiguous defect report");
			return f;
		}
		note(
			"defect",
			outcome.findings.map((x) => `${x.criterion}: ${x.expected} / ${x.observed} / ${x.evidence}`),
		);
		if (f.remediations >= MAX_REMEDIATIONS) block(f, env, "Remediation limit reached");
		else {
			f.remediations++;
			delegate(f, env, "developer", outcome.findings);
		}
	}
	return f;
}

// Stop, an uncertain delivery and a restart never relaunch work: they wait for a confirmed cancellation.
function halt(flow: Flow, actor: string, reason: string, env: Env): Flow {
	const f = copy(flow);
	f.status = f.command ? "stopping" : "stopped";
	f.reason = reason;
	record(f, env, actor, "", "Stop requested", reason);
	return f;
}
export function stop(flow: Flow, actor: Actor, env: Env): Flow {
	requireAdmin(actor);
	return flow.status === "running" || flow.status === "blocked" ? halt(flow, actor.id, "Stopped", env) : flow;
}
export function uncertain(flow: Flow, commandId: string, env: Env): Flow {
	return flow.status === "running" && flow.command?.id === commandId
		? halt(flow, "dispatcher", "Delivery or restart state unknown", env)
		: flow;
}
export function cancelled(flow: Flow, commandId: string, env: Env): Flow {
	if (flow.status !== "stopping" || flow.command?.id !== commandId) return flow;
	const f = copy(flow);
	f.status = "stopped";
	delete f.command;
	record(f, env, "dispatcher", "", "Cancellation confirmed");
	return f;
}
// A new human confirmation; history and counter stay. Verification restarts from a new delivery.
export function resume(flow: Flow, confirmedRev: number, actor: Actor, env: Env): Flow {
	requireAdmin(actor);
	if (flow.status !== "stopped" && flow.status !== "blocked") throw new Error("Stop the run before resuming");
	if (confirmedRev !== flow.specRev) throw new Error("The specification changed; confirm it again");
	const f = copy(flow);
	record(f, env, actor.id, "", "Resume authorized");
	delegate(f, env, "developer");
	return f;
}
// The old authorization dies with the old specification: the new one must be approved and confirmed.
export function changeSpec(flow: Flow, specRev: number, criteria: string[], actor: Actor, env: Env): Flow {
	requireAdmin(actor);
	const f = halt(flow, actor.id, "Specification changed; approval required", env);
	f.specRev = specRev;
	f.criteria = [...criteria];
	return f;
}
export function approve(flow: Flow, version: string, actor: Actor, env: Env): Flow {
	requireAdmin(actor);
	if (flow.status !== "awaiting-approval" || version !== flow.version) throw new Error("Nothing current to approve");
	const f = copy(flow);
	f.status = "done";
	record(f, env, actor.id, "", "Final approval", "done");
	return f;
}
