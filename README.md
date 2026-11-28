<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="bloodhound" width="140">
  </picture>
</p>

# bloodhound

A Claude Code plugin. One session (the alpha) plans the work, starts worker sessions (packs), answers their questions and reviews their work, so nothing counts as done until it has been checked.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/alpha-pack-dark.svg">
  <img alt="Diagram: you, the alpha with its heartbeat, three packs in their own worktrees with pups, the message loop and the stop gate." src="docs/alpha-pack-light.svg" width="100%">
</picture>

## Install

```
claude plugin marketplace add <path-or-repo>
claude plugin install bloodhound@bloodhound
```

`<path-or-repo>` is a local folder or `t1mvdploeg/bloodhound`. Without a role the plugin is inert: no pane, no band, no stop gate.

## How it works

**Alpha and packs.** Type `/bloodhound:alpha <goal>`. The alpha asks a short round of questions (what it may decide, whether dependent packs may start by themselves, whether review pups may run), plans, and splits big goals into packs. It registers each pack with `add_pack` before starting it; a session that is not registered never becomes a pack. A build pack gets its own git worktree (`.claude/worktrees/bh-<name>`) and branch (`bloodhound/<run>/<name>`) and starts as `claude --bg`. A dependent pack starts as soon as its dependency is approved. An open session can join with `/bloodhound-join [name]`.

**Pups.** A pack may run its own subagents, its pups, to search, build or review in parallel. While they work the stop gate is open and the pack is woken when they finish; packs never wait with `sleep`.

**Questions.** A pack asks the alpha with `ask_alpha`, not you. The alpha decides anything reversible; merges, deletions, money and real product decisions reach you as a push notification.

**Baseline and stop gate.** A build pack records its test baseline (`baseline`) before its first edit. It cannot simply stop: until it has signed off with `done`, the mod sends it back to its brief. The gate lets go while the pack waits for an answer, a review or its pups, when the run is paused or the alpha is gone, when you type `stop` in the pack, or when it is stuck.

**Checkpoints.** The brief divides the work into pieces. After each piece the pack calls `checkpoint` and keeps working; the alpha gives a short interim verdict, so problems show up in the first hour.

**Verdicts.** The alpha approves or rejects only with the `verdict` tool, which writes a file the pack reads; a typed "approved" changes nothing. The verdict pins the reviewed commit: a later commit needs a new sign-off. At each sign-off the alpha can run two Opus 5.5 review pups (design; function and coverage) that get the code and screens, not its conclusion. After three rejections (research: two) it asks you instead of another round. A verdict reaches the pack as `[bloodhound] verdict: approved` or `rejected` with the alpha's notes below it, and the pack's rules carry the last notes too. A verdict for the whole pack is only accepted after the pack signed off; before that the alpha can only judge a piece.

**Heartbeat and howl.** A timer in the mod, not a model, watches every pack. A pack silent for 30 minutes triggers one `howl` to the alpha; any progress restarts the count. The alpha is never woken on a schedule.

**Handover.** At 40% context a pack writes a handover note and the alpha starts a fresh pack from it. The alpha hands over itself with `/bloodhound:alpha resume <run-id>`. From 85% of the five-hour usage window no new packs start; at 95% the run pauses until the reset.

**Finish.** When every pack is approved you get one summary. Merging waits for your yes; bloodhound never pushes. `stop_run` lists what to clean up (worktrees, branches, sessions) and the alpha reports what stayed. If you are away it keeps `report.md` (decisions made without you, open questions). The panes show each pack's status, cost and pups.

**Analyse.** `/bloodhound:alpha analyse [weeks]` writes a local profile of how you decide, so the alpha answers as you would. You see it first.

State lives in `~/.claude/bloodhound/runs/<run-id>/`. Defaults (`packHandoverAt` 40, `silentMin` 30, `maxRejections` 3) can be overridden per run with `limits` in `start_run`.

## Research mode

`/bloodhound:research <question>` uses the same machinery for investigation instead of building. After an intake it starts one pack per domain (at most 3), each with up to 4 pups searching in parallel across the web and your own files; no browser. Each domain agrees on the fields every item needs, and a pack cannot sign off while a field is missing, a value has no source, or "not found" lacks what was tried. The alpha reviews coverage for at most two rounds. Each domain gets a report with a `.sources.json` next to it, plus an overview, in `docs/onderzoek/<topic>/` of your project.

## Cheatsheet

| Who | Name | What it does |
| --- | --- | --- |
| you | `/bloodhound:alpha <goal>` | Start a run; this session becomes the alpha |
| you | `/bloodhound:alpha resume <run-id>` | Continue a run in a fresh alpha |
| you | `/bloodhound:alpha analyse [weeks]` | Build your local decision profile; starts no run |
| you | `/bloodhound:research <question>` | Start a research run |
| you | `/bloodhound-status` | Print the state of the run and open the pane (unasked, a pane only shows from 144 columns) |
| you | `/bloodhound-stop` | End the run |
| you | `/bloodhound-join [name]` | Make an open session a pack |
| pack | `/bloodhound-done [summary]` | Sign off for review |
| alpha tool | `start_run({ goal, mandate, criteria, decisions, limits? })` | Create a run and become its alpha |
| alpha tool | `resume_run({ id })`, `stop_run()` | Take over or end a run |
| alpha tool | `add_pack({ name, kind, cwd, dependsOn?, fields?, report? })` | Register a pack before it starts |
| alpha tool | `verdict({ pack, approved, notes, commit?, piece? })` | Approve or reject (with `piece`: a checkpoint) |
| pack tool | `ask_alpha({ question })` | Ask the alpha a question |
| pack tool | `baseline({ command, summary })` | Record the test baseline |
| pack tool | `checkpoint({ piece, evidence, commit? })` | Report a finished piece |
| pack tool | `done({ summary, evidence, commit? })` | Sign off for review |
| pack tool | `handover({ path })` | Hand the pack over to a fresh session |
| message | `[bloodhound] question from <name>: …` | Pack asks |
| message | `[bloodhound] <name> signed off for review.` | Pack is ready |
| message | `[bloodhound] checkpoint from <name>: <piece>` | Interim review wanted |
| message | `[bloodhound] howl: <name> silent for <n> min` | Heartbeat found a quiet pack |
| message | `[bloodhound] <name> can start: <deps> approved` | A dependent pack may start |
| message | `[bloodhound] <name> handed over: …` | Start a fresh pack with the handover |
| message | `[bloodhound] <name> committed after approval: …` | Approval no longer holds |
| message | `[bloodhound] verdict: approved\|rejected` | To a pack: your verdict, the alpha's notes follow on the next lines |
| message | `[bloodhound] checkpoint verdict: approved\|rejected (<piece>)` | To a pack: the interim verdict for a piece, notes follow |

## What it does not do

- No unattended nights with keep-awake or deadlines.
- No Codex or other non-Claude sessions.
- No daemon, web dashboard or browser in research mode.
- It does not push, and it merges only after you agree.
- One run at a time.

## Requirements

Claude Code with mods (2.1.322 or newer). The project folder must be trusted (run `claude` there once).

Alpha, MIT license. Expect rough edges.
