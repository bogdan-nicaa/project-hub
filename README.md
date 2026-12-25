# Kanban

Shared boards for people and agents in a Pi Roam workspace.

## Lightweight Project Hub

One board per project with a main roadmap and optional ticket plans. Add a phase from Planned. Use `- [ ] step` in the description or point to a source file in Related context. Plan → Link Markdown phases stores only selected headings and references, not document contents. No background file synchronization. More → Context provides a bounded handoff and a local Markdown reader. Activity records changes. Skills indexes the bundled `.agents/skills/hub-*` files; use a session rooted in this project for native skill discovery. Classic and Dispatcher remain under More; only classic cards use the approval pipeline.

Agents: use `context` for a summary, `context` with id for one phase. Use `change` with `op: plan`, `rev: count` and `phases` to append phases atomically. When asked to take over, a writing session may use `op: claimPhase` with only `id` and `rev` on an unassigned Planned or In Progress phase. This assigns the calling session and logs the handoff without starting work. Read the new revision before editing. Assigned phases still require human reassignment. Patch your own or assigned phase using `op: progress`, id and rev. Optional `step` checks one item. `status: done` plus `nextPhase: {id, rev}` advances two cards in one transaction. Tracking never authorizes or launches work.

## Handoff

`context` includes up to eight completed phase titles, two open steps per active or next phase, the last reported validation and the starter skill index. `skill` returns the description and file path for one skill or a named extension. Paths are relative to the Project Hub source folder. The agent still needs read permission. Record a fresh test result via `validation` on `phase` or `progress`, or Related context in the editor. It is timestamped in Activity, not inferred from task status. Selecting architecture.md in Context adds its name to the local copy only. To share a durable reference, verify the project file and enter its path in Related context. No filesystem scan. See `architecture.md`.

## Language

The interface is in English. Admins set the shared **Task language** in the Classic header. **Follow chat** follows the language agreed by participants, falling back to the conversation and then the card. **Match card** follows the original task. A named language overrides detection. **Report language** overrides the default for one stage only. These choices guide agent output; existing user text is never translated in place.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

## Dispatcher · advisory only

In the Kanban header choose Dispatcher. The page uses a local catalog snapshot (Anthropic, OpenAI Codex); access and billing are not inferred. The worker's `recommend` tool requires a current provider list flattened to `{provider: providerName, model, input: cost.input, output: cost.output, context: contextWindow}`. Only known provider/model pairs with enough context enter the subscription comparison. Both quota indicators are per simulation, default unknown. Only Available qualifies, Limited is reserve, Exhausted is excluded. No automatic quota reads. API prices are ignored. Neither surface sends inference requests or changes provider settings. Radius is excluded. The standalone case-study simulator is a historical price comparison, not the routing policy.

Human admins record verified outcomes under Registry, one per card revision and role at blocked/review/done. Subscription entries use micros = -1 for not applicable. Older USD records remain readable. The register is shared with board readers. First-pass rates use distinct tasks within a role, level, model and provider. External incidents count for cost, not model quality. The minimum evidence and first-pass thresholds (5/80%, critical 10/95%) are pilot heuristics, not statistical guarantees. Subscription ranking uses first-pass rates and sample size, not estimated API charges. This release neither starts agents nor reserves funds.

## Controlled Analyst pilot

Only on a board living directly in a session. An admin with permission to send to that session can open a saved unassigned ready card, verify the current subscription/model and confirm **Start analysis**. This submits one follow-up to the main conversation. It does not choose a new provider, launch a background monitor, or enforce tool isolation. The session's current agent is instructed to analyze just the specified revision, preserve notes, and report to review or blocked. Use only a trusted session and do not switch its model while the request is queued. A successful send means queued, not completed. If the agent stops before updating, inspect the transcript before manually requeuing. A new revision invalidates stale reports. Only human admins approve results.

## Project discovery (local preview)

From the plugin source run `node scripts/discover.ts /absolute/path/to/project` with the supported Node version. Use a trusted, stable checkout and an explicitly authorized folder. This standalone command prints JSON to stdout, not to the board. No installation, file content reads, recursive source scan, writes or project commands. It checks known relative paths and counts candidates in up to 64 direct entries per resource directory. Links encountered under the root are reported, not resolved. This is not a sandbox against concurrent changes. A marker does not establish that a skill is enabled, that a tool runs, or that a project is empty. Review external setups separately; do not generate instruction files from absence alone.

In an existing board open **More → Project setup** to check its location and visible peers under your own access. Paste the optional JSON for the same project into the local preview. The report has no identity binding. Starter needs an empty inventory and explicit confirmation; existing instructions, skills, links or incomplete probes favor Non-invasive. Adaptive suggests referencing existing files. This is advisory only: no board creation, writes or sharing. Agent access must be checked separately.

