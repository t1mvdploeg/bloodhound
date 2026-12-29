# Reference

For people who read the code or debug a hunt. The README covers what you type; this covers what the agents use.

## Tools

| Who | Name | What it does |
| --- | --- | --- |
| alpha tool | `start_run({ goal, mandate, criteria, decisions, limits? })` | Create a hunt and become its alpha |
| alpha tool | `resume_run({ id })`, `stop_run()` | Take over or end a hunt |
| alpha tool | `add_pack({ name, kind, cwd, dependsOn?, fields?, report?, model?, verify?, evidence?, ports? })` | Register a pack before it starts. `model`: the model the pack runs on (shown in the pane). `ports`: its dev-server ports, stopped on approval (Windows; macOS and Linux through lsof). `verify`: the exact test command; the pack must run it and the alpha reruns it. `evidence: 'screens'`: the pack must hand in screenshots. Kind `check`: see Check packs |
| alpha tool | `start_pack({ pack, brief, from?, model? })` | Start a registered pack: a build pack's worktree (from a full commit hash, if given) with the project's local settings, the brief in `briefs/<name>.md`, and `claude --bg` in the pack's folder. In a folder without git, a research pack starts in the project folder itself. Refused while a session still runs the pack, and for a new pack at the usage limit. |
| alpha tool | `tell_pack({ pack, text })` | Message a pack (answers, re-briefs, extra work). The text is stored in the pack file and shown in the pack's rules as `Last message from the alpha:` (a peer message could be forged); it stays valid after a handover |
| alpha tool | `verdict({ pack, approved, notes, commit?, piece?, tests? })` | Approve or reject (with `piece`: a checkpoint). `tests: { commit, passed, summary }` is the alpha's own run of the pack's `verify` command on the pinned commit; approving a pack with `verify` is refused without it. A whole approval of a build pack needs `commit`: the full hash, equal to the commit the pack signed off with, or it is refused. It also checks the pack's worktree HEAD (read from the `.git` files): if it is not that commit, or cannot be read, the approval is refused |
| pack tool | `ask_alpha({ question })` | Ask the alpha a question |
| pack tool | `baseline({ command, summary })` | Record the test baseline |
| pack tool | `checkpoint({ piece, evidence, commit? })` | Report a finished piece (`commit` required for build packs; the full hash) |
| pack tool | `done({ summary, evidence, commit?, tests?, screens? })` | Sign off for review. `tests: { command, commit, passed, summary }` is required when the pack has `verify`: same command, the signed commit, `passed` true. `screens: string[]` (paths) is required, and the files must exist and be non-empty (checked with stat, so files over 4 MiB pass), when the pack has `evidence: 'screens'`. `commit` (the full hash from `git rev-parse HEAD`) is required for build packs; research packs omit it |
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
| `[bloodhound] <name> joined from <folder>. Send it a brief.` | A session joined the hunt with `/bloodhound-join`; start it with a brief |
| `[bloodhound] the alpha left you a message (<time>): read alphaMessages in <run folder>/pack/<name>.json (also in your rules from your next turn).` | To a pack: the wake-up for a `tell_pack` message. The text is in the pack file at once; the pack's rules are built once per turn, so a pack that is mid-turn only sees it there from its next turn |
| `[bloodhound] <name> is still waiting for your review (commit <hash or none>).` | The pack called `done` again while in review: a fixed reminder, never new claims |
| `[bloodhound] verdict: approved\|rejected` | To a pack: your verdict, the alpha's notes follow on the next lines |
| `[bloodhound] checkpoint verdict: approved\|rejected (<piece>)` | To a pack: the interim verdict for a piece, notes follow |

## Hunt flow in detail

**Alpha and packs.** Type `/bloodhound:alpha <goal>`. The alpha asks a short round of questions (what it may decide, whether dependent packs may start by themselves, whether review pups may run), plans, and splits big goals into packs. It registers each pack with `add_pack` before starting it; a session that is not registered never becomes a pack. A build pack gets its own git worktree (`.claude/worktrees/bh-<name>`) and branch (`bloodhound/<run>/<name>`) and starts as `claude --bg`. A dependent pack starts as soon as its dependency is approved. An open session can join with `/bloodhound-join [name]`.

**Pups.** A pack may run its own subagents, its pups, to search, build or review in parallel. While they work the stop gate is open and the pack is woken when they finish; packs never wait with `sleep`.

