import { lstat, opendir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { groups, limit, resources } from "../setup.ts";

// Probe only known paths, never project code or manifests. Stop at links (including ancestors).
async function probe(path: string, identities?: Set<string>) {
	try {
		const stat = await lstat(path, { bigint: true });
		if (identities && stat.ino !== 0n) {
			// Case variants can resolve to the same entry on macOS.
			const key = `${path.toLowerCase()}:${stat.dev}:${stat.ino}`;
			if (identities.has(key)) return "alias";
			identities.add(key);
		}
		return stat.isSymbolicLink() ? "link" : stat.isDirectory() ? "directory" : stat.isFile() ? "file" : "other";
	} catch (error) {
		return (error as NodeJS.ErrnoException).code === "ENOENT" ? "missing" : "unavailable";
	}
}
async function inventory(path: string, agents: boolean) {
	let candidates = 0,
		links = 0,
		seen = 0,
		partial = false;
	try {
		const entries = await opendir(path);
		for await (const entry of entries) {
			if (++seen > limit) {
				partial = true;
				break;
			}
			if (entry.isSymbolicLink()) {
				links++;
				continue;
			}
			if (agents) {
				if (entry.isFile() && entry.name.endsWith(".md")) candidates++;
				continue;
			}
			if (!entry.isDirectory()) continue;
			const marker = await probe(join(path, entry.name, "SKILL.md"));
			if (marker === "file") candidates++;
			if (marker === "link") links++;
			if (marker === "unavailable") partial = true;
		}
	} catch {
		partial = true;
	}
	return { candidates, links, partial };
}
export async function discover(root: string) {
	const base = resolve(root);
	if ((await probe(base)) !== "directory") throw new Error("Choose an accessible project directory, not a link.");
	const found = new Map<string, Awaited<ReturnType<typeof probe>>>();
	const identities = new Set<string>();
	const markers = [];
	for (const [group, paths] of Object.entries(groups))
		for (const path of paths) {
			let relative = "";
			for (const component of path.split("/")) {
				relative = relative ? `${relative}/${component}` : component;
				if (!found.has(relative)) {
					const kind = await probe(join(base, relative), identities);
					found.set(relative, kind);
					if (kind !== "alias" && kind !== "missing" && (relative === path || kind !== "directory")) {
						const counts =
							kind === "directory" && resources.includes(relative)
								? await inventory(join(base, relative), relative === ".claude/agents")
								: undefined;
						markers.push({ group, path: relative, kind, ...counts });
					}
				}
				if (found.get(relative) !== "directory") break;
			}
		}
	const present = markers.filter((m) => m.group === "instructions").map((m) => m.path);
	const warnings = [];
	if (present.length > 1) warnings.push("Check Pi instruction precedence; these files may not be combined.");
	if (present.some((p) => p.startsWith("CLAUDE")))
		warnings.push("Do not add AGENTS.md automatically: it can mask Claude instructions.");
	if (markers.some((m) => m.kind === "link" || m.links))
		warnings.push("Links left unresolved. Verify external resources separately.");
	if (markers.some((m) => m.kind === "unavailable" || m.partial))
		warnings.push("Incomplete inventory. Do not assume missing resources.");
	return { mode: "Non-invasive", markers, warnings };
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
	if (process.argv.length !== 3) {
		console.error("Usage: node scripts/discover.ts <project-directory>");
		process.exitCode = 2;
	} else
		try {
			console.log(JSON.stringify(await discover(process.argv[2]), null, 2));
		} catch {
			console.error("Cannot inspect project directory. Check path and permissions.");
			process.exitCode = 1;
		}
}