**Discover** lists root entry metadata only. With exactly one visible project board it also proposes resume instructions and names the file to append them to, following Pi's precedence. Copy them yourself: existing files are never read, changed or replaced. Making a board from a project offers reuse first; a new Hub needs explicit confirmation.

## Multiple work items

Overview → New work item creates a unique stable key, title and first phase together. Board, Plan, Activity and Context follow the local selection. Existing cards stay on Main roadmap. Classic is board-wide. These are views, not security boundaries. The same board permissions apply to all tickets.

A human orchestrator can use Session & branch on a named item to link one visible session directly under the project (independent of card assignment and without granting access), optionally with an expected branch. Open chat requires session access. The ticket key is the default expected branch, including for previously linked sessions without a saved branch. Override it or clear the field to opt out. Check branch reads the linked main conversation’s repository through Pi VCS on demand. A general `context` call in the linked session checks its calling conversation's branch automatically when an expected branch is set. Use `checkBranch: true` to recheck or `false` to skip. Phase-only queries skip the check by default. A check is a snapshot, not a write lock. Recheck after switching branches. The plugin never checks out branches or starts a run.

Agents: `items` lists keys. `context` and new `phase`/`plan` default to the session link or main roadmap. Pass `workItem` explicitly to select a key (`""` for roadmap); `context` with `id` can infer the phase's plan. `context.count` is the board-wide append revision. `op: item` requires `itemTitle` and `title` for the first phase. Omit `workItem` with `rev: context.count` for a stable board-local ID (WI-001 etc.). Manual Jira keys still default to the same branch name. For a read-only chat preview use `propose` with board, itemTitle, title and optional projectPrefix, branchTopic, workItem or expectedBranch. For generated names, agents supply branchTopic (2–3 short English keywords, e.g. `biometric auth`); the UI uses the first few title words without machine translation. Generated topics are limited to 28 characters, project prefixes to 16. Explicit names are preserved. Confirm the returned change before submitting it; retry stale proposals with a new preview. The UI and proposal suggest `feature/<slug>` and avoid branch names already expected on this board. A custom shared branch like `main` or an empty expectedBranch for no Git is allowed. No remote or local ref inventory or Git changes. Plain `item` never links a chat.

Only when explicitly asked, an agent with write access can use `createLinked` instead of `item` (board count revision required) or `linkSelf` with the root id and revision from `items` for an item created by that session. Creation and linking are atomic. The server verifies the calling session (present direct project child, otherwise eligible board agent for non-project boards), not an ID supplied in the request. Session agents share the same identity. Neither endpoint replaces links, assigns phases or runs work. Ask an orchestrator to link other items or change existing links in Overview. `list` remains board-wide. Linking is independent of phase assignment.

### Project setup from chat

Ask “Configure Project Hub for this project.” `setup({})` previews the direct parent project of this session. It checks caller-visible boards, native Instructions metadata and make rights; it never reads instruction bodies, runs commands or writes files. Project and session boards are not interchangeable. On `reuse`, call `context` with the returned board. Check the current prompt for existing guidance and available skills; catalog entries are recommendations, not installed resources. For project file metadata use Discover (known regular root documents are reference candidates, not verified content).

On `confirm`, show the project and ask the user to confirm there is no existing board. Only then call `setup({confirmCreate: workspace})` with the project ID returned by preview. On `manual`, the setup step in chat offers **Create Project Hub** to a person with make rights in the project. It checks the current session parent and the person’s visible project boards again before creating an empty board as that person. Open an existing board instead if one is shown. No elevation, requests or new agent roles. Ask the agent to preview again after the click. If there is no button, check the project’s New Thing → Kanban; `choose`, `access` and `verify` require clarification or a fresh preview, not a second creation. The tool rechecks before and after the make and prevents overlapping confirmations in one worker. Pi permits several boards: simultaneous creates from separate workers or people are not globally serialized, and unshared boards may be invisible. After any error preview again. Never fall back to a session-local board.

No new instructions are required to resume on request. For automatic discovery, review existing project and inherited instructions first. Only if needed and separately approved, use the optional project-level New Thing → Instructions text under More → Project setup → Discover, or the native instructions make tool with **project workspace** and agent Admin access. Do not duplicate file-based guidance or overwrite existing Instructions. The project UI lists what the person sees, which can differ from session visibility.

To add project Instructions from chat, an agent calls `instructions({ text })`. It writes nothing: the card shows the editable text, and **Add Instructions** creates it with the clicking person’s rights, after rechecking that the chat is still in that project and the project has no Instructions of its own. Existing ones are never overwritten.

Overview rows show the percentage done, the phase in progress or next, and the newest note or checkpoint.

`change` with `op: "note"` (`id`, `rev`, `checkpoint` up to 500 characters) lets anyone who can write the board append a note to any lightweight phase, including one owned by another session. It adds an Activity entry and changes no other field. `context` shows the three latest notes.
