# Reference

For people who read the code or debug a hunt. The README covers what you type; this covers what the agents use.

- [Tools](#tools)
- [Start of a hunt](#start-of-a-hunt)
- [Packs and worktrees](#packs-and-worktrees)
- [Gates](#gates)
- [Verdicts](#verdicts)
- [Messages](#messages)
- [Waiting, handover and finish](#waiting-handover-and-finish)
- [Run folder and limits](#run-folder-and-limits)
- [Skills](#skills)
- [Check packs and findings](#check-packs-and-findings)
- [Stop request](#stop-request)
- [Cost and usage fields](#cost-and-usage-fields)

## Tools

| Who | Name | What it does |
| --- | --- | --- |
| alpha tool | `start_run({ goal, mandate, criteria, decisions, answers, away?, follows?, limits? })` | Create a hunt and become its alpha. Refused without all eight `answers` (see [Start of a hunt](#start-of-a-hunt)). `follows: '<run-id>'` makes it a correction round: answers left out come from that hunt, marked `From <run-id>`, except `purpose` and `result` |
| alpha tool | `resume_run({ id })` | Take over a hunt. Returns the handover text, one line per pack (kind, status, commit, open question), the last ten lines of `log.md`, the caps and the models. For a hunt from before 0.13 it also says to read all of `log.md` |
| alpha tool | `go_on({ go, unlimited?, weekCap? })` | Pass on your answer to the clock of an unleash hunt |
| alpha tool | `stop_run()` | End a hunt; writes `proof.md` in the run folder |
| alpha tool | `handover_alpha({ text, force? })` | Write `handover.md` and open a new terminal that resumes the hunt (see [Handover](#handover)) |
| alpha tool | `add_pack({ name, kind, cwd, dependsOn?, fields?, report?, model?, verify?, verifyBy?, taste?, evidence?, ports? })` | Register a pack before it starts. `kind`: `build`, `research` or `check`. `model`: overrides the run's model for this pack. `ports`: its dev-server ports, stopped on approval (Windows; macOS and Linux through `lsof`). `verify`: the exact test command; the pack must run it and the mod runs it again at the approval. `verifyBy: 'alpha'`: for tests over 10 minutes, the alpha runs them instead. `taste: true`: the pack makes one screen first (see [Taste stop](#taste-stop)). `evidence: 'screens'`: the pack must hand in screenshots. Also makes the report worktree |
| alpha tool | `start_pack({ pack, brief, from?, model? })` | Start a registered pack: makes the worktree it needs (a build pack's from `from`, a full commit hash, or the project HEAD) with the project's local settings, writes `briefs/<name>.md` and runs `claude --bg` in the pack's folder. Copies ignored files and tries `verify` first (see Starting a pack). Model: `model`, else the pack's, else the run's review model for a check pack and build model otherwise. In a folder without git, a research pack starts in the project folder. Refused while a session still runs the pack, and for a new pack at the usage limit |
| alpha tool | `tell_pack({ pack, text, keepQuestion? })` | Message a pack (answers, re-briefs, extra work). It counts as the answer to an open question, unless `keepQuestion` parks that question: then it stays under `NEEDS YOU`, also after the sign-off. The text is stored in the pack file and shown in the pack's rules under `Messages from the alpha` (a peer message could be forged); the last ten are kept, also after a handover |
| alpha tool | `verdict({ pack, approved, notes, commit?, piece?, by?, tests? })` | Approve or reject a pack; with `piece: 'taste'`, only its first screen. See [Verdicts](#verdicts) |
| alpha tool | `needs_user({ pack, question?, answered? })` | Pass a pack's question on to you: it moves from `WITH ALPHA` to `NEEDS YOU` in the pane until the pack is answered. `answered: true` takes a parked question away |
| alpha tool | `check_landed()` | After the merge: is every approved commit on the base branch, and are the tests green there (see [After the merge](#after-the-merge)) |
| alpha tool | `set_away({ away })` | The user leaves or is back; kept as `away` in `run.json` |
| pack tool | `ask_alpha({ question })` | Ask the alpha a question |
| pack tool | `baseline({ command, summary })` | Record the test baseline |
| pack tool | `checkpoint({ piece, evidence, commit?, screens? })` | Log a finished piece that later work builds on; the alpha is not woken. With `piece: 'taste'` and `screens` it hands in the first screen of a new look; for the last or only piece the pack calls `done`. In a build pack a missing or short `commit` is filled in with the worktree HEAD |
| pack tool | `done({ summary, evidence, commit?, tests?, screens?, noChange? })` | Sign off for review (see [Gates](#gates)) |
| pack tool | `handover({ path })` | Hand the pack over to a fresh session |

## Start of a hunt

### Questionnaire

`/bloodhound:alpha <goal>` starts with questions. `start_run` refuses without a non-empty `answers` string for each of: `purpose`, `result` (what comes out, in what medium, an example to follow, when it is good enough), `outOfScope`, `weight`, `reviewPups`, `autostart`, `taste` and `workplace`. The alpha never fills in an answer you did not give. The answers are kept in `run.json`.

### Models

`run.json` keeps one model per role, shown in the `Models:` line of `start_run` and `resume_run`: `build` (default `sonnet`; builds and researches), `review` (default `opus`; reviews, confirms) and `search` (default `haiku`; searches, cleans up). Set them with `/bloodhound:kennel`. A name is 1 to 60 letters, digits or `. _ : [ ] -`, starting with a letter or digit; an invalid one falls back to the default. The mod uses `build` and `review` when it starts a pack; a pack cannot read them, so the alpha names them in the brief for its pups.

## Packs and worktrees

The alpha registers each pack with `add_pack` before it starts it; a session that is not registered never becomes a pack. A dependent pack starts as soon as its dependency is approved. An open session can join with `/bloodhound-join [name]`. A pack may run its own subagents, its pups, to search, build or review in parallel; it never waits with `sleep`.

A build pack gets its own git worktree (`.claude/worktrees/bh-<name>`) and branch (`bloodhound/<run>/<name>`). No worktree is made while `.claude/worktrees/` is not git-ignored, and a half-made one (a checkout that was cut off) is refused.

The alpha's `Bash` and `PowerShell` refuse a `cd` into a worktree: it would move the alpha's session there, and then it can start no more packs. A change that ends with the command passes: `(cd "<dir>" && <command>)` in Bash, `Push-Location "<dir>"; try { <command> } finally { Pop-Location }` in PowerShell. A background list (`cd <dir> && <command> &`) passes too, and a session whose project root is itself a worktree may `cd` inside it. The guard catches honest mistakes, it is no shell parser: a folder that only exists at run time (backticks with spaces, `eval`, another command's output) gets through.

## Gates

**Baseline.** A build pack records its test baseline (`baseline`) before its first edit.

**Starting a pack.** When the project has a `.worktreeinclude` (gitignore patterns, the file Claude Code itself reads for the worktrees it makes), `start_pack` copies the files that it names and that git ignores in the new worktree, such as `.env`, into the worktree of a build pack and into the report worktree. The file mode is kept on macOS and Linux. A file that is there stays, more than 200 files or 20 MB copies nothing, and the alpha sees names only. Secrets then sit in more folders until the worktrees are removed. In a new worktree of a build pack the mod then runs `verify` once, before the session starts, and warns when it is red or gives no result. It refuses only when the hunt was paused during that run: call it again later, the worktree is ready. The result, also none, is reused for the same commit and command. Not tried: a pack this alpha did not register itself (a handover), a command that starts with `!`, one with `verifyBy: 'alpha'`, one a deny rule stops, and while other tests run. A long suite delays the first start by up to 10 minutes.

**Stop gate.** A pack cannot simply stop: until it has signed off with `done`, the mod sends it back to its brief, with the alpha's notes if it was rejected. The gate lets go while the pack waits for an answer, a review or its pups, when the hunt is paused or the alpha is gone, when background tasks or crons are pending (the block still counts toward stuck), when you type `stop` in the pack (it holds until you type something else), or when it is stuck.

**Sign-off.** `commit` (full hash from `git rev-parse HEAD`) is required for build packs; research packs omit it. `tests: { command, commit, passed, summary }` is required when the pack has `verify`: same command, the signed commit, `passed` true. `screens` (paths to non-empty files, checked with stat) is required when the pack has `evidence: 'screens'`. A build pack's `done` is also refused when the worktree is on another commit, when `git status` lists anything (loose screenshots, the copied `.claude/settings.local.json` and what lay there before a session joined do not count), when nothing changed since the commit the pack started from (unless `noChange` gives the reason), and while a pup still runs. A pup cannot call `done`. A screenshot older than the last changed file (images, Markdown and tests aside) is only a warning in the message to the alpha. A pack without a known start commit (`/bloodhound-join`, or a hunt from before 0.15) skips the check for changes. `done` is refused once when the alpha wrote a message the pack has not seen; the refusal shows it.

**Conflicts.** After a build pack's sign-off the mod tries its commit against every other build pack that is approved or in review, with `git merge-tree --write-tree` (git 2.38 or newer; older: one line in the log). No worktree or branch changes. The alpha gets `Warning: conflicts with <pack> in <files>` with the sign-off; it holds nothing up. Only text conflicts are seen: two changes that merge cleanly can still break each other.

## Verdicts

The alpha approves or rejects only with the `verdict` tool, which writes a file the pack reads; a typed "approved" changes nothing.

- A verdict for the whole pack is only accepted after the pack signed off; before that the alpha can only judge the look of a taste stop.
- On a build pack, a whole verdict needs `commit`, a rejection too: the full hash the pack signed off.
- An approval also checks the pack's worktree HEAD (read from the `.git` files): if it is not that commit, or cannot be read, it is refused.
- A pack with `verify` is approved only when the mod itself ran that command in the pack's worktree and it ended with exit code 0. The worktree must be clean before the run and on the same commit after it. The command runs in `bash` with `pipefail` (in `sh` where there is no bash; on Windows in the `bash.exe` of Git for Windows), for at most 10 minutes, one suite at a time. A failure refuses the approval with the last 40 lines, and so does a pack that went on working meanwhile. No permission prompt is shown for this command: the alpha names it to you before the first pack, a deny rule in your settings stops it, and it only runs when the pack file still holds the command and folder the alpha registered. After a handover the new alpha has to name the command once itself, or `verify: 'none'` for a pack that has none. The result is kept in the verdict file as `tests: { by: 'mod', commit, passed, exitCode, seconds, summary }`.
- Before those tests the mod compares the test files of a build pack with the commit it started from (the one the alpha remembers from `start_pack`; after a handover the one in the pack file). It names deleted test files, files with fewer assertions or more skip and only markers, changed test scripts in `package.json` (also those a test script or `verify` calls), changed or new runner settings (also inside `package.json`, `pyproject.toml`, `setup.cfg` and `vite.config`) and changed CI files. The approval is then refused until the alpha answers in `loosened`; the list and the answer are kept in the verdict file and on the proof card. It works by known patterns: an honest clean-up can be named, an assertion that is always true is not seen, and a `Makefile` and tests inside a source file (Rust) are not compared. A pack without a known start commit is not compared; the result and the proof card say so.
- A second `add_pack` for a build pack that is not approved, with another `verify` or `verifyBy`, changes only that.
- With `verifyBy: 'alpha'` the mod does not run it: the alpha passes `tests: { commit, passed, summary }` from its own run, kept with `by: 'alpha'`. That is the alpha's word, not a check.
- The approval pins the commit: a later commit needs a new sign-off.
- The pack gets `[bloodhound] verdict: approved` or `rejected` with the notes below it, and its rules carry the last notes. A rejected look also goes to its `alphaMessages`, so a later verdict does not overwrite it.
- After three rejections (research and check packs: two) the alpha asks you instead of another round.

### Taste stop

For a pack registered with `taste: true`. The pack makes one screen, commits it and calls `checkpoint({ piece: 'taste', evidence, screens })`. From then on the mod refuses its `Edit`, `Write` and `NotebookEdit`, and its `done`, until the alpha passes on your answer: `verdict({ pack, piece: 'taste', approved, by: 'user', notes })`. A no opens the stop again for a new screen; a yes lets it build the rest. The alpha may approve a look itself (`by: 'alpha'`) only while `away` is true; it may send back a broken screen at any time. Both are lines in `log.md`. Two limits: that you really said yes is the alpha's word, and files written through Bash are not stopped.

### After the merge

`start_run` keeps the project folder and its branch as `root` and `base` in `run.json`. `check_landed` looks per approved build pack whether the pinned commit is in `base` (`git merge-base --is-ancestor`). When the project is on `base` without changes to tracked files, it runs each distinct `verify` command once in the project folder; a command this alpha did not register, one with `verifyBy: 'alpha'`, or one that starts with `!` (the proof of a bite hunt, red once the fix is in), is not run. Per pack the answer is `landed, tests green`, `landed, tests red` (with the output), `landed, not tested: <reason>` or `not on <base> (not merged yet, or squashed or rebased)`: after a squash or rebase the work may be there under another commit, so it is never called missing. The pane shows `landed 2 of 3`. `stop_run` only compares commits and puts what was not found on top of its cleanup list. The mod never merges or pushes.

**Proof card.** `stop_run` writes `proof.md` in the run folder from what the mod stored, without a model: per pack the approved commit, the test command with exit code, time and who ran it, the number of rejections, the landing check and the cost, the share of the alpha in it, then every rejection with its reason and the answers about changed tests. What is missing reads `not tested`, `not checked` or `unknown`. It can hold private names and paths, so it stays there until you have read it.

Review pups run only if you agreed at intake. The advice is one final review of everything at the end, and two pups per pack only for risky work.

## Messages

| Message | Meaning |
| --- | --- |
| `[bloodhound] question from <name>: …` | Pack asks |
| `[bloodhound] <name> signed off for review.` | Pack is ready |
| `[bloodhound] taste from <name>: …` | The first screen of a new look, for you to judge |
| `[bloodhound] howl: <name> silent for <n> min` | Heartbeat found a quiet pack |
| `[bloodhound] <name> can start: <deps> approved` | A dependent pack may start |
| `[bloodhound] <name> handed over: …` | Start a fresh pack with the handover |
| `[bloodhound] <name> committed after approval: …` or `… after sign-off: …` | Fires on any commit-capable git command after approval or sign-off, even one that made no commit; the pack needs a new sign-off. Also fires when the worktree HEAD no longer matches the reviewed commit (or cannot be read), whatever command moved it |
| `[bloodhound] <name> joined from <folder>. Send it a brief.` | A session joined the hunt with `/bloodhound-join`; start it with a brief |
| `[bloodhound] the alpha left you a message (<time>): read alphaMessages in <run folder>/pack/<name>.json (also in your rules from your next turn).` | To a pack: the wake-up for a `tell_pack` message |
| `[bloodhound] <name> is still waiting for your review (commit <hash or none>).` | The pack called `done` again while in review: a fixed reminder, never new claims |
| `[bloodhound] <name> stands still at a dialog (permission prompt): only the user can answer it (claude attach <id>). …` | To the alpha: a pack's session waits at a dialog |
| `[bloodhound] no five-hour usage figure for 10 min: …` / `… figure is back: …` | To the alpha: the usage limit is not watched, or is again |
| `[bloodhound] verdict: approved\|rejected` | To a pack: your verdict, the alpha's notes follow on the next lines |
| `[bloodhound] taste verdict: approved\|rejected` | To a pack: the answer on its first screen, notes follow |

## Waiting, handover and finish

### Silent or waiting

A timer in the mod, not a model, watches every pack. A pack silent for 30 minutes triggers one `howl` to the alpha; any progress restarts the count. A pack that waits more than 15 minutes in review or for an answer (a usage pause does not count) gets you one notification and a line in `log.md`: the alpha itself may hang. A question that waits that long moves to `NEEDS YOU` by itself, and the alpha is woken to park it. A pack quiet for 2 minutes is looked up in `claude agents --json`; when its session has `status: waiting` (a permission prompt or another question on its screen), the alpha hears it at once, with the `claude attach` line, instead of after 30 minutes. The alpha is never woken on a schedule.

### Handover

At 40% context a pack writes a handover note and the alpha starts a fresh pack from it. The notice reaches the pack at its next turn and is not sent after sign-off.

The alpha calls `handover_alpha`. It writes `handover.md` and opens a new terminal in the project root (a pack or report worktree is stripped from the path, a worktree of your own stays) that resumes the hunt: Windows Terminal or a PowerShell window on Windows, Terminal on macOS. If that fails, the answer holds the command to paste. When the new one took over, the old alpha closes its own session and the window with it (`/exit`; the conversation stays under `claude --resume`; on macOS the Terminal window stays open unless your Terminal profile closes it when the shell exits). After 3 minutes without a takeover it is told so; a second call within 2 minutes is refused unless `force` is true.

From 85% of the five-hour usage window no new packs start; at 95% the hunt pauses until the reset. Without a five-hour figure neither can work: after 10 minutes without one while a pack works, the alpha is told once, and again when the figure is back. The hunt goes on, because with an API key there never is a figure.

### Finish

When every pack is approved you get one summary. Merging waits for your yes; bloodhound never pushes. A pack that works in a terminal closes itself after its approval or handover, and a pack that handed over in the background stops itself. The last alpha stays open, because your summary is in it. An approved pack's background session is stopped at once (`claude stop`), and so is a dev server on its `ports` that started after the pack was registered. `stop_run` stops the rest and lists what to clean up (worktrees, the real branch names, sessions that would not stop). If you are away the alpha keeps `report.md` (decisions made without you, open questions). A question only you can answer is parked there and the pack goes on with the rest. Rejection points that came back in several packs go to `~/.claude/bloodhound/lessons.md`, per project, and into the briefs of the next hunt.

## Run folder and limits

State lives in `~/.claude/bloodhound/runs/<run-id>/`. Besides the goal, `run.json` holds `answers`, `away`, `models` and `reportCommit`.

### Limits

Defaults (`packHandoverAt` 40, `silentMin` 30, `maxRejections` 3) can be overridden per hunt with `limits` in `start_run`. `maxPack` (default 3) and `maxPups` (pups per pack at once, default 4) are enforced by the mod; `maxHeavy` (default 2) is advice to the alpha for heavy builds.

`/bloodhound:kennel` sets the defaults for new hunts in `~/.claude/bloodhound/kennel.json`, shaped `{ "limits": { "maxPack": 6 }, "maxHeavy": 2, "models": { "review": "opus" } }`. Values outside their bounds, non-numbers, fractions in a count and unknown keys are ignored (bounds: `aliveMs` 90000-3600000, `handoverAt` and `packHandoverAt` 20-100, `noNewAt`, `pause5hAt` and `pauseWeekAt` 10-100); broken JSON means defaults only. `start_run` reads it once and writes the result into `run.json`, so a running hunt keeps its caps and models. `maxPack` and `maxPups` from the kennel are a ceiling: `limits` in `start_run` may lower them, not raise them. `start_run` and `resume_run` end with `Caps: maxPack N, maxPups N, maxHeavy N.` and `Models: build …, review …, search ….`

`add_pack` says `maxPack M reached (N open). Wait until one is approved or stops; a new cap from /bloodhound:kennel applies to the next run.` when the open packs are at the cap, except when it registers an existing check pack again. A pack is open unless it is approved, has not ticked for `aliveMs` (a dead or never-started pack), or is planned and waiting on a `dependsOn` pack that is not yet approved. A pup start in a pack says `maxPups M reached (N running)` when `pending`, `running` and `waiting` agents are at the cap; if counting fails, the pup starts anyway.

### Log

`<run folder>/log.md` has one line per event: `add_pack`, `done`, `checkpoint`, `verdict`, `tell_pack` (not its text), `ask_alpha`, `handover`, the alpha's handover, a resume, the report worktree, long waits and `stop`. The pane closes after `stop` and shows each pack's model.

`log.md` is split at 3 MiB (more than 3 * 1024 * 1024 bytes): the next line moves the old content to `log-<n>.md` (the first free `n` from 1) and starts `log.md` again. A log that exists but cannot be read is never overwritten.

### Pane and profile

`/bloodhound-status` prints the state of the hunt and opens the pane; unasked, a pane only shows from 144 columns. The pane shows each pack's status, model, cost and pups. `NEEDS YOU` holds what only you can do: a question the alpha passed on, a look to judge, a stuck or silent pack. Other questions stand under `WITH ALPHA`. Push notifications come only for a question or look for you, a pack that is stuck or at a dialog, a missing usage figure and the end of the hunt.

`/bloodhound:kennel profile [weeks]` (default 8) writes a local profile of how you decide, so the alpha answers as you would. You see it first. It starts no hunt.

## Skills

### fetch

`/bloodhound:fetch <question>` uses the same machinery for investigation instead of building. After the questions it starts one pack per domain (at most `maxPack`), each with up to `maxPups` pups searching in parallel across the web and your own files; no browser. Each domain agrees on the fields every item needs, and a pack cannot sign off while a field is missing, a value has no source, or "not found" lacks what was tried. The alpha reviews coverage for at most two rounds. Each domain gets a report with a `.sources.json` next to it, plus an `overview.md`, in `docs/research/<topic>/` of your project.

### litter

`/bloodhound:litter <goal>` runs one build pack per design variant with `evidence: 'screens'` (see `skills/litter/SKILL.md`).

### bite, prowl, stalk

`/bloodhound:bite <bug>` holds one known bug. A build pack makes a test that fails because of it (its `verify` is that test turned around with `!`), up to `maxPack` check packs at once each try one suspected cause, and only a proven cause goes to the fix pack, whose `verify` is the new test plus the project's own. Reports go to `docs/bite/<topic>/`. A bug that cannot be made to happen ends the hunt: nothing is repaired on a guess.

`/bloodhound:prowl [folder | subject]` runs three research packs (the user, the project, outside) and keeps at most five chances, each with evidence, size and risk, in `docs/ideas/`. `docs/ideas/ideas.md` remembers what you chose and turned down. It builds nothing and reports no bugs.

`/bloodhound:stalk <company>` runs one research pack with nine fixed fields in `docs/companies/<slug>/<date>.md`. The first time it makes a one-page brief; after that it compares the two dates and reports only the changes. Companies and public pages only: no persons, no login, no contact.

### unleash

`/bloodhound:unleash <subject>` is one hunt in rounds. The alpha keeps a list of leads, puts packs on those that could change a conclusion most (each works the way of the skill that fits: fetch, stalk, dig, bite, litter, sniff, prowl, or a try-out in a throwaway worktree), collects new leads, and has every main conclusion attacked by a pack that did not work on it. It stops after two rounds without a new lead. The files are in `docs/unleash/<topic>/`: `brief.pdf` (one page), `report.pdf` and `appendix/` with every report, the leads, the try-outs and `sources.csv`; slides when you want them. Nothing of it is merged into your project.

**The clock** is kept by the mod in `alpha.json`, so a handover does not reset it. Every heartbeat adds the time since the last one; a pause at the usage limit and a gap longer than `aliveMs` (the computer slept, the alpha was gone) do not count.

| When | What happens |
| --- | --- |
| 8 hours of work | The alpha asks you whether to go on. `start_pack` refuses new packs; running ones work on |
| An hour of work without an answer | It goes on, with a new 8 hours, and a line in the log |
| The agreed share of the week is used | No new packs; it delivers what is there and waits |
| The week has reset after that (by its reset time: a waiting hunt gets no new figure) | It asks once. Here no answer means no |

`start_run({ unleash: { unlimited, weekCap } })` sets it (`weekCap` 1 to 95, above what is used already; without it the call starts nothing and says how much of the week is used), `go_on({ go, unlimited?, weekCap? })` passes on your answer. The pane shows `worked 6.5 of 8 h`. The first real hunt, a small one (six packs, two at a time), took almost four hours and about $22. The share is checked at every heartbeat and the delivery itself comes on top of it; the hard pause at `pauseWeekAt` still holds.

### dig

`/bloodhound:dig <target> [auto]` reverse engineers with REA (the `reverse-engineer-anything` skill; dig stops if no `mcp__rea__*` tools are present). Phase 1 is one research pack per part, where a source is REA evidence (tool, target, place) or a file; reports and `overview.md` go to `docs/reverse/<topic>/`. Phase 2 rebuilds from the report with build packs and `verify`, never by copying decompiled code. Between the phases the alpha waits for your yes, unless `auto` is the last word. Packs that run heavy engines count toward `maxHeavy` (see `skills/dig/SKILL.md`).

### sniff

`/bloodhound:sniff [all] [fix]` is the check before shipping: one hunt of check packs in `docs/release/<topic>/`, namely code angles (bugs and security by default), one flow pack per user flow if there is a site or app, a `checks` pack that runs the test command and the leak check and reports each as green, failed or not checked, and an oplevercheck pack if that skill is installed. The alpha writes `overview.md`, whose first line is `Ready`, `Not ready` or `Not fully checked: <parts>`; a chosen part that did not run is never green. Below it come only the confirmed bugs that can be fixed (where, how to repeat, the fix), then what could not be fixed here or was not checked. With `fix`, findings of medium and higher become build packs, and each fix is retested by a new check pack `<part>-retest-<n>` in the report worktree against the fix commit (see `skills/sniff/SKILL.md`). It makes no PDF; `/bloodhound:report` does when you ask.

`/bloodhound:sniff code [all | pr <nr> | <base>..<head>] [fix]` is the code review alone: one check pack per angle (bugs, security, performance, test coverage, dead code) over a diff, a PR or the repo, with reports in `docs/audit/<topic>/` (see `skills/sniff/references/code.md`).

`/bloodhound:sniff app <url | path> [flows] [fix]` is the user test alone. It runs one check pack per flow with `evidence: 'screens'` in Claude in Chrome, with one Chrome user at a time over the whole hunt (flow and retest packs one by one, confirm pups one after another, build packs never). Each pack works in a tab of its own, copies its screenshots (`save_to_disk` JPEGs) to `docs/qa/<topic>/<pack>/` and writes `<flow>.md` plus `<flow>.findings.json` (`where` is `<flow>/step <n>`, `evidence` a screenshot path). With `fix`, confirmed faults of medium and higher become build packs. Each approved fix is retested by a check pack `<flow>-retest-<n>` in the report worktree, against the app the alpha starts from the fix worktree on a free temporary port that is not one of the user's fixed ports (see `skills/sniff/references/app.md`).

### report

`/bloodhound:report [run-id | folder] [numbers | apa]` turns results into an A4 PDF: kind `advice` (cover, contents and method, one-page summary, chapters, sources) `release` (a release check, no cover, no sources) or `brief` (exactly one page). The alpha writes `report.json` next to the results (format: `skills/report/references/input.md`); `scripts/report.mjs` checks it (sums, source numbers, links, dates, a verdict that agrees with the parts and findings, what fits on a page) and prints it with Edge, Chrome or Chromium in a temporary profile. `BLOODHOUND_BROWSER` names another browser; then nothing else is tried. Without a browser, or when it fails, it writes an HTML file to print yourself. It never overwrites a file: it adds a number. Needs Node. `lang` is `en` or `nl`; another language gives its own `labels`. Not tested on a real printer.

### show

`/bloodhound:show [run-id | folder]` turns results into 2 to 12 slides. The alpha writes `show.json` (format: `skills/show/references/input.md`); `scripts/show.mjs` checks it, measures in the browser whether every text fits, and writes one HTML file with everything inside it and a 16:9 PDF. The base look is that of the report; `theme` takes the accent, dark, paper and text colours, fonts and logo of the project. Text needs a contrast of 4.5:1; an accent that is too bright is used for lines only. Keys: arrows, space, Home, End, `F` for full screen; click or swipe; below 700 pixels it scrolls. Without a browser only the HTML is written, and nobody checked the fit.

## Check packs and findings

Kind `check` is a read-only pack for audits. `add_pack` needs a relative `report` ending in `.md` in a folder of its own (stored with `/`; not the project root; every segment is a plain name: letters, digits, `_`, `-`, `.`, space, no leading dot, no trailing dot or space, no `~` or `:`, so never `.git` or `.claude`), and a `cwd` that is a plain local folder (no UNC, `\\?\`, `..` or shell characters).

Research and check packs share one detached worktree per hunt, `.claude/worktrees/reports-<run-id>`. `add_pack` and `start_pack` make it when it is missing and keep its commit in `run.json` (`reportCommit`), so a remade worktree is on the same commit; `log.md` names it too. The alpha moves the reports into the project once the packs of a phase are approved, and `stop_run` lists that worktree once. Outside git, research packs use the project folder. `add_pack` is refused when the HEAD of the `cwd` cannot be read (a check pack needs a git project).

It writes only inside its report folder (UNC, drive-relative and any path with a `..` segment are refused, as is any segment that breaks the plain-name rule above; a path like `\dir` lands on the cwd's drive) and may not run commit-capable git commands (also through `Monitor`).

The write gate reads `notebook_path` for `NotebookEdit` and `file_path` for `Edit` and `Write`; an empty or non-string path is refused. Any pack session whose pack file is missing cannot use `Edit`, `Write` or `NotebookEdit`. `verify` is refused on any kind but build. A second `add_pack` with the name of a check pack that is not approved registers it again (new starting HEAD, pup count restarts, a live pack stays working, name kept). The pack is adopted by the first line of its brief: `bloodhound pack <name> run <run-id>`.

`done` is refused while `<report>.findings.json` has gaps, while fewer pups were started since the (re-)registration than there are findings, when the HEAD of its `cwd` moved since `add_pack`, or when that HEAD cannot be read. Its screenshots come from `items[].evidence`; a check pack with `evidence: 'screens'` and no findings (a clean qa flow) must pass them in `screens` instead, so a green flow still shows proof. A check pack's screenshots must be images (`.png`, `.jpg`, `.jpeg`, `.webp`) inside its report folder, with no `..`: not its report text, not a temp file. The user's `/bloodhound-done` goes through the same gates but passes no `tests` or `screens`, so a pack with `verify` or `evidence` signs off with the `done` tool itself. A check pack is escalated after 2 rejections, like research.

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

## Stop request

[Bloodhound Desk](https://github.com/t1mvdploeg/bloodhound-desk) asks for a stop by writing `~/.claude/bloodhound/stop-request.json` (always the plugin's own root, not `BLOODHOUND_HOME`): `{ "run": "<run-id>", "at": "<ISO>", "by": "bloodhound-desk" }`. The alpha checks it on every tick. An empty or unreadable file is no request. A request is acted on only if `run` is the current run and this alpha's own, `at` is at most 10 minutes old, not before the hunt began and not more than 60 seconds in the future. Whatever the outcome the file is emptied (`$.fs` cannot delete or rename), and a valid request ends the hunt as `/bloodhound-stop` does; the alpha is told to report it and to do the cleanup list. A request that is ignored leaves `stop request from bloodhound-desk ignored (bad time | too old | other run)` in the log of the run it names, but only if that id is valid and the run exists; nothing under `runs/` is ever created for it. `by` is never read. The stop itself logs `run stopped (asked from bloodhound-desk)`.

## Cost and usage fields

- `alpha.json` `cost`: `{ usd, before, session }`. `usd` is the running total of the session named by `session`. After a handover the first tick of the new session (or its stop, if that comes first) adds the old `usd` to `before`; the cost of an alpha is `before + usd`. A stop by the alpha saves its latest reading; without a reading, or when another session stops the hunt, the last known cost stays. A cost without `session` (a 0.6.0 file) is taken over as it is, without adding.
- The totals are not exact: cost after the old session's last tick (and its final turn) is not counted at a handover, an alpha's turns after the stop (the cleanup) are not counted, and a pack still running 0.6.0 that hands over to a 0.7.0 session loses the 0.6.0 session's last `usd`.
- `pack/<name>.json` `cost` has the same `before` and `session` next to `usd`, `pups`, `running` and `models`. The cost of a pack is `before + usd`; the pane shows that figure per pack and in `spent`.
- `verdicts/<name>.json` keeps every rejection in `rejected` (`{ round, commit, piece, notes }`); `notes` is the latest verdict only.
- `alpha.json` `usage` also has `at` (moves only when the numbers change), `fiveResetsAt` and `weekResetsAt`.
- The cost of a hunt is the packs plus the alpha. The pane shows `cost  $X total (alpha $Y)` under `HUNT`, or `$X total` while the alpha's cost is unknown, shortened with `…` in a narrow pane.
