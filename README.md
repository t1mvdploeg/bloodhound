```
            ████████▄
            █████▄▄█████████
               ▄▄▄ █████████
              ████ ███▀ ▀█
             █████ ███▄▄▄
            █████▀ ▀▀███▀
            ███▀      ▀

░█▀▄░█░░░█▀█░█▀█░█▀▄░█░█░█▀█░█░█░█▀█░█▀▄
░█▀▄░█░░░█░█░█░█░█░█░█▀█░█░█░█░█░█░█░█░█
░▀▀░░▀▀▀░▀▀▀░▀▀▀░▀▀░░▀░▀░▀▀▀░▀▀▀░▀░▀░▀▀░
```

[![ci](https://github.com/t1mvdploeg/bloodhound/actions/workflows/ci.yml/badge.svg)](https://github.com/t1mvdploeg/bloodhound/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A Claude Code plugin. One session (the alpha) plans the work, starts worker sessions (packs), answers their questions and reviews their work, so nothing counts as done until it has been checked.

<img src="assets/pane.png" alt="The alpha pane in a live run: one pack needs a decision, the other is approved, with context, cost and usage per run" width="316">

*The alpha pane during a real run.*

## Requirements

- Claude Code 2.1.322 or newer, with mods.
- `git`: build packs work in git worktrees.
- Packs are started with `claude --bg`, and the project folder must be trusted (run `claude` there once).
- `/bloodhound:qa` needs Claude in Chrome connected; its sessions click in your Chrome, one tab each.
- CI runs the tests on Ubuntu, Windows and macOS.

## Install

```
claude plugin marketplace add <path-or-repo>
claude plugin install bloodhound@bloodhound
```

`<path-or-repo>` is a local folder or `t1mvdploeg/bloodhound`. Without a role the plugin is inert: no pane, no band, no stop gate. Start Bloodhound from a fresh session after installing or updating: an old session keeps the previous version loaded.

## Quick start

```
/bloodhound:alpha build the export feature
/bloodhound:research which open-source issue trackers fit a small team?
```

The first asks a short round of questions, then plans, splits big goals into packs and reviews each one. The second runs an investigation instead of a build.

One of the questions is whether `worktree.bgIsolation` may be `none` for the run. With it on, `claude --bg` puts every pack in a worktree of its own, which breaks the worktrees the alpha makes. On yes the alpha sets it in the project's `.claude/settings.local.json` and restores it at the end; on no, an alpha run starts no build packs, and research, audit and qa runs start no packs at all.

## Commands

| Command | What it does |
| --- | --- |
| `/bloodhound:alpha [goal \| resume <run-id>]` | Start a run, or continue one in a fresh alpha |
| `/bloodhound:research <question>` | Start a research run |
| `/bloodhound:audit [all \| pr <nr> \| <base>..<head>] [fix]` | Review a branch, PR or repo with read-only sessions, each from one angle; every finding is confirmed by a second look |
| `/bloodhound:variants <goal>` | Build up to 3 design variants side by side, with screenshots, filed as a round in the mockup gallery |
| `/bloodhound:qa <url \| path> [flows] [fix]` | Test a site or app as a user, one flow per session, in Claude in Chrome with screenshots; with `fix`, faults are fixed and retested until the flow is green |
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
- **Test gate.** A pack with a test command must sign off with that command's result on the signed commit; the alpha reruns it on the pinned commit before approving.
- **Evidence gate.** A pack that must show screens cannot sign off without readable screenshots.
- **Heartbeat.** A timer in the mod, not a model, flags a pack silent for 30 minutes.
- **Limits.** A pack hands over to a fresh session at 40% context. From 85% of the five-hour usage window no new packs start; at 95% the run pauses until the reset.
- **Finish.** You get one summary. Merging waits for your yes; it never pushes.

## Research mode

`/bloodhound:research` starts at most three packs, one per domain, each with up to four pups that search the web and your own files. A pack cannot sign off while a field has no source. Reports and a `.sources.json` per domain land in `docs/research/<topic>/` of your project, with an `overview.md` written by the alpha.

## What it does not do

- No unattended nights with keep-awake or deadlines.
- No Codex or other non-Claude sessions, no daemon or dashboard.
- One run at a time.

## Uninstall and cleanup

```
claude plugin uninstall bloodhound@bloodhound
```

State lives in `~/.claude/bloodhound/`; delete it when you no longer need old runs. `/bloodhound-stop` ends a run and lists the worktrees, branches and sessions it made for you to remove. Nothing is deleted for you.

## Status

Pre-release (0.4.0). MIT license. Expect rough edges.

Reference for the agents (tools, messages, run folder): [docs/reference.md](docs/reference.md)
