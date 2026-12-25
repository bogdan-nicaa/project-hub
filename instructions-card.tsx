import {
	agentTool,
	mayMake,
	type SessionId,
	ThingsList,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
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

export const instructionsTool = agentTool(Board.name, "instructions");
export const instructionsCard: ToolCard = {
	describe: () => ({ kind: "tool", verb: messages.message("previewInstructions") }),
	standalone: true,
	item: ({ call }) => {
		const record = call.subject ?? call.details;
		if (
			!record ||
			typeof record !== "object" ||
			Array.isArray(record) ||
			typeof record.workspace !== "string" ||
			typeof record.text !== "string"
		)
			return <small>Project Instructions · Preview unavailable</small>;
		return (
			<InstructionsApproval session={call.session} target={record.workspace as WorkspaceId} text={record.text} />
		);
	},
};
type Props = { session: SessionId; target: WorkspaceId; text: string };
// As in setup-card: the stored call never chooses the project. It must still be the chat's parent.
export function InstructionsApproval(props: Props) {
	const chat = useWorkspace(props.session, ["info"]);
	if (chat.kind === "loading") return <small>Checking project…</small>;
	if (chat.kind !== "ready" || !chat.held.data.info.present || chat.held.data.info.parent !== props.target)
		return <small>Project unavailable or changed. Ask for a new preview.</small>;
	return <Review key={`${props.target}:${props.text}`} {...props} />;
}
const pending = new Set<WorkspaceId>();
function Review({ session, target: workspace, text }: Props) {
	const home = useWorkspace(workspace, ["info", "makes"]);
	const list = useThings(workspace, { kind: InstructionsKind, from: "here" });
	const links = useLinks();
	const host = useHost();
	const make = useMakeIn();
	const action = useAction();
	const [draft, edit] = useState(text);
	const [sent, setSent] = useState(false);
	if (home.kind === "loading" || list.kind === "loading") return <small>Checking project Instructions…</small>;
	if (
		home.kind !== "ready" ||
		list.kind !== "ready" ||
		!home.held.data.info.present ||
		home.held.data.info.kind !== "pi.coding.project"
	)
		return <small>Cannot verify project access. Nothing was added.</small>;
	const { info, makes } = home.held.data;
	const existing = list.rows.filter((r) => r.from === null);
	async function add() {
		if (pending.has(workspace) || sent || !draft.trim()) return;
		pending.add(workspace);
		try {
			const done = await action.run((ctx) =>
				host.root(async (root) => {
					const chat = await root.get(Workspace, { workspace: session });
					const project = await root.get(Workspace, { workspace });
					const things = await root.get(ThingsList, { workspace, kind: InstructionsKind.name, from: "here" });
					const watch = await things.list.watch(root);
					try {
						const now = project.info.value;
						if (
							!chat.info.value.present ||
							chat.info.value.parent !== workspace ||
							!now.present ||
							now.kind !== "pi.coding.project" ||
							!project.makes ||
							!mayMake(project.makes.value, InstructionsKind) ||
							watch.value.rows.some((r) => r.from === null)
						)
							throw new Error("Project or its Instructions changed. Ask for a new preview.");
						await make(workspace, InstructionsKind, { name: "Project Hub", input: { text: draft } }, ctx);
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
			<strong>Project Instructions · {info.name}</strong>
			{existing.length || sent ? (
				<>
					<small>
						{sent ? "Added." : "This project already has Instructions. Nothing is added or overwritten."} New
						chats in this project receive them.
					</small>
					{existing.map((r) => (
						<a key={r.thing} href={links.href({ kind: "thing", workspace, thing: r.thing })}>
							Open Instructions · {r.name}
						</a>
					))}
				</>
			) : !makes || !mayMake(makes, InstructionsKind) ? (
				<small>Ask a project editor to add Instructions.</small>
			) : (
				<>
					<small>
						Review before adding: this text reaches every agent in the project. Uses your permissions; no
						repository changes.
					</small>
					<textarea
						aria-label="Instructions text"
						rows={10}
						maxLength={4000}
						value={draft}
						disabled={action.pending}
						onChange={(e) => edit(e.target.value)}
					/>
					<button type="button" disabled={action.pending || !draft.trim()} onClick={() => void add()}>
						{action.pending ? "Adding…" : "Add Instructions"}
					</button>
					<ErrorLine text={action.error} />
				</>
			)}
		</section>
	);
}
