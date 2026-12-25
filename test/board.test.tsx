import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import {
	allow,
	constant,
	BACKGROUND_CONTEXT as context,
	type EpochMs,
	type FolderPath,
	invalid,
	type Party,
	partyKey,
	ShareList,
	type ShareRow,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FolderEntryOrder, FolderListing, type FolderRead } from "@earendil-works/pi-roam/v1/files";
import { FIRST_DEFAULTS, type SessionDefaults, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	type PageStandIns,
	pageStandIns,
	standIn,
	standInRows,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { PageView, usePageView } from "@earendil-works/pi-roam/v1/web";
import { fireEvent, waitFor } from "@testing-library/dom";
import { toBackup } from "../backup.ts";
import { Board, BoardView } from "../contract.ts";
import { messages } from "../messages.ts";
import { Initialize } from "../project-setup.tsx";
import { Setup } from "../setup-view.tsx";
import boardWeb from "../web.tsx";

const pi = ids.workspace("pi");
const board = ids.thing("c1", Board);

function Page() {
	return <PageView current page={usePageView()} />;
}

function member(party: Party, name: string, unnamed = false): ShareRow {
	return {
		party,
		partyKey: partyKey(party),
		name,
		unnamed,
		role: "participant",
		set: "participant",
		from: null,
		by: { kind: "system", as: "maker" },
		extras: [],
		extrasHere: [],
		owner: false,
		rowHere: true,
		opens: false,
		elevation: null,
	};
}
const roster = [
	member({ kind: "person", person: ids.person("alex1") }, "Alex"),
	member({ kind: "person", person: ids.person("alex2") }, "Alex"),
	member({ kind: "agent", session: ids.session("s1") }, "Test Agent"),
	member({ kind: "agent", session: ids.session("hidden") }, "", true),
];
let submitted: import("../contract.ts").Edit | undefined;
let page: PageStandIns;
let calls: number;
const failedRoster = "distinguishes a failed roster from an empty search";
const ticketTest =
	"switches between a new ticket, attention overview and the original roadmap without mixing phase lists";
const reuse = "recommends reusing a visible project board";
const multiple = "asks before choosing among multiple project boards";
let conflict = false;
const initTest = "requires explicit Hub creation in a new project";
const importTest = "imports an export into an empty board and offers export afterwards";
let restored: { cards: import("../contract.ts").Task[]; language: string } | undefined;
const ownerTest = "links a visible assigned session independently of the card";
const reinitTest = "offers the existing board when a project is initialized again";
const resumeTest = "proposes resume instructions for an existing project without writing";
beforeEach(async (t) => {
	if ([initTest, reinitTest, resumeTest].includes(t.name)) return;
	conflict = false;
	calls = 0;
	submitted = undefined;
	const language = standInValue<string>("Follow chat");
	const history = standInValue<import("../contract.ts").Registry>([]);
	const count = standInValue<import("../contract.ts").Task[]>([
		{
			id: 21,
			rev: 1,
			title: "Legacy sample",
			owner: "Alex",
			...(t.name === ownerTest ? { assignee: "agent:new-session" } : {}),
			notes: "",
			claimedBy: "",
			updatedBy: "",
			status: "todo",
		},
		{
			id: 22,
			rev: 1,
			title: "Departed",
			owner: "",
			assignee: "unavailable",
			notes: "Approved",
			claimedBy: "",
			updatedBy: "",
			status: "done",
		},
		{ id: 20, rev: 4, title: "Pilot sample", notes: "", claimedBy: "", updatedBy: "", owner: "", status: "ready" },
	]);
	if (t.name === importTest) count.set([]);
	page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind(
					[reuse, multiple, ticketTest, ownerTest].includes(t.name) ? "pi.coding.project" : "pi.things.pi",
				),
				name: "Root",
				children: [ticketTest, ownerTest].includes(t.name)
					? [
							{
								workspace: ids.workspace("new-session"),
								kind: ids.kind("pi.sessions.session"),
								name: "PROJ-23 · Checkout",
							},
							{
								workspace: ids.workspace("other"),
								kind: ids.kind("pi.coding.project"),
								name: "Other project",
							},
						]
					: [],
				things: [
					{ thing: board, kind: Board.name, name: "Visits", people: roster, ticks: ["read", "write"] },
					...(t.name === multiple
						? [{ thing: ids.thing("c2", Board), kind: Board.name, name: "Second board", ticks: ["read"] }]
						: []),
				],
			},
			serve: [
				standIn(Board, ({ self }) => ({
					language: () => language.watch(self),
					taskLanguage: async () => language.value,
					restore: async (e) => {
						restored = e;
						count.set(e.cards);
						return null;
					},
					setLanguage: async (e) => {
						language.set(e.language);
						return null;
					},
					cards: () => count.watch(self),
					history: () => history.watch(self),
					records: async () => [],
					pilot: async (ticket) => {
						assert.deepEqual(ticket, { id: 20, rev: 4, language: "Romanian" });
						calls++;
						return null;
					},
					score: async () => null,
					list: async () => count.value,
					next: async () => 0,
					direct: async (e) => {
						submitted = e;
						if (conflict) {
							count.set(
								count.value.map((c) =>
									c.id === e.id
										? {
												...c,
												rev: c.rev + 1,
												title: "Concurrent change",
												owner: "",
												assignee: "person:alex2",
											}
										: c,
								),
							);
							throw invalid("args", "kanban: conflict", { message: messages.message("conflict") });
						}
						if (e.op === "edit" && e.assignee)
							count.set(
								count.value.map((c) =>
									c.id === e.id ? { ...c, rev: c.rev + 1, owner: "", assignee: e.assignee } : c,
								),
							);
						return null;
					},
					change: async (e) => {
						if (e.op === "item") {
							submitted = e;
							count.set([
								...count.value,
								{
									id: 23,
									rev: 1,
									owner: "",
									creator: "test",
									claimedBy: "",
									updatedBy: "",
									status: "todo",
									title: e.title ?? "",
									notes: "",
									workItem: e.workItem,
									itemTitle: e.itemTitle,
									flag: "Needs input",
									checkpoint: "Pick a timeout",
								},
							]);
							return null;
						}
						if (e.op === "plan") {
							submitted = e;
							return null;
						}
						count.set([
							{
								id: 1,
								rev: 1,
								owner: "",
								claimedBy: "",
								updatedBy: "",
								notes: "",
								title: e.title ?? "",
								status: "todo",
							},
						]);
						return null;
					},
				})),
			],
			builtIns: ["things", "transcript", "mentions", "preferences"],
			facets: [{ name: "bogdannicaa.projecthub", facet: boardWeb }],
			address: `/w/${pi}/t/${board}?view=${BoardView}`,
		},
		context,
	);
	if (t.name === failedRoster) page.behavior.failHolds(ShareList, "Simulated roster failure");
	page.render(<Page />);
});
afterEach(() => page.close(context));
it("creates a card then loses write access", async () => {
	const add = await page.screen.findByText("＋ Add");
	assert.equal(page.screen.queryByText("+ New card"), null);
	await page.user.click(add);
	await page.user.type(page.screen.getByLabelText("Title"), "Test task");
	await page.user.click(page.screen.getByText("Save"));
	await page.screen.findByText("Test task");
	page.behavior.setTicks(board, ["read"]);
	await waitFor(() => assert.ok(page.screen.queryByText("＋ Add") === null));
	assert.deepEqual(page.errors, []);
});
it("simulates without launching, hides admin evaluation from participants", async () => {
	await page.user.click(await page.screen.findByLabelText("More"));
	await page.user.click(await page.screen.findByText("Dispatcher"));
	await page.screen.findByLabelText("Quota · Claude Pro");
	await page.screen.findByLabelText("Quota · ChatGPT Plus");
	assert.ok(page.screen.getByLabelText("Gemini").hasAttribute("disabled"));
	await page.screen.findByText("No validated model with confirmed availability.");
	await page.user.click(page.screen.getByText("Registry · 0"));
	assert.equal(page.screen.queryByText("Record evaluation"), null);
	assert.deepEqual(page.errors, []);
});
it("pilot requires admin and explicit confirmation of the saved revision", async () => {
	await page.user.click(await page.screen.findByText("Pilot sample"));
	assert.equal(page.screen.queryByText("Start analysis"), null);
	page.behavior.setTicks(board, ["read", "write", "orchestrate"]);
	const run = await page.screen.findByText("Start analysis");
	assert.ok(run.hasAttribute("disabled"));
	await page.user.click(page.screen.getByRole("checkbox"));
	await page.user.selectOptions(page.screen.getByLabelText("Report language · this stage only"), "Romanian");
	assert.ok(run.hasAttribute("disabled"));
	await page.user.click(page.screen.getByRole("checkbox"));
	await page.user.click(run);
	await waitFor(() => assert.equal(calls, 1));
	assert.deepEqual(page.errors, []);
});
it("selects by name and type, distinguishes duplicates, omits hidden identities and saves only the stable key", async () => {
	page.behavior.setTicks(board, ["read", "write", "orchestrate"]);
	await page.user.click(await page.screen.findByText("＋ Add"));
	await page.user.type(page.screen.getByLabelText("Title"), "Item");
	const list = (await page.screen.findByLabelText("Assign to")) as HTMLSelectElement;
	await page.screen.findByText("Alex · Person · alex1");
	assert.equal(list.options.length, 4);
	const query = page.screen.getByLabelText("Search by name");
	await page.user.type(query, "alex");
	assert.equal(list.options.length, 3);
	await page.user.selectOptions(page.screen.getByLabelText("Type"), "agent");
	assert.ok(page.screen.getByText("No matching people or session agents."));
	await page.user.clear(query);
	assert.equal(list.options.length, 2);
	await page.user.selectOptions(list, "agent:s1");
	await page.user.click(page.screen.getByText("Save"));
	await waitFor(() => assert.equal(submitted?.assignee, "agent:s1"));
	assert.equal(submitted?.owner, undefined);
	assert.equal(submitted?.status, "todo");
	assert.equal(calls, 0);

	assert.deepEqual(page.errors, []);
});
it("legacy labels never auto-match; cancelling discards reassignment and missing members are unavailable", async () => {
	page.behavior.setTicks(board, ["read", "write", "orchestrate"]);
	await page.screen.findByText("Unavailable");
	await page.user.click(page.screen.getByText("Legacy sample"));
	const list = (await page.screen.findByLabelText("Assign to")) as HTMLSelectElement;
	assert.equal(list.value, "legacy");
	await page.user.selectOptions(list, "person:alex2");
	await page.user.click(page.screen.getByText("Close"));
	assert.equal(submitted, undefined);
	await page.user.click(page.screen.getByText("Legacy sample"));
	assert.equal((page.screen.getByLabelText("Assign to") as HTMLSelectElement).value, "legacy");
	await page.user.selectOptions(page.screen.getByLabelText("Assign to"), "");
	await page.user.click(page.screen.getByText("Save"));
	await waitFor(() => assert.equal(submitted?.assignee, ""));

	assert.deepEqual(page.errors, []);
});
it("requires explicit release before resume and permits clearing a masked assignment", async () => {
	page.behavior.setTicks(board, ["read", "write", "orchestrate"]);
	await page.user.click(await page.screen.findByText("Departed"));
	assert.equal(page.screen.queryByText(/Resume from approved/), null);
	assert.ok(page.screen.getByText(/Clear assignee and release/));
	const list = page.screen.getByLabelText("Assign to") as HTMLSelectElement;
	assert.equal(list.value, "unavailable");
	await page.user.selectOptions(list, "");
	await page.user.click(page.screen.getByText("Save"));
	await waitFor(() => assert.equal(submitted?.assignee, ""));
	assert.equal(submitted?.status, "done");

	assert.deepEqual(page.errors, []);
});
async function admin() {
	page.behavior.setTicks(board, ["read", "write", "orchestrate"]);
	await page.screen.findByText("Legacy sample");
}
async function finish() {
	assert.deepEqual(page.errors, []);
}
it(failedRoster, async () => {
	await admin();
	await page.user.click(page.screen.getByText("Legacy sample"));
	await page.screen.findByText(/Could not load workspace members/);
	assert.equal(page.screen.queryByText(/No matching people/), null);
	await finish();
});
it("shows a rejected save and reloads the winning revision without overwriting it", async () => {
	await admin();
	conflict = true;
	await page.user.click(page.screen.getByText("Legacy sample"));
	await page.user.selectOptions(await page.screen.findByLabelText("Assign to"), "agent:s1");
	await page.user.click(page.screen.getByText("Save"));
	await page.screen.findByText(/This card changed\. Reopen/);
	assert.equal((page.screen.getByLabelText("Title") as HTMLInputElement).value, "Legacy sample");
	await page.user.click(page.screen.getByText("Reload card"));
	await page.screen.findByDisplayValue("Concurrent change");
	assert.equal((page.screen.getByLabelText("Assign to") as HTMLSelectElement).value, "person:alex2");
	assert.equal(submitted?.rev, 1);
	await finish();
});
it("reopens the saved selection after renaming the session", async () => {
	await admin();
	await page.user.click(page.screen.getByText("Legacy sample"));
	await page.user.selectOptions(await page.screen.findByLabelText("Assign to"), "agent:s1");
	await page.user.click(page.screen.getByText("Save"));
	await page.screen.findByText("Test Agent");
	page.behavior.setPeople(
		board,
		roster.map((r) => (r === roster[2] ? { ...r, name: "New name" } : r)),
	);
	await page.screen.findByText("New name");
	await page.user.click(page.screen.getByText("Legacy sample"));
	await page.user.click(page.screen.getByText("Reload card"));
	const list = page.screen.getByLabelText("Assign to") as HTMLSelectElement;
	assert.equal(list.value, "agent:s1");
	assert.match(list.selectedOptions[0].text, /New name/);
	await finish();
});
it("uses only keyboard focus, search, type, selection and submit (native select default simulated in jsdom)", async () => {
	await admin();
	const tabTo = async (target: HTMLElement) => {
		for (let i = 0; i < 35 && target.ownerDocument.activeElement !== target; i++) await page.user.tab();
		assert.ok(target.ownerDocument.activeElement === target, `Tab did not reach ${target.tagName}`);
	};
	// jsdom/user-event does not implement a browser's arrow-key default for select.
	// Supply only that default, on the focused native control, unless the application cancels it.
	const down = async (label: string) => {
		const select = page.screen.getByLabelText(label) as HTMLSelectElement;
		await page.user.tab();
		assert.ok(select.ownerDocument.activeElement === select);
		const win = select.ownerDocument.defaultView!;
		const nativeStep = (event: KeyboardEvent) => {
			if (event.target !== select || event.key !== "ArrowDown" || event.defaultPrevented) return;
			const next = Array.from(select.options).find((o) => o.index > select.selectedIndex && !o.disabled);
			if (!next) return;
			select.selectedIndex = next.index;
			select.dispatchEvent(new win.Event("input", { bubbles: true }));
			select.dispatchEvent(new win.Event("change", { bubbles: true }));
		};
		win.addEventListener("keydown", nativeStep);
		try {
			await page.user.keyboard("{ArrowDown}");
		} finally {
			win.removeEventListener("keydown", nativeStep);
		}
		return select;
	};
	await tabTo(page.screen.getByText("＋ Add"));
	await page.user.keyboard("{Enter}");
	await tabTo(await page.screen.findByLabelText("Title"));
	await page.user.keyboard("Keyboard card");
	await tabTo(page.screen.getByLabelText("Search by name"));
	await page.user.keyboard("alex{Enter}");
	assert.equal(submitted, undefined);
	assert.equal((await down("Type")).value, "person");
	const selected = await down("Assign to");
	assert.equal(selected.options.length, 3);
	assert.equal(selected.value, "person:alex1");
	await tabTo(page.screen.getByText("Save"));
	await page.user.keyboard("{Enter}");
	await waitFor(() => assert.equal(submitted?.assignee, "person:alex1"));
	assert.equal(calls, 0);
	await page.screen.findByText("＋ Add");
	assert.deepEqual(page.errors, []);
});
it("shows a lean board with optional views and editable checklist", async () => {
	await admin();
	assert.ok(page.screen.getByRole("region", { name: "Planned" }));
	assert.equal(page.screen.getAllByRole("region").length, 3);
	await page.user.click(page.screen.getByText("Plan"));
	await page.screen.findByText("Implementation plan");
	await page.user.click(page.screen.getByText("Board"));
	await page.user.click(page.screen.getByText("＋ Add"));
	await page.user.type(page.screen.getByLabelText("Title"), "Phase");
	await page.user.type(page.screen.getByLabelText("Description and progress"), "- [[ ] Check");
	await page.user.click(await page.screen.findByRole("checkbox", { name: "Check" }));
	await page.user.click(page.screen.getByText("Save"));
	await waitFor(() => assert.equal(submitted?.op, "phase"));
	assert.equal(submitted?.notes, "- [x] Check");
	assert.equal(calls, 0);
	await page.user.click(await page.screen.findByLabelText("More"));
	await page.user.click(page.screen.getByText("Context"));
	await page.screen.findByText("Copy handoff");
	assert.deepEqual(page.errors, []);
});
it("imports only confirmed Markdown headings, not the document body", async () => {
	await admin();
	await page.user.click(page.screen.getByText("Plan"));
	await page.user.click(page.screen.getByText("Link Markdown phases"));
	const input = page.screen.getByLabelText("Local plan") as HTMLInputElement;
	const win = input.ownerDocument.defaultView!;
	await page.user.upload(
		input,
		new win.File(["# Goal\n## Design\nPrivate body\n## Code\ntext"], "roadmap.md", { type: "text/markdown" }),
	);
	await page.user.click(await page.screen.findByLabelText("Design"));
	assert.equal(submitted, undefined);
	await page.user.click(page.screen.getByText("Add 1 phase"));
	await waitFor(() => assert.deepEqual(submitted?.phases, [{ title: "Code", refs: "roadmap.md#Code" }]));
	assert.deepEqual(page.errors, []);
});
it("switches appearance locally without writing the board or losing a draft", async () => {
	const theme = (await page.screen.findByLabelText("Appearance")) as HTMLSelectElement;
	const root = theme.closest("[data-theme]");
	assert.equal(root?.getAttribute("data-theme"), "system");
	await page.user.click(await page.screen.findByText("＋ Add"));
	await page.user.type(page.screen.getByLabelText("Title"), "Draft");
	for (const mode of ["dark", "light", "system"]) {
		await page.user.selectOptions(theme, mode);
		assert.equal(root?.getAttribute("data-theme"), mode);
		assert.equal(theme.ownerDocument.defaultView?.localStorage.getItem("bogdannicaa.projecthub.appearance"), mode);
		assert.ok(page.screen.getByDisplayValue("Draft"));
	}
	assert.equal(submitted, undefined);
	assert.equal(calls, 0);
	assert.deepEqual(page.errors, []);
});
it("records a validation on request and keeps the selected architecture file local", async () => {
	await admin();
	await page.user.click(page.screen.getByText("＋ Add"));
	await page.user.type(page.screen.getByLabelText("Title"), "Phase");
	await page.user.click(page.screen.getByText("Related context"));
	await page.user.type(page.screen.getByLabelText("New validation result (optional)"), "3 tests passed");
	await page.user.click(page.screen.getByText("Save"));
	await waitFor(() => assert.equal(submitted?.validation, "3 tests passed"));
	await page.user.click(await page.screen.findByLabelText("More"));
	await page.user.click(page.screen.getByText("Context"));
	const input = page.screen.getByLabelText("Explore local Markdown") as HTMLInputElement;
	const win = input.ownerDocument.defaultView!;
	await page.user.upload(
		input,
		new win.File(["# Internal\nnot for sharing"], "architecture.md", { type: "text/markdown" }),
	);
	const text = await page.screen.findByText(/Architecture \(local\): architecture.md/);
	assert.doesNotMatch(text.textContent ?? "", /not for sharing/);
	await page.user.upload(input, new win.File(["# Plan"], "plan.md", { type: "text/markdown" }));
	await waitFor(() => assert.equal(page.screen.queryByText(/Architecture \(local\)/), null));
	assert.deepEqual(page.errors, []);
});
it("previews setup locally and resets confirmation on a new report", async () => {
	await admin();
	await page.user.click(page.screen.getByLabelText(/^More/));
	await page.user.click(page.screen.getByText("Project setup"));
	await page.screen.findByText(/Not stored in a project/);
	const input = page.screen.getByLabelText("Discovery JSON (optional)");
	await page.user.click(input);
	await page.user.paste(JSON.stringify({ mode: "Non-invasive", markers: [] }));
	await page.user.click(page.screen.getByLabelText("This is a new, empty project"));
	page.screen.getByText("Recommended mode: Starter");
	await page.user.clear(input);
	await page.user.paste("bad");
	page.screen.getByText(/Invalid report/);
	page.screen.getByText("Recommended mode: Non-invasive");
	await page.user.click(page.screen.getByText("Clear preview"));
	assert.equal(calls, 0);
	assert.deepEqual(page.errors, []);
});
for (const name of [reuse, multiple])
	it(name, async () => {
		await admin();
		await page.user.click(page.screen.getByLabelText(/^More/));
		await page.user.click(page.screen.getByText("Project setup"));
		await page.screen.findByText(name === reuse ? /One visible project board/ : /2 visible project boards/);
		assert.equal(calls, 0);
		assert.deepEqual(page.errors, []);
	});

