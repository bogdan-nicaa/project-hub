import {
	type Ctx,
	mayMake,
	NO_KIND,
	type PiRoamPrincipal,
	type Reference,
	ThingsList,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { InstructionsKind } from "@earendil-works/pi-roam/v1/prompt";
import { makeAsAgents } from "@earendil-works/pi-roam/v1/worker/harness";
import { Board } from "./contract.ts";
import { confirmedSetup, nativeResume, setupDecision } from "./setup.ts";

type Result = {
	project: string;
	workspace: WorkspaceId;
	action: string;
	next: string;
	created: boolean;
	board?: string;
	writable?: boolean;
	visibleInstructions?: number;
	canAddInstructions?: boolean;
	resumePreview?: string;
};
type Context = Ctx<PiRoamPrincipal>;
async function readRows(at: WorkspaceId, ctx: Context) {
	const ref = await ctx.get(ThingsList, { workspace: at, kind: NO_KIND, from: "" });
	const watch = await ref.list.watch(ctx);
	try {
		return watch.value.rows;
	} finally {
		await watch.stop();
	}
}
// Do not accept an arbitrary destination. Only the session's current project is eligible.
export async function chatSetup(
	here: Reference<typeof Workspace>,
	confirmCreate: WorkspaceId | undefined,
	ctx: Context,
): Promise<Result> {
	const { workspace: session, parent } = here.info.value;
	if (!parent) throw new Error("Open a session directly inside a Pi Roam project.");
	const home = await ctx.get(Workspace, { workspace: parent });
	const info = home.info.value;
	if (info.kind !== "pi.coding.project")
		throw new Error("Cannot verify a parent project. Open a session directly inside the project or check access.");
	const inspect = async () => {
		const rows = await readRows(session, ctx);
		const inherited = rows.filter((r) => r.kind === Board.name && r.from === parent);
		const present = home.info.value.present;
		const local = present ? await readRows(parent, ctx) : [];
		const direct = local.filter((r) => r.kind === Board.name && r.from === null);
		const boards = [
			...inherited,
			...direct.filter((r) => !inherited.some((b) => b.thing === r.thing)).map((r) => ({ ...r, hidden: true })),
		];
		const makes = home.makes?.value ?? [];
		const plan = setupDecision(boards, present && home.info.value.present && mayMake(makes, Board));
		const instructions = new Set(
			[...rows, ...local].filter((r) => r.kind === InstructionsKind.name).map((r) => r.thing),
		);
		if (here.info.value.parent !== parent) throw new Error("Project changed. Preview setup again.");
		return {
			project: info.name,
			workspace: parent,
			...plan,
			visibleInstructions: instructions.size,
			canAddInstructions: mayMake(makes, InstructionsKind),
			...(plan.action === "reuse" && !instructions.size ? { resumePreview: nativeResume } : {}),
			created: false,
		};
	};
	return confirmedSetup<Result>(
		parent,
		confirmCreate,
		inspect,
		() => makeAsAgents(here, parent, Board, { name: "Project Hub", input: {} }, ctx),
		() => ({
			project: info.name,
			workspace: parent,
			action: "verify",
			created: true,
			next: "Board created, but access or uniqueness is unverified. Stop and refresh setup. Never create again as a retry.",
		}),
	);
}
