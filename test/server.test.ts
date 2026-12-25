import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, ShareList, until } from "@earendil-works/pi-roam/v1";
import { ids, type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { canLinkSelf, chatCandidates, visibleKeys } from "../assignees.ts";
import { fromBackup, toBackup } from "../backup.ts";
import { Board } from "../contract.ts";
import { brief } from "../hub.ts";
import { kanbanPlugin } from "../plugin.ts";
import boardServer from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof Board>;
beforeEach(async () => {
	k = await kindServer({ name: kanbanPlugin.name, root: ROOT, server: boardServer }, Board, context);
});
afterEach(() => k.close());

it("only human admins can release and approve; concurrent agents cannot share a claim", async () => {
	const board = await k.thingIn(k.pi);
	const ann = await k.person("Ann");
	const bob = await k.person("Bob");
	const admin = await k.person("Admin");
	for (const p of [ann, bob]) await k.role(k.pi, board, { kind: "person", person: p.person }, "participant");
	await k.role(k.pi, board, { kind: "person", person: admin.person }, "admin");
	await k.holding(admin, k.pi, board, async (m, z) =>
		k.holding(ann, k.pi, board, async (a, x) =>
			k.holding(bob, k.pi, board, async (b, y) => {
				assert.equal(a.setLanguage, undefined);
				assert.equal(await a.taskLanguage!({}, x), "Follow chat");
				await assert.rejects(m.setLanguage!({ language: "Invalid input" }, z));
				await m.setLanguage!({ language: "Romanian" }, z);
				await until(a.language!, (value) => value === "Romanian", within("language", x));
				assert.equal(a.direct, undefined);
				assert.equal(a.pilot, undefined);
				assert.equal(a.score, undefined);
				await a.change!({ op: "add", title: "Test", notes: "Original" }, x);
				assert.equal(await b.next!({}, y), 0);
				const edit = { op: "edit", id: 1, rev: 1, status: "ready" };
				await assert.rejects(a.change!(edit, x));
				await assert.rejects(m.direct!({ ...edit, status: "done" }, z));
				await m.direct!(edit, z);
				await assert.rejects(m.pilot!({ id: 1, rev: 2 }, z));
				const [i, j] = await Promise.all([a.next!({}, x), b.next!({}, y)]);
				assert.equal(i + j, 1);
				const [winner, w, other, o] = i ? ([a, x, b, y] as const) : ([b, y, a, x] as const);
				const review = { ...edit, rev: 3, status: "review" };
				await assert.rejects(other.change!(review, o));
				await assert.rejects(winner.change!({ ...review, status: "done" }, w));
				await winner.change!(review, w);
				const done = { ...review, rev: 4, status: "done" };
				await assert.rejects(winner.change!(done, w));
				await m.direct!(done, z);
				const entry = {
					task: 1,
					rev: 5,
					role: "QA",
					level: "Standard",
					model: "gpt-6-luna",
					provider: "OpenAI Codex",
					verdict: "Accepted",
					micros: 1000,
				};
				await assert.rejects(m.score!({ ...entry, provider: "Radius" }, z));
				await m.score!(entry, z);
				await assert.rejects(m.score!(entry, z));
				assert.equal((await a.records!({}, x)).length, 1);
				await assert.rejects(m.direct!({ ...done, status: "doing" }, z));
				await until(a.cards!, (cs) => cs[0]?.status === "done", within("approved", x));
				await assert.rejects(m.direct!({ op: "resume", id: 1, rev: 5 }, z));
				await m.direct!({ op: "releaseDone", id: 1, rev: 5 }, z);
				await m.direct!({ op: "resume", id: 1, rev: 6 }, z);
				const [resumed] = await m.list!({}, z);
				assert.equal(resumed.stage, "implementation");
				assert.equal(resumed.trail?.[0].text, "Original");
				assert.equal(await a.next!({}, x), 0);
				await assert.rejects(m.direct!({ op: "edit", id: 1, rev: 7, status: "done" }, z));
			}),
		),
	);
});
it("viewer can read only", async () => {
	const board = await k.thingIn(k.pi);
	const ann = await k.person("Ann");
	await k.role(k.pi, board, { kind: "person", person: ann.person }, "viewer");
	await k.holding(ann, k.pi, board, async (a, ctx) => {
		assert.equal(a.change, undefined);
		assert.deepEqual(await a.list!({}, ctx), []);
	});
});
it("manual QA requires review and admin approval", async () => {
	const board = await k.thingIn(k.pi);
	const admin = await k.person("Admin");
	await k.role(k.pi, board, { kind: "person", person: admin.person }, "admin");
	await k.holding(admin, k.pi, board, async (m, z) => {
		await m.direct!({ op: "add", title: "Manual" }, z);
		const move = (rev: number, status: string) => m.direct!({ op: "edit", id: 1, rev, status }, z);
		await assert.rejects(move(1, "qa"));
		await move(1, "review");
		await move(2, "qa");
		await move(3, "done");
		assert.equal((await m.list!({}, z))[0].status, "done");
	});
});
it("validates identities on save, excludes viewers, prevents double edits and preserves claims", async () => {
	const board = await k.thingIn(k.pi);
	const admin = await k.person("Admin");
	const a = await k.person("Member A");
	const b = await k.person("Member B");
	const party = { kind: "person" as const, person: a.person };
	const assignee = `person:${a.person}`;
	await k.role(k.pi, board, { kind: "person", person: admin.person }, "admin");
	await k.holding(admin, k.pi, board, async (m, z) => {
		await m.direct!({ op: "add", title: "Assigned", assignee }, z);
		const [one] = await m.list!({}, z);
		assert.equal(one.assignee, assignee);
		assert.equal(one.status, "todo");
		assert.equal(one.owner, "");
		assert.equal(one.claimedBy, "");
		await k.holding(b, k.pi, board, async (p, x) => {
			await assert.rejects(p.change!({ op: "add", title: "No", assignee }, x));
			await assert.rejects(p.change!({ op: "edit", id: 1, rev: 1, assignee: "" }, x));
		});
		await k.role(k.pi, board, party, "viewer");
		await assert.rejects(m.direct!({ op: "edit", id: 1, rev: 1, assignee }, z));
		const masked = { ...one, assignee: "unavailable" };
		assert.deepEqual((await m.list!({}, z))[0], masked);
		await until(m.cards!, (cs) => cs[0]?.assignee === "unavailable", within("redacted", z));
		await k.holding(a, k.pi, board, async (v, x) => {
			assert.deepEqual((await v.list!({}, x))[0], masked);
			assert.deepEqual(v.cards!.value[0], masked);
		});
		await k.role(k.pi, board, party, "participant");
		await until(m.cards!, (cs) => cs[0]?.assignee === assignee, within("restored", z));
		assert.deepEqual((await m.list!({}, z))[0], one);
		const edit = { op: "edit", id: 1, rev: 1 };
		const results = await Promise.allSettled([
			m.direct!({ ...edit, assignee: `person:${b.person}` }, z),
			m.direct!({ ...edit, assignee: "" }, z),
		]);
		assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
		await m.direct!({ ...edit, rev: 2, assignee: "" }, z);
		assert.equal((await m.list!({}, z))[0].assignee, undefined);
		await m.direct!({ ...edit, rev: 3, status: "ready" }, z);
		await m.direct!({ ...edit, rev: 4, assignee: `person:${b.person}` }, z);
		assert.equal(await m.next!({}, z), 0);
		await m.direct!({ ...edit, rev: 5, assignee: "" }, z);
		assert.equal(await m.next!({}, z), 1);
		await assert.rejects(m.direct!({ ...edit, rev: 7, assignee: `person:${b.person}` }, z));
		assert.ok((await m.list!({}, z))[0].claimedBy);
	});
});
it("scopes one agent to simultaneous readers in both channels and preserves the assignment across rename and reopen", async () => {
	const board = await k.thingIn(k.pi);
	const admin = await k.person("Coordinator");
	const reader = await k.person("Reader");
	// The SDK fixture supplies a workspace as the session's named place. ShareList checks presence there by ID.
	const place = await k.workspace(ids.session("fixture"));
	const session = ids.session(place);
	await k.role(place, place, { kind: "person", person: admin.person }, "admin");
	await k.role(place, place, { kind: "person", person: reader.person }, "none");
	await k.role(k.pi, board, { kind: "person", person: admin.person }, "admin");
	await k.role(k.pi, board, { kind: "agent", session }, "participant");
	const assignee = `agent:${session}`;
	await k.holding(reader, k.pi, board, async (v, x) => {
		await k.holding(admin, k.pi, board, async (m, z) => {
			await m.direct!({ op: "add", title: "Private session", assignee }, z);
			await until(v.cards!, (cs) => cs.length === 1, within("received", x));
			assert.equal(m.cards!.value[0].assignee, assignee);
			assert.equal(v.cards!.value[0].assignee, "unavailable");
			assert.equal((await m.list!({}, z))[0].assignee, assignee);
			assert.equal((await v.list!({}, x))[0].assignee, "unavailable");
		});
		await k.things.renameWorkspace({ workspace: place, name: "Renamed agent" }, context);
		await k.holding(admin, k.pi, board, async (m, z) => {
			const ls = await z.get(ShareList, { workspace: k.pi, thing: board });
			try {
				const w = await ls.list.watch(z);
				try {
					assert.equal(
						ls.list.value.rows.find((r) => r.party.kind === "agent" && r.party.session === session)?.name,
						"Renamed agent",
					);
				} finally {
					await w.stop();
				}
			} finally {
				ls.release();
			}
			assert.equal(m.cards!.value[0].assignee, assignee);
			assert.equal((await m.list!({}, z))[0].assignee, assignee);
			assert.equal(v.cards!.value[0].assignee, "unavailable");
			assert.equal((await v.list!({}, x))[0].assignee, "unavailable");
		});
	});
});
it("creates a plan atomically and tracks progress without bypassing classic approvals or reassignment", async () => {
	const board = await k.thingIn(k.pi);
	const author = await k.person("Planner");
	const other = await k.person("Other");
	const admin = await k.person("Admin");
	await k.role(k.pi, board, { kind: "person", person: admin.person }, "admin");
	await k.holding(author, k.pi, board, async (m, z) => {
		const plan = {
			op: "plan",
			rev: 0,
			phases: [
				{ title: "First", notes: "- [ ] verify" },
				{ title: "Second", refs: "architecture.md#data" },
			],
		};
		await assert.rejects(m.change!({ ...plan, phases: [plan.phases[0], { title: " " }] }, z));
		assert.equal((await m.list!({}, z)).length, 0);
		await m.change!(plan, z);
		await assert.rejects(m.change!(plan, z));
		assert.equal((await m.list!({}, z)).length, 2);
		const edit = { op: "progress", id: 1, rev: 1 };
		await assert.rejects(m.change!({ ...edit, status: "done" }, z));
		await assert.rejects(m.change!({ ...edit, status: "ready" }, z));
		await k.holding(other, k.pi, board, async (v, x) => {
			await assert.rejects(v.change!({ ...edit, status: "done", notes: "" }, x));
		});
		await m.change!({ ...edit, status: "doing", checkpoint: "Run tests" }, z);
		await assert.rejects(m.change!({ ...edit, status: "todo" }, z));
		await assert.rejects(m.change!({ ...edit, rev: 2, status: "done", step: 1, nextPhase: { id: 2, rev: 9 } }, z));
		assert.equal((await m.list!({}, z))[0].status, "doing");
		await m.change!({ ...edit, rev: 2, status: "done", step: 1, nextPhase: { id: 2, rev: 1 } }, z);
		assert.equal((await m.list!({}, z))[1].status, "doing");
		const [one] = await m.list!({}, z);
		assert.equal(one.activity?.length, 3);
		assert.equal(one.status, "done");
		assert.equal(one.claimedBy, "");
		assert.equal(one.stage, undefined);
		await m.change!({ op: "add", title: "Classic" }, z);
		await assert.rejects(m.change!({ ...edit, id: 3, status: "done" }, z));
		await k.holding(admin, k.pi, board, async (a, w) => {
			await a.direct!({ ...edit, id: 2, rev: 2, assignee: `person:${other.person}` }, w);
		});
		await assert.rejects(m.change!({ ...edit, id: 2, rev: 3, status: "doing" }, z));
		await k.holding(other, k.pi, board, async (v, x) => {
			await v.change!({ ...edit, id: 2, rev: 3, status: "doing" }, x);
		});
	});
});
it("records validation once with server timestamp and revision, never on a stale edit", async () => {
	const board = await k.thingIn(k.pi);
	const author = await k.person("Tester");
	await k.holding(author, k.pi, board, async (m, z) => {
		await m.change!({ op: "phase", title: "Tests" }, z);
		const e = { op: "progress", id: 1, rev: 1, validation: "13/13 passed" };
		await m.change!(e, z);
		await assert.rejects(m.change!({ ...e, validation: "stale" }, z));
		await m.change!({ op: "progress", id: 1, rev: 2, checkpoint: "Next step" }, z);
		const rows = (await m.list!({}, z))[0].activity!.filter((x) => x.action === "Validation");
		assert.equal(rows.length, 1);
		assert.equal(rows[0].text, "13/13 passed");
		assert.equal(rows[0].rev, 2);
		assert.ok(rows[0].at > 0);
	});
});
it("allows exactly one writing session to take over an unassigned phase, never classic or completed work", async () => {
	const board = await k.thingIn(k.pi);
	const author = await k.person("Planner");
	const places = [await k.workspace(ids.session("one")), await k.workspace(ids.session("two"))];
	const agents = places.map((p) => ids.session(p));
	for (const [i, session] of agents.entries())
		await k.role(places[i], places[i], { kind: "agent", session }, "editor");
	for (const session of agents) await k.role(k.pi, board, { kind: "agent", session }, "participant");
	await k.holding(author, k.pi, board, async (m, z) => {
		await m.change!({ op: "phase", title: "Resume", status: "doing" }, z);
		await m.change!({ op: "phase", title: "Finished", status: "done" }, z);
		await m.change!({ op: "add", title: "Classic" }, z);
		const claim = { op: "claimPhase", id: 1, rev: 1 };
		await assert.rejects(m.change!(claim, z));
		const hold = async (i: number) => await k.holders([{ kind: "worker", session: agents[i] }], places[i], board);
		const first = await hold(0),
			second = await hold(1);
		try {
			const a = first.held[0],
				b = second.held[0];
			for (const edit of [
				{ ...claim, id: 2 },
				{ ...claim, id: 3 },
				{ ...claim, assignee: "agent:other" },
				{ ...claim, notes: "replace" },
			])
				await assert.rejects(a.ref.change!(edit, a.ctx));
			const results = await Promise.allSettled([a, b].map((h) => h.ref.change!(claim, h.ctx)));
			assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
			const [winner, other] = results[0].status === "fulfilled" ? [a, b] : [b, a];
			const [c] = await m.list!({}, z);
			assert.equal(c.rev, 2);
			assert.equal(c.status, "doing");
			assert.equal(c.activity?.at(-1)?.action, "Phase claimed");
			assert.equal(c.activity?.at(-1)?.by, c.updatedBy);
			await assert.rejects(other.ref.change!({ ...claim, rev: 2 }, other.ctx));
			const progress = { op: "progress", id: 1, rev: 2, checkpoint: "Resumed" };
			await assert.rejects(m.change!(progress, z));
			await assert.rejects(other.ref.change!(progress, other.ctx));
			await winner.ref.change!(progress, winner.ctx);
			assert.equal((await m.list!({}, z))[0].checkpoint, "Resumed");
		} finally {
			await first.release();
			await second.release();
		}
	});
});
it("keeps global phase IDs, rejects duplicate tickets and cross-plan advances, binds one visible session without granting assignment", async () => {
	const board = await k.thingIn(k.pi);
	const admin = await k.person("Admin");
	const reader = await k.person("Reader");
	const place = await k.workspace(ids.session("project"));
	const session = ids.session(place);
	await k.role(place, place, { kind: "agent", session }, "editor");
	await k.role(place, place, { kind: "person", person: admin.person }, "admin");
	await k.role(place, place, { kind: "person", person: reader.person }, "none");
	await k.role(k.pi, board, { kind: "person", person: admin.person }, "admin");
	await k.role(k.pi, board, { kind: "agent", session }, "participant");
	await k.holding(admin, k.pi, board, async (m, z) => {
		await m.change!({ op: "phase", title: "Original" }, z);
		const item = { op: "item", workItem: "PROJ-42", itemTitle: "Payment", title: "Gateway" };
		const race = await Promise.allSettled([m.change!(item, z), m.change!(item, z)]);
		assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
		await assert.rejects(m.change!({ ...item, workItem: "proj-42" }, z));
		await m.change!({ ...item, workItem: "PROJ-43" }, z);
		await assert.rejects(
			m.change!({ op: "progress", id: 2, rev: 1, status: "done", nextPhase: { id: 3, rev: 1 } }, z),
		);
		const link = { op: "linkItem", id: 2, rev: 1, linkedSession: `agent:${session}`, expectedBranch: "PROJ-42" };
		await assert.rejects(m.change!(link, z));
		await assert.rejects(m.direct!({ ...link, linkedSession: "agent:unknown" }, z));
		await m.direct!(link, z);
		await assert.rejects(m.direct!(link, z));
		await assert.rejects(m.direct!({ ...link, id: 3 }, z));
		await k.holding(reader, k.pi, board, async (r, x) => {
			assert.equal((await r.list!({}, x))[1].linkedSession, "unavailable");
		});
		await k.holding({ kind: "worker", session }, place, board, async (w, x) => {
			await assert.rejects(w.change!({ op: "progress", id: 2, rev: 2, checkpoint: "attempt" }, x));
			await w.change!({ op: "plan", rev: 3, phases: [{ title: "Test" }, { title: "Deploy" }] }, x);
			await w.change!({ op: "phase", workItem: "", title: "Roadmap" }, x);
		});
		const rows = await m.list!({}, z);
		assert.deepEqual(
			rows.map((c) => c.workItem),
			[undefined, "PROJ-42", "PROJ-43", "PROJ-42", "PROJ-42", undefined],
		);
		assert.equal(rows[1].assignee, undefined);
		assert.equal(rows[1].status, "todo");
		assert.equal(rows[1].linkedSession, link.linkedSession);
	});
});

it("links visible project sessions without requiring a board role or exposing hidden sessions", () => {
	const child = { kind: "pi.sessions.session", workspace: "visible", name: "PROJ-1", presence: { kind: "present" } };
	const children = [
		child,
		{ ...child, workspace: "hidden", presence: { kind: "inert" } },
		{ ...child, workspace: "sibling", kind: "pi.coding.project" },
	];
	const people = [{ kind: "agent" as const, key: "agent:other", name: "Other", label: "Other" }];
	assert.deepEqual(
		chatCandidates(people, true, children).map((p) => p.key),
		["agent:visible"],
	);
	assert.deepEqual(chatCandidates(people, true, children.slice(1)), []);
	assert.deepEqual(chatCandidates(people, false, children), people);
});
it("serializes auto IDs, keeps them stable, validates branches and accepts shared or disabled Git", async () => {
	const board = await k.thingIn(k.pi);
	const author = await k.person("Planner");
	await k.holding(author, k.pi, board, async (m, z) => {
		const create = { op: "item", itemTitle: "Bonuri și garanții", title: "Design", rev: 0 };
		const race = await Promise.allSettled([m.change!(create, z), m.change!(create, z)]);
		assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
		await assert.rejects(m.change!({ ...create, workItem: "WI-002" }, z));
		await m.change!({ ...create, rev: 1 }, z);
		await assert.rejects(m.change!({ ...create, rev: 2, expectedBranch: "bad..ref" }, z));
		for (const [i, expectedBranch] of ["main", "main", ""].entries())
			await m.change!({ ...create, rev: i + 2, expectedBranch }, z);
		await m.change!({ op: "progress", id: 1, rev: 1, title: "New phase title" }, z);
		assert.deepEqual(
			(await m.list!({}, z)).map((c) => [c.workItem, c.expectedBranch]),
			[
				["WI-001", "feature/bonuri-si-garantii"],
				["WI-002", "feature/bonuri-si-garantii-2"],
				["WI-003", "main"],
				["WI-004", "main"],
				["WI-005", ""],
			],
		);
	});
});
it("links only the calling creator, refusing stale, forged, occupied and competing links atomically", async () => {
	const board = await k.thingIn(k.pi);
	const author = await k.person("Admin");
	const places = [await k.workspace(ids.session("creator")), await k.workspace(ids.session("other"))];
	const agents = places.map((p) => ids.session(p));
	for (const [i, session] of agents.entries()) {
		await k.role(places[i], places[i], { kind: "agent", session }, "editor");
		await k.role(k.pi, board, { kind: "agent", session }, "participant");
	}
	await k.holding(author, k.pi, board, async (m, z) => {
		const link = { op: "linkSelf", id: 1, rev: 1 };
		await assert.rejects(m.change!(link, z));
		await k.holding({ kind: "worker", session: agents[0] }, places[0], board, async (w, x) => {
			const item = { op: "item", itemTitle: "Payments", title: "Design", rev: 0, expectedBranch: "feature/pay" };
			await w.change!(item, x);
			await k.holding({ kind: "worker", session: agents[1] }, places[1], board, async (other, y) => {
				await assert.rejects(other.change!(link, y));
			});
			await assert.rejects(w.change!({ ...link, rev: 0 }, x));
			await assert.rejects(w.change!({ ...link, linkedSession: `agent:${agents[1]}` }, x));
			await assert.rejects(w.change!({ ...link, expectedBranch: "main" }, x));
			await w.change!(link, x);
			const root = (await w.list!({}, x))[0];
			assert.equal(root.rev, 2);
			assert.equal(root.linkedSession, `agent:${agents[0]}`);
			assert.equal(root.expectedBranch, "feature/pay");
			assert.equal(root.assignee, undefined);
			assert.equal(root.activity?.at(-1)?.action, "Creator session linked");
			const create = { ...item, op: "createLinked", rev: 1 };
			await assert.rejects(w.change!(create, x));
			assert.equal((await w.list!({}, x)).length, 1);
			await k.holding({ kind: "worker", session: agents[1] }, places[1], board, async (other, y) => {
				await assert.rejects(other.change!({ ...create, rev: 0 }, y));
				await assert.rejects(other.change!({ ...create, linkedSession: `agent:${agents[0]}` }, y));
				const results = await Promise.allSettled([other.change!(create, y), other.change!(create, y)]);
				assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
				await other.change!({ op: "phase", title: "Implement" }, y);
				const rows = await other.list!({}, y);
				assert.equal(rows.length, 3);
				assert.equal(rows[1].linkedSession, `agent:${agents[1]}`);
				assert.equal(rows[2].workItem, "WI-002");
			});
		});
	});
});
it("requires a present direct session child of the same project even with a board grant", () => {
	const own = { workspace: "self", parent: "home", present: true, kind: "pi.sessions.session" };
	const check = (info: typeof own) =>
		canLinkSelf("home", "pi.coding.project", "self", info, [
			{ kind: "agent", key: "agent:self", label: "Me", name: "Me" },
		]);
	assert.ok(canLinkSelf("home", "pi.coding.project", "self", own, []));
	for (const patch of [
		{ present: false },
		{ kind: "pi.coding.project" },
		{ workspace: "other" },
		{ parent: "elsewhere" },
	])
		assert.equal(check({ ...own, ...patch }), false);
	assert.equal(canLinkSelf("home", "pi.other", "self", own, []), false);
});
it("lets any writer append a note without changing fields or ownership, never to classic cards or stale revisions", async () => {
	const board = await k.thingIn(k.pi);
	const author = await k.person("Planner");
	const place = await k.workspace(ids.session("other"));
	const session = ids.session(place);
	await k.role(place, place, { kind: "agent", session }, "editor");
	await k.role(k.pi, board, { kind: "agent", session }, "participant");
	await k.holding(author, k.pi, board, async (m, z) => {
		await m.change!({ op: "phase", title: "Release", checkpoint: "Original" }, z);
		await m.change!({ op: "add", title: "Classic" }, z);
		await k.holding({ kind: "worker", session }, place, board, async (w, x) => {
			const note = { op: "note", id: 1, rev: 1, checkpoint: "Version is uncommitted" };
			for (const bad of [{ status: "done" }, { notes: "x" }, { checkpoint: " " }, { checkpoint: "x".repeat(501) }])
				await assert.rejects(w.change!({ ...note, ...bad }, x));
			await assert.rejects(w.change!({ ...note, id: 2 }, x));
			await w.change!(note, x);
			await assert.rejects(w.change!(note, x));
			await assert.rejects(w.change!({ op: "progress", id: 1, rev: 2, status: "doing" }, x));
			const card = (await w.list!({}, x))[0];
			assert.equal(card.checkpoint, "Original");
			assert.equal(card.status, "todo");
			assert.equal(card.assignee, undefined);
			assert.equal(card.rev, 2);
			assert.equal(card.activity?.at(-1)?.text, "Version is uncommitted");
			assert.match(brief([card]), /Note #1 .*Version is uncommitted/);
		});
	});
});
it("shows visible project sessions and the caller as assignees without widening who can be assigned", () => {
	const person = (key: string) => ({ key, kind: "agent" as const, name: key, label: key });
	const seen = visibleKeys([person("agent:roster")], [person("agent:child")], "worker:me");
	assert.deepEqual([...seen], ["agent:roster", "agent:child", "agent:me"]);
	assert.equal(seen.has("agent:hidden"), false);
	assert.equal(visibleKeys([], [], "person:revoked").size, 0);
});

it("moves a whole board through an export, into an empty board only, by its admin", async () => {
	const from = await k.thingIn(k.pi);
	const to = await k.thingIn(k.pi);
	const admin = await k.person("Admin");
	const writer = await k.person("Writer");
	for (const board of [from, to]) {
		await k.role(k.pi, board, { kind: "person", person: admin.person }, "admin");
		await k.role(k.pi, board, { kind: "person", person: writer.person }, "participant");
	}
	await k.holding(admin, k.pi, from, async (a, x) =>
		k.holding(admin, k.pi, to, async (b, y) =>
			k.holding(writer, k.pi, to, async (w) => {
				await a.setLanguage!({ language: "Romanian" }, x);
				await a.direct!(
					{ op: "phase", title: "Întâi", notes: "- [x] Pas\n- [ ] Altul", status: "doing", decision: "Da" },
					x,
				);
				await a.direct!({ op: "phase", title: "Second", assignee: `person:${admin.person}`, validation: "3/3" }, x);
				const cards = await a.list!({}, x);
				assert.equal(cards.length, 2);
				const file = toBackup({ cards, history: await a.records!({}, x), language: "Romanian" }, new Date());
				const read = fromBackup(file);
				assert.equal(w.restore, undefined);
				await assert.rejects(a.restore!(read, x), /already has cards|occupied/);
				await assert.rejects(b.restore!({ ...read, language: "Nope" }, y));
				await assert.rejects(b.restore!({ ...read, cards: [read.cards[0], read.cards[0]] }, y));
				await assert.rejects(b.restore!({ ...read, cards: [{ ...read.cards[0], id: 7 }] }, y));
				await assert.rejects(b.restore!({ ...read, cards: [{ ...read.cards[0], assignee: "<x>" }] }, y));
				assert.deepEqual(await b.list!({}, y), []);
				await b.restore!(read, y);
				assert.deepEqual(await b.list!({}, y), cards);
				assert.equal(await b.taskLanguage!({}, y), "Romanian");
				await b.direct!({ op: "phase", title: "Third" }, y);
				assert.equal((await b.list!({}, y)).at(-1)?.id, 3);
				assert.equal((await a.list!({}, x)).length, 2);
			}),
		),
	);
});
it("exports no hidden identity and refuses files that are not a board export", () => {
	const card = { id: 1, rev: 1, title: "A", notes: "", owner: "", status: "todo", claimedBy: "", updatedBy: "" };
	const file = toBackup(
		{
			cards: [{ ...card, assignee: "unavailable", linkedSession: "agent:s1" }],
			history: [],
			language: "Follow chat",
		},
		new Date(0),
	);
	assert.deepEqual(fromBackup(file).cards, [{ ...card, linkedSession: "agent:s1" }]);
	for (const bad of ["", "null", "[]", "{}", file.replace('"version": 1', '"version": 2')])
		assert.throws(() => fromBackup(bad));
});