**Questions.** A pack asks the alpha with `ask_alpha`, not you. The alpha decides anything reversible; merges, deletions, money and real product decisions reach you as a push notification.

**Baseline and stop gate.** A build pack records its test baseline (`baseline`) before its first edit. It cannot simply stop: until it has signed off with `done`, the mod sends it back to its brief. The gate lets go while the pack waits for an answer, a review or its pups, when the hunt is paused or the alpha is gone, when background tasks or crons are pending (the block still counts toward stuck), when you type `stop` in the pack (it holds until you type something else), or when it is stuck.

**Checkpoints.** The brief divides the work into pieces. After each piece the pack calls `checkpoint` and keeps working; the alpha gives a short interim verdict, so problems show up in the first hour.

**Verdicts.** The alpha approves or rejects only with the `verdict` tool, which writes a file the pack reads; a typed "approved" changes nothing. The verdict pins the reviewed commit: a later commit needs a new sign-off. At each sign-off the alpha can run two Opus 5.5 review pups (design; function and coverage) that get the code and screens, not its conclusion. After three rejections (research: two) it asks you instead of another round. A verdict reaches the pack as `[bloodhound] verdict: approved` or `rejected` with the alpha's notes below it, and the pack's rules carry the last notes too. A verdict for the whole pack is only accepted after the pack signed off; before that the alpha can only judge a piece.

**Heartbeat and howl.** A timer in the mod, not a model, watches every pack. A pack silent for 30 minutes triggers one `howl` to the alpha; any progress restarts the count. The alpha is never woken on a schedule.

**Handover.** At 40% context a pack writes a handover note and the alpha starts a fresh pack from it. The alpha hands over itself with `/bloodhound:alpha resume <run-id>`. From 85% of the five-hour usage window no new packs start; at 95% the hunt pauses until the reset.

**Finish.** When every pack is approved you get one summary. Merging waits for your yes; bloodhound never pushes. An approved pack's background session is stopped at once (`claude stop`), and also a dev server on the pack's `ports` (Windows; macOS and Linux through `lsof`) that started after the pack was registered (a server that was already there is kept), so finished packs do not keep running. `stop_run` stops the rest and lists what to clean up (worktrees, the real branch names, sessions that would not stop) and the alpha reports what stayed. If you are away it keeps `report.md` (decisions made without you, open questions). The panes show each pack's status, cost and pups.

**Profile.** `/bloodhound:scent [weeks]` (default 8) writes a local profile of how you decide, so the alpha answers as you would. You see it first. It starts no hunt.

**Status pane.** `/bloodhound-status` prints the state of the hunt and opens the pane; unasked, a pane only shows from 144 columns.

## Run folder and limits

State lives in `~/.claude/bloodhound/runs/<run-id>/`. Defaults (`packHandoverAt` 40, `silentMin` 30, `maxRejections` 3) can be overridden per hunt with `limits` in `start_run`. `maxPack` (default 3) and `maxPups` (pups per pack at once, default 4) are enforced by the mod; `maxHeavy` (default 2) is advice to the alpha for heavy builds.

`/bloodhound:kennel` sets the defaults for new hunts in `~/.claude/bloodhound/kennel.json`, shaped `{ "limits": { "maxPack": 6 }, "maxHeavy": 2 }`. Values outside their bounds, non-numbers, fractions in a count and unknown keys are ignored (bounds: `aliveMs` 90000-3600000, `handoverAt` and `packHandoverAt` 20-100, `noNewAt`, `pause5hAt` and `pauseWeekAt` 10-100); broken JSON means defaults only. `start_run` reads it once and writes the result into `run.json`, so a running hunt keeps its caps. `maxPack` and `maxPups` from the kennel are a ceiling: `limits` in `start_run` may lower them, not raise them. `start_run` and `resume_run` end their result with `Caps: maxPack N, maxPups N, maxHeavy N.`

Two refusals: `add_pack` says `maxPack M reached (N open). Wait until one is approved or stops; a new cap from /bloodhound:kennel applies to the next run.` when the open packs are at the cap, except when it registers an existing check pack again. A pack is open unless it is approved, has not ticked for `aliveMs` (a dead or never-started pack), or is planned and waiting on a `dependsOn` pack that is not yet approved; a pup start in a pack session says `maxPups M reached (N running)` when `pending`, `running` and `waiting` agents are at the cap. If counting fails, the pup starts anyway.

