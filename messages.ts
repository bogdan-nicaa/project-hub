import { kanbanPlugin } from "./plugin.ts";
export const messages = kanbanPlugin.messages({
	en: {
		steps: "Complete the remaining checklist items before marking this phase done.",
		pipeline: "Invalid stage. Use the workflow actions and review the report before approving.",
		ineligible: "This assignee is no longer available. Reload the card and choose another person or session agent.",
		claimed: "This card has been claimed. Release it explicitly before reassigning it.",
		busy: "The session agent already has a card in progress.",
		session: "Start this stage in the session that owns this board. You need permission to message the agent.",
		delivery: "Delivery unconfirmed. Check the session and card before retrying.",
		kindTitle: "Project Hub",
		previewHub: "Checked Project Hub setup",
		previewInstructions: "Proposed Project Instructions",
		view: "Project Hub",
		tickRead: "Read board",
		direct: "Orchestrator",
		denied: "Only the orchestrator or the person or agent who claimed the card can do this.",
		transition: "Move to Code Review before QA. To allow claims, clear the assignee.",
		tickWrite: "Manage cards",
		conflict: "This card changed. Reopen it to see the current version.",
		duplicate: "This role already has an evaluation for this card revision.",
		invalid: "Check the title, assignee and status.",
	},
});
