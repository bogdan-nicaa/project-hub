import type { ShareRow } from "@earendil-works/pi-roam/v1";

// A session's agent party is durable; individual temporary subagents are not.
// Keys are namespaced so a legacy free-form owner is never parsed as an ID.
export type Candidate = { key: string; kind: "person" | "agent"; name: string; label: string };
export function candidates(rows: readonly Pick<ShareRow, "party" | "name" | "role" | "unnamed">[]): Candidate[] {
	const result: Candidate[] = [];
	for (const { party, name, role, unnamed } of rows) {
		if (party.kind === "group" || unnamed || !name.trim() || !["participant", "editor", "admin"].includes(role))
			continue;
		const id = party.kind === "person" ? party.person : party.session;
		const kind = party.kind;
		result.push({
			key: `${kind}:${id}`,
			kind,
			name,
			label: `${name} · ${kind === "agent" ? "Session agent" : "Person"} · ${id.slice(-8)}`,
		});
	}
	const labels = new Set<string>();
	const duplicates = new Set<string>();
	for (const c of result) {
		if (labels.has(c.label)) duplicates.add(c.label);
		labels.add(c.label);
	}
	for (const c of result) if (duplicates.has(c.label)) c.label += ` (${c.key})`;
	return result.sort((a, b) => a.label.localeCompare(b.label));
}

// A chat link is not a phase assignment. Project members can see child sessions
// even when their agents have no explicit role in the board's Share list.
export function chatCandidates(
	people: Candidate[],
	project: boolean,
	children: readonly { workspace: string; kind: string; name: string; presence: { kind: string } }[],
): Candidate[] {
	if (!project) return people.filter((p) => p.kind === "agent");
	return children
		.filter((row) => row.kind === "pi.sessions.session" && row.presence.kind === "present")
		.map(({ workspace, name }) => ({
			kind: "agent" as const,
			key: `agent:${workspace}`,
			name,
			label: `${name} · ${workspace.slice(-8)}`,
		}))
		.sort((a, b) => a.label.localeCompare(b.label));
}

// Workers can be inert in the parent project; verify their own workspace, not its sibling list.
export function canLinkSelf(
	home: string,
	kind: string | null,
	session: string,
	info: { workspace: string; present: boolean; parent: string | null; kind: string },
	roster: Candidate[],
) {
	if (!kind || !info.present || session !== info.workspace) return false;
	return kind === "pi.coding.project"
		? info.kind === "pi.sessions.session" && info.parent === home
		: roster.some((c) => c.key === `agent:${session}`);
}

// Which session IDs a reader may see on a card: who they can assign, the sessions they can
// already see in the project, and, for an agent, itself. Seeing a name never makes it assignable.
export function visibleKeys(people: Candidate[], chats: Candidate[], self: string) {
	const own = self.startsWith("worker:") ? [self.replace(/^worker:/, "agent:")] : [];
	return new Set([...people.map((p) => p.key), ...chats.map((c) => c.key), ...own]);
}
