# watchdog

One Claude Code session (the alpha) plans the work, starts worker sessions (the pack), answers their questions and reviews their work, so nothing is called "done" until it has been checked.

<!-- screenshot: alpha and pack panes side by side, added after the first public run -->

## Install

In Claude Code:

```
/plugin marketplace add t1mvdploeg/watchdog
/plugin install watchdog@watchdog
```

Nothing else to configure. Without a role the plugin is inert: no pane, no band, no stop gate.

## How it works

**Alpha and pack.** Type `/watchdog:alpha <goal>` in the session you want to direct from. The alpha asks a short round of questions (what it may decide on its own, whether background sessions may skip isolation), writes a plan, and splits the goal into at most three packs. Each pack gets its own git worktree and branch (`watchdog/<run>/<name>` under `.claude/worktrees/`) and a written brief with every decision and permission up front, the acceptance criteria and the limits. The alpha starts each pack as a background session (`claude --bg`). A session you already have open can join with `/watchdog-join [name]`.

**Questions go to the alpha.** A pack asks with the `ask_alpha` tool, not the user. The alpha decides anything reversible plus small product choices itself. Only merges, deletions, money and real product decisions reach you, as a push notification.

**The stop gate.** A pack cannot simply stop. Until it has signed off with the `done` tool (summary plus evidence), the mod blocks the stop and sends it back to its brief. The gate lets go while the pack waits for an answer or a review, when the run is paused, when the alpha is gone (no heartbeat for 3 minutes), when you type `stop` in the pack, or after three blocks in a row without any edit or command (or twelve blocks in total), in which case the pack is marked stuck and the alpha is told.

**Review.** On sign-off the alpha reviews: git log and status, type-check and tests against the pack's baseline, the UI in a browser, and the brief beside it. It replies `[watchdog] approved` or `[watchdog] rejected: 1) ... 2) ...`, and a rejected pack fixes the list and signs off again. When every pack is approved you get one summary; merging waits for your yes, and watchdog never pushes.

**Pause and resume.** The alpha's mod reads the account usage. From 85% of the five-hour window no new packs start; at 95% (or 98% of the week) the run pauses and every pack finishes its step and goes quiet. After the reset the alpha lifts the pause and wakes the packs.

**Panes.** In a wide terminal the alpha shows a run pane (every pack with its status and context use, what needs you) and each pack shows its own (brief, status, checks, last word from the alpha). On narrow screens and mobile the alpha shows a one-line band instead. Background packs show their pane when you `claude attach` to them. `/watchdog-status` prints the same state as text.

**Your words count.** When you type in a pack session, the pack follows you and the mod forwards your message to the alpha, so it does not undo your change.

**Handover.** When the alpha's context passes 40% it writes a handover into the run folder and opens a fresh alpha with `/watchdog:alpha resume <run-id>`.

**Analyse.** `/watchdog:alpha analyse [weeks]` reads what you typed in recent sessions and your memory notes, and writes a local profile of how you decide, so the alpha answers the way you would. You see it first; it never leaves your machine.

State lives in `~/.claude/watchdog/runs/<run-id>/` (`run.json`, `alpha.json`, `log.md`, `pack/<name>.json`). Commands: `/watchdog-join`, `/watchdog-done`, `/watchdog-status`, `/watchdog-stop` (also the `stop_run` tool for the alpha).

## What it does not do

- No unattended nights with keep-awake, deadlines or reports.
- No Codex or other non-Claude sessions.
- No separate program or daemon.
- No web dashboard.
- It does not push, and it merges only after you agree.
- One run at a time.

## Requirements

Claude Code with mods (2.1.322 or newer). Pack sessions start in the background, so the project folder must be trusted: run `claude` there once and accept the prompt.

## Status

Alpha, v0.1.0. Expect rough edges.

## License

MIT
