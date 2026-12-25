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
import { useState } from "react";
import { AssigneePicker } from "./assignee-picker.tsx";
import { candidates, chatCandidates } from "./assignees.ts";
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
import { Chat, Overview } from "./work-items.tsx";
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
const themeKey = "local.kanban.appearance";
function preferredTheme() {
	try {
		const value = window.localStorage.getItem(themeKey);
		if (value === "dark" || value === "light") return value;
	} catch {
		/* Storage may be disabled. */
	}
	return "system";
}
function CardContent({ card: c, classic }: { card: Task; classic: boolean }) {
	const list = steps(c.notes),
		done = list.filter((t) => t.done).length;
	const preview = c.checkpoint || (list.length ? list.find((t) => !t.done)?.label : c.notes);
	const marker = c.flag || (!classic && c.status === "blocked" ? "Blocked" : badge(c));
	return (
		<>
			<span className={s.cardTop}>
				<small>
					#{c.id}
					{c.stage ? ` · ${phase(c.stage)}` : ""}
				</small>
				{marker && (
					<small className={s.badge} data-kind={marker} data-ready={c.status === "ready"}>
						{marker}
					</small>
				)}
			</span>
			<b>{c.title}</b>
			{preview && <span className={s.preview}>{preview.slice(0, 160)}</span>}
			{list.length > 0 && (
				<span className={s.meter}>
					<progress aria-label="Steps completed" value={done} max={list.length} />
					<small>
						{done}/{list.length} steps
					</small>
				</span>
			)}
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
	const pct = cards.length ? Math.round((done * 100) / cards.length) : 0;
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
	const write = held.can.write;
	const direct = held.can.orchestrate;
	const a = useAction(held);
	const choose = (value: string) => {
		select(value);
		search("");
		grab(undefined);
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
					<strong>
						<svg width="29" height="29" viewBox="0 0 30 30" aria-hidden="true">
							<rect width="30" height="30" rx="9" fill="currentColor" />
							<path
								d="M8 9v12m7-12v7m7-7v10"
								fill="none"
								stroke="var(--on)"
								strokeWidth="3"
								strokeLinecap="round"
							/>
						</svg>
						Project Hub
					</strong>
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
					<div className={s.controls}>
						<label>
							Work item{" "}
							<select aria-label="Work item" value={key} onChange={(e) => choose(e.target.value)}>
								{Array.from(groups, ([id, rows]) => (
									<option key={id} value={id}>
										{id ? `${id} · ${rows[0].itemTitle}` : "Main roadmap"}
									</option>
								))}
							</select>
						</label>
					</div>
				)}
				{!draft && !panel && view !== "Overview" && (
					<div className={s.meter}>
						<small>
							{done} / {cards.length} completed
						</small>
						<progress aria-label="Plan progress" value={done} max={cards.length || 1} />
						<b>{pct}%</b>
					</div>
				)}
				<header className={s.nav}>
					{!draft && (
						<div className={s.tools}>
							{["Overview", "Board", "Plan"].map((t) => (
								<button type="button" key={t} aria-pressed={view === t} onClick={() => show(t)}>
									{t}
								</button>
							))}
							<details>
								<summary>{["Overview", "Board", "Plan"].includes(view) ? "More ▾" : `${view} ▾`}</summary>
								<div className={s.menu}>
									{["Activity", "Context", "Skills", "Project setup", "Classic", "Dispatcher"].map((t) => (
										<button
											type="button"
											key={t}
											title={t === "Dispatcher" ? `${held.data.history.length} evaluations` : undefined}
											onClick={(e) => {
												e.currentTarget.closest("details")?.removeAttribute("open");
												show(t);
											}}
										>
											{t}
										</button>
									))}
								</div>
							</details>
						</div>
					)}

					{!draft && (classic || view === "Board") && (
						<input
							type="search"
							placeholder="Search cards or assignees…"
							value={q}
							onChange={(e) => search(e.target.value)}
						/>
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
					<Setup key={thing} workspace={workspace} thing={thing} write={!!write} />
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
						<div className={classic ? s.grid : `${s.grid} ${s.lite}`}>
							{(classic ? columns : lanesLite).map(({ key: l, title, color }) => {
								const items = visible.filter((c) => (classic ? column(c) : lane(c)) === l);
								return (
									<section
										aria-label={title}
										key={l}
										data-lane={l}
										style={classic ? { borderTopColor: color } : undefined}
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
											const chat = chats.find((p) => p.key === c.assignee);
											return (
												<div
													className={s.card}
													data-current={!classic && c.id === nextUp(cards)?.id}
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
														{!classic && c.id === nextUp(cards)?.id && (
															<small className={s.eyebrow}>
																{l === "doing" ? "Current focus" : "Up next"}
															</small>
														)}
														<CardContent card={c} classic={classic} />
													</button>
													<small className={s.owner}>
														{chat ? (
															<Chat session={chat.key.slice(6) as SessionId} name={chat.name} />
														) : c.assignee || c.owner ? (
															`@ ${display(c)}`
														) : (
															"Unassigned"
														)}
													</small>
												</div>
											);
										})}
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
