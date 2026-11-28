<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="bloodhound" width="192">
  </picture>
</p>

```
░█▀▄░█░░░█▀█░█▀█░█▀▄░█░█░█▀█░█░█░█▀█░█▀▄
░█▀▄░█░░░█░█░█░█░█░█░█▀█░█░█░█░█░█░█░█░█
░▀▀░░▀▀▀░▀▀▀░▀▀▀░▀▀░░▀░▀░▀▀▀░▀▀▀░▀░▀░▀▀░
```

A Claude Code plugin. One session (the alpha) plans the work, starts worker sessions (packs), answers their questions and reviews their work, so nothing counts as done until it has been checked.

## Install

```
claude plugin marketplace add <path-or-repo>
claude plugin install bloodhound@bloodhound
```

`<path-or-repo>` is a local folder or `t1mvdploeg/bloodhound`. Without a role the plugin is inert: no pane, no band, no stop gate.

## Quick start

```
/bloodhound:alpha build the export feature
/bloodhound:research which open-source issue trackers fit a small team?
```

The first asks a short round of questions, then plans, splits big goals into packs and reviews each one. The second runs an investigation instead of a build. Either way, you hear from the alpha only when a decision is yours.

## Commands

| Command | What it does |
| --- | --- |
| `/bloodhound:alpha [goal \| resume <run-id>]` | Start a run, or continue one in a fresh alpha |
| `/bloodhound:research <question>` | Start a research run |
| `/bloodhound:profile [weeks]` | Build a local profile of how you decide, so the alpha can answer for you (default 8 weeks) |
| `/bloodhound-status` | Show the state of the run and open the pane |
| `/bloodhound-join [name]` | Make an open session a pack |
| `/bloodhound-done [summary]` | Sign a pack off for review |
| `/bloodhound-stop` | End the run |

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/alpha-pack-dark.svg">
  <img alt="Diagram: you, the alpha with its heartbeat, three packs in their own worktrees with pups, the message loop and the stop gate." src="docs/alpha-pack-light.svg" width="100%">
</picture>

- **Packs.** The alpha registers each pack before it starts. A build pack gets its own git worktree and branch, so packs never touch each other's files. A pack may start its own subagents (pups) to search, build or review in parallel.
- **Questions.** A pack asks the alpha, not you. The alpha decides anything reversible; merges, deletions, money and real product decisions reach you as a push notification.
- **Stop gate.** A pack cannot simply stop. Until it has signed off, the mod sends it back to its brief.
- **Verdicts.** The alpha approves or rejects only through a tool that pins the reviewed commit. A later commit needs a new sign-off.
- **Heartbeat.** A timer in the mod, not a model, flags a pack that has been silent for 30 minutes.
- **Limits.** A pack hands over to a fresh session at 40% context. From 85% of the five-hour usage window no new packs start; at 95% the run pauses until the reset.
- **Finish.** You get one summary. Merging waits for your yes, and bloodhound never pushes.

## Research mode

`/bloodhound:research` starts at most three packs, one per domain, each with up to four pups that search the web and your own files. Every item needs a source for every field, and a pack cannot sign off while one is missing. Reports and a `.sources.json` per domain land in `docs/onderzoek/<topic>/` of your project, with an overview written by the alpha.

## What it does not do

- No unattended nights with keep-awake or deadlines.
- No Codex or other non-Claude sessions.
- No daemon, web dashboard or browser in research mode.
- It does not push, and it merges only after you agree.
- One run at a time.

## Requirements

Claude Code with mods (2.1.322 or newer). The project folder must be trusted (run `claude` there once). Alpha, MIT license. Expect rough edges.

Reference for the agents (tools, messages, run folder): [docs/reference.md](docs/reference.md)
