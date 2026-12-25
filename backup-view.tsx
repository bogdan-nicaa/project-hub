import { ErrorLine, type ThingViewProps, useAction } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Backup, fromBackup, hiddenIn, toBackup } from "./backup.ts";
import s from "./board.module.css";
import type { Board } from "./contract.ts";

export function BackupView({ held }: Pick<ThingViewProps<typeof Board, ["cards", "history", "language"]>, "held">) {
	const { cards, history, language } = held.data;
	const admin = held.can.orchestrate;
	const action = useAction(held);
	const [raw, set] = useState("");
	const [note, say] = useState("");
	const hidden = hiddenIn(cards);
	let file: Backup | undefined;
	let problem = "";
	try {
		if (raw.trim()) file = fromBackup(raw);
	} catch (e) {
		problem = (e as Error).message;
	}
	const text = () => toBackup({ cards, history, language }, new Date());
	return (
		<div className={s.pilot}>
			<strong>Export and import</strong>
			{cards.length > 0 ? (
				<>
					<p>
						Save all {cards.length} cards with their steps, decisions and activity. The file is not encrypted:
						keep it private.
					</p>
					{hidden > 0 && (
						<p>
							{hidden} {hidden === 1 ? "card has" : "cards have"} an assignee or chat you can't see. Those links
							are left out.
						</p>
					)}
					<div className={s.actions}>
						<button
							type="button"
							onClick={() => {
								const url = URL.createObjectURL(new Blob([text()], { type: "application/json" }));
								const link = document.createElement("a");
								link.href = url;
								link.download = `project-hub-${new Date().toISOString().slice(0, 10)}.json`;
								link.click();
								window.setTimeout(() => URL.revokeObjectURL(url), 10000);
							}}
						>
							Export to file
						</button>
						<button
							type="button"
							onClick={async () => {
								try {
									await navigator.clipboard.writeText(text());
									say(`Copied ${cards.length} cards`);
								} catch {
									say("Could not copy. Use Export to file.");
								}
							}}
						>
							Copy export
						</button>
						{note && <output>{note}</output>}
					</div>
					<p>To import, open an empty board.</p>
				</>
			) : admin ? (
				<>
					<p>This board is empty. Paste an export or choose its file to bring everything here.</p>
					<label>
						Export file
						<input
							type="file"
							accept=".json,application/json"
							onChange={async (e) => {
								const chosen = e.currentTarget.files?.[0];
								if (chosen) set(await chosen.text());
							}}
						/>
					</label>
					<label>
						Or paste it
						<textarea rows={3} value={raw} onChange={(e) => set(e.target.value)} />
					</label>
					{problem && <p role="alert">{problem}</p>}
					<button
						type="button"
						className={s.primary}
						disabled={!file || action.pending}
						onClick={() => {
							const chosen = file;
							if (chosen) void action.run((ctx) => admin.restore(chosen, ctx));
						}}
					>
						{file ? `Import ${file.cards.length} ${file.cards.length === 1 ? "card" : "cards"}` : "Import"}
					</button>
					<ErrorLine text={action.error} />
				</>
			) : (
				<p>This board is empty. Only its admins can import an export.</p>
			)}
		</div>
	);
}
