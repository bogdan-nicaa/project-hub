import { useState } from "react";
import s from "./board.module.css";
import type { Task } from "./contract.ts";
import { brief, flags, lane, noteBlocks, outline, references, skillInfo, skills, steps, summary, tick } from "./hub.ts";
import { nextUp } from "./items.ts";

function Notes({ text }: { text: string }) {
	return (
		<div className={s.notes}>
			{noteBlocks(text).map((b) => {
				if (b.kind === "steps")
					return (
						<ul key={b.line} className={s.steps}>
							{b.items.map((t) => (
								<li key={t.line} data-done={t.done}>
									<svg viewBox="0 0 18 18" role="img" aria-label={t.done ? "Done" : "Open"}>
										<circle cx="9" cy="9" r="8" />
										{t.done && <path d="m5.5 9.3 2.4 2.4 4.7-5.2" />}
									</svg>
									<span>{t.label}</span>
								</li>
							))}
						</ul>
					);
				if (b.kind === "list")
					return (
						<ul key={b.line}>
							{b.lines.map((x, i) => (
								<li key={`${b.line + i}`}>{x}</li>
							))}
						</ul>
					);
				if (b.kind === "code") return <pre key={b.line}>{b.lines.join("\n")}</pre>;
				if (b.kind === "heading") return <h4 key={b.line}>{b.lines[0]}</h4>;
				return <div key={b.line}>{b.lines.join("\n")}</div>;
			})}
		</div>
	);
}
function References({ text }: { text: string }) {
	return (
		<div className={s.refs}>
			<small>References</small>
			<ul>
				{references(text).map((x) => (
					<li key={x}>{x}</li>
				))}
			</ul>
		</div>
	);
}
export function Details({
	card,
	set,
	disabled,
}: {
	card: Task & { validation?: string };
	set: (c: Task & { validation?: string }) => void;
	disabled: boolean;
}) {
	const list = steps(card.notes);
	return (
		<>
			<small>
				Use Markdown checkboxes: - [ ] Step. For linked plans, keep details in the original file and enter its
				reference below.
			</small>
			{list.length > 0 && (
				<fieldset className={s.picker}>
					<legend>{summary(card)}</legend>
					{list.map((t) => (
						<label key={t.line} className={s.check}>
							<input
								type="checkbox"
								disabled={disabled}
								checked={t.done}
								onChange={() => set({ ...card, notes: tick(card.notes, t.line) })}
							/>
							{t.label}
						</label>
					))}
				</fieldset>
			)}
			<label>
				Checkpoint · next action or outcome
				<input
					disabled={disabled}
					maxLength={320}
					value={card.checkpoint ?? ""}
					onChange={(e) => set({ ...card, checkpoint: e.target.value })}
				/>
			</label>
			<label>
				Indicator
				<select
					disabled={disabled}
					value={card.flag ?? ""}
					onChange={(e) => set({ ...card, flag: e.target.value })}
				>
					{flags.map((f) => (
						<option key={f} value={f}>
							{f || "None"}
						</option>
					))}
				</select>
			</label>
			<details open={!!(card.refs || card.decision)}>
				<summary>Related context</summary>
				<label>
					New validation result (optional)
					<input
						disabled={disabled}
						maxLength={160}
						placeholder="e.g. 12/12 UI tests passed"
						value={card.validation ?? ""}
						onChange={(e) => set({ ...card, validation: e.target.value })}
					/>
				</label>
				<small>Recorded in Activity with this revision. Leave blank to keep the last report.</small>
				<label>
					References · one per line
					<textarea
						disabled={disabled}
						placeholder={"architecture.md#authentication\ndocs/plan.md#phase-1"}
						maxLength={600}
						value={card.refs ?? ""}
						onChange={(e) => set({ ...card, refs: e.target.value })}
					/>
				</label>
				<label>
					Decision
					<input
						disabled={disabled}
						maxLength={320}
						value={card.decision ?? ""}
						onChange={(e) => set({ ...card, decision: e.target.value })}
					/>
				</label>
			</details>
		</>
	);
}
function readLocal(file: File) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsText(file);
	});
}
function Reader({ onArchitecture }: { onArchitecture?: (name: string) => void }) {
	const [doc, set] = useState<{ name: string; text: string }>();
	const [error, fail] = useState("");
	const [part, select] = useState(-1);
	const heads = outline(doc?.text ?? "");
	return (
		<section className={s.pilot}>
			<label>
				Explore local Markdown
				<input
					type="file"
					accept=".md,.markdown"
					onChange={async (e) => {
						const input = e.currentTarget,
							file = input.files?.[0];
						set(undefined);
						onArchitecture?.("");
						select(-1);
						fail("");
						if (!file) return;
						if (file.size > 1000000 || !file.name.match(/\.md$|\.markdown$/i)) {
							fail("Choose a Markdown document under 1 MB.");
							return;
						}
						try {
							const text = await readLocal(file);
							if (input.files?.[0] === file) {
								set({ name: file.name, text });
								if (/^architecture[.]md$/i.test(file.name)) onArchitecture?.(file.name);
							}
						} catch {
							fail("Could not read the file.");
						}
					}}
				/>
			</label>
			<small>
				Choose architecture.md, a linked plan or a skill. Local preview only. Nothing is uploaded or added to chat.
			</small>
			{error && <p role="alert">{error}</p>}
			{doc && (
				<>
					<label>
						Section
						<select value={part} onChange={(e) => select(Number(e.target.value))}>
							<option value={-1}>Select a section</option>
							{heads.map((h, i) => (
								<option key={h.i} value={i}>
									{"· ".repeat(h.level - 1)}
									{h.name}
								</option>
							))}
							<option value={-2}>Full document</option>
						</select>
					</label>
					{part !== -1 && (
						<>
							<small>
								{doc.name}
								{heads[part] ? `#${heads[part].name}` : ""}
							</small>
							<pre>{heads[part]?.read() ?? doc.text}</pre>
						</>
					)}
				</>
			)}
		</section>
	);
}
export function Extra({
	view,
	cards,
	open,
	add,
	pending,
}: {
	add?: (items: { title: string; refs: string }[]) => Promise<boolean>;
	pending: boolean;
	view: string;
	cards: Task[];
	open: (c: Task) => void;
}) {
	const [copied, status] = useState("");
	const [architecture, link] = useState("");
	const [skill, choose] = useState(-1);
	const [extension, select] = useState("");
	if (view === "Plan") {
		const now = nextUp(cards);
		return (
			<section className={s.panel}>
				<h3>Implementation plan</h3>
				{add && <LinkPlan add={add} pending={pending} />}
				{!cards.length && <p>Add a phase in Planned to begin.</p>}
				<ol className={s.plan}>
					{cards.map((c, i) => {
						const state = lane(c);
						const list = steps(c.notes);
						return (
							<li
								key={c.id}
								data-state={state}
								data-current={c === now}
								data-blocked={state !== "done" && (c.flag === "Blocked" || c.status === "blocked")}
							>
								<span className={s.marker} aria-hidden="true">
									{state === "done" ? "✓" : i + 1}
								</span>
								<div>
									{c === now && (
										<small className={s.eyebrow}>{state === "doing" ? "Current focus" : "Up next"}</small>
									)}
									<button type="button" className={s.phaseTitle} onClick={() => open(c)}>
										{c.title}
									</button>
									<small>
										{{ todo: "Planned", doing: "In progress", done: "Done" }[state]}
										{c.flag && ` · ${c.flag}`}
										{list.length > 0 && ` · ${list.filter((t) => t.done).length}/${list.length} steps`}
									</small>
									{c.checkpoint && <p>{c.checkpoint}</p>}
									{(c.notes || c.refs) && (
										<details>
											<summary>Details</summary>
											{c.notes && <Notes text={c.notes} />}
											{c.refs && <References text={c.refs} />}
										</details>
									)}
								</div>
							</li>
						);
					})}
				</ol>
			</section>
		);
	}
	if (view === "Activity") {
		const rows = cards
			.flatMap((c) => [...(c.trail ?? []), ...(c.activity ?? [])].map((e) => ({ c, e })))
			.sort((a, b) => b.e.at - a.e.at);
		return (
			<section className={s.panel}>
				<h3>Activity</h3>
				{!rows.length && <p>No events recorded yet.</p>}
				{rows.map(({ e, c }) => (
					<div key={`${c.id}-${e.rev}-${e.action}`} className={s.line}>
						<div>
							<button type="button" onClick={() => open(c)}>
								#{c.id} {c.title}
							</button>
							<p>
								{e.action} · {e.stage}
							</p>
							<small>
								{new Date(e.at).toLocaleString()} · r{e.rev} · {e.by}
							</small>
							{e.text && (
								<details>
									<summary>Details</summary>
									<Notes text={e.text} />
								</details>
							)}
						</div>
					</div>
				))}
			</section>
		);
	}
	if (view === "Skills") {
		const item = skills[skill];
		return (
			<section className={s.panel}>
				<h3>Skill index</h3>
				<p>Project Hub starter library · reference paths, not automatic prompts.</p>
				{skills.map(([name, desc], i) => (
					<div className={s.line} key={name}>
						<button
							type="button"
							aria-pressed={i === skill}
							onClick={() => {
								choose(i);
								select("");
							}}
						>
							{name}
						</button>
						<span>{desc}</span>
					</div>
				))}
				{item && (
					<aside>
						<b>{item[0]} / SKILL.md</b>
						<p>{item[1]}</p>
						{item.slice(2).map((x) => (
							<button
								type="button"
								key={x}
								aria-pressed={extension === x}
								onClick={() => select(extension === x ? "" : x)}
							>
								{x}.md
							</button>
						))}
						<pre>{skillInfo(item[0], extension)}</pre>
					</aside>
				)}
				<Reader />
			</section>
		);
	}
	const text = brief(cards, architecture);
	return (
		<section className={s.panel}>
			<h3>Project context</h3>
			<small>Generated from the board · {text.length} characters · review before sharing</small>
			<pre className={s.pilot}>{text}</pre>
			<button
				type="button"
				onClick={async () => {
					try {
						await navigator.clipboard.writeText(text);
						status(text);
					} catch {
						status("failed");
					}
				}}
			>
				{copied === text ? "Copied" : copied === "failed" ? "Select the text above to copy" : "Copy handoff"}
			</button>
			<h3>Related context</h3>
			{cards
				.filter((c) => c.refs || c.decision)
				.map((c) => (
					<details key={c.id}>
						<summary>
							#{c.id} {c.title}
						</summary>
						{c.decision && <Notes text={c.decision} />}
						{c.refs && <References text={c.refs} />}
					</details>
				))}
			<Reader onArchitecture={link} />
			<small>
				Choosing architecture.md adds its filename only to this preview and copy. No file is linked permanently.
			</small>
		</section>
	);
}
function LinkPlan({
	add,
	pending,
}: {
	add: (items: { title: string; refs: string }[]) => Promise<boolean>;
	pending: boolean;
}) {
	const [source, setSource] = useState("");
	const [heads, setHeads] = useState<{ name: string; level: number; i: number }[]>([]);
	const [level, choose] = useState(2);
	const [error, fail] = useState("");
	const [skip, omit] = useState<number[]>([]);
	const selected = heads.filter((h) => h.level === level);
	const items = selected.flatMap((h, i) =>
		skip.includes(i) ? [] : [{ title: h.name, refs: `${source.trim()}#${h.name}` }],
	);
	return (
		<details className={s.pilot}>
			<summary>Link Markdown phases</summary>
			<p>
				Choose a local plan and the heading level for phases. Only checked titles and references are shared. Source
				changes are not synced.
			</p>
			<input
				aria-label="Local plan"
				type="file"
				accept=".md,.markdown"
				onChange={async (e) => {
					const el = e.currentTarget,
						file = el.files?.[0];
					fail("");
					setHeads([]);
					omit([]);
					if (!file) return;
					if (file.size > 1000000 || !file.name.match(/\.(md|markdown)$/i)) {
						fail("Choose a Markdown document under 1 MB.");
						return;
					}
					try {
						const result = outline(await readLocal(file)).map(({ name, level, i }) => ({ name, level, i }));
						if (el.files?.[0] !== file) return;
						if (!result.length) {
							fail("No Markdown headings found.");
							return;
						}
						choose(result.some((h) => h.level === 2) ? 2 : result[0].level);
						setSource(file.name);
						setHeads(result);
					} catch {
						fail("Could not read the file.");
					}
				}}
			/>
			{heads.length > 0 && (
				<>
					<label>
						Project-relative reference
						<input value={source} maxLength={360} onChange={(e) => setSource(e.target.value)} />
					</label>
					<label>
						Heading level
						<select
							value={level}
							onChange={(e) => {
								choose(Number(e.target.value));
								omit([]);
							}}
						>
							{[...new Set(heads.map((h) => h.level))].sort().map((n) => (
								<option key={n} value={n}>
									H{n}
								</option>
							))}
						</select>
					</label>
					{selected.map((h, i) => (
						<label className={s.check} key={h.i}>
							<input
								type="checkbox"
								checked={!skip.includes(i)}
								onChange={() => omit(skip.includes(i) ? skip.filter((x) => x !== i) : [...skip, i])}
							/>
							{h.name}
						</label>
					))}
					<small>1–50 phases, up to 180 characters per title.</small>
					<button
						type="button"
						disabled={
							pending ||
							!source.trim() ||
							!items.length ||
							items.length > 50 ||
							items.some((x) => x.title.length > 180 || !x.title.trim())
						}
						onClick={async () => {
							if (await add(items)) {
								setHeads([]);
								fail("");
							}
						}}
					>
						Add {items.length} {items.length === 1 ? "phase" : "phases"}
					</button>
				</>
			)}
			{error && <p role="alert">{error}</p>}
		</details>
	);
}
