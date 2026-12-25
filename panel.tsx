import { ErrorLine, type ThingViewProps, useAction } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import s from "./board.module.css";
import { catalog } from "./catalog.ts";
import type { Board } from "./contract.ts";
import {
	availability,
	incidents,
	levels,
	profiles,
	type Quotas,
	recommend,
	roles,
	stats,
	subscriptionCost,
	verdicts,
} from "./dispatch.ts";
import { metadata } from "./language.ts";

const usd = (n: number) => `$${(n / 1e6).toFixed(6)}`;
function pick(title: string, values: string[], value: string, update: (s: string) => void) {
	return (
		<label>
			{title}
			<select value={value} onChange={(e) => update(e.target.value)}>
				{values.map((v) => (
					<option key={v}>{v}</option>
				))}
			</select>
		</label>
	);
}
export function Panel({ held }: Pick<ThingViewProps<typeof Board, ["cards", "history", "language"]>, "held">) {
	const { cards, history } = held.data;
	const admin = held.can.orchestrate;
	const action = useAction(held);
	const [role, setRole] = useState(roles[2]);
	const [level, setLevel] = useState(levels[0]);
	const [incident, setIncident] = useState(incidents[0]);
	const [used, setUsed] = useState(false);
	const [input, setInput] = useState("10000");
	const [output, setOutput] = useState("2000");
	const [quotas, setQuotas] = useState<Quotas>({});
	const [registry, show] = useState(false);
	const [task, select] = useState("");
	const [target, model] = useState("");
	const [verdict, judge] = useState("");

	const candidates = cards.filter((x) => ["blocked", "review", "qa", "done"].includes(x.status));
	const key = (x: (typeof cards)[number]) => `#${x.id} v${x.rev} · ${x.title}`;
	const card = candidates.find((x) => key(x) === task);
	const name = (m: (typeof catalog)[number]) => `${m.provider} · ${m.model}`;
	const selected = catalog.find((m) => name(m) === target);
	const plan = recommend(
		{
			role,
			level,
			incident,
			escalations: Number(used),
			input: Number(input),
			output: Number(output),
			...quotas,
		},
		history,
	);
	const subset = history.filter((x) => x.role === role && metadata(x.level) === level);
	const summary = stats(subset);
	return (
		<div className={s.panel}>
			<header>
				<button type="button" className={!registry ? s.primary : ""} onClick={() => show(false)}>
					Recommendations
				</button>
				<button type="button" className={registry ? s.primary : ""} onClick={() => show(true)}>
					Registry · {history.length}
				</button>
				<small>Subscriptions · Radius excluded · Simulation only</small>
			</header>
			<div className={s.controls}>
				{pick("Role", roles, role, setRole)}
				{pick("Difficulty", levels, level, setLevel)}
			</div>
			{!registry ? (
				<>
					<div className={s.controls}>
						{pick("Incident", incidents, incident, setIncident)}
						{pick("Escalations used", ["0", "1"], String(Number(used)), (v) => setUsed(v === "1"))}
					</div>
					<div className={s.controls}>
						<label>
							Input tokens
							<input type="number" min="1" value={input} onChange={(e) => setInput(e.target.value)} />
						</label>
						<label>
							Output tokens
							<input type="number" min="1" value={output} onChange={(e) => setOutput(e.target.value)} />
						</label>
					</div>
					<div className={s.controls}>
						{profiles.map((p) => (
							<div key={p.key}>
								{p.provider ? (
									pick(`Quota · ${p.label}`, availability, quotas[p.key] ?? availability[0], (value) =>
										setQuotas((prev) => ({ ...prev, [p.key]: value })),
									)
								) : (
									<label>
										{p.label}
										<input disabled value="Not connected" />
									</label>
								)}
							</div>
						))}
					</div>
					<small>
						Set quotas manually for this simulation. They reset when you close the panel. Limited keeps a provider
						in reserve. Exhausted excludes it.
					</small>
					<aside>
						<strong>{plan.role}</strong>
						<div>
							{plan.choice ??
								(roles.includes(plan.role)
									? "No validated model with confirmed availability."
									: "No delegation.")}
						</div>
					</aside>
					<p>
						Minimum: {plan.min} distinct cards and {Math.round(plan.threshold * 100)}% first-pass acceptance.
						Ranked by success rate, then number of evaluated cards.
					</p>
					<small>Catalog snapshot. Token counts check context size, not subscription usage.</small>
					{plan.rows.map((r) => (
						<div key={r.provider + r.model} className={s.line}>
							<div>
								<b>{r.model}</b>
								<br />
								<small>
									{r.provider} · {r.first}/{r.tasks} on first try
								</small>
							</div>
							<div>
								Quota: {r.quota}
								<br />
								<small>{r.reason}</small>
							</div>
						</div>
					))}
				</>
			) : (
				<>
					<aside>
						{summary.attempts} attempts · {summary.accepted} accepted cards
						<br />
						First-pass approvals: {summary.first} / {summary.tasks}
					</aside>
					{admin && (
						<form
							onSubmit={async (e) => {
								e.preventDefault();
								if (!selected || !card || !verdict) return;
								const entry = {
									role,
									level,
									task: card.id,
									rev: card.rev,
									model: selected.model,
									provider: selected.provider,
									verdict,
									micros: subscriptionCost,
								};
								if ((await action.run((ctx) => admin.score(entry, ctx))).kind === "done") {
									select("");
									judge("");
								}
							}}
						>
							<b>
								Manual evaluation · {role} / {level}
							</b>
							<small>Verified results only. One permanent evaluation per role and card revision.</small>
							{pick("Card (blocked, in review, in QA or done)", ["", ...candidates.map(key)], task, select)}
							{pick("Model used", ["", ...catalog.map(name)], target, model)}
							{pick("Verdict", ["", ...verdicts], verdict, judge)}
							<ErrorLine text={action.error} />
							<button
								type="submit"
								disabled={action.pending || !card || !selected || !verdict}
								className={s.primary}
							>
								Record evaluation
							</button>
						</form>
					)}
					{!subset.length && <p>No evaluations for this role and difficulty.</p>}
					{subset
						.slice()
						.reverse()
						.map((x) => (
							<div key={`${x.task}-${x.rev}`} className={s.line}>
								<div>
									#{x.task} v{x.rev} · {x.model}
									<br />
									<small>
										{x.provider} · {new Date(x.at).toLocaleDateString("en")}
									</small>
								</div>
								<div>
									{metadata(x.verdict)}
									<br />
									{x.micros === subscriptionCost ? "Subscription" : usd(x.micros)}
								</div>
							</div>
						))}
				</>
			)}
		</div>
	);
}
