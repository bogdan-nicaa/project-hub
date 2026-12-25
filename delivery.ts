import {
	type Ctx,
	callerKeyOf,
	type Host,
	invalid,
	type KindName,
	type PiRoamPrincipal,
	sessionOf,
	until,
	type Watchable,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { pilotInput, type Ticket } from "./pilot.ts";

type Channel = {
	host: Pick<Host<PiRoamPrincipal>, "root">;
	workspace: WorkspaceId;
	board: string;
	place: Watchable<KindName | null>;
	given: Watchable<Readonly<Record<string, { readonly depth: number }>>>;
};
export async function dispatch(
	{ host, workspace, board, place, given }: Channel,
	ticket: Ticket,
	ctx: Ctx<PiRoamPrincipal>,
	lock: (worker: string) => Promise<null>,
	block: (worker: string) => Promise<null>,
) {
	const principal = ctx.principal;
	if (
		principal?.kind !== "person" ||
		(await until(place, () => true, ctx)) !== SessionWorkspace.name ||
		(await until(given, () => true, ctx))[board]?.depth !== 0
	)
		throw invalid("args", "pilot: session required", { message: messages.message("session") });
	const session = sessionOf(workspace);
	const worker = callerKeyOf({ kind: "agent", session });
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(principal) });
	const stop = new AbortController(),
		lost = new AbortController();
	const interrupted = () => {
		if (!stop.signal.aborted) lost.abort();
	};
	try {
		const canSend = (a: { readonly ticks: readonly string[] } | null) => a?.ticks.includes("send") === true;
		if (!canSend(await until(access.answer, (x) => x !== undefined, ctx)))
			throw invalid("args", "pilot: send required", { message: messages.message("session") });
		const watch = withAbortSignal(stop.signal, ctx);
		void until(access.answer, (x) => !canSend(x), watch).then(interrupted, interrupted);
		void until(given, (x) => x[board]?.depth !== 0, watch).then(interrupted, interrupted);
		await lock(worker);
		try {
			await host.root(
				async (root) =>
					(await root.get(SessionControl, { session })).send(
						{
							...pilotInput(board, ticket, worker),
							author: { kind: "person", person: principal.person, name: principal.name },
							whenBusy: "followUp",
						},
						root,
					),
				withAbortSignal(lost.signal, ctx),
			);
		} catch {
			await block(worker);
			throw invalid("args", "pilot: delivery uncertain", { message: messages.message("delivery") });
		}
		return null;
	} finally {
		stop.abort();
		access.release();
	}
}
