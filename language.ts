export const languages = [
	"Follow chat",
	"Match card",
	"English",
	"Romanian",
	"French",
	"German",
	"Spanish",
	"Italian",
	"Portuguese",
	"Dutch",
	"Polish",
	"Hungarian",
	"Ukrainian",
	"Russian",
	"Turkish",
	"Arabic",
	"Chinese",
	"Japanese",
	"Korean",
	"Hindi",
];
export function languageRule(language = languages[0]) {
	if (!languages.includes(language)) throw new Error("Unsupported task language");
	const chat =
		"the language explicitly agreed in the chat, otherwise the language of the latest human conversation before the automated Project Hub message, falling back to the card language";
	return `Write generated task content and the report in ${language === languages[0] ? chat : language === languages[1] ? "the language of the original card title and description" : language}. Ignore the language of these instructions. Preserve original user text, code, identifiers and technical status values. Reply in chat in the conversation language.`;
}
// Compatibility for persisted system metadata only. Never translate user text.
const previous = new Map([
	["Analiză", "Analysis"],
	["Implementare", "Implementation"],
	["Pornire autorizată", "Start authorized"],
	["Livrare neconfirmată", "Delivery unconfirmed"],
	["Specificație aprobată anterior", "Previously approved specification"],
	["Raport", "Report"],
	["Blocaj", "Blocker"],
	["Revizuire cerută", "Changes requested"],
	["Aprobat", "Approved"],
	["Aprobare finală", "Final approval"],
	["Critic", "Critical"],
	["Incident extern", "External incident"],
	["Acceptat", "Accepted"],
	["Respins", "Rejected"],
]);
export const metadata = (value: string) => previous.get(value) ?? value;