## Research mode in detail

`/bloodhound:fetch <question>` uses the same machinery for investigation instead of building. After an intake it starts one pack per domain (at most `maxPack`), each with up to `maxPups` pups searching in parallel across the web and your own files; no browser. Each domain agrees on the fields every item needs, and a pack cannot sign off while a field is missing, a value has no source, or "not found" lacks what was tried. The alpha reviews coverage for at most two rounds. Each domain gets a report with a `.sources.json` next to it, plus an `overview.md`, in `docs/research/<topic>/` of your project.

## Check packs and findings

Kind `check` is a read-only pack for audits. `add_pack` needs a relative `report` ending in `.md` in a folder of its own (stored with `/`; not the project root; every segment is a plain name: letters, digits, `_`, `-`, `.`, space, no leading dot, no trailing dot or space, no `~` or `:`, so never `.git` or `.claude`), and a `cwd` that is a plain local folder (no UNC, `\\?\`, `..` or shell characters). Research and check packs share one detached worktree per hunt, `.claude/worktrees/reports-<run-id>` (outside git, research packs use the project folder): the alpha moves the reports into the project once the packs of a phase are approved, and `stop_run` lists that worktree once. Its HEAD stays on one commit, which is in `log.md`. The plugin changes no Claude Code settings. `add_pack` is refused when the HEAD of the `cwd` cannot be read (a check pack needs a git project). The write gate reads `notebook_path` for `NotebookEdit` and `file_path` for `Edit` and `Write`; an empty or non-string path is refused. Any pack session whose pack file is missing cannot use `Edit`, `Write` or `NotebookEdit`. `verify` is refused on any kind but build. A second `add_pack` with the name of a check pack that is not approved registers it again (new starting HEAD, pup count restarts, a live pack stays working, name kept). The pack is adopted by the first line of its brief: `bloodhound pack <name> run <run-id>`. It writes only inside its report folder (UNC, drive-relative and any path with a `..` segment are refused, as is any segment that breaks the plain-name rule above; a path like `\dir` lands on the cwd's drive) and may not run commit-capable git commands (also through `Monitor`). `done` is refused while `<report>.findings.json` has gaps, while fewer pups were started since the (re-)registration than there are findings, when the HEAD of its `cwd` moved since `add_pack`, or when that HEAD cannot be read. Its screenshots come from `items[].evidence`; a check pack with `evidence: 'screens'` and no findings (a clean qa flow) must pass them in `screens` instead, so a green flow still shows proof. A check pack's screenshots must be images (`.png`, `.jpg`, `.jpeg`, `.webp`) inside its report folder, with no `..`: not its report text, not a temp file. The user's `/bloodhound-done` goes through the same gates but passes no `tests` or `screens`, so a pack with `verify` or `evidence` signs off with the `done` tool itself. A check pack is escalated after 2 rejections, like research.

Findings file (at most 10 items):

| Field | Meaning |
| --- | --- |
| `scope` | What was checked |
| `items[].id`, `title` | Short identifier and title |
| `items[].where` | File and line |
| `items[].severity` | `low`, `medium`, `high` or `critical` |
| `items[].evidence` | What shows it |
| `items[].scenario` | How it goes wrong |
| `items[].confirmed` | `true` when a second look (a pup) agreed |
| `items[].confirmNote` | What that second look found |

## Log

`<run folder>/log.md` has one line per event: `add_pack`, `done`, `checkpoint`, `verdict`, `tell_pack` (not its text), `ask_alpha`, `handover` and `stop`. The pane closes after `stop` and shows each pack's model.

`log.md` is split at 3 MiB (more than 3 * 1024 * 1024 bytes): the next line moves the old content to `log-<n>.md` (the first free `n` from 1) and starts `log.md` again. A log that exists but cannot be read is never overwritten.

## Stop request

bloodhound-desk asks for a stop by writing `~/.claude/bloodhound/stop-request.json` (always the plugin's own root, not `BLOODHOUND_HOME`): `{ "run": "<run-id>", "at": "<ISO>", "by": "bloodhound-desk" }`. The alpha checks it on every tick. An empty or unreadable file is no request. A request is acted on only if `run` is the current run and this alpha's own, `at` is at most 10 minutes old, not before the hunt began and not more than 60 seconds in the future. Whatever the outcome the file is emptied (`$.fs` cannot delete or rename), and a valid request ends the hunt as `/bloodhound-stop` does; the alpha is told to report it and to do the cleanup list. A request that is ignored leaves `stop request from bloodhound-desk ignored (bad time | too old | other run)` in the log of the run it names, but only if that id is valid and the run exists; nothing under `runs/` is ever created for it. `by` is never read. The stop itself logs `run stopped (asked from bloodhound-desk)`.

## Cost and usage fields

- `alpha.json` `cost`: `{ usd, before, session }`. `usd` is the running total of the session named by `session`. After a handover the first tick of the new session (or its stop, if that comes first) adds the old `usd` to `before`; the cost of an alpha is `before + usd`. A stop by the alpha saves its latest reading; without a reading, or when another session stops the hunt, the last known cost stays. A cost without `session` (a 0.6.0 file) is taken over as it is, without adding.
- The totals are not exact: cost after the old session's last tick (and its final turn) is not counted at a handover, an alpha's turns after the stop (the cleanup) are not counted, and a pack still running 0.6.0 that hands over to a 0.7.0 session loses the 0.6.0 session's last `usd`.
- `pack/<name>.json` `cost` has the same `before` and `session` next to `usd`, `pups`, `running` and `models`. The cost of a pack is `before + usd`; the pane shows that figure per pack and in `spent`.
- `alpha.json` `usage` also has `at` (moves only when the numbers change), `fiveResetsAt` and `weekResetsAt`.
- The cost of a hunt is the packs plus the alpha. The pane shows `cost  $X total (alpha $Y)` under `HUNT`, or `$X total` while the alpha's cost is unknown, shortened with `…` in a narrow pane.

## Skills

`/bloodhound:nose [all | pr <nr> | <base>..<head>] [fix]` runs check packs over a diff, a PR or the repo (see `skills/nose/SKILL.md`). `/bloodhound:litter <goal>` runs one build pack per design variant with `evidence: 'screens'` (see `skills/litter/SKILL.md`). `/bloodhound:trail <url | path> [flows] [fix]` runs one check pack per flow with `evidence: 'screens'` in Claude in Chrome, with one Chrome user at a time over the whole hunt (flow and retest packs one by one, confirm pups one after another, build packs never). Each pack works in a tab of its own, copies its screenshots (`save_to_disk` JPEGs) to `docs/qa/<topic>/<pack>/` and writes `<flow>.md` plus `<flow>.findings.json` (`where` is `<flow>/step <n>`, `evidence` a screenshot path). With `fix`, confirmed faults of medium and higher become build packs. Each approved fix is retested by a check pack `<flow>-retest-<n>` in the report worktree, against the app the alpha starts from the fix worktree on a free temporary port that is not one of the user's fixed ports (see `skills/trail/SKILL.md`). The alpha skill asks for a model per role at intake, gives a weight line, accepts a goal that is a file path, and finishes like a wrap-up: handoff, which `.md` files were updated, state in five lines.

`/bloodhound:dig <target> [auto]` reverse engineers with REA (the `reverse-engineer-anything` skill; dig stops if no `mcp__rea__*` tools are present). Phase 1 is one research pack per part, where a source is REA evidence (tool, target, place) or a file; reports and `overview.md` go to `docs/reverse/<topic>/`. Phase 2 rebuilds from the report with build packs and `verify`, never by copying decompiled code. Between the phases the alpha waits for your yes, unless `auto` is the last word. Packs that run heavy engines count toward `maxHeavy` (see `skills/dig/SKILL.md`).

`/bloodhound:sniff [all] [fix]` is the check before shipping: one hunt of check packs in `docs/release/<topic>/`, namely the code angles of nose (bugs and security by default), one flow pack per flow as in trail if there is a site or app, a `checks` pack that runs the test command and the leak check and reports each as green, failed or not checked, and an oplevercheck pack if that skill is installed. The alpha writes `overview.md`, whose first line is `Ready`, `Not ready` or `Not fully checked: <parts>`; a chosen part that did not run is never green. With `fix`, findings of medium and higher become build packs, and each fix is retested by a new check pack `<part>-retest-<n>` in the report worktree against the fix commit (see `skills/sniff/SKILL.md`).
