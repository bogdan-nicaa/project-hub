# Project Hub

A project board for Pi Roam that you and your agents share. It keeps the plan, the progress and the decisions in one place, so a new session can pick up where the last one stopped.

![The board: planned, in progress and done phases, with the current focus outlined](docs/board.png)

- **Overview, Board and Plan** show the same phases: what needs attention, what is in progress and what comes next.
- **Agents read and update it.** They can recover the context, tick steps, leave notes and record decisions.
- **Works beside a chat.** In a narrow pane you see one column at a time.
- **Tracking only.** Moving a card never starts an agent or changes your code.

## Requirements

- Pi Roam 1.10 or newer
- Git on the machine that runs your Pi

## Install

In Pi Roam, open the **Plugins** page, choose **Add plugin** and enter:

```text
https://github.com/bogdan-nicaa/project-hub.git
```

Or from a terminal on that machine, if you have the `pi-roam` command:

```sh
pi-roam plugin install https://github.com/bogdan-nicaa/project-hub.git
```

The plugin is listed as **Project Hub**. Like any Pi Roam plugin, its server code can access all the data of the Pi it runs in, so install it only if you trust the source.

## Start using it

1. Open a session **inside a project** and ask the agent: *"Configure Project Hub for this project."*
2. Confirm when it asks. It reuses a board it can see in the project instead of making a second one.
3. Ask it to add your plan, for example: *"Add these three phases to Project Hub."*

Later, in a new session of the same project, ask *"What's next in Project Hub?"* or simply *"What's left on the project list?"* To see the board beside the chat, ask *"Open Project Hub beside the chat."*

## How the work flows

A **phase** is one piece of work with a clear outcome. It is one card, with its small steps as a checklist inside.

1. **Plan.** Agree on the plan in a chat, then ask the agent to add its phases. You can also add them yourself.
2. **Work.** Ask a session to take a phase. While it works, it can tick steps and save a short **checkpoint**: where things stand and what comes next.
3. **Record what matters.** Decisions, test results and file references stay on the phase. Anyone who can edit the board can add a note to any phase.
4. **Continue anywhere.** Open a new session, or switch to another model, and ask what's next.

![A phase in Plan, with its steps and file references](docs/plan.png)

Agents can only edit phases they created or were assigned. If a phase changed in the meantime, the update is refused instead of overwriting it. For separate tasks or tickets, add a **work item** in Overview: each has its own phases and can be linked to a chat and an expected Git branch. Project Hub only compares branches. It never creates or switches them.

## What an agent gets as context

A new session doesn't read your old chats. It gets a short summary built from the board, about 3,200 characters at most:

```text
Progress: 2/6 done
Current: #3 r4 Send notifications on time · 3/4 steps · Works in the foreground. Next: test after a restart. · Test after a restart
Current: #4 r2 Publish a test build · Blocked · 1/3 steps · Waiting for the store account. · Sign the build · Invite testers
Next: #5 r1 Repeat reminders weekly · 0/3 steps · Agree on the options · Update the form · +1 steps
Note #3 (2026-12-25): Time zones checked on two devices
Last validation reported (#2 r5, 2026-12-25T13:00 UTC): 24/24 tests passed
Completed: #1 Set up the app and navigation; #2 Save reminders on the device
Decision #2: Store reminders locally first; sync comes later.
Ref: src/notifications.ts
Ref: docs/plan.md#notifications
```

- **It is only as good as the board.** A checkpoint of one or two sentences helps the next session more than a long description.
- **It is built without a model call**, from what is saved on the phases.
- **References are paths, not contents.** The agent opens a file only when it needs it and has access.
- **Details on request.** The agent can read one phase in full when it starts working on it.

See the same summary under **••• → Context**, where you can also copy it into another tool. This example leaves out one line that suggests skills.

## Reading the board

| Line on the card | Meaning |
| --- | --- |
| Grey | Planned |
| Blue, partly filled | In progress, filled by completed steps |
| Orange | Blocked |
| Green | Done |

The outlined card is the **current focus**, or the next one up when nothing is in progress. The **↗** row opens the chat of the session assigned to that phase, if you have access to it. Write steps as `- [ ] step` in a phase's description.

## Good to know

- **Your boards stay in your Pi.** Installing the plugin doesn't share or sync boards between people. To work on one board together, share it inside the same Pi.
- **You can take a board with you.** Under **••• → Project setup**, export a board to a file and import it into an empty one, also in another Pi. The file is not encrypted.
- **The interface is in English.** Cards can be in any language.
- **Classic and Dispatcher**, under **•••**, are earlier experiments. You don't need them for everyday use.
- This is an early version, shared for feedback.

## Update or remove

Use the **Plugins** page, or:

```sh
pi-roam plugin update git:github.com/bogdan-nicaa/project-hub
pi-roam plugin remove git:github.com/bogdan-nicaa/project-hub
```

Removing the plugin keeps its data.

## Develop

Needs Node 26.15.1 or newer.

```sh
npm install --ignore-scripts
npm run check
npm test
npm run test:page
```

Development uses Pi Roam 1.11.0: the published 1.12.0 lacks the module the page tests use. More detail: [reference](docs/reference.md) and [architecture](architecture.md).

## License

[MIT](LICENSE)
