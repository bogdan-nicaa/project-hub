import { callerKeyOf, defineFacet, invalid, ShareList, Workspace } from "@earendil-works/pi-roam/v1";
import { Gives, ServerRuntime, thingServer, WorkspaceKindOf } from "@earendil-works/pi-roam/v1/server";
import { type Candidate, candidates, canLinkSelf, chatCandidates, visibleKeys } from "./assignees.ts";
import { validCards } from "./backup.ts";
import { catalog } from "./catalog.ts";
import { Board, Cards, type Edit, History, Language, lanes, type Task } from "./contract.ts";
import { dispatch } from "./delivery.ts";
import { levels, roles, verdicts } from "./dispatch.ts";
import { flags, steps, tick } from "./hub.ts";
import { suggestItem, ticketKey, validBranch } from "./items.ts";
import { languages } from "./language.ts";
import { messages } from "./messages.ts";
import { deliveryFailed, reserve } from "./pilot.ts";
import { advance } from "./pipeline.ts";
import { kanbanPlugin } from "./plugin.ts";

const Preference = kanbanPlugin.thingValue(Board, "language", { version: 1, schema: Language, empty: languages[0] });
const Log = kanbanPlugin.thingValue(Board, "history", { version: 1, schema: History, empty: [] });
const Data = kanbanPlugin.thingValue(Board, "cards", {
	version: 5,
	schema: Cards,
	empty: [],
	migrate: (old) => old as Task[],
});
function fail(
	reason: "ineligible" | "claimed" | "duplicate" | "invalid" | "conflict" | "denied" | "transition" | "occupied",
): never {
	throw invalid("args", `kanban: ${reason}`, { message: messages.message(reason) });
}
// Lightweight phases never enter the legacy claim/approval pipeline.
function updatePhase(c: Task, e: Edit, actor: string, direct: boolean, created = false) {
	if (!direct && (c.assignee ? c.assignee !== actor.replace(/^worker:/, "agent:") : c.creator !== actor))
		fail("denied");
	if (
		e.owner !== undefined ||
		(e.status !== undefined && !["todo", "doing", "done"].includes(e.status)) ||
		(e.flag !== undefined && !flags.includes(e.flag))
	)
		fail("invalid");
	const prev = c.status;
	if (e.title !== undefined) c.title = e.title.trim();
	if (!c.title) fail("invalid");
	if (e.notes !== undefined) c.notes = e.notes;
	if (e.step !== undefined) {
		const t = steps(c.notes)[e.step - 1];
		if (!t || created || e.notes !== undefined) fail("invalid");
		if (!t.done) c.notes = tick(c.notes, t.line);
	}
	if (e.status !== undefined) c.status = e.status;
	if (e.assignee !== undefined) {
		if (e.assignee) c.assignee = e.assignee;
		else delete c.assignee;
	}
	for (const field of ["flag", "checkpoint", "decision", "refs"] as const) {
		const value = e[field];
		if (value !== undefined) c[field] = value.trim();
	}
	if (c.status === "done") {
		if (steps(c.notes).some((t) => !t.done))
			throw invalid("args", "Open steps", { message: messages.message("steps") });
		if (c.flag !== "Architecture review") delete c.flag;
	}
	c.updatedBy = actor;
	c.rev++;
	c.activity ??= [];
	const action = created
		? "Created"
		: prev !== c.status
			? `${prev} → ${c.status}`
			: e.assignee !== undefined
				? "Assignment changed"
				: "Updated";
	c.activity.push({ stage: "plan", action, text: e.checkpoint ?? "", at: Date.now(), rev: c.rev, by: actor });
	if (e.validation?.trim())
		c.activity.push({
			stage: "plan",
			action: "Validation",
			text: e.validation.trim(),
			at: Date.now(),
			rev: c.rev,
			by: actor,
		});
}
// Only invoked after verifying the calling session. Never accept a target session from a tool.
function linkOwn(cards: Task[], edit: Edit, actor: string) {
	const key = actor.replace(/^worker:/, "agent:");
	if (!actor.startsWith("worker:") || edit.linkedSession !== undefined || edit.assignee !== undefined) fail("denied");
	if (cards.some((c) => c.linkedSession === key)) fail("conflict");
	if (edit.op === "createLinked") {
		if (edit.rev !== cards.length) fail("conflict");
		change(cards, { ...edit, op: "item" }, actor);
	} else if (edit.op !== "linkSelf" || Object.keys(edit).some((k) => !["op", "id", "rev"].includes(k)))
		fail("invalid");
	const root = edit.op === "createLinked" ? cards.at(-1) : cards.find((c) => c.id === edit.id);
	if (!root?.itemTitle || !root.workItem || root.creator !== actor || root.stage) fail("denied");
	if (root.linkedSession || (edit.op === "linkSelf" && root.rev !== edit.rev)) fail("conflict");
	root.linkedSession = key;
	root.updatedBy = actor;
	if (edit.op === "linkSelf") root.rev++;
	root.activity ??= [];
	root.activity.push({
		stage: "plan",
		action: "Creator session linked",
		by: actor,
		rev: root.rev,
		at: Date.now(),
		text: "",
	});
	return cards;
}
function change(cards: Task[], e: Edit, actor: string, direct = false) {
	if (e.op === "linkItem") {
		const root = cards.find((c) => c.id === e.id);
		if (!direct || !root?.itemTitle || !root.workItem || e.assignee !== undefined) fail("denied");
		if (root.rev !== e.rev) fail("conflict");
		if (
			e.linkedSession &&
			(!e.linkedSession.startsWith("agent:") || cards.some((c) => c !== root && c.linkedSession === e.linkedSession))
		)
			fail("conflict");
		if (e.linkedSession !== undefined) {
			if (e.linkedSession) root.linkedSession = e.linkedSession;
			else delete root.linkedSession;
		}
		if (e.expectedBranch !== undefined) {
			if (!validBranch(e.expectedBranch)) fail("invalid");
			root.expectedBranch = e.expectedBranch;
		}
		root.rev++;
		root.updatedBy = actor;
		root.activity ??= [];
		root.activity.push({
			stage: "plan",
			action: "Work item link updated",
			by: actor,
			rev: root.rev,
			at: Date.now(),
			text: "",
		});
		return cards;
	}
	if (
		e.linkedSession !== undefined ||
		(e.expectedBranch !== undefined && e.op !== "item") ||
		(e.itemTitle !== undefined && e.op !== "item")
	)
		fail("invalid");
	if (e.workItem !== undefined && !["phase", "plan", "item"].includes(e.op)) fail("invalid");
	if (e.op === "item") {
		if ((e.rev !== undefined || !e.workItem) && e.rev !== cards.length) fail("conflict");
		if (!e.workItem) {
			const proposal = suggestItem(cards, e.itemTitle ?? "");
			e = { ...e, workItem: proposal.workItem, expectedBranch: e.expectedBranch ?? proposal.branch };
		}
		if (e.expectedBranch !== undefined && !validBranch(e.expectedBranch)) fail("invalid");
		if (
			!e.workItem ||
			!ticketKey.test(e.workItem) ||
			!e.itemTitle?.trim() ||
			!e.title?.trim() ||
			e.assignee !== undefined
		)
			fail("invalid");
		if (cards.some((c) => c.workItem?.toLowerCase() === e.workItem?.toLowerCase())) fail("conflict");
	} else if (e.op === "plan" || e.op === "phase") {
		const workItem =
			e.workItem ?? cards.find((c) => c.linkedSession === actor.replace(/^worker:/, "agent:"))?.workItem;
		if (workItem && !cards.some((c) => c.itemTitle && c.workItem === workItem)) fail("invalid");
		e = { ...e, workItem };
	}
	if (e.validation !== undefined && !["phase", "progress"].includes(e.op)) fail("invalid");
	if (e.op === "plan") {
		if (e.rev !== cards.length) fail("conflict");
		if (!e.phases?.length || e.assignee !== undefined) fail("invalid");
		for (const item of e.phases) change(cards, { ...item, op: "phase", workItem: e.workItem }, actor, direct);
		return cards;
	}
	if (e.op === "phase" || e.op === "item") {
		if (e.assignee !== undefined && !direct) fail("denied");
		const c: Task = {
			id: cards.length + 1,
			rev: 0,
			status: "todo",
			title: "",
			owner: "",
			notes: "",
			claimedBy: "",
			updatedBy: actor,
			creator: actor,
			...(e.workItem ? { workItem: e.workItem } : {}),
			...(e.op === "item"
				? {
						itemTitle: e.itemTitle?.trim(),
						...(e.expectedBranch !== undefined ? { expectedBranch: e.expectedBranch } : {}),
					}
				: {}),
		};
		updatePhase(c, e, actor, direct, true);
		cards.push(c);
		return cards;
	}
	const target = cards.find((c) => c.id === e.id);
	if (e.op === "note") {
		// Append-only, on any lightweight phase: never changes fields, status or ownership.
		if (!target?.creator || target.stage) fail("denied");
		const text = e.checkpoint?.trim();
		if (!text || text.length > 500 || Object.keys(e).some((k) => !["op", "id", "rev", "checkpoint"].includes(k)))
			fail("invalid");
		if (target.rev !== e.rev) fail("conflict");
		target.rev++;
		target.updatedBy = actor;
		target.activity ??= [];
		target.activity.push({ stage: "plan", action: "Note", text, at: Date.now(), rev: target.rev, by: actor });
		return cards;
	}
	if (e.op === "claimPhase") {
		if (!actor.startsWith("worker:") || direct || !target?.creator || target.stage) fail("denied");
		if (Object.keys(e).some((key) => !["op", "id", "rev"].includes(key))) fail("invalid");
		if (
			target.rev !== e.rev ||
			target.assignee ||
			target.owner ||
			target.claimedBy ||
			!["todo", "doing"].includes(target.status)
		)
			fail("conflict");
		target.assignee = `agent:${actor.slice("worker:".length)}`;
		target.updatedBy = actor;
		target.rev++;
		target.activity ??= [];
		target.activity.push({
			stage: "plan",
			action: "Phase claimed",
			text: "",
			at: Date.now(),
			rev: target.rev,
			by: actor,
		});
		return cards;
	}
	if (target?.creator && e.op !== "add") {
		if (e.op !== "progress" || (!direct && e.assignee !== undefined)) fail("denied");
		if (target.rev !== e.rev) fail("conflict");
		updatePhase(target, e, actor, direct);
		if (e.nextPhase) {
			const n = cards.find((x) => x.id === e.nextPhase?.id);
			if (
				!n?.creator ||
				n.workItem !== target.workItem ||
				target.status !== "done" ||
				n.status !== "todo" ||
				n.rev !== e.nextPhase.rev
			)
				fail("conflict");
			updatePhase(n, { op: "progress", status: "doing" }, actor, direct);
		}
		return cards;
	}
	if ((e.notes?.length ?? 0) > 5000) fail("invalid");
	const result = legacy(cards, e, actor, direct);
	const changed = e.op === "add" ? result.at(-1) : target;
	if (changed && !changed.stage) {
		changed.activity ??= [];
		changed.activity.push({
			stage: "classic",
			action: `${e.op} · ${changed.status}`,
			by: actor,
			rev: changed.rev,
			at: Date.now(),
			text: "",
		});
	}
	return result;
}
function legacy(cards: Task[], e: Edit, actor: string, direct = false) {
	if (e.assignee !== undefined && (!direct || !["add", "edit"].includes(e.op) || e.owner !== undefined))
		fail("denied");
	if (e.status !== undefined && !lanes.includes(e.status)) fail("invalid");
	const title = e.title?.trim(),
		owner = e.owner?.trim();
	if (title === "") fail("invalid");
	if (e.op === "add") {
		if ((e.status ?? "todo") !== "todo" || owner) fail("denied");
		if (!title) fail("invalid");
		cards.push({
			id: cards.length + 1,
			...(e.assignee ? { assignee: e.assignee } : {}),
			rev: 1,
			title,
			notes: e.notes ?? "",
			owner: owner ?? "",
			status: e.status ?? "todo",
			claimedBy: "",
			updatedBy: actor,
		});
		return cards;
	}
	const c = cards.find((x) => x.id === e.id);
	if (!c || c.rev !== e.rev) fail("conflict");
	if (c.stage || e.op === "resume") {
		advance(c, e, actor, direct);
		return cards;
	}
	if (e.op === "releaseDone") {
		if (!direct || c.status !== "done" || !(c.owner || c.assignee || c.claimedBy)) fail("denied");
		delete c.assignee;
		c.owner = "";
		c.claimedBy = "";
	} else if (e.op === "claim") {
		if (c.assignee || c.owner || c.status !== "ready") fail("conflict");
		c.owner = owner || actor;
		c.claimedBy = actor;
		c.status = "doing";
	} else if (e.op === "edit") {
		const status = e.status ?? c.status;
		if (e.assignee !== undefined) {
			if (c.claimedBy) fail("claimed");
			if (status !== c.status && status === "done") fail("transition");
			if (e.assignee) c.assignee = e.assignee;
			else delete c.assignee;
			c.owner = "";
		}
		if (owner !== undefined && owner !== c.owner && !(direct && status === "ready" && owner === "")) fail("denied");
		if (status === "qa" && c.status !== "review" && c.status !== "qa") fail("transition");
		if (!direct) {
			if (
				c.claimedBy !== actor ||
				!["doing", "blocked"].includes(c.status) ||
				!["doing", "blocked", "review"].includes(status) ||
				(owner !== undefined && owner !== c.owner) ||
				(title !== undefined && title !== c.title)
			)
				fail("denied");
		}
		if (
			status === "done" &&
			(!(["review", "qa"].includes(c.status) || (c.status === "done" && e.assignee !== undefined)) ||
				(title !== undefined && title !== c.title) ||
				(e.notes !== undefined && e.notes !== c.notes) ||
				(owner !== undefined && owner !== c.owner))
		)
			fail("transition");
		if (status === "ready" && (c.status !== "ready" || owner === "")) {
			if (e.assignee) fail("transition");
			if ((c.assignee || c.owner) && owner !== "") fail("transition");
			delete c.assignee;
			if (owner) fail("transition");
			c.owner = "";
			c.claimedBy = "";
		}
		if (status === "todo") c.claimedBy = "";

		c.title = title ?? c.title;
		c.notes = e.notes ?? c.notes;
		c.status = e.status ?? c.status;
	} else fail("invalid");
	c.rev++;
	c.updatedBy = actor;
	return cards;
}
export default defineFacet((host) => {
	thingServer(host, Board, {
		values: [Data, Log, Preference],
		implement: ({ thing, self, caller, workspace }) => {
			const data = Data.at(self, thing);
			const pref = Preference.at(self, thing);
			const log = Log.at(self, thing);
			const given = self.get(Gives, { workspace, callerKey: callerKeyOf(caller) }).answers;
			const place = self.get(WorkspaceKindOf, { workspace }).kind;
			const runtime = self.registry(ServerRuntime);
			const shares = self.get(ShareList, { workspace, thing }).list;
			const access =
				caller.kind === "person"
					? (() => {
							const home = self.get(Workspace, { workspace });
							return self.derive([shares, home.info, home.children], ([rows, info, children]) => {
								const people = candidates(rows.rows);
								return {
									people,
									chats: chatCandidates(people, info.kind === "pi.coding.project", children.rows),
								};
							});
						})()
					: self.derive([shares], ([rows]) => {
							const people = candidates(rows.rows);
							return { people, chats: people.filter((p) => p.kind === "agent") };
						});
			const project = (cards: Task[], { people, chats }: { people: Candidate[]; chats: Candidate[] }) => {
				// A non-key marker preserves occupancy without exporting restricted IDs.
				const seen = visibleKeys(people, chats, callerKeyOf(caller));
				return cards.map((c) => ({
					...c,
					...(c.assignee && !seen.has(c.assignee) ? { assignee: "unavailable" } : {}),
					...(c.linkedSession && !seen.has(c.linkedSession) ? { linkedSession: "unavailable" } : {}),
				}));
			};
			return {
				cards: () => self.derive([data.value, access], ([cards, allowed]) => project(cards, allowed)),
				history: () => log.value,
				records: async () => log.value.value,
				language: () => pref.value,
				taskLanguage: async () => pref.value.value,
				setLanguage: ({ language }, ctx) => {
					if (caller.kind !== "person") fail("denied");
					if (!languages.includes(language)) fail("invalid");
					return pref.update(() => language, ctx);
				},
				pilot: (ticket, ctx) => {
					const language = ticket.language ?? pref.value.value;
					if (!languages.includes(language)) fail("invalid");
					if (caller.kind !== "person") fail("denied");
					return dispatch(
						{ host: runtime.value.host, board: thing, workspace, place, given },
						{ ...ticket, language },
						ctx,
						(worker) => data.update((cards) => reserve(cards, ticket, worker, callerKeyOf(caller)), ctx),
						(worker) => data.update((cards) => deliveryFailed(cards, ticket, worker), ctx),
					);
				},
				score: (e, ctx) => {
					if (caller.kind !== "person") fail("denied");
					if (
						!data.value.value.some(
							(c) =>
								c.id === e.task && c.rev === e.rev && ["blocked", "review", "qa", "done"].includes(c.status),
						)
					)
						fail("conflict");
					if (
						!roles.includes(e.role) ||
						!levels.includes(e.level) ||
						!verdicts.includes(e.verdict) ||
						!catalog.some((m) => m.provider === e.provider && m.model === e.model) ||
						e.micros < -1 ||
						e.micros > 1000000000
					)
						fail("invalid");
					const by = callerKeyOf(caller),
						at = Date.now();
					return log.update((rows) => {
						if (rows.some((x) => x.task === e.task && x.rev === e.rev && x.role === e.role)) fail("duplicate");
						rows.push({ ...e, by, at });
						return rows;
					}, ctx);
				},
				// Fills an empty board only: an import never merges with or replaces existing cards.
				restore: async ({ cards, history, language }, ctx) => {
					if (caller.kind !== "person") fail("denied");
					if (!validCards(cards, lanes) || !languages.includes(language)) fail("invalid");
					await data.update((now) => {
						if (now.length || log.value.value.length) fail("occupied");
						return cards;
					}, ctx);
					await log.update(() => history, ctx);
					await pref.update(() => language, ctx);
					return null;
				},
				list: async (_, ctx) => {
					const watch = await access.watch(ctx);
					try {
						return project(data.value.value, access.value);
					} finally {
						await watch.stop();
					}
				},
				direct: async (edit, ctx) => {
					if (caller.kind !== "person") fail("denied");
					const requested = edit.assignee || edit.linkedSession;
					if (!requested) return data.update((cards) => change(cards, edit, callerKeyOf(caller), true), ctx);
					const watch = await access.watch(ctx);
					try {
						return await data.update((cards) => {
							const eligible = edit.op === "linkItem" ? access.value.chats : access.value.people;
							if (!eligible.some((c) => c.key === requested)) fail("ineligible");
							return change(cards, edit, callerKeyOf(caller), true);
						}, ctx);
					} finally {
						await watch.stop();
					}
				},
				next: async ({ owner }, ctx) => {
					let id = 0;
					await data.update((cards) => {
						const c = cards.find((x) => x.status === "ready" && !x.assignee && !x.owner && !x.stage);
						if (!c) return cards;
						id = c.id;
						return change(cards, { op: "claim", id, rev: c.rev, owner }, callerKeyOf(caller));
					}, ctx);
					return id;
				},
				change: async (edit, ctx) => {
					const actor = callerKeyOf(caller);
					if (edit.op !== "linkSelf" && edit.op !== "createLinked")
						return data.update((cards) => change(cards, edit, actor), ctx);
					if (caller.kind !== "agent") fail("denied");
					const chat = await ctx.get(Workspace, { workspace: caller.session });
					try {
						const watch = await access.watch(ctx);
						try {
							const kindWatch = await place.watch(ctx);
							try {
								return await data.update((cards) => {
									if (
										!canLinkSelf(workspace, place.value, caller.session, chat.info.value, access.value.chats)
									)
										fail("ineligible");
									return linkOwn(cards, edit, actor);
								}, ctx);
							} finally {
								await kindWatch.stop();
							}
						} finally {
							await watch.stop();
						}
					} finally {
						chat.release();
					}
				},
			};
		},
	});
});
