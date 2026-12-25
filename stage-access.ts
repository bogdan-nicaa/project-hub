// Shared by the confirmation UI and the agent request. This is not an OS sandbox.
export function stageAccess(stage: string) {
	const restrictions =
		"No access to secrets, credentials, personal data or other projects. No network, external services, installations, publishing, apply, commits, delegation or starting other stages.";
	if (stage === "analysis")
		return `Analyze the card only with the specified Project Hub tools. No file access or local execution. ${restrictions}`;
	if (!["implementation", "review", "qa"].includes(stage)) throw new Error("Unknown stage");
	const files =
		stage === "implementation"
			? "You may modify only the necessary sources and tests in roam-kanban/."
			: "Do not modify project files.";
	const tools =
		stage === "review"
			? "Read only. Do not run code or tests."
			: "After inspecting commands you may use the existing Node runtime linked via roam-kanban/.dev/node, SDK and installed dependencies for type checking and local tests. Do not modify the SDK, runtime or dependencies.";
	return `${files} You may read sources, tests and technical configuration in roam-kanban/. Explicit exception for existing project links: you may check their targets and have read-only access to the Pi Roam SDK (API definitions, sources and documentation) and installed node_modules dependencies, including those symlinked into the Pi runtime outside the project. Do not follow links to other destinations or access other external files. ${tools} ${restrictions}`;
}
