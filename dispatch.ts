import { catalog } from "./catalog.ts";
import { metadata } from "./language.ts";
export const roles = ["Analyst", "Designer", "Developer", "Code Review", "QA", "Debugger"];
export const levels = ["Standard", "Complex", "Critical"];
export const incidents = [
	"No incident",
	"Local error",
	"Repeated error",
	"Cross-component regression",
	"Conflicting results",
	"Unclear requirement",
	"Insufficient access or budget",
	"Provider unavailable",
];
export const verdicts = ["Accepted", "Rejected", "External incident"];
export type Model = (typeof catalog)[number];
export type Sample = {
	task: number;
	rev: number;
	role: string;
	level: string;
	provider: string;
	model: string;
	verdict: string;
	micros: number;
};
// Simulation profiles, not account entitlements. Null means no verified adapter.
export const profiles = [
	{ key: "anthropic", label: "Claude Pro", provider: "Anthropic" },
	{ key: "codex", label: "ChatGPT Plus", provider: "OpenAI Codex" },
	{ key: "gemini", label: "Gemini", provider: null },
] as const;
export type Quotas = Partial<Record<(typeof profiles)[number]["key"], string>>;
export const availability = ["Unknown", "Available", "Limited", "Exhausted"];
export const subscriptionCost = -1; // Existing integer storage: not applicable, never a zero-dollar charge.
export type Request = Quotas & {
	role: string;
	level: string;
	incident: string;
	escalations: number;
	input: number;
	output: number;
	budgetMicros?: number;
};
export function diagnose(r: Request) {
	const index = incidents.indexOf(r.incident);
	if (
		index < 0 ||
		!roles.includes(r.role) ||
		!levels.includes(r.level) ||
		![r.input, r.output, r.budgetMicros ?? 0, r.escalations].every((v) => Number.isSafeInteger(v) && v >= 0) ||
		!r.input ||
		!r.output
	)
		return "Invalid input";
	if (index === 5) return "Ask an admin for clarification";
	if (index === 6) return "Blocked · check access and budget";
	if (index === 7) return "Check provider availability";
	if ((index !== 0 || r.role === "Debugger") && r.escalations > 0) return "Blocked · escalation limit reached";
	if (index >= 2 || (r.level === "Critical" && index === 1)) return "Debugger";
	return index === 1 ? "Developer" : r.role;
}
export function stats(rows: Sample[]) {
	const attempts = rows.filter((x) => metadata(x.verdict) !== "External incident");
	const tasks = new Set(attempts.map((x) => x.task));
	const successes = new Set(attempts.filter((x) => metadata(x.verdict) === "Accepted").map((x) => x.task));
	const spent = rows.some((x) => x.micros === subscriptionCost) ? null : rows.reduce((s, x) => s + x.micros, 0);
	const first = new Set<number>();
	let passed = 0;
	for (const a of attempts) {
		if (first.has(a.task)) continue;
		first.add(a.task);
		if (metadata(a.verdict) === "Accepted") passed++;
	}
	return {
		tasks: tasks.size,
		attempts: rows.length,
		accepted: successes.size,
		first: passed,
		spent,
		costPerSuccess: successes.size && spent !== null ? Math.ceil(spent / successes.size) : null,
	};
}
export function recommend(r: Request, history: Sample[], models: Model[] = catalog) {
	const role = diagnose(r);
	const subscription = r.budgetMicros === undefined;
	const state = (m: Model) => {
		const profile = profiles.find((p) => p.provider !== null && p.provider === m.provider);
		const label = profile ? (r[profile.key] ?? availability[0]) : availability[0];
		return availability.includes(label) ? label : availability[0];
	};
	const critical = r.level === "Critical";
	const min = critical ? 10 : 5;
	const threshold = critical ? 0.95 : 0.8;
	const rows = roles.includes(role)
		? models
				.filter(
					(m) =>
						profiles.some((p) => p.provider !== null && p.provider === m.provider) &&
						catalog.some((x) => x.model === m.model && x.provider === m.provider) &&
						m.context >= r.input + r.output &&
						(subscription
							? state(m) !== availability[3]
							: Number.isFinite(m.input) && Number.isFinite(m.output) && m.input > 0 && m.output > 0),
				)
				.map((m) => {
					const s = stats(
						history.filter(
							(x) =>
								x.provider === m.provider &&
								x.model === m.model &&
								metadata(x.level) === r.level &&
								x.role === role,
						),
					);
					const estimate = subscription ? null : Math.ceil(r.input * m.input + r.output * m.output);
					const rate = s.tasks ? s.first / s.tasks : 0;
					const reason =
						estimate !== null && r.budgetMicros !== undefined && estimate > r.budgetMicros
							? "Over budget"
							: s.tasks < min
								? "Insufficient data"
								: rate < threshold
									? "Below threshold"
									: subscription && state(m) === availability[0]
										? "Confirm quota"
										: subscription && state(m) === availability[2]
											? "Reserve"
											: "Eligible";
					return { ...s, model: m.model, provider: m.provider, estimate, rate, reason, quota: state(m) };
				})
				.sort((a, b) => {
					const rank = (x: string) =>
						[
							"Eligible",
							"Reserve",
							"Confirm quota",
							"Insufficient data",
							"Below threshold",
							"Over budget",
						].indexOf(x);
					return (
						rank(a.reason) - rank(b.reason) ||
						b.rate - a.rate ||
						(subscription
							? b.tasks - a.tasks || a.model.localeCompare(b.model)
							: (a.costPerSuccess ?? Infinity) - (b.costPerSuccess ?? Infinity) ||
								(a.estimate ?? 0) - (b.estimate ?? 0))
					);
				})
		: [];
	const choice = rows.find((x) => x.reason === "Eligible");
	return { role, min, threshold, rows, choice: choice ? `${choice.provider} · ${choice.model}` : null };
}
