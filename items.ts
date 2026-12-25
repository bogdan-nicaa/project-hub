import type { Task } from "./contract.ts";
import { lane } from "./hub.ts";
export function groupsOf(cards: Task[]) {
	const groups = new Map<string, Task[]>([["", []]]);
	for (const c of cards) {
		const key = c.workItem ?? "";
		if (!groups.has(key)) groups.set(key, []);
		groups.get(key)?.push(c);
	}
	return groups;
}
export function scope(cards: Task[], session: string, workItem?: string, id?: number) {
	const target = id === undefined ? undefined : cards.find((c) => c.id === id);
	const key =
		workItem ??
		(target ? (target.workItem ?? "") : (cards.find((c) => c.linkedSession === `agent:${session}`)?.workItem ?? ""));
	const group = groupsOf(cards).get(key);
	if (!group || (target && (target.workItem ?? "") !== key))
		throw new Error("Unknown work item or phase outside the selected plan.");
	return group;
}
// What to pick up: the phase in progress, else the first planned one.
export function nextUp(cards: Task[]) {
	return cards.find((c) => lane(c) === "doing") ?? cards.find((c) => lane(c) === "todo");
}
// The newest thing someone wrote on a plan: a note or a checkpoint. Validation reports are not news.
export function latestUpdate(cards: Task[]) {
	const written = cards.flatMap((c) =>
		(c.activity ?? [])
			.filter((e) => e.text && e.action !== "Validation")
			.map((e) => ({ id: c.id, note: e.action === "Note", text: e.text, at: e.at, rev: e.rev })),
	);
	const newest = written.sort((a, b) => b.at - a.at || b.rev - a.rev)[0];
	if (newest) return newest;
	const old = cards.findLast((c) => c.checkpoint);
	return old && { id: old.id, note: false, text: old.checkpoint ?? "", at: 0, rev: old.rev };
}
// Missing = use the ticket key (including existing links); blank = no comparison.
export function expectedBranch(root?: Pick<Task, "workItem" | "expectedBranch">) {
	return root?.expectedBranch ?? root?.workItem ?? "";
}
export function branchNote(expected: string, branch: string | null) {
	if (branch === null) return "No repository detected";
	if (!branch) return "Detached HEAD · verify before editing";
	if (!expected) return `Current branch: ${branch}`;
	return branch === expected
		? `Last check: ${branch} matched`
		: `Branch mismatch · expected ${expected}, found ${branch}. Check before editing.`;
}

export const ticketKey = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;
function slug(text: string) {
	return text
		.normalize("NFKD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
}
// Check the common Git ref constraints without invoking a shell or creating a ref.
export function validBranch(value: string) {
	return (
		!value ||
		(value.length <= 300 &&
			value !== "HEAD" &&
			!value.startsWith("-") &&
			!value.endsWith(".") &&
			!value.includes("..") &&
			!value.includes("@{") &&
			!/[\s~^:?*[\\]/u.test(value) &&
			!Array.from(value).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) &&
			value.split("/").every((part) => part && !part.startsWith(".") && !part.endsWith(".lock")))
	);
}
function shortSlug(text: string, limit: number) {
	const words = slug(text).split("-").slice(0, 3);
	while (words.length > 1 && words.join("-").length > limit) words.pop();
	while (words.length > 1 && /^(for|of|to|and|with|the|in|on|a|la|cu|si|din|de|pentru)$/.test(words.at(-1) ?? ""))
		words.pop();
	return words.join("-").slice(0, limit);
}
export function suggestItem(cards: Task[], title: string, manual = "", project = "", branchTopic = "") {
	const roots = cards.filter((c) => c.itemTitle && c.workItem);
	const keys = new Set(roots.map((c) => c.workItem?.toLowerCase()));
	let n = 1;
	while (keys.has(`wi-${String(n).padStart(3, "0")}`)) n++;
	const workItem = manual || `WI-${String(n).padStart(3, "0")}`;
	const used = new Set(roots.map((c) => expectedBranch(c).toLowerCase()).filter(Boolean));
	const label = shortSlug(branchTopic, 28) || shortSlug(title, 28) || slug(workItem);
	const prefix = shortSlug(project, 16);
	const base = `feature/${prefix ? `${prefix}-` : ""}${label}`;
	let branch = manual || base;
	if (!manual) for (let i = 2; used.has(branch.toLowerCase()); i++) branch = `${base}-${i}`;
	return { workItem, branch, used, duplicate: keys.has(workItem.toLowerCase()) };
}
