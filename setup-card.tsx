import {
	agentTool,
	mayMake,
	type SessionId,
	ThingsList,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	useAction,
	useHost,
	useLinks,
	useMakeIn,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { ToolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import s from "./board.module.css";
import { Board } from "./contract.ts";
import { messages } from "./messages.ts";

export const setupTool = agentTool(Board.name, "setup");
export const setupCard: ToolCard = {
	describe: () => ({ kind: "tool", verb: messages.message("previewHub") }),
	standalone: true,
	item: ({ call }) => {
		const record = call.subject ?? call.details;
		if (
			!record ||
			typeof record !== "object" ||
			Array.isArray(record) ||
			record.action !== "manual" ||
			typeof record.workspace !== "string"
		)
			return <small>Project Hub · Setup check</small>;
		return <SetupApproval session={call.session} target={record.workspace} />;
	},
};
// A transcript may be old, forwarded or shown to another person. Resolve the session's
// project live. The call's subject alone is never authority to select a workspace.
export function SetupApproval({ session, target }: { session: SessionId; target: string }) {
	const chat = useWorkspace(session, ["info"]);
	if (chat.kind === "loading") return <small>Checking project…</small>;
	if (
		chat.kind !== "ready" ||
		!chat.held.data.info.present ||
		!chat.held.data.info.parent ||
		chat.held.data.info.parent !== target
	)
		return <small>Project unavailable or changed. Run setup again.</small>;
	return <ProjectApproval key={target} session={session} workspace={chat.held.data.info.parent} />;
}
const pending = new Set<WorkspaceId>();
function ProjectApproval({ workspace, session }: { workspace: WorkspaceId; session: SessionId }) {
	const home = useWorkspace(workspace, ["info", "makes"]);
	const boards = useThings(workspace, { kind: Board, from: "here" });
	const links = useLinks();
	const host = useHost();
	const make = useMakeIn();
	const action = useAction();
	const [sent, setSent] = useState(false);
	if (home.kind === "loading" || boards.kind === "loading") return <small>Checking project boards…</small>;
	if (
		home.kind !== "ready" ||
		boards.kind !== "ready" ||
		!home.held.data.info.present ||
		home.held.data.info.kind !== "pi.coding.project"
	)
		return <small>Cannot verify project access. Check the project before creating a board.</small>;
	const { info, makes } = home.held.data;
	const rows = boards.rows.filter((r) => r.from === null);
	const one = rows.length === 1 ? rows[0] : undefined;
	async function create() {
		if (pending.has(workspace) || sent) return;
		pending.add(workspace);
		try {
			const done = await action.run((ctx) =>
				host.root(async (root) => {
					const chat = await root.get(Workspace, { workspace: session });
					const project = await root.get(Workspace, { workspace });
					const list = await root.get(ThingsList, { workspace, kind: Board.name, from: "here" });
					const watch = await list.list.watch(root);
					try {
						const now = project.info.value;
						if (
							!chat.info.value.present ||
							chat.info.value.parent !== workspace ||
							!now.present ||
							now.kind !== "pi.coding.project" ||
							now.name !== info.name ||
							!project.makes ||
							!mayMake(project.makes.value, Board) ||
							watch.value.rows.some((r) => r.from === null)
						)
							throw new Error("Project or board list changed. Check setup again.");
						await make(workspace, Board, { name: "Project Hub", input: {} }, ctx);
					} finally {
						await watch.stop();
					}
				}, ctx),
			);
			if (done.kind === "done") setSent(true);
		} finally {
			pending.delete(workspace);
		}
	}
	return (
		<section className={s.setupApproval}>
			<strong>Project Hub · {info.name}</strong>
			{rows.length ? (
				one && !one.hidden && one.ticks.includes("read") ? (
					<>
						<a href={links.href({ kind: "thing", workspace, thing: one.thing })}>Open {one.name}</a>
						<small>Ask the agent to resume setup in this chat.</small>
					</>
				) : (
					<small>Check existing project boards and access. No new board needed.</small>
				)
			) : sent ? (
				<small>Created. Check project access before continuing.</small>
			) : !makes || !mayMake(makes, Board) ? (
				<small>Ask a project editor to create the board.</small>
			) : (
				<>
					<small>
						No board visible to you. Create only if none exists. Uses your permissions; no file changes or new
						agent roles.
					</small>
					<button type="button" disabled={action.pending} onClick={() => void create()}>
						{action.pending ? "Creating…" : "Create Project Hub"}
					</button>
					<ErrorLine text={action.error} />
				</>
			)}
		</section>
	);
}
