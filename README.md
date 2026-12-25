# Project Hub

A project board for Pi Roam that you and your agents share. It keeps the plan, the progress and the decisions in one place, so a new session can pick up where the last one stopped.

![The board: planned, in progress and done phases, with the current focus outlined](docs/board.png)

- **Overview, Board and Plan** show the same phases: what needs attention, what is in progress and what comes next.
- **Agents read and update it.** They can recover the context, tick steps, leave notes and record decisions.
- **Works beside a chat.** In a narrow pane you see one column at a time.
- **Tracking only.** Moving a card never starts an agent or changes your code.

## Requirements

- Pi Roam 1.10 or newer
- While this repository is private: a GitHub account invited to it, and Git on the machine that runs your Pi signed in to that account

## Install

In Pi Roam, open the **Plugins** page, choose **Add plugin** and enter:

```text
https://github.com/bogdan-nicaa/roam-kanban.git
```

Or from a terminal on that machine, if you have the `pi-roam` command:

```sh
pi-roam plugin install https://github.com/bogdan-nicaa/roam-kanban.git
```

The plugin is listed as **Project Hub**. Like any Pi Roam plugin, its server code can access all the data of the Pi it runs in, so install it only if you trust the source.

If the install can't reach the repository, run `git ls-remote https://github.com/bogdan-nicaa/roam-kanban.git` on that machine. An error there means Git isn't signed in to an invited account.

## Start using it

1. Open a session **inside a project** and ask the agent: *"Configure Project Hub for this project."*
2. Confirm when it asks. It reuses a board it can see in the project instead of making a second one.
3. Ask it to add your plan, for example: *"Add these three phases to Project Hub."*

Later, in a new session of the same project, ask *"What's next in Project Hub?"* or simply *"What's left on the project list?"* To see the board beside the chat, ask *"Open Project Hub beside the chat."*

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
- **The interface is in English.** Cards can be in any language.
- **Classic and Dispatcher**, under **•••**, are earlier experiments. You don't need them for everyday use.
- This is an early version, shared for feedback.

## Update or remove

Use the **Plugins** page, or:

```sh
pi-roam plugin update git:github.com/bogdan-nicaa/roam-kanban
pi-roam plugin remove git:github.com/bogdan-nicaa/roam-kanban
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
