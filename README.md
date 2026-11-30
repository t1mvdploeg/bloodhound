<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.png">
    <img src="assets/logo-light.png" alt="Bloodhound: an ASCII-art hound with its nose to the ground, following a trail of blood drops, above the word BLOODHOUND with BLOOD in red" width="560">
  </picture>
</p>

<p align="center">
  <b>Sniffs out work that only looks done.</b><br>
  One Claude Code session runs your other sessions and does not let go until everything is checked.
</p>

<p align="center">
  <a href="https://github.com/t1mvdploeg/bloodhound/actions/workflows/ci.yml"><img src="https://github.com/t1mvdploeg/bloodhound/actions/workflows/ci.yml/badge.svg" alt="ci"></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-D97757" alt="Claude Code plugin">
  <img src="https://img.shields.io/badge/version-0.7.1-FA5252" alt="version 0.7.1">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

Run three Claude Code sessions at once and you become the bottleneck. You answer every question, check every result, and find out an hour later that one of them quietly stopped.

Bloodhound gives that job to one session, the **alpha**. You hand it a goal. It plans the work, starts worker sessions (**packs**), answers their questions, reviews what they build and comes back with one summary. You only decide what is really yours: merges, deletions, money and product choices.

```
claude plugin marketplace add t1mvdploeg/bloodhound
claude plugin install bloodhound@bloodhound
```

Then, from a fresh session in your project:

```
/bloodhound:alpha build the export feature
```

<p align="center">
  <img src="assets/pane-run.png" alt="The alpha pane in a live hunt: one pack needs a decision, the other is approved, with context, cost and usage per hunt" width="316">
</p>

<p align="center"><i>The alpha pane during a real hunt: one pack needs a decision, one is approved.</i></p>

## How a hunt goes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/diagram-dark.png">
  <img alt="Diagram: you, the alpha with its heartbeat, three packs in their own worktrees with pups, the message loop and the stop gate." src="assets/diagram-light.png" width="100%">
</picture>

1. The alpha asks a short round of questions, plans, and splits the goal into packs.
2. Each build pack works in its own git worktree and branch, so packs never touch each other's files. A pack may start subagents of its own (**pups**).
3. A pack with a question asks the alpha, not you. The alpha decides anything reversible; the rest reaches you as a push notification.
4. A finished pack signs off with a commit. The alpha reviews it and approves or rejects that exact commit. After three rejections it asks you instead.
5. When every pack is approved you get one summary. Merging waits for your yes; it never pushes.

## Why you can trust "done"

A prompt that says "check your work" is a request. These are code: they run in the plugin's mod, the part that hooks into Claude Code itself.

- **A pack cannot just stop.** Until it has signed off, it is sent back to its brief.
- **Approval pins a commit.** A typed "approved" changes nothing, and a later commit needs a new sign-off.
- **Tests are rerun.** A pack with a test command signs off with its result; the alpha reruns it on the pinned commit before approving.
- **Screens are required** when a pack must show its work: no screenshots, no sign-off.
- **Silence is noticed.** A timer, not a model, flags a pack that has been quiet for 30 minutes.
- **Limits are watched.** A pack hands over to a fresh session at 40% context. From 85% of the five-hour usage window no new packs start; at 95% the hunt pauses until the reset.
- **Stop from the desk.** bloodhound-desk can stop a hunt; the alpha picks the request up within a tick, ends the hunt and tells you what to clean up.
- **Cost includes the alpha.** The hunt cost is the packs plus the alpha, and it survives a handover.

## Commands

| Start with | What it does |
| --- | --- |
| `/bloodhound:alpha [goal \| resume <run-id>]` | Build something, or continue a hunt in a fresh alpha |
| `/bloodhound:fetch <question>` | Sourced research: up to `maxPack` packs (default 3), one per domain; no value without a source |
| `/bloodhound:nose [all \| pr <nr> \| <base>..<head>] [fix]` | Code review by read-only packs, one angle each; every finding gets a second look |
| `/bloodhound:trail <url \| path> [flows] [fix]` | Test a site or app as a user in Claude in Chrome, one flow per pack, with screenshots |
| `/bloodhound:dig <target> [auto]` | Reverse engineer an app or binary with REA: a sourced report per part, then a rebuild from that report on your yes |
| `/bloodhound:sniff [all] [fix]` | Release check in one hunt: code review, a user test of the site, and your tests and leak check; one overview that says ready or not ready |
| `/bloodhound:litter <goal>` | Up to `maxPack` design variants side by side, with screenshots |
| `/bloodhound:kennel [maxPack 6 maxPups 8 \| reset]` | Show or set the caps for packs and pups in new hunts; starts no hunt |
| `/bloodhound:scent [weeks]` | A local profile of how you decide, so the alpha can answer for you; starts no hunt |

| During a hunt | What it does |
| --- | --- |
| `/bloodhound-status` | Show the state of the hunt and open the pane |
| `/bloodhound-join [name]` | Make an open session a pack |
| `/bloodhound-done [summary]` | Sign a pack off for review |
| `/bloodhound-stop` | End the hunt and list what to clean up |

With `fix`, confirmed findings of medium severity and up become build packs with the normal review; qa retests each fix until the flow is green.

## Good to know

- **Requirements.** Claude Code 2.1.322 or newer with mods, `git`, and a project folder you have trusted (run `claude` there once). `/bloodhound:trail` (and `/bloodhound:sniff` with a site) also needs Claude in Chrome connected; `/bloodhound:dig` needs REA (the `reverse-engineer-anything` skill).
- **Fresh session.** Start one after installing or updating: an old session keeps the previous version loaded. Until you start a hunt, the plugin does nothing.
- **One setting.** The alpha asks whether it may set `worktree.bgIsolation` to `none` for the hunt, and restores it at the end. Left on, `claude --bg` puts every pack in a worktree of its own, which breaks the worktrees the alpha makes; on no, an alpha hunt starts no build packs, and research, audit and qa hunts start no packs at all.
- **Not included.** Unattended nights with keep-awake or deadlines, Codex or other non-Claude sessions, a daemon or dashboard. One hunt at a time.
- **Cleanup.** `/bloodhound-stop` lists the worktrees, branches and sessions to remove; nothing is deleted for you. State lives in `~/.claude/bloodhound/`. Uninstall with `claude plugin uninstall bloodhound@bloodhound`.

Pre-release, MIT license, tested in CI on Ubuntu, Windows and macOS. Expect rough edges. Reference for the agents (tools, messages, run folder): [docs/reference.md](docs/reference.md)
