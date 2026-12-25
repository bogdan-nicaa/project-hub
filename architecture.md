# Project Hub · bogdannicaa.projecthub

One Pi Roam board per plan, one card per phase. Status tracks work; it does not authorize or launch it. Product scope: `case-study/SPEC-002.md`.

## Data and access
`contract.ts` defines the typed board, roles and commands. `server.ts` owns persistent cards and checks rights and revisions inside updates. The caller-visible ShareList filters assignments for both `cards` and `list`. Do not bypass these projections. Native phases use `creator` and `activity`; older cards keep their separate claim and approval rules.

## Views and continuity
`web.tsx` and `hub-views.tsx` present the same data. `hub.ts` derives checklist counts, compact context and the skill index. `worker.ts` exposes `context`, `skill` and `change`. Use the board for current progress, not this file. Local Markdown preview never uploads document bodies. Skill paths are relative to this directory.

## Export and import
`backup.ts` defines the file, `backup-view.tsx` its controls under Project setup. An export holds only what its reader can see. `restore` in `server.ts` is for human admins and fills an empty board only.

## Execution boundaries
`pilot.ts`, `delivery.ts` and `pipeline.ts` handle the opt-in classic stages. `flow.ts` is a simulation, not an active automation service. No background model calls for progress tracking. `test/` contains logic, server and page tests.
