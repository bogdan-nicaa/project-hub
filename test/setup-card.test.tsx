import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { Board } from "../contract.ts";
import { instructionsCard, instructionsTool } from "../instructions-card.tsx";
import { setupCard, setupTool } from "../setup-card.tsx";
import web from "../web.tsx";

const project = ids.workspace("demo");
const session = ids.session("chat");
const board = ids.thing("hub", Board);
const rules = ids.thing("rules", InstructionsKind);
for (const mode of ["empty", "existing", "moved", "denied", "unreadable"] as const)
	it(`chat setup: ${mode}`, async (t) => {
		const page = await pageStandIns(
			{
				tree: {
					workspace: ids.workspace("root"),
					kind: ids.kind("pi.things.pi"),
					name: "Root",
					children: [
						{
							workspace: project,
							kind: ids.kind("pi.coding.project"),
							name: "Demo",
							makes: mode === "denied" ? [] : [Board.name],
							things:
								mode === "existing" || mode === "unreadable"
									? [
											{
												thing: board,
												kind: Board.name,
												name: "Roadmap",
												ticks: mode === "existing" ? ["read"] : ["language"],
											},
										]
									: [],
							children: [{ workspace: session, kind: ids.kind("pi.sessions.session"), name: "Chat" }],
						},
					],
				},
				builtIns: ["things", "transcript", "mentions", "preferences"],
				facets: [{ name: "bogdannicaa.projecthub", facet: web }],
				answers: (c) => (c.method === "makeThing" ? { thing: board } : undefined),
			},
			context,
		);
		t.after(() => page.close(context));
		const Item = setupCard.item!;
		page.render(
			<Item
				call={{
					session,
					name: setupTool,
					status: "done",
					args: { kind: "cut", text: "{}" },
					subject: { action: "manual", workspace: mode === "moved" ? "other" : project },
				}}
			/>,
		);
		const makes = () => page.log.calls.filter((c) => c.method === "makeThing");
		if (mode === "empty") {
			const button = await page.screen.findByText("Create Project Hub");
			assert.equal(makes().length, 0);
			await page.user.click(button);
			await page.screen.findByText(/Created\. Check/);
			assert.equal(makes().length, 1);
			assert.equal(makes()[0].params.workspace, project);
			assert.deepEqual(makes()[0].args, { kind: Board.name, name: "Project Hub", input: {} });
		} else {
			await page.screen.findByText(
				mode === "existing"
					? "Open Roadmap"
					: mode === "moved"
						? /unavailable or changed/
						: mode === "unreadable"
							? /Check existing project boards/
							: /Ask a project editor/,
			);
			assert.equal(page.screen.queryByText("Create Project Hub"), null);
			assert.equal(makes().length, 0);
		}
		assert.deepEqual(page.errors, []);
	});

for (const mode of ["new", "existing", "moved", "denied"] as const)
	it(`instructions card: ${mode}`, async (t) => {
		const page = await pageStandIns(
			{
				tree: {
					workspace: ids.workspace("root"),
					kind: ids.kind("pi.things.pi"),
					name: "Root",
					children: [
						{
							workspace: project,
							kind: ids.kind("pi.coding.project"),
							name: "Demo",
							makes: mode === "denied" ? [] : [InstructionsKind.name],
							things:
								mode === "existing"
									? [{ thing: rules, kind: InstructionsKind.name, name: "Rules", ticks: ["read"] }]
									: [],
							children: [{ workspace: session, kind: ids.kind("pi.sessions.session"), name: "Chat" }],
						},
					],
				},
				builtIns: ["things", "transcript", "mentions", "preferences"],
				facets: [{ name: "bogdannicaa.projecthub", facet: web }],
				answers: (c) => (c.method === "makeThing" ? { thing: rules } : undefined),
			},
			context,
		);
		t.after(() => page.close(context));
		const Item = instructionsCard.item!;
		page.render(
			<Item
				call={{
					session,
					name: instructionsTool,
					status: "done",
					args: { kind: "cut", text: "{}" },
					subject: { text: "Draft rules", workspace: mode === "moved" ? "other" : project },
				}}
			/>,
		);
		const makes = () => page.log.calls.filter((c) => c.method === "makeThing");
		if (mode === "new") {
			const field = await page.screen.findByLabelText("Instructions text");
			await page.user.clear(field);
			await page.user.type(field, "Reviewed rules");
			assert.equal(makes().length, 0);
			await page.user.click(page.screen.getByText("Add Instructions"));
			await page.screen.findByText(/Added\./);
			assert.equal(makes().length, 1);
			assert.equal(makes()[0].params.workspace, project);
			assert.deepEqual(makes()[0].args, {
				kind: InstructionsKind.name,
				name: "Project Hub",
				input: { text: "Reviewed rules" },
			});
		} else {
			await page.screen.findByText(
				mode === "existing"
					? "Open Instructions · Rules"
					: mode === "moved"
						? /unavailable or changed/
						: /Ask a project editor/,
			);
			assert.equal(page.screen.queryByText("Add Instructions"), null);
			assert.equal(makes().length, 0);
		}
		assert.deepEqual(page.errors, []);
	});
