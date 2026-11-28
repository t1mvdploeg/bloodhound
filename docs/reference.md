# Reference

For people who read the code or debug a run. The README covers what you type; this covers what the agents use.

## Tools

| Who | Name | What it does |
| --- | --- | --- |
| alpha tool | `start_run({ goal, mandate, criteria, decisions, limits? })` | Create a run and become its alpha |
| alpha tool | `resume_run({ id })`, `stop_run()` | Take over or end a run |
| alpha tool | `add_pack({ name, kind, cwd, dependsOn?, fields?, report? })` | Register a pack before it starts |
| alpha tool | `tell_pack({ pack, text })` | Message a pack (answers, re-briefs, extra work). The text is stored in the pack file and shown in the pack's rules as `Last message from the alpha:` (a peer message could be forged); it stays valid after a handover |
| alpha tool | `verdict({ pack, approved, notes, commit?, piece? })` | Approve or reject (with `piece`: a checkpoint). A whole approval of a build pack needs `commit`: the full hash, equal to the commit the pack signed off with, or it is refused. It also checks the pack's worktree HEAD (read from the `.git` files): if it is not that commit, or cannot be read, the approval is refused |
| pack tool | `ask_alpha({ question })` | Ask the alpha a question |
| pack tool | `baseline({ command, summary })` | Record the test baseline |
| pack tool | `checkpoint({ piece, evidence, commit? })` | Report a finished piece (`commit` required for build packs; the full hash) |
| pack tool | `done({ summary, evidence, commit? })` | Sign off for review. `commit` (the full hash from `git rev-parse HEAD`) is required for build packs; research packs omit it |
| pack tool | `handover({ path })` | Hand the pack over to a fresh session |

## Messages

| Message | Meaning |
| --- | --- |
| `[bloodhound] question from <name>: …` | Pack asks |
| `[bloodhound] <name> signed off for review.` | Pack is ready |
| `[bloodhound] checkpoint from <name>: <piece>` | Interim review wanted |
| `[bloodhound] howl: <name> silent for <n> min` | Heartbeat found a quiet pack |
| `[bloodhound] <name> can start: <deps> approved` | A dependent pack may start |
| `[bloodhound] <name> handed over: …` | Start a fresh pack with the handover. The pack's own handover notice lands at the pack's next turn; a pack that finishes in one turn signs off instead |
| `[bloodhound] <name> committed after approval: …` or `… after sign-off: …` | Fires on any commit-capable git command after approval or sign-off, even one that made no commit; the pack needs a new sign-off. Also fires when the worktree HEAD no longer matches the reviewed commit (or cannot be read), whatever command moved it |
| `[bloodhound] <name> joined from <folder>. Send it a brief.` | A session joined the run with `/bloodhound-join`; start it with a brief |
| `[bloodhound] the alpha left you a message: read alphaMessage in <run folder>/pack/<name>.json (also in your rules from your next turn).` | To a pack: the wake-up for a `tell_pack` message. The text is in the pack file at once; the pack's rules are built once per turn, so a pack that is mid-turn only sees it there from its next turn |
| `[bloodhound] <name> is still waiting for your review (commit <hash or none>).` | The pack called `done` again while in review: a fixed reminder, never new claims |
| `[bloodhound] verdict: approved\|rejected` | To a pack: your verdict, the alpha's notes follow on the next lines |
| `[bloodhound] checkpoint verdict: approved\|rejected (<piece>)` | To a pack: the interim verdict for a piece, notes follow |

## Run flow in detail

**Alpha and packs.** Type `/bloodhound:alpha <goal>`. The alpha asks a short round of questions (what it may decide, whether dependent packs may start by themselves, whether review pups may run), plans, and splits big goals into packs. It registers each pack with `add_pack` before starting it; a session that is not registered never becomes a pack. A build pack gets its own git worktree (`.claude/worktrees/bh-<name>`) and branch (`bloodhound/<run>/<name>`) and starts as `claude --bg`. A dependent pack starts as soon as its dependency is approved. An open session can join with `/bloodhound-join [name]`.

**Pups.** A pack may run its own subagents, its pups, to search, build or review in parallel. While they work the stop gate is open and the pack is woken when they finish; packs never wait with `sleep`.

**Questions.** A pack asks the alpha with `ask_alpha`, not you. The alpha decides anything reversible; merges, deletions, money and real product decisions reach you as a push notification.

**Baseline and stop gate.** A build pack records its test baseline (`baseline`) before its first edit. It cannot simply stop: until it has signed off with `done`, the mod sends it back to its brief. The gate lets go while the pack waits for an answer, a review or its pups, when the run is paused or the alpha is gone, when background tasks or crons are pending (the block still counts toward stuck), when you type `stop` in the pack (it holds until you type something else), or when it is stuck.

**Checkpoints.** The brief divides the work into pieces. After each piece the pack calls `checkpoint` and keeps working; the alpha gives a short interim verdict, so problems show up in the first hour.

**Verdicts.** The alpha approves or rejects only with the `verdict` tool, which writes a file the pack reads; a typed "approved" changes nothing. The verdict pins the reviewed commit: a later commit needs a new sign-off. At each sign-off the alpha can run two Opus 5.5 review pups (design; function and coverage) that get the code and screens, not its conclusion. After three rejections (research: two) it asks you instead of another round. A verdict reaches the pack as `[bloodhound] verdict: approved` or `rejected` with the alpha's notes below it, and the pack's rules carry the last notes too. A verdict for the whole pack is only accepted after the pack signed off; before that the alpha can only judge a piece.

**Heartbeat and howl.** A timer in the mod, not a model, watches every pack. A pack silent for 30 minutes triggers one `howl` to the alpha; any progress restarts the count. The alpha is never woken on a schedule.

**Handover.** At 40% context a pack writes a handover note and the alpha starts a fresh pack from it. The alpha hands over itself with `/bloodhound:alpha resume <run-id>`. From 85% of the five-hour usage window no new packs start; at 95% the run pauses until the reset.

**Finish.** When every pack is approved you get one summary. Merging waits for your yes; bloodhound never pushes. `stop_run` lists what to clean up (worktrees, branches, sessions) and the alpha reports what stayed. If you are away it keeps `report.md` (decisions made without you, open questions). The panes show each pack's status, cost and pups.

**Profile.** `/bloodhound:profile [weeks]` (default 8) writes a local profile of how you decide, so the alpha answers as you would. You see it first. It starts no run.

**Status pane.** `/bloodhound-status` prints the state of the run and opens the pane; unasked, a pane only shows from 144 columns.

## Run folder and limits

State lives in `~/.claude/bloodhound/runs/<run-id>/`. Defaults (`packHandoverAt` 40, `silentMin` 30, `maxRejections` 3) can be overridden per run with `limits` in `start_run`.

## Research mode in detail

`/bloodhound:research <question>` uses the same machinery for investigation instead of building. After an intake it starts one pack per domain (at most 3), each with up to 4 pups searching in parallel across the web and your own files; no browser. Each domain agrees on the fields every item needs, and a pack cannot sign off while a field is missing, a value has no source, or "not found" lacks what was tried. The alpha reviews coverage for at most two rounds. Each domain gets a report with a `.sources.json` next to it, plus an `overview.md`, in `docs/research/<topic>/` of your project.
