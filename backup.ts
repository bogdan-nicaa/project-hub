import type { Registry, Task } from "./contract.ts";

// A board as a file: what its exporter can see, for a backup or a move to another board or Pi.
export const FORMAT = "project-hub-board";
export type Backup = { cards: Task[]; history: Registry; language: string };

export function toBackup({ cards, history, language }: Backup, at: Date) {
	// "unavailable" marks an identity hidden from this reader. It names nobody, so it is left out.
	const kept = cards.map(({ assignee, linkedSession, ...c }) => ({
		...c,
		...(assignee && assignee !== "unavailable" ? { assignee } : {}),
		...(linkedSession && linkedSession !== "unavailable" ? { linkedSession } : {}),
	}));
	return JSON.stringify(
		{ format: FORMAT, version: 1, exportedAt: at.toISOString(), language, cards: kept, history },
		null,
		"\t",
	);
}
export function hiddenIn(cards: readonly Task[]) {
	return cards.filter((c) => c.assignee === "unavailable" || c.linkedSession === "unavailable").length;
}
// Reads the envelope only: the server checks every field against the board's own schema.
export function fromBackup(text: string): Backup {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		throw Error("This is not a Project Hub export.");
	}
	const file = value as Partial<Backup> & { format?: unknown; version?: unknown };
	if (!file || typeof file !== "object" || file.format !== FORMAT) throw Error("This is not a Project Hub export.");
	if (file.version !== 1) throw Error("This export was made by a newer version. Update Project Hub first.");
	if (!Array.isArray(file.cards) || !Array.isArray(file.history) || typeof file.language !== "string")
		throw Error("This export is incomplete.");
	if (!file.cards.length) throw Error("This export has no cards.");
	return { cards: file.cards, history: file.history, language: file.language };
}
// New cards take the next number after the count, so numbers must run from 1 without gaps.
export function validCards(cards: readonly Task[], statuses: readonly string[]) {
	const ids = new Set(cards.map((c) => c.id));
	return (
		cards.length > 0 &&
		ids.size === cards.length &&
		cards.every(
			(c) =>
				c.id >= 1 &&
				c.id <= cards.length &&
				c.rev >= 1 &&
				!!c.title.trim() &&
				statuses.includes(c.status) &&
				[c.assignee, c.linkedSession].every((x) => x === undefined || /^(person|agent):\S+$/.test(x)),
		)
	);
}
