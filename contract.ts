import {
	admin,
	arr,
	editor,
	type IdOf,
	int,
	method,
	nul,
	obj,
	opt,
	participant,
	type Static,
	str,
	viewer,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { kanbanPlugin } from "./plugin.ts";
export const lanes = ["todo", "ready", "doing", "blocked", "review", "qa", "done"];
const fields = {
	title: str({ min: 1, max: 180 }),
	notes: str({ max: 30000 }),
	owner: str({ max: 100 }),
	status: str({ max: 12 }),
};
const Event = obj({ stage: str(), action: str(), by: str(), text: str(), rev: int(), at: int() });
const Assignee = str({ max: 180 });
const Details = {
	checkpoint: opt(str({ max: 320 })),
	refs: opt(str({ max: 600 })),
	decision: opt(str({ max: 320 })),
	flag: opt(str({ max: 20 })),
};
const Phase = obj({ title: fields.title, notes: opt(str({ max: 30000 })), ...Details });
const ItemFields = {
	workItem: opt(str({ max: 64 })),
	itemTitle: opt(fields.title),
	linkedSession: opt(Assignee),
	expectedBranch: opt(str({ max: 300 })),
};
const Card = obj({
	...ItemFields,
	...Details,
	creator: opt(str()),
	activity: opt(arr(Event)),
	assignee: opt(Assignee),
	stage: opt(str()),
	trail: opt(arr(Event)),
	id: int(),
	rev: int(),
	...fields,
	claimedBy: str(),
	updatedBy: str(),
});
export type Task = Static<typeof Card>;
export const Cards = arr(Card);
export const Change = obj({
	...ItemFields,
	validation: opt(str({ max: 160 })),
	...Details,
	step: opt(int({ min: 1 })),
	nextPhase: opt(obj({ id: int(), rev: int() })),
	phases: opt(arr(Phase, { max: 50 })),
	assignee: opt(Assignee),
	op: str(),
	id: opt(int()),
	rev: opt(int()),
	title: opt(fields.title),
	notes: opt(fields.notes),
	owner: opt(fields.owner),
	status: opt(fields.status),
});
export type Edit = Static<typeof Change>;
const sampleFields = {
	task: int(),
	rev: int(),
	provider: str({ max: 80 }),
	model: str({ max: 120 }),
	role: str({ max: 32 }),
	level: str({ max: 24 }),
	verdict: str({ max: 24 }),
	micros: int(),
};
export const Score = obj(sampleFields);
export const History = arr(obj({ ...sampleFields, by: str(), at: int() }));
export type Registry = Static<typeof History>;
export const Language = str({ min: 1, max: 32 });
export const BoardView = kanbanPlugin.view("board");
export const Board = kanbanPlugin.thing("board", {
	version: 1,
	make: { atLeast: editor },
	state: { cards: whileFollowed(Cards), history: History, language: Language },
	methods: {
		setLanguage: method(obj({ language: Language }), nul()),
		taskLanguage: method(obj({}), Language),
		pilot: method(obj({ id: int(), rev: int(), stage: opt(str()), language: opt(Language) }), nul()),
		score: method(Score, nul()),
		records: method(obj({}), History),
		restore: method(obj({ cards: Cards, history: History, language: Language }), nul()),
		list: method(obj({}), Cards),
		change: method(Change, nul()),
		direct: method(Change, nul()),
		next: method(obj({ owner: opt(fields.owner) }), int()),
	},
	ticks: {
		orchestrate: {
			label: messages.message("direct"),
			for: "people",
			gives: ["write", "direct", "score", "pilot", "setLanguage", "restore"],
			atLeast: admin,
		},
		read: {
			label: messages.message("tickRead"),
			gives: ["cards", "list", "history", "records", "language", "taskLanguage"],
			atLeast: viewer,
		},
		write: { label: messages.message("tickWrite"), gives: ["read", "change", "next"], atLeast: participant },
	},
});
export const BoardId = str<IdOf<typeof Board>>();
