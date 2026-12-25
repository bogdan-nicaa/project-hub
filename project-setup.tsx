import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { FolderListing } from "@earendil-works/pi-roam/v1/files";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import {
	type MakeProps,
	useHeld,
	useLinks,
	useMakeState,
	useScreenId,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { Board } from "./contract.ts";
import { makeDecision, nativeResume, resumePlan, rootPreview } from "./setup.ts";

function Resume({ text, advice }: ReturnType<typeof resumePlan>) {
	const [copied, status] = useState("");
	return (
		<div>
			<strong>Resume instructions</strong>
			<p>{advice}</p>
			<pre>{text}</pre>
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
				{copied === text
					? "Copied"
					: copied === "failed"
						? "Select the text above to copy"
						: "Copy resume instructions"}
			</button>
			<small> Nothing is written to the project.</small>
		</div>
	);
}

function Continuity({
	workspace,
	project,
	rows,
	partial,
}: {
	workspace: WorkspaceId;
	project: string;
	rows: readonly { name: string; kind: string }[];
	partial: boolean;
}) {
	const list = useThings(workspace, { kind: InstructionsKind });
	const existing = list.kind === "ready" ? list.rows.length : undefined;
	return (
		<div>
			<h4>Continuity · no repository changes</h4>
			{existing === undefined ? (
				<p>Cannot verify native Instructions yet. Check access before adding any.</p>
			) : existing ? (
				<p>Visible native Instructions: {existing}. Review existing guidance first. Do not duplicate it.</p>
			) : (
				<p>
					No visible native Instructions here. Check for existing resume guidance in the project and chat before
					adding any.
				</p>
			)}
			<p>Ask in a new project chat: “Resume this project from Project Hub.” No new file is required.</p>
			{existing === 0 && !partial && (
				<details>
					<summary>Optional · Project → New Thing → Instructions</summary>
					<Resume
						text={nativeResume}
						advice="Only if needed. Review before adding: these instructions apply to agents throughout this project."
					/>
				</details>
			)}
			<details>
				<summary>Alternative · Existing repository instructions</summary>
				<Resume {...resumePlan(project, rows, partial)} />
			</details>
		</div>
	);
}
function Inventory({ workspace, location, project }: { workspace: WorkspaceId; location: Location; project?: string }) {
	const screen = useScreenId();
	const listing = useHeld(
		FolderListing,
		{ workspace, machine: location.machine, path: location.folder, screen, hidden: true, folders: false },
		["entries", "status"] as const,
	);
	if (listing.kind === "loading") return <p>Inspecting project root…</p>;
	if (listing.kind !== "ready" || listing.held.data.status.kind === "failed")
		return <p>Folder unavailable. Check access. No files inspected.</p>;
	const { entries, status } = listing.held.data;
	if (status.kind === "reading") return <p>Inspecting project root…</p>;
	const partial = entries.moreAfter || status.count !== entries.rows.length;
	const report = rootPreview(entries.rows, partial);
	return (
		<div>
			<strong>Root preview · {report.mode}</strong>
			<p>{report.items.join(" • ") || "No known markers."}</p>
			{report.reasons.map((r) => (
				<p key={r}>{r}</p>
			))}
			{report.references.length > 0 && <p>Reference candidates (files only): {report.references.join(" · ")}</p>}
			<small>Resource folders do not prove that skills are available. Check the current chat’s skill list.</small>
			{project !== undefined && (
				<Continuity workspace={workspace} project={project} rows={entries.rows} partial={partial} />
			)}
		</div>
	);
}
// `project` names the project whose single board the resume instructions point to; omit it before one exists.
export function Discover({ workspace, project }: { workspace: WorkspaceId; project?: string }) {
	const nearest = useNearestDefaults(workspace);
	const choice = nearest.kind === "ready" && nearest.home === workspace ? nearest.defaults?.location : null;
	const [selected, select] = useState("");
	if (nearest.kind === "loading") return <p>Checking project folder…</p>;
	if (choice?.kind !== "folder") return <p>Project folder unavailable. Check project defaults and access.</p>;
	const { location } = choice;
	const key = JSON.stringify([workspace, location.machine, location.folder]);
	return (
		<div>
			<p>
				Project folder: <code>{location.folder}</code>
			</p>
			<p>
				Inspect root entry metadata, including hidden names. No file contents, subfolder scans or repository
				changes.
			</p>
			<button type="button" onClick={() => select(selected === key ? "" : key)}>
				{selected === key ? "Close discovery" : "Discover"}
			</button>
			{selected === key && <Inventory key={key} workspace={workspace} location={location} project={project} />}
		</div>
	);
}
export function Initialize({ workspace, onState, blocked }: MakeProps<Record<string, never>>) {
	const links = useLinks();
	const place = useWorkspace(workspace, ["info"]);
	const list = useThings(workspace, { kind: Board, from: "here" });
	const [selection, choose] = useState("");
	const choice =
		selection === `hub:${workspace}` ? "hub" : selection === `standard:${workspace}` ? "standard" : undefined;
	const info = place.kind === "ready" ? place.held.data.info : undefined;
	const project = info?.kind === "pi.coding.project";
	const boards = list.kind === "ready" ? list.rows.filter((r) => !r.hidden && r.from === null) : undefined;
	const standard = choice === "standard" || (!project && info?.present);
	const decision = makeDecision(!!info?.present, !!standard, boards?.length, choice === "hub");
	useMakeState(
		onState,
		() =>
			decision
				? { kind: "missing", line: decision }
				: { kind: "ready", input: {}, name: standard ? "Kanban" : "Project Hub" },
		[decision, standard],
	);
	if (!project) return <p>Standard Kanban board. To initialize a Project Hub, start in a project.</p>;
	return (
		<fieldset disabled={blocked}>
			<legend>Initialize Project Hub · {info.name}</legend>
			{boards?.length ? (
				<div>
					<strong>
						{boards.length === 1 ? "Reuse the existing board" : "Choose an existing board in the project"}
					</strong>
					<ul>
						{boards.map((b) => (
							<li key={b.thing}>
								<a href={links.href({ kind: "thing", workspace, thing: b.thing })}>{b.name}</a>
							</li>
						))}
					</ul>
					<p>Open the board → More → Project setup.</p>
				</div>
			) : null}
			{!standard && <Discover workspace={workspace} />}
			<p>
				Make creates an empty board in this project. It does not install skills, change instructions or store
				discovery results.
			</p>
			{boards?.length === 0 && (
				<label>
					<input type="radio" checked={choice === "hub"} onChange={() => choose(`hub:${workspace}`)} />
					Create Project Hub here (no visible boards)
				</label>
			)}
			<p>
				<label>
					<input type="radio" checked={choice === "standard"} onChange={() => choose(`standard:${workspace}`)} />
					Create a separate standard Kanban board instead
				</label>
			</p>
		</fieldset>
	);
}
