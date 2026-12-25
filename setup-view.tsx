import { type ThingViewProps, useThings, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import s from "./board.module.css";
import { Board } from "./contract.ts";
import { Discover } from "./project-setup.tsx";
import { preview } from "./setup.ts";

type Location = Pick<ThingViewProps<typeof Board, ["cards"]>, "workspace" | "thing">;
function Placement({ workspace, thing }: Location) {
	const list = useThings(workspace, { kind: Board });
	const current = list.kind === "ready" ? list.rows.find((r) => r.thing === thing && !r.hidden) : undefined;
	const place = useWorkspace(current ? (current.from ?? workspace) : undefined, ["info"]);
	if (list.kind === "loading" || (current && place.kind === "loading")) return <p>Checking board location…</p>;
	if (!current || list.kind !== "ready" || place.kind !== "ready" || !place.held.data.info.present)
		return <p>Cannot verify board location. Check access before continuing.</p>;
	const info = place.held.data.info;
	const siblings = list.rows.filter((r) => !r.hidden && r.from === current.from);
	return (
		<div className={s.pilot}>
			<strong>
				{info.name} / {current.name}
			</strong>
			<p>
				{info.kind !== "pi.coding.project"
					? "Not stored in a project. Check the target project for existing boards before moving this board."
					: siblings.length === 1
						? "One visible project board. Reuse this board."
						: `${siblings.length} visible project boards. Confirm the primary board before setup.`}
			</p>
			<small>Visible to you, not necessarily to other sessions.</small>
			{info.kind === "pi.coding.project" && (
				<Discover workspace={info.workspace} project={siblings.length === 1 ? info.name : undefined} />
			)}
		</div>
	);
}
export function Setup({ workspace, thing, write, children }: Location & { write: boolean; children?: ReactNode }) {
	const [raw, set] = useState("");
	const [empty, confirm] = useState(false);
	let report: ReturnType<typeof preview> | undefined;
	try {
		if (raw.trim()) report = preview(raw, empty);
	} catch {
		/* Invalid local input is never echoed into the preview. */
	}
	return (
		<section className={s.panel}>
			<h2>Project setup · Preview</h2>
			<Placement workspace={workspace} thing={thing} />
			<p>Board access: {write ? "Read and write" : "Read only"}. Project setup changes nothing.</p>
			{children}
			<details>
				<summary>Advanced · Manual discovery report</summary>
				<p>
					From the plugin source, run <code>node scripts/discover.ts /absolute/path/to/project</code> on an
					authorized folder. Check the folder yourself: reports contain no project identity.
				</p>
				<label>
					Discovery JSON (optional)
					<textarea
						rows={4}
						maxLength={32768}
						value={raw}
						onChange={(e) => {
							set(e.currentTarget.value);
							confirm(false);
						}}
					/>
				</label>
				<small>Local preview only. Paste the report, not file contents.</small>
				{raw.trim() && !report && <p role="alert">Invalid report. Paste the complete discovery JSON.</p>}
				{report?.empty && (
					<label className={s.check}>
						<input type="checkbox" checked={empty} onChange={(e) => confirm(e.currentTarget.checked)} />
						This is a new, empty project
					</label>
				)}
				<aside>
					<strong>Recommended mode: {report?.mode ?? "Non-invasive"}</strong>
					<p>
						{report?.mode === "Starter"
							? "Propose minimal instructions and optional starter skills."
							: report?.mode === "Adaptive"
								? "Reference existing documentation and tooling. Review missing instructions before adding anything."
								: "Keep setup in Pi Roam. Leave repository files unchanged."}
					</p>
					{report?.reasons.map((r) => (
						<p key={r}>{r}</p>
					))}
				</aside>
				{report?.items.map((item) => (
					<div key={item} className={s.line}>
						{item}
					</div>
				))}
				{raw && (
					<button
						type="button"
						onClick={() => {
							set("");
							confirm(false);
						}}
					>
						Clear preview
					</button>
				)}
			</details>
		</section>
	);
}
