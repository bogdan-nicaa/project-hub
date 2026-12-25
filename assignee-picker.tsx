import { useState } from "react";
import type { Candidate } from "./assignees.ts";
import s from "./board.module.css";

export function AssigneePicker({
	items,
	state,
	value,
	legacy,
	onChange,
}: {
	items: Candidate[];
	state: string;
	value: string;
	legacy: string;
	onChange: (key: string) => void;
}) {
	const [query, search] = useState("");
	const [kind, filter] = useState("");
	const matches = items.filter(
		(c) => (!kind || c.kind === kind) && c.label.toLowerCase().includes(query.trim().toLowerCase()),
	);
	const current = items.find((c) => c.key === value);
	const selected = value && !current ? "unavailable" : value;
	return (
		<fieldset className={s.picker}>
			<legend>Assignee</legend>
			<div className={s.controls}>
				<label>
					Search by name
					<input
						type="search"
						value={query}
						onChange={(e) => search(e.target.value)}
						onKeyDown={(e) => {
							if (e.key === "Enter") e.preventDefault();
						}}
					/>
				</label>
				<label>
					Type
					<select value={kind} onChange={(e) => filter(e.target.value)}>
						<option value="">All</option>
						<option value="person">People</option>
						<option value="agent">Session agents</option>
					</select>
				</label>
			</div>
			<label>
				Assign to
				<select value={legacy ? "legacy" : selected} onChange={(e) => onChange(e.target.value)}>
					<option value="">Unassigned</option>
					{legacy && (
						<option disabled value="legacy">
							{legacy} · Legacy label
						</option>
					)}
					{value && !matches.some((c) => c.key === value) && (
						<option disabled value={selected}>
							{current?.label ?? (state === "loading" ? "Loading…" : "Unavailable")}
						</option>
					)}
					{matches.map((c) => (
						<option key={c.key} value={c.key}>
							{c.label}
						</option>
					))}
				</select>
			</label>
			<small aria-live="polite">
				{state === "loading"
					? "Loading workspace members…"
					: state !== "ready"
						? "Could not load workspace members. Close and reopen the card to retry."
						: !matches.length
							? "No matching people or session agents."
							: "Assignment does not claim the card or start an agent."}
			</small>
		</fieldset>
	);
}
