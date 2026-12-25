import type { Task } from "./contract.ts";
import { expectedBranch } from "./items.ts";
export const flags = ["", "Needs input", "Blocked", "Review", "Testing", "Paused", "Architecture review"];
export const lanesLite = [
	{ key: "todo", title: "Planned", color: "#929bab" },
	{ key: "doing", title: "In Progress", color: "#6387db" },
	{ key: "done", title: "Done", color: "#31997e" },
];
export function lane(c: Task) {
	return c.status === "done" ? "done" : !c.stage && ["ready", "todo"].includes(c.status) ? "todo" : "doing";
}
export function steps(text: string) {
	const result: { line: number; done: boolean; label: string }[] = [];
	let fence = "";
	text.split("\n").forEach((line, i) => {
		const mark = line.trimStart().match(/^(`{3,}|~{3,})/);
		if (mark) {
			if (!fence) fence = mark[1];
			else if (mark[1].startsWith(fence)) fence = "";
			return;
		}
		if (fence) return;
		const m = line.match(/^\s*[-*+] \[([ xX])\]\s+(.+)/);
		if (m) result.push({ line: i, done: m[1] !== " ", label: m[2] });
	});
	return result;
}
export function tick(text: string, index: number) {
	const lines = text.split("\n");
	lines[index] = lines[index].replace(/\[([ xX])\]/, (_, x) => (x === " " ? "[x]" : "[ ]"));
	return lines.join("\n");
}
export function summary(c: Task) {
	const list = steps(c.notes);
	return list.length ? `${list.filter((x) => x.done).length}/${list.length} steps` : "";
}
export const skills = [
	["planning", "Turn an agreed plan into phases", "split", "replan"],
	["investigation", "Trace unfamiliar code", "trace", "delegate"],
	["review", "Check risky changes", "permissions", "concurrency"],
	["debugging", "Diagnose failures", "regression", "flaky"],
	["architecture", "Keep architecture.md useful", "update", "audit"],
];
export function skillInfo(name: string, extension?: string) {
	const entry = skills.find((row) => row[0] === name);
	if (!entry) return `Unknown skill. Catalog: ${skills.map((row) => row[0]).join(", ")}`;
	const dir = `.agents/skills/hub-${entry[0]}`;
	const refs = entry.slice(2);
	if (extension)
		return refs.includes(extension)
			? `${dir}/references/${extension}.md`
			: `Unknown extension. Choose: ${refs.join(", ")}`;
	return `${entry[1]}\n${dir}/SKILL.md\nOptional: ${refs.join(", ")}`;
}
function compact(text: string, n: number) {
	const single = text.replace(/\s+/g, " ").trim();
	return single.length <= n ? single : `${single.slice(0, n - 1)}…`;
}
export function brief(cards: Task[], localArchitecture = "", branchCheck = "") {
	const done = cards.filter((c) => lane(c) === "done");
	const active = cards.filter((c) => lane(c) === "doing");
	const next = cards.find((c) => lane(c) === "todo");
	const describe = (c: Task) => {
		const todo = steps(c.notes).filter((t) => !t.done);
		return [
			`#${c.id} r${c.rev} ${compact(c.title, 90)}`,
			c.flag || (c.stage && `${c.stage}: ${c.status}`),
			summary(c),
			c.checkpoint && compact(c.checkpoint, 160),
			...todo.slice(0, 2).map((t) => compact(t.label, 90)),
			todo.length > 2 ? `+${todo.length - 2} steps` : "",
		]
			.filter(Boolean)
			.join(" · ");
	};
	const reports = cards
		.flatMap((c) => (c.activity ?? []).filter((e) => e.action === "Validation").map((e) => ({ c, e })))
		.sort((a, b) => b.e.at - a.e.at || b.e.rev - a.e.rev);
	const last = reports[0];
	const notes = cards
		.flatMap((c) => (c.activity ?? []).filter((e) => e.action === "Note").map((e) => ({ c, e })))
		.sort((a, b) => b.e.at - a.e.at || b.e.rev - a.e.rev)
		.slice(0, 3);
	const selected = [...active.slice(0, 4), ...(next ? [next] : []), ...done.slice(-1)];
	const refs = [
		...new Set(
			selected
				.flatMap((c) => c.refs?.split("\n") ?? [])
				.map((r) => r.trim())
				.filter(Boolean),
		),
	];
	const lines = [
		cards[0]?.workItem && `Work item: ${cards[0].workItem} · ${compact(cards[0].itemTitle ?? "", 100)}`,
		branchCheck
			? compact(branchCheck, 380)
			: cards[0]?.linkedSession &&
				expectedBranch(cards[0]) &&
				`Expected branch (not checked): ${compact(expectedBranch(cards[0]), 300)}`,
		`Progress: ${done.length}/${cards.length} done`,
		...active.slice(0, 4).map((c) => `Current: ${describe(c)}`),
		active.length > 4 ? `+${active.length - 4} more active` : "",
		next && `Next: ${describe(next)}`,
		...notes.map(
			({ c, e }) => `Note #${c.id} (${new Date(e.at).toISOString().slice(0, 10)}): ${compact(e.text, 200)}`,
		),
		last &&
			`Last validation reported (#${last.c.id} r${last.e.rev}, ${new Date(last.e.at).toISOString().slice(0, 16)} UTC${last.c.rev !== last.e.rev ? `, phase now r${last.c.rev}` : ""}): ${compact(last.e.text, 160)}`,
		`Suggested Hub skills: ${skills.map((row) => row[0]).join(", ")} (check session availability)`,
		/^architecture[.]md$/i.test(localArchitecture) && `Architecture (local): ${localArchitecture}`,
		...cards
			.filter((c) => c.flag === "Architecture review")
			.slice(-3)
			.map((c) => `Review architecture: #${c.id}`),
		done.length > 0 &&
			`Completed: ${done
				.slice(-8)
				.map((c) => `#${c.id} ${compact(c.title, 55)}`)
				.join("; ")}${done.length > 8 ? ` (+${done.length - 8} more)` : ""}`,
		...cards
			.filter((c) => c.decision)
			.slice(-3)
			.map((c) => `Decision #${c.id}: ${compact(c.decision ?? "", 150)}`),
		...refs.map((r) => `Ref: ${r}`),
	];
	// Keep complete lines; make omissions visible rather than silently cutting a path.
	let out = "";
	for (const line of lines) {
		if (!line) continue;
		if (out.length + line.length > 3160) return `${out}\n… More in Plan`;
		out += `${out ? "\n" : ""}${line}`;
	}
	return out;
}
export function outline(text: string) {
	const lines = text.split(/\r?\n/);
	const heads: { name: string; level: number; i: number }[] = [];
	let fence = "";
	lines.forEach((s, i) => {
		const mark = s.trimStart().match(/^(`{3,}|~{3,})/);
		if (mark) {
			if (!fence) fence = mark[1];
			else if (mark[1].startsWith(fence)) fence = "";
			return;
		}
		if (fence) return;
		const m = s.match(/^(#{1,6})\s+(.+)/);
		if (m) heads.push({ name: m[2], level: m[1].length, i });
	});
	return heads.map((h, n) => ({
		...h,
		read: () => lines.slice(h.i, heads.slice(n + 1).find((x) => x.level <= h.level)?.i).join("\n"),
	}));
}
