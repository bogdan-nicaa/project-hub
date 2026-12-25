import { defineFacet, type SessionId, Translations } from "@earendil-works/pi-roam/v1";
import {
	DraftIcon,
	ErrorLine,
	type ThingViewProps,
	thingPage,
	useAction,
	usePeople,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { AssigneePicker } from "./assignee-picker.tsx";
import { candidates, chatCandidates } from "./assignees.ts";
import { BackupView } from "./backup-view.tsx";
import s from "./board.module.css";
import { badge, column, columns } from "./columns.ts";
import { Board, BoardView, type Edit, lanes, type Task } from "./contract.ts";
import { lane, lanesLite, steps } from "./hub.ts";
import { Details, Extra } from "./hub-views.tsx";
import { instructionsCard, instructionsTool } from "./instructions-card.tsx";
import { groupsOf, nextUp } from "./items.ts";
import { languages, metadata } from "./language.ts";
import { messages } from "./messages.ts";
import { Panel } from "./panel.tsx";
import { phase, labels as stageLabels, stages } from "./pipeline.ts";
import { Initialize } from "./project-setup.tsx";
import { setupCard, setupTool } from "./setup-card.tsx";
import { Setup } from "./setup-view.tsx";
import { stageAccess } from "./stage-access.ts";
import { Chat, Overview, Who } from "./work-items.tsx";
export default defineFacet((_host, self) => {
	toolCard(self, setupTool, setupCard);
	toolCard(self, instructionsTool, instructionsCard);
	thingPage(self, Board, {
		title: messages.message("kindTitle"),
		icon: DraftIcon,
		make: { component: Initialize },
		views: [
			{
				id: BoardView,
				title: messages.message("view"),
				area: "main",
				component: Screen,
				read: ["cards", "history", "language"],
			},
		],
	});
	self.contribute(Translations, messages.translations);
});
const labels = ["To Do", "Ready to claim", "In Progress", "Blocked", "Code Review", "QA", "Done"];
function ownerLabel(c: Task) {
	if (!c.stage) return c.owner;
	if (c.owner.endsWith(" · sesiune")) return `${phase(c.stage)} · session`;
	if (c.owner.endsWith(" · livrare neconfirmată")) return `${phase(c.stage)} · delivery unconfirmed`;
	return c.owner;
}
const themeKey = "bogdannicaa.projecthub.appearance";
function preferredTheme() {
	try {
		const value = window.localStorage.getItem(themeKey);
		if (value === "dark" || value === "light") return value;
	} catch {
		/* Storage may be disabled. */
	}
	return "system";
}
const extras = ["Activity", "Context", "Skills", "Project setup", "Classic", "Dispatcher"];
function More({ view, evaluations, show }: { view: string; evaluations: number; show: (view: string) => void }) {
	const menu = useRef<HTMLDetailsElement>(null);
	useEffect(() => {
		const close = (e: Event) => {
			const el = menu.current;
			if (!el?.open) return;
			if (e instanceof KeyboardEvent) {
				if (e.key !== "Escape") return;
				el.querySelector("summary")?.focus();
			} else if (el.contains(e.target as Node)) return;
			el.open = false;
		};
		document.addEventListener("pointerdown", close);
		document.addEventListener("keydown", close);
		return () => {
			document.removeEventListener("pointerdown", close);
			document.removeEventListener("keydown", close);
		};
	}, []);
	const active = extras.includes(view);
	return (
		<details className={s.more} ref={menu}>
			<summary aria-label={active ? `More · ${view}` : "More"} data-active={active}>
				{active && <span>{view}</span>}
				<svg width="16" height="4" fill="currentColor" aria-hidden="true">
					<circle cx="2" cy="2" r="1.7" />
					<circle cx="8" cy="2" r="1.7" />
					<circle cx="14" cy="2" r="1.7" />
				</svg>
			</summary>
			<div className={s.menu}>
				{extras.map((t) => (
					<button
						type="button"
						key={t}
						title={t === "Dispatcher" ? `${evaluations} evaluations` : undefined}
						onClick={() => {
							if (menu.current) menu.current.open = false;
							show(t);
						}}
					>
						{t}
					</button>
				))}
			</div>
		</details>
	);
}
// Planned and done lines are whole; only started or blocked work shows a fraction.
function progressOf(c: Task) {
	const list = steps(c.notes);
	const done = list.filter((t) => t.done).length;
	const state = lane(c);
	const blocked = state !== "done" && (c.flag === "Blocked" || c.status === "blocked");
	const part = list.length ? done / list.length : 0;
	return { list, done, state, blocked, line: state === "doing" || blocked ? part : 1 };
}
function CardContent({ card: c, classic, focus }: { card: Task; classic: boolean; focus: boolean }) {
	const { list, done, state } = progressOf(c);
	const preview = c.checkpoint || (list.length ? list.find((t) => !t.done)?.label : c.notes);
	const marker = c.flag || (!classic && c.status === "blocked" ? "Blocked" : badge(c));
	return (
		<>
			<span className={s.cardTop}>
				<small>
					{focus && <span className={s.eyebrow}>{state === "doing" ? "Current focus" : "Up next"} · </span>}#{c.id}
					{c.stage ? ` · ${phase(c.stage)}` : ""}
					{marker && (
						<>
							{" · "}
							<span className={s.badge} data-kind={marker}>
								{marker}
							</span>
						</>
					)}
				</small>
				{list.length > 0 && (
					<small>
						{state === "done" && done === list.length ? "✓ " : state === "doing" || done > 0 ? `${done}/` : ""}
						{list.length} {list.length === 1 ? "step" : "steps"}
					</small>
				)}
			</span>
			<b>{c.title}</b>
			{preview && <span className={s.preview}>{preview.slice(0, 160)}</span>}
		</>
	);
}
function Screen({ held, workspace, thing }: ThingViewProps<typeof Board, ["cards", "history", "language"]>) {
	const { cards: all, language } = held.data;
	const groups = groupsOf(all);
	const [selected, select] = useState<string>();
	const current = selected ?? all.find((c) => c.linkedSession === `agent:${workspace}`)?.workItem ?? "";
	const [view, show] = useState("Board");
	const key = groups.has(current) ? current : "";
	const cards = view === "Classic" ? all : (groups.get(key) ?? []);
	const [theme, setTheme] = useState(preferredTheme);
	const done = cards.filter((c) => c.status === "done").length;
	const roster = usePeople(workspace, { thing });
	const people = candidates(roster.kind === "ready" ? roster.rows : []);
	// Names of project sessions the reader can already see, also without a role on this board.
	const place = useWorkspace(workspace, ["info", "children"]);
	const chats =
		place.kind === "ready"
			? chatCandidates(people, place.held.data.info.kind === "pi.coding.project", place.held.data.children.rows)
			: [];
	const named = [...people, ...chats];
	const display = (c: Task) =>
		c.assignee
			? (named.find((p) => p.key === c.assignee)?.label ??
				(roster.kind === "loading" || place.kind === "loading" ? "Loading…" : "Unavailable"))
			: ownerLabel(c);
	const owner = (c: Task) => {
		const found = named.find((p) => p.key === c.assignee);
		const label = display(c);
		if (!found) return label ? <span className={s.who}>{label}</span> : <span className={s.who}>Unassigned</span>;
		// The short name is enough unless two people or sessions share it.
		const name = named.some((p) => p.name === found.name && p.key !== found.key) ? found.label : found.name;
		return chats.some((p) => p.key === found.key) ? (
			<Chat session={found.key.slice(6) as SessionId} name={name} />
		) : (
			<Who name={name} title={found.label} session={found.kind === "agent"} />
		);
	};
	const focus = nextUp(cards);
	const [lanePick, pickLane] = useState<string>();
	const activeLane = lanePick ?? (focus ? lane(focus) : "todo");
	const write = held.can.write;
	const direct = held.can.orchestrate;
	const a = useAction(held);
	const choose = (value: string) => {
		select(value);
		search("");
		grab(undefined);
		pickLane(undefined);
	};
	const classic = view === "Classic";
	const panel = view === "Dispatcher";
	const [q, search] = useState("");
	const [draft, set] = useState<Task & { picked?: boolean; validation?: string }>();
	const saved = cards.find((c) => c.id === draft?.id);
	const clean =
		draft &&
		saved &&
		draft.rev === saved.rev &&
		draft.notes === saved.notes &&
		draft.title === saved.title &&
		draft.owner === saved.owner &&
		draft.assignee === saved.assignee &&
		draft.status === saved.status;
	const [drag, grab] = useState<Task>();
	const visible = cards.filter((c) =>
		[c.title, display(c), c.notes, `#${c.id}`].join(" ").toLowerCase().includes(q.trim().toLowerCase()),
	);
	async function save(e: Edit) {
		if (draft?.stage && e.op === "edit") return;
		if (write && (await a.run((ctx) => (direct ? direct.direct(e, ctx) : write.change(e, ctx)))).kind === "done")
			set(undefined);
	}
	function add(status: string) {
		set({
			...(!classic ? { creator: "new", workItem: key } : {}),
			title: "",
			owner: "",
			notes: "",
			status,
			id: 0,
			rev: 0,
			claimedBy: "",
			updatedBy: "",
		});
	}
	return (
		<div className={s.root} data-theme={theme}>
			<div className={s.wrap}>
				<header className={s.heading}>
					<strong>Project Hub</strong>
					{!draft && !panel && view !== "Overview" && cards.length > 0 && (
						<small className={s.count}>
							{done} of {cards.length} completed
						</small>
					)}
					<label className={s.theme}>
						<svg
							width="15"
							height="15"
							viewBox="0 0 20 20"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.6"
							aria-hidden="true"
						>
							<circle cx="10" cy="10" r="8" />
							<path d="M10 2a8 8 0 0 1 0 16Z" fill="currentColor" />
						</svg>
						<select
							aria-label="Appearance"
							title="Project Hub appearance"
							value={theme}
							onChange={(e) => {
								const value = e.currentTarget.value;
								setTheme(value);
								try {
									window.localStorage.setItem(themeKey, value);
								} catch {
									/* Keep the selection for this view. */
								}
							}}
						>
							<option value="system">System</option>
							<option value="light">Light</option>
							<option value="dark">Dark</option>
						</select>
					</label>
				</header>
				{!draft && !panel && !classic && view !== "Overview" && groups.size > 1 && (
					<label className={s.workItem}>
						Work item{" "}
						<select aria-label="Work item" value={key} onChange={(e) => choose(e.target.value)}>
							{Array.from(groups, ([id, rows]) => (
								<option key={id} value={id}>
									{id ? `${id} · ${rows[0].itemTitle}` : "Main roadmap"}
								</option>
							))}
						</select>
					</label>
				)}
				<header className={s.nav}>
					{!draft && (
						<div className={s.tools}>
							<div className={s.seg}>
								{["Overview", "Board", "Plan"].map((t) => (
									<button type="button" key={t} aria-pressed={view === t} onClick={() => show(t)}>
										{t}
									</button>
								))}
							</div>
							<More view={view} evaluations={held.data.history.length} show={show} />
						</div>
					)}

					{!draft && (classic || view === "Board") && (
						<label className={s.search}>
							<svg
								width="14"
								height="14"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.7"
								strokeLinecap="round"
								aria-hidden="true"
							>
								<circle cx="6" cy="6" r="4.5" />
								<path d="m9.5 9.5 3.5 3.5" />
							</svg>
							<input
								type="search"
								aria-label="Search cards or assignees"
								placeholder="Search cards or assignees…"
								value={q}
								onChange={(e) => search(e.target.value)}
							/>
						</label>
					)}
					{classic && !draft && (
						<label className={s.language}>
							Task language
							<select
								value={language}
								disabled={!direct || a.pending}
								onChange={(e) => {
									const value = e.currentTarget.value;
									if (direct) void a.run((ctx) => direct.setLanguage({ language: value }, ctx));
								}}
							>
								{languages.map((l) => (
									<option key={l}>{l}</option>
								))}
							</select>
						</label>
					)}
				</header>
				{panel ? (
					<Panel held={held} />
				) : draft ? (
					<form
						onSubmit={(e) => {
							e.preventDefault();
							const { id, rev, title, notes, status, assignee } = draft;
							const changed =
								draft.picked && (assignee !== saved?.assignee || draft.owner !== (saved?.owner ?? ""));
							void save({
								...(!id && draft.creator ? { workItem: draft.workItem } : {}),
								op: draft.creator ? (id ? "progress" : "phase") : id ? "edit" : "add",
								...(draft.creator
									? {
											checkpoint: draft.checkpoint,
											validation: draft.validation,
											flag: draft.flag,
											decision: draft.decision,
											refs: draft.refs,
										}
									: {}),
								id,
								rev,
								title,
								notes,
								status,
								...(changed ? { assignee: assignee ?? "" } : {}),
							});
						}}
					>
						{draft.stage && <Timeline task={draft} admin={!!direct && !!clean} save={save} pending={a.pending} />}
						{direct && !draft.creator && draft.id > 0 && (
							<div>
								{clean && draft.status === "ready" && !draft.assignee && !draft.owner && (
									<Pilot
										defaultLanguage={language}
										stage={draft.stage}
										key={`${draft.id}:${draft.rev}:${language}`}
										pending={a.pending}
										start={async (chosen) => {
											const result = await a.run((ctx) =>
												direct.pilot(
													{
														id: draft.id,
														rev: draft.rev,
														language: chosen,
														...(draft.stage ? { stage: draft.stage } : {}),
													},
													ctx,
												),
											);
											if (result.kind === "done") set(undefined);
										}}
									/>
								)}
								{saved && saved.rev !== draft.rev && (
									<p>This card has changed. Close and reopen it to see the latest version.</p>
								)}
								{!draft.stage && clean && (
									<>
										<p>Actions for this revision</p>
										{draft.status === "done" &&
											draft.notes.trim() &&
											(draft.assignee || draft.owner || draft.claimedBy ? (
												<button
													type="button"
													disabled={a.pending}
													onClick={() => void save({ op: "releaseDone", id: draft.id, rev: draft.rev })}
												>
													Clear assignee and release claim before resuming
												</button>
											) : (
												<button
													type="button"
													className={s.primary}
													disabled={a.pending}
													onClick={() => void save({ op: "resume", id: draft.id, rev: draft.rev })}
												>
													Resume from approved specification → Implementation
												</button>
											))}
										<footer>
											{draft.status !== "ready" && (
												<button
													type="button"
													disabled={a.pending}
													onClick={() =>
														void save({
															op: "edit",
															id: draft.id,
															rev: draft.rev,
															status: "ready",
															owner: "",
														})
													}
												>
													Make available to claim · clear assignee
												</button>
											)}
											{draft.status === "review" && (
												<button
													type="button"
													onClick={() =>
														void save({ op: "edit", id: draft.id, rev: draft.rev, status: "qa" })
													}
												>
													Send to QA
												</button>
											)}
											{["review", "qa"].includes(draft.status) && (
												<>
													<button
														type="button"
														onClick={() =>
															void save({ op: "edit", id: draft.id, rev: draft.rev, status: "doing" })
														}
													>
														Request changes
													</button>
													<button
														type="button"
														className={s.primary}
														onClick={() =>
															void save({ op: "edit", id: draft.id, rev: draft.rev, status: "done" })
														}
													>
														Approve
													</button>
												</>
											)}
										</footer>
									</>
								)}
							</div>
						)}
						{!draft.stage && !draft.assignee && !draft.owner && !direct && write && draft.status === "ready" && (
							<button type="button" onClick={() => void save({ op: "claim", id: draft.id, rev: draft.rev })}>
								Claim
							</button>
						)}
						<strong>{draft.id ? `Card #${draft.id}` : "New card"}</strong>
						<label>
							Title
							<input
								required
								maxLength={180}
								value={draft.title}
								disabled={!!draft.stage || !write || (!direct && !!draft.id && !draft.creator)}
								onChange={(e) => set({ ...draft, title: e.target.value })}
							/>
						</label>
						<label>
							Description and progress
							<textarea
								rows={5}
								maxLength={draft.creator ? 30000 : 5000}
								value={draft.notes}
								disabled={!!draft.stage || !write}
								onChange={(e) => set({ ...draft, notes: e.target.value })}
							/>
						</label>
						{draft.creator && <Details card={draft} set={set} disabled={!write} />}
						{direct && !draft.stage && !draft.claimedBy ? (
							<AssigneePicker
								items={people}
								state={roster.kind}
								value={draft.assignee ?? ""}
								legacy={draft.owner}
								onChange={(key) => set({ ...draft, picked: true, assignee: key || undefined, owner: "" })}
							/>
						) : (
							<p>Assignee: {display(draft) || "Unassigned"}</p>
						)}
						{draft.creator ? (
							<label>
								Status
								<select
									value={draft.status}
									disabled={!write}
									onChange={(e) => set({ ...draft, status: e.target.value })}
								>
									{lanesLite.map((l) => (
										<option key={l.key} value={l.key}>
											{l.title}
										</option>
									))}
								</select>
							</label>
						) : (
							<label>
								Status
								<select
									disabled={!!draft.stage || !write || !draft.id}
									value={draft.status}
									onChange={(e) => set({ ...draft, status: e.target.value })}
								>
									{lanes.map((l, i) => (
										<option
											disabled={
												l === "done" ||
												(l === "qa" && saved?.status !== "review" && saved?.status !== "qa") ||
												(!direct && !["doing", "blocked", "review"].includes(l))
											}
											key={l}
											value={l}
										>
											{draft.assignee && l === "ready"
												? "Ready · assigned"
												: draft.stage && l === "review"
													? "Awaiting approval"
													: draft.stage && l === "ready"
														? "Ready to start"
														: labels[i]}
										</option>
									))}
								</select>
							</label>
						)}
						{saved && (
							<button type="button" onClick={() => set(saved)}>
								Reload card
							</button>
						)}
						{draft.updatedBy && <small>Last updated by: {draft.updatedBy}</small>}
						<ErrorLine text={a.error} />
						<footer>
							<button type="button" onClick={() => set(undefined)}>
								Close
							</button>
							{write && !draft.stage && (
								<button type="submit" disabled={a.pending || !draft.title.trim()} className={s.primary}>
									Save
								</button>
							)}
						</footer>
					</form>
				) : view === "Overview" ? (
					<>
						<ErrorLine text={a.error} />
						<Overview
							workspace={workspace}
							groups={groups}
							people={people}
							pending={a.pending}
							select={(value) => {
								choose(value);
								show("Board");
							}}
							create={
								write ? async (e) => (await a.run((ctx) => write.change(e, ctx))).kind === "done" : undefined
							}
							link={
								direct ? async (e) => (await a.run((ctx) => direct.direct(e, ctx))).kind === "done" : undefined
							}
						/>
					</>
				) : view === "Project setup" ? (
					<Setup key={thing} workspace={workspace} thing={thing} write={!!write}>
						<BackupView held={held} />
					</Setup>
				) : !classic && view !== "Board" ? (
					<>
						<ErrorLine text={a.error} />
						<Extra
							view={view}
							key={`${view}:${key}`}
							cards={cards}
							open={set}
							pending={a.pending}
							add={
								write
									? async (phases) =>
											(
												await a.run((ctx) =>
													write.change({ op: "plan", rev: all.length, workItem: key, phases }, ctx),
												)
											).kind === "done"
									: undefined
							}
						/>
					</>
				) : (
					<>
						<ErrorLine text={a.error} />
						{!classic && (
							<div className={`${s.seg} ${s.lanes}`}>
								{lanesLite.map(({ key: l, title }) => (
									<button
										type="button"
										key={l}
										aria-pressed={l === activeLane}
										aria-label={`Show ${title}${focus && lane(focus) === l ? " · contains the focus card" : ""}`}
										onClick={() => pickLane(l)}
									>
										{title} {visible.filter((c) => lane(c) === l).length}
										{focus && lane(focus) === l && <span className={s.dot} />}
									</button>
								))}
							</div>
						)}
						<div className={classic ? s.grid : `${s.grid} ${s.lite}`}>
							{(classic ? columns : lanesLite).map(({ key: l, title, color }) => {
								const items = visible.filter((c) => (classic ? column(c) : lane(c)) === l);
								return (
									<section
										aria-label={title}
										key={l}
										data-lane={l}
										data-on={classic || l === activeLane}
										style={classic ? ({ "--hub-s": color } as CSSProperties) : undefined}
										onDragOver={(e) => {
											if (drag) e.preventDefault();
										}}
										onDrop={(e) => {
											e.preventDefault();
											if (
												drag &&
												(!drag.creator || lanesLite.some((x) => x.key === l)) &&
												(classic ? column(drag) : lane(drag)) !== l
											)
												void save({
													op: drag.creator ? "progress" : "edit",
													id: drag.id,
													rev: drag.rev,
													status: l,
												});
											grab(undefined);
										}}
									>
										<h3>
											{title} <small>{items.length}</small>
										</h3>
										{items.map((c) => {
											const { blocked, line } = progressOf(c);
											const current = !classic && c.id === focus?.id;
											return (
												<div
													className={s.card}
													data-current={current}
													data-blocked={blocked}
													style={{ "--hub-p": line } as CSSProperties}
													key={c.id}
												>
													<button
														type="button"
														className={s.cardBody}
														onClick={() => set(c)}
														draggable={!!write && !c.stage && (classic || !!c.creator)}
														onDragStart={(e) => {
															if (c.stage || (!classic && !c.creator)) return;
															grab(c);
															e.dataTransfer.setData("text/plain", `#${c.id}`);
														}}
														onDragEnd={() => grab(undefined)}
													>
														<CardContent card={c} classic={classic} focus={current} />
													</button>
													<span className={s.rule} aria-hidden="true" />
													{owner(c)}
												</div>
											);
										})}
										{!items.length && !(write && l === "todo" && !q.trim()) && (
											<p className={s.empty}>No cards</p>
										)}
										{write && l === "todo" && (
											<button className={s.add} type="button" onClick={() => add(l)}>
												＋ Add
											</button>
										)}
									</section>
								);
							})}
						</div>
					</>
				)}
			</div>
		</div>
	);
}
function Pilot({
	defaultLanguage,
	start,
	pending,
	stage = "analysis",
}: {
	defaultLanguage: string;
	start: (chosen: string) => void;
	pending: boolean;
	stage?: string;
}) {
	const [chosen, choose] = useState(defaultLanguage);
	const [confirmed, confirm] = useState(false);
	const scope = stageAccess(stage);
	return (
		<div className={s.pilot}>
			<strong>Pilot · {phase(stage)}</strong>
			<p>{scope} The main agent uses the session model. If busy, it queues the request.</p>
			<label>
				Report language · this stage only
				<select
					value={chosen}
					onChange={(e) => {
						choose(e.target.value);
						confirm(false);
					}}
				>
					{languages.map((l) => (
						<option key={l}>{l}</option>
					))}
				</select>
			</label>
			<label>
				<input type="checkbox" checked={confirmed} onChange={(e) => confirm(e.target.checked)} />I checked the model
				and subscription quota. I authorize this stage only.
			</label>
			<button type="button" className={s.primary} disabled={!confirmed || pending} onClick={() => start(chosen)}>
				{stage === "analysis" ? "Start analysis" : `Start: ${phase(stage)}`}
			</button>
		</div>
	);
}
function Timeline({
	task,
	admin,
	save,
	pending,
}: {
	task: Task;
	admin: boolean;
	save: (edit: Edit) => Promise<void>;
	pending: boolean;
}) {
	const [feedback, setFeedback] = useState("");
	const i = stages.indexOf(task.stage ?? "");
	const { id, rev, status } = task;
	return (
		<div className={s.pilot}>
			<strong>{status === "done" ? "Done" : `${i + 1}/4 · ${phase(task.stage)}`}</strong>
			<p>{stageLabels.join(" → ")} → Final approval</p>
			{task.trail?.map((e, n) => (
				<details key={e.rev} open={n === (task.trail?.length ?? 0) - 1 && !!e.text}>
					<summary>
						v{e.rev} · {phase(e.stage)} · {metadata(e.action)}
					</summary>
					<small>
						{new Date(e.at).toLocaleString("en")} · {e.by}
					</small>
					<p style={{ whiteSpace: "pre-wrap" }}>{e.text}</p>
				</details>
			))}
			{admin && ["doing", "review", "blocked"].includes(status) && (
				<>
					<p>
						Requesting changes invalidates the current report but does not stop a running agent. During Code
						Review or QA, it sends the card back to implementation.
					</p>
					<textarea
						placeholder="What needs to change?"
						aria-label="Feedback"
						maxLength={5000}
						value={feedback}
						onChange={(e) => setFeedback(e.target.value)}
					/>
					<footer>
						<button
							type="button"
							disabled={pending || !feedback.trim()}
							onClick={() => void save({ op: "revise", id, rev, notes: feedback })}
						>
							Request changes
						</button>
						{status === "review" && (
							<button
								type="button"
								className={s.primary}
								disabled={pending || !!feedback.trim()}
								onClick={() => void save({ op: "approve", id, rev })}
							>
								{
									[
										"Approve specification → Implementation",
										"Approve implementation → Code Review",
										"Approve review → QA",
										"Final approval",
									][i]
								}
							</button>
						)}
					</footer>
				</>
			)}
		</div>
	);
}