async function projectPage(hasBoard: boolean) {
	const defaults = standInValue<SessionDefaults>({
		...FIRST_DEFAULTS,
		location: { kind: "folder", location: { folder: "/demo" as FolderPath, machine: "dev" as MachineId } },
	});
	const entries = standInRows("root-preview", FolderEntryOrder, [
		{ path: "/demo/CLAUDE.md", name: "CLAUDE.md", size: 1, modified: 1 as EpochMs, bucket: 1, kind: "file" },
	]);
	const status = standInValue<FolderRead>({ kind: "read", count: 1 });
	const inspected: string[] = [];
	page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.coding.project"),
				name: "Demo",
				things: [
					{
						thing: ids.thing("d", SessionDefaultsKind),
						kind: SessionDefaultsKind.name,
						name: "Defaults",
						ticks: ["read"],
					},
					...(hasBoard ? [{ thing: board, kind: Board.name, name: "Roadmap", ticks: ["read"] }] : []),
				],
			},
			serve: [
				standIn(SessionDefaultsKind, ({ self }) => ({
					defaults: () => defaults.watch(self),
					setFields: async () => defaults.value,
				})),
				entries,
				{
					serve(host) {
						host.serve(
							FolderListing,
							({ path }, _params, _admitted, self) => {
								inspected.push(path);
								return {
									// The contract takes watchable state here, not functions: a function leaves the page loading.
									entries: entries.list(self, "entries", { first: 200 }).value,
									status: status.watch(self),
									more: async () => null,
									refresh: async () => null,
								};
							},
							{ admit: () => constant(allow({ access: "read" as const })) },
						);
					},
				},
			],
			builtIns: ["things", "transcript", "mentions", "preferences"],
			facets: [{ name: "bogdannicaa.projecthub", facet: boardWeb }],
		},
		context,
	);
	return inspected;
}
it(initTest, async () => {
	const inspected = await projectPage(false);
	let state: { kind: string; name?: string } | undefined;
	page.render(
		<Initialize
			workspace={pi}
			blocked={false}
			onState={(s) => {
				state = s;
			}}
		/>,
	);
	const radio = await page.screen.findByLabelText(/Create Project Hub here/);
	assert.equal(state?.kind, "missing");
	const discover = await page.screen.findByText("Discover");
	assert.deepEqual(inspected, []);
	await page.user.click(discover);
	await page.screen.findByText("Root preview · Non-invasive");
	assert.deepEqual(inspected, ["/demo"]);
	await page.user.click(radio);
	await waitFor(() => assert.equal(state?.kind, "ready"));
	assert.equal(state?.name, "Project Hub");
	assert.deepEqual(page.errors, []);
});
it(reinitTest, async () => {
	await projectPage(true);
	let state: { kind: string; name?: string } | undefined;
	page.render(
		<Initialize
			workspace={pi}
			blocked={false}
			onState={(s) => {
				state = s;
			}}
		/>,
	);
	const link = await page.screen.findByText("Roadmap");
	assert.ok(link.getAttribute("href")?.includes(board));
	page.screen.getByText("Reuse the existing board");
	assert.equal(page.screen.queryByLabelText(/Create Project Hub here/), null);
	assert.equal(state?.kind, "missing");
	await page.user.click(page.screen.getByLabelText(/separate standard board/));
	await waitFor(() => assert.equal(state?.kind, "ready"));
	assert.equal(state?.name, "Board");
	assert.deepEqual(page.errors, []);
});
it(resumeTest, async () => {
	const inspected = await projectPage(true);
	page.render(<Setup workspace={pi} thing={board} write={false} />);
	await page.user.click(await page.screen.findByText("Discover"));
	await page.screen.findByText(/Append this text to the existing CLAUDE\.md/);
	page.screen.getByText(/equal to "Demo"/);
	await page.screen.findByText(/No visible native Instructions/);
	page.screen.getByText(/Optional · Project/);
	assert.equal(page.screen.getAllByText("Copy resume instructions").length, 2);
	assert.deepEqual(inspected, ["/demo"]);
	assert.deepEqual(page.errors, []);
});
it(importTest, async () => {
	page.behavior.setTicks(board, ["read", "write", "orchestrate"]);
	await page.user.click(await page.screen.findByLabelText("More"));
	await page.user.click(page.screen.getByText("Project setup"));
	const box = await page.screen.findByLabelText("Or paste it");
	fireEvent.change(box, { target: { value: "nope" } });
	await page.screen.findByText("This is not a Project Hub export.");
	const card = { id: 1, rev: 3, title: "Moved", notes: "", owner: "", status: "todo", claimedBy: "", updatedBy: "" };
	const file = toBackup({ cards: [card], history: [], language: "Romanian" }, new Date(0));
	fireEvent.change(box, { target: { value: file } });
	await page.user.click(await page.screen.findByText("Import 1 card"));
	await page.screen.findByText("Export to file");
	assert.deepEqual(restored?.cards, [card]);
	assert.equal(restored?.language, "Romanian");
	assert.deepEqual(page.errors, []);
});
it(ownerTest, async () => {
	const link = await page.screen.findByRole("link", { name: "Open chat: PROJ-23 · Checkout" });
	assert.match(link.getAttribute("href") ?? "", /\/w\/new-session/);
	assert.equal(link.closest("button"), null);
	assert.equal(page.screen.getByText("Unavailable").closest("a"), null);
	link.addEventListener("click", (e: Event) => e.preventDefault());
	await page.user.click(link);
	assert.equal(page.screen.queryByLabelText("Title"), null);
	await page.user.click(page.screen.getByText("Legacy sample"));
	await page.screen.findByDisplayValue("Legacy sample");
	assert.deepEqual(page.errors, []);
});
it("switches lanes beside a chat and closes the More menu from outside", async () => {
	const tab = await page.screen.findByRole("button", { name: /^Show Planned/ });
	assert.equal(tab.getAttribute("aria-pressed"), "true");
	assert.match(tab.getAttribute("aria-label") ?? "", /contains the focus card/);
	await page.user.click(page.screen.getByRole("button", { name: /^Show Done/ }));
	assert.equal(page.screen.getByRole("region", { name: "Done" }).getAttribute("data-on"), "true");
	assert.equal(page.screen.getByRole("region", { name: "Planned" }).getAttribute("data-on"), "false");
	const more = page.screen.getByLabelText("More");
	const menu = more.closest("details") as HTMLDetailsElement;
	await page.user.click(more);
	assert.equal(menu.open, true);
	await page.user.click(page.screen.getByText("Project Hub"));
	assert.equal(menu.open, false);
	assert.deepEqual(page.errors, []);
});
it(ticketTest, async () => {
	await admin();
	await page.user.click(await page.screen.findByText("Overview"));
	await page.user.click(page.screen.getByText("＋ New work item"));
	for (const [label, text] of [
		["Ticket key", "PROJ-23"],
		["Work item title", "Checkout"],
		["First phase", "Gateway"],
	])
		await page.user.type(page.screen.getByLabelText(label), text);
	await page.user.click(page.screen.getByText("Create work item"));
	await page.screen.findByText("Gateway");
	assert.equal(submitted?.workItem, "PROJ-23");
	assert.equal(page.screen.queryByText("Legacy sample"), null);
	await page.user.click(page.screen.getByText("Overview"));
	await page.screen.findByText("Needs your attention");
	page.screen.getByText("Checkout");
	await page.user.click(page.screen.getByText("Session & branch"));
	const chatSelect = page.screen.getByLabelText("Linked chat") as HTMLSelectElement;
	await waitFor(() => assert.ok(Array.from(chatSelect.options).some((o) => o.value === "agent:new-session")));
	assert.ok(!Array.from(chatSelect.options).some((o) => o.value === "agent:other"));
	await page.user.selectOptions(chatSelect, "agent:new-session");
	assert.equal((page.screen.getByLabelText("Expected branch (optional)") as HTMLInputElement).value, "PROJ-23");
	await page.user.click(page.screen.getByText("Save link"));
	await waitFor(() => assert.equal(submitted?.op, "linkItem"));
	assert.equal(submitted?.linkedSession, "agent:new-session");
	assert.equal(submitted?.expectedBranch, "PROJ-23");
	assert.equal(submitted?.rev, 1);
	await page.user.click(page.screen.getByText("Plan"));
	assert.equal(page.screen.queryByText("Legacy sample"), null);
	await page.user.selectOptions(page.screen.getByLabelText("Work item"), "Main roadmap");
	await page.user.click(page.screen.getByText("Board"));
	await page.screen.findByText("Legacy sample");
	assert.equal(page.screen.queryByText("Gateway"), null);
	assert.deepEqual(page.errors, []);
});
it("previews a personal ticket without Jira, supports project prefix, manual override and no Git", async () => {
	await page.user.click(await page.screen.findByText("Overview"));
	await page.user.click(page.screen.getByText("＋ New work item"));
	await page.user.type(page.screen.getByLabelText("Work item title"), "Plăți noi");
	await page.user.type(page.screen.getByLabelText("First phase"), "Design");
	const field = page.screen.getByLabelText("Suggested branch") as HTMLInputElement;
	assert.equal(field.value, "feature/plati-noi");
	await page.user.click(page.screen.getByLabelText(/Include project name/));
	assert.equal(field.value, "feature/root-plati-noi");
	await page.user.clear(field);
	await page.user.type(field, "fix/payment");
	assert.equal(field.value, "fix/payment");
	await page.user.click(page.screen.getByLabelText("No Git branch"));
	assert.equal(calls, 0);
	await page.user.click(page.screen.getByText("Create work item"));
	await page.screen.findByText("Design");
	assert.equal(submitted?.workItem, "WI-001");
	assert.equal(submitted?.expectedBranch, "");
	assert.equal(submitted?.rev, 3);
	assert.deepEqual(page.errors, []);
});
