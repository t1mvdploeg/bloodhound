<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="watchdog-packs" width="140">
  </picture>
</p>

# watchdog-packs

A Claude Code plugin (`watchdog`). One Claude Code session (the alpha) plans the work, starts worker sessions (the pack), answers their questions and reviews their work, so nothing is called "done" until it has been checked.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/alpha-pack-dark.svg">
  <img alt="Diagram: you, the alpha, three packs in their own worktrees, the message loop and the stop gate." src="docs/alpha-pack-light.svg" width="100%">
</picture>

## Install

In Claude Code:

```
/plugin marketplace add t1mvdploeg/watchdog-packs
/plugin install watchdog@watchdog
```

Nothing else to configure. Without a role the plugin is inert: no pane, no band, no stop gate.

## How it works

**Alpha and pack.** Type `/watchdog:alpha <goal>` in the session you want to direct from. The alpha asks a short round of questions (what it may decide itself, whether background sessions may skip isolation), writes a plan and splits the goal into at most three packs. Each pack gets its own git worktree and branch (`watchdog/<run>/<name>` under `.claude/worktrees/`) and a written brief with every decision and permission up front, the acceptance criteria and the limits. The alpha starts each pack as a background session (`claude --bg`). A session you already have open can join with `/watchdog-join [name]`.

**Questions go to the alpha.** A pack asks with the `ask_alpha` tool, not you. The alpha decides anything reversible plus small product choices itself. Only merges, deletions, money and real product decisions reach you, as a push notification.

**The stop gate.** A pack cannot simply stop. Until it has signed off with the `done` tool (summary plus evidence), the mod blocks the stop and sends it back to its brief. The gate lets go while the pack waits for an answer or a review, when the run is paused, when the alpha is gone (no heartbeat for 3 minutes), when you type `stop` in the pack, or after three blocks in a row without any edit or command (or twelve in total); then the pack is marked stuck and the alpha is told.

**Review.** On sign-off the alpha checks git log and status, type-check and tests against the pack's baseline, the UI in a browser, and the brief beside it. A rejected pack fixes the list and signs off again. When every pack is approved you get one summary; merging waits for your yes, and watchdog never pushes.

All traffic is plain messages with a `[watchdog]` prefix, which the mod parses exactly:

```
[watchdog] question from api: ...                      pack  → alpha
[watchdog] api signed off for review.                  pack  → alpha
[watchdog] rejected: 1) ... 2) ...                     alpha → pack
[watchdog] approved                                    alpha → pack
[watchdog] usage at 95%: run paused until ...          mod   → alpha
```

**Pause and resume.** The mod reads the account usage. From 85% of the five-hour window no new packs start; at 95% (or 98% of the week) the run pauses and every pack finishes its step and goes quiet. After the reset the alpha lifts the pause and wakes the packs.

**Handover.** When the alpha's context passes 40% it writes a handover into the run folder and opens a fresh alpha with `/watchdog:alpha resume <run-id>`.

**Panes.** In a wide terminal the alpha shows a run pane (each pack's status and context use, what needs you) and each pack shows its own (brief, status, checks, last word from the alpha). On narrow screens the alpha shows a one-line band. Background packs show their pane when you `claude attach` to them. `/watchdog-status` prints the same state as text.

**Your words count.** When you type in a pack session, the pack follows you and the mod forwards your message to the alpha, so it does not undo your change.

**Analyse.** `/watchdog:alpha analyse [weeks]` reads what you typed in recent sessions and your memory notes, and writes a local profile of how you decide, so the alpha answers the way you would. You see it first; it never leaves your machine.

State lives in `~/.claude/watchdog/runs/<run-id>/` (`run.json`, `alpha.json`, `log.md`, `pack/<name>.json`).

### Cheatsheet

| Who | Command | What it does |
| --- | --- | --- |
| you | `/watchdog:alpha <goal>` | Start a run; this session becomes the alpha |
| you | `/watchdog:alpha resume <run-id>` | Continue a run in a fresh alpha (also used for the handover) |
| you | `/watchdog:alpha analyse [weeks]` | Build your local decision profile (default 8 weeks); starts no run |
| you | `/watchdog-status` | Print the state of the run |
| you | `/watchdog-stop` | End the run (alpha only, or any session once the alpha is gone) |
| you | `/watchdog-join [name]` | Make an open session a pack of the running run |
| pack | `/watchdog-done [summary]` | Sign the pack off for review |
| alpha tool | `start_run`, `resume_run`, `stop_run` | Create, take over or end the run |
| pack tool | `ask_alpha`, `done` | Ask the alpha a question; sign off with summary and evidence |
| alpha reply | `[watchdog] approved` | Release the pack's stop gate |
| alpha reply | `[watchdog] rejected: 1) … 2) …` | Send the pack back with a numbered fix list |

## What it does not do

- No unattended nights with keep-awake, deadlines or reports.
- No Codex or other non-Claude sessions.
- No separate program or daemon.
- No web dashboard.
- It does not push, and it merges only after you agree.
- One run at a time.

## Requirements

Claude Code with mods (2.1.322 or newer). Pack sessions start in the background, so the project folder must be trusted: run `claude` there once and accept the prompt.

Alpha, v0.1.0, MIT license. Expect rough edges.
