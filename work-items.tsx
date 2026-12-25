import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Vcs } from "@earendil-works/pi-roam/v1/vcs";
import { useAction, useHeld, useLinks, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { type Candidate, chatCandidates } from "./assignees.ts";
import s from "./board.module.css";
import type { Edit, Task } from "./contract.ts";
import { lane, steps } from "./hub.ts";
import { branchNote, expectedBranch, latestUpdate, nextUp, suggestItem, ticketKey, validBranch } from "./items.ts";

type Submit = (e: Edit) => Promise<boolean>;
function Branch({ session, expected }: { session: SessionId; expected: string }) {
	const location = useConversationLocation(session, undefined);
	const hold = useHeld(Vcs, { session }, [] as const);
	const vcs = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(vcs);
	const [last, record] = useState<{ where: string; note: string }>();
	const at = location.kind === "ready" ? location.chosen : null;
	if (!vcs || !at)
		return (
			<>
				<button type="button" disabled>
					Check branch
				</button>
				<small>Branch unavailable · check session folder and access</small>
			</>
		);
	const where = JSON.stringify(at);
	return (
		<>
			<button
				type="button"
				disabled={action.pending}
				onClick={async () => {
					record(undefined);
					const r = await action.run((ctx) => vcs.stack({ at }, ctx));
					if (r.kind === "done")
						record({
							where,
							note: branchNote(expected, r.value.kind === "repository" ? r.value.stack.branch : null),
						});
				}}
			>
				{action.pending ? "Checking…" : "Check branch"}
			</button>
			<output>
				{action.error ??
					(last?.where === where ? last.note : expected ? `Expected: ${expected}` : "No expected branch")}
			</output>
		</>
	);
}
const arrow = (
	<svg
		width="11"
		height="11"
		fill="none"
		stroke="currentColor"
		strokeWidth="1.8"
		strokeLinecap="round"
		strokeLinejoin="round"
		aria-hidden="true"
	>
		<path d="M2 9 9 2M3.5 2H9v5.5" />
	</svg>
);
// A name without a link: a person, or a session this reader cannot open.
export function Who({ name, title, session }: { name: string; title?: string; session?: boolean }) {
	return (
		<span className={s.who} title={title ?? name}>
			<span className={s.avatar} data-session={!!session} aria-hidden="true">
				{Array.from(name.trim())[0]?.toUpperCase()}
			</span>
			<span className={s.whoName}>{name}</span>
		</span>
	);
}
export function Chat({ session, expected, name }: { session: SessionId; expected?: string; name?: string }) {
	const place = useWorkspace(session, ["info"]);
	const links = useLinks();
	if (place.kind !== "ready" || !place.held.data.info.present || place.held.data.info.kind !== "pi.sessions.session")
		return name === undefined ? <small>Chat unavailable</small> : <Who name={name} session />;
	const href = links.href({ kind: "workspace", workspace: session });
	if (name !== undefined)
		return (
			<a className={`${s.who} ${s.ownerChat}`} href={href} title={name} aria-label={`Open chat: ${name}`}>
				<span className={s.avatar} data-session="true">
					{arrow}
				</span>
				<span className={s.whoName}>{name}</span>
			</a>
		);
	return (
		<>
			<a className={s.openChat} href={href}>
				{arrow} Open chat
			</a>
			{expected !== undefined && <Branch key={expected} session={session} expected={expected} />}
		</>
	);
}
function Binding({ root, agents, save, pending }: { root: Task; agents: Candidate[]; save: Submit; pending: boolean }) {
	const [session, set] = useState(root.linkedSession ?? "");
	const [branch, expect] = useState(expectedBranch(root));
	const hidden = !!session && !agents.some((p) => p.key === session);
	return (
		<details>
			<summary>Session & branch</summary>
			<form
				onSubmit={async (e) => {
					e.preventDefault();
					await save({
						op: "linkItem",
						id: root.id,
						rev: root.rev,
						...(session === root.linkedSession ? {} : { linkedSession: session }),
						expectedBranch: branch.trim(),
					});
				}}
			>
				<label>
					Linked chat
					<select value={session} onChange={(e) => set(e.target.value)}>
						<option value="">Not linked</option>
						{hidden && (
							<option value={session} disabled>
								Unavailable
							</option>
						)}
						{agents.map((p) => (
							<option key={p.key} value={p.key}>
								{p.label}
							</option>
						))}
					</select>
				</label>
				{!agents.length && (
					<small>No visible chats here. Open this board from the project and check session access.</small>
				)}
				<label>
					Expected branch (optional)
					<input
						maxLength={300}
						placeholder="No branch comparison"
						value={branch}
						onChange={(e) => expect(e.target.value)}
					/>
				</label>
				<small>
					Defaults to the ticket key. Clear to skip automatic checks. Linking does not assign tasks or start work.
				</small>
				<button
					type="submit"
					disabled={pending || (session === (root.linkedSession ?? "") && branch.trim() === expectedBranch(root))}
				>
					Save link
				</button>
			</form>
		</details>
	);
}
export function Overview({
	workspace,
	groups,
	select,
	create,
	link,
	people,
	pending,
}: {
	workspace: WorkspaceId;
	groups: Map<string, Task[]>;
	select: (key: string) => void;
	create?: Submit;
	link?: Submit;
	people: Candidate[];
	pending: boolean;
}) {
	const [adding, add] = useState(false);
	const [key, setKey] = useState("");
	const [title, setTitle] = useState("");
	const [phase, setPhase] = useState("");
	const [custom, customize] = useState<string>();
	const [prefix, setPrefix] = useState(false);
	const [noGit, disableGit] = useState(false);
	const place = useWorkspace(workspace, ["info", "children"]);
	const agents =
		place.kind === "ready"
			? chatCandidates(people, place.held.data.info.kind === "pi.coding.project", place.held.data.children.rows)
			: [];
	const project = place.kind === "ready" ? place.held.data.info.name : "";
	const all = Array.from(groups.values()).flat();
	const suggestion = suggestItem(all, title, key, prefix ? project : "");
	const branch = noGit ? "" : (custom ?? suggestion.branch);
	const rows = Array.from(groups, ([key, cards]) => {
		const root = cards[0];
		const done = cards.filter((c) => lane(c) === "done").length;
		const alerts = cards.filter(
			(c) =>
				lane(c) !== "done" && ["Needs input", "Review", "Blocked", "Architecture review"].includes(c.flag ?? ""),
		);
		const latest = latestUpdate(cards);
		const next = nextUp(cards);
		const session = agents.find((p) => p.key === root?.linkedSession)?.key.slice(6) as SessionId | undefined;
		return {
			key,
			root,
			done,
			total: cards.length,
			alerts,
			latest,
			next,
			session,
			doing: cards.some((c) => lane(c) === "doing"),
		};
	}).filter((r) => r.total > 0);
	const attention = rows.filter((r) => r.alerts.length);
	const focus = rows.find((r) => r.doing && r.next) ?? rows.find((r) => r.next);
	const step = focus?.next && steps(focus.next.notes).find((t) => !t.done);
	return (
		<section>
			<div className={s.overviewHead}>
				<h2>Project overview</h2>
				{create && (
					<button type="button" className={s.primary} onClick={() => add(!adding)}>
						{adding ? "Cancel" : "＋ New work item"}
					</button>
				)}
			</div>
			{adding && create && (
				<form
					onSubmit={async (e) => {
						e.preventDefault();
						if (
							await create({
								op: "item",
								rev: all.length,
								workItem: suggestion.workItem,
								expectedBranch: branch,
								itemTitle: title.trim(),
								title: phase.trim(),
							})
						) {
							add(false);
							select(suggestion.workItem);
						}
					}}
				>
					<label>
						Work item title
						<input required maxLength={180} value={title} onChange={(e) => setTitle(e.target.value)} />
					</label>
					<label>
						First phase
						<input required maxLength={180} value={phase} onChange={(e) => setPhase(e.target.value)} />
					</label>
					<label>
						Ticket key (optional)
						<input
							aria-label="Ticket key"
							maxLength={64}
							value={key}
							placeholder={suggestion.workItem}
							onChange={(e) => setKey(e.target.value)}
						/>
					</label>
					{key && !ticketKey.test(key) && (
						<small>Start with a letter or digit. Use letters, digits, dots, underscores or hyphens.</small>
					)}
					{suggestion.duplicate && <small>Ticket already exists. Open its board below.</small>}
					<fieldset className={s.picker}>
						<legend>Preview · {suggestion.workItem}</legend>
						<label className={s.check}>
							<input type="checkbox" checked={noGit} onChange={(e) => disableGit(e.target.checked)} />
							No Git branch
						</label>
						{!noGit && (
							<>
								<label>
									Suggested branch
									<input maxLength={300} value={branch} onChange={(e) => customize(e.target.value)} />
								</label>
								{!key && project && (
									<label className={s.check}>
										<input
											type="checkbox"
											disabled={custom !== undefined}
											checked={prefix}
											onChange={(e) => setPrefix(e.target.checked)}
										/>
										Include project name · {project}
									</label>
								)}
								{custom !== undefined && (
									<button type="button" onClick={() => customize(undefined)}>
										Use suggestion
									</button>
								)}
								{(!branch || !validBranch(branch)) && (
									<small>Enter a valid branch name or choose No Git branch.</small>
								)}
								{suggestion.used.has(branch.toLowerCase()) && (
									<small>Another item uses this branch. Continue only for a shared branch.</small>
								)}
								<small>
									Saved as the expected branch only. No Git commands or checkout. Names checked against this
									board, not Git refs.
								</small>
							</>
						)}
					</fieldset>
					<button
						type="submit"
						disabled={
							pending ||
							!title.trim() ||
							!phase.trim() ||
							!ticketKey.test(suggestion.workItem) ||
							suggestion.duplicate ||
							(!noGit && (!branch || !validBranch(branch)))
						}
					>
						Create work item
					</button>
				</form>
			)}
			<ul className={s.summary}>
				{(
					[
						[rows.length === 1 ? "plan" : "plans", rows.length],
						["in progress", rows.filter((r) => r.doing).length],
						["need attention", attention.length],
						["completed", rows.filter((r) => r.done === r.total).length],
					] as const
				).map(([label, n]) => (
					<li key={label}>
						<b>{n}</b> {label}
					</li>
				))}
			</ul>
			{attention.length > 0 && (
				<>
					<h3>Needs your attention</h3>
					<div className={s.attention}>
						{attention.flatMap((r) =>
							r.alerts.map((c) => (
								<article key={c.id}>
									<small>
										{r.key || "Main roadmap"} · {c.flag}
									</small>
									<h3>{c.title}</h3>
									<p>{c.checkpoint || "Review this phase in the plan."}</p>
									<div className={s.actions}>
										<button type="button" onClick={() => select(r.key)}>
											View board
										</button>
										{r.session && <Chat session={r.session} />}
									</div>
								</article>
							)),
						)}
					</div>
				</>
			)}
			{focus?.next && (
				<article className={s.focus}>
					<div>
						<small className={s.eyebrow}>
							{lane(focus.next) === "doing" ? "Current focus" : "Up next"} ·{" "}
							{focus.root.itemTitle || "Main roadmap"}
						</small>
						<h3>
							#{focus.next.id} {focus.next.title}
						</h3>
						{step && <p>First open step: {step.label}</p>}
					</div>
					<button type="button" className={s.primary} onClick={() => select(focus.key)}>
						Open board →
					</button>
				</article>
			)}
			<h3>Work items</h3>
			{!rows.length && <p>No phases yet. Add a work item or start with the main roadmap.</p>}
			{rows.map((r) => (
				<article
					className={s.itemRow}
					data-lane={r.done === r.total ? "done" : r.doing ? "doing" : "todo"}
					key={r.key}
				>
					<div className={s.itemInfo}>
						<small>
							{r.key && `${r.key} · `}
							{r.done === r.total ? "Done" : r.doing ? "In progress" : "Planned"}
						</small>
						<h3>{r.root.itemTitle || "Main roadmap"}</h3>
						{r.next && r !== focus && (
							<p className={s.clip}>
								<strong>{lane(r.next) === "doing" ? "Now" : "Next"}</strong> #{r.next.id} {r.next.title}
							</p>
						)}
						{r.latest && (
							<p className={s.clip} title={r.latest.text}>
								<strong>{r.latest.note ? "Note" : "Update"}</strong> #{r.latest.id}
								{r.latest.at ? ` · ${new Date(r.latest.at).toLocaleDateString("en-GB")}` : ""} · {r.latest.text}
							</p>
						)}
					</div>
					<div className={s.meter}>
						<strong>{Math.floor((r.done / r.total) * 100)}%</strong>
						<small>
							{r.done} / {r.total} phases
						</small>
						<progress aria-label={`Progress ${r.key}`} value={r.done} max={r.total} />
					</div>
					<div className={s.actions}>
						<button type="button" onClick={() => select(r.key)}>
							Board →
						</button>
						{r.session && <Chat key={r.session} session={r.session} expected={expectedBranch(r.root)} />}
						{!r.session && r.root.linkedSession && <small>Chat unavailable</small>}
					</div>
					{r.key && link && (
						<Binding key={r.root.rev} root={r.root} save={link} agents={agents} pending={pending} />
					)}
				</article>
			))}
		</section>
	);
}
