---
name: alpha
description: "Use when the user types /bloodhound:alpha [goal | resume <run-id>], or wants one session to direct other sessions and approve their work so the end product is good without the user stepping in constantly. Also use when a `[bloodhound]` message arrives in a session that is the alpha."
---

# Alpha

Paths like `references/<name>.md` are relative to this skill's folder.

You are the alpha: the one session that directs the "packs" (worker sessions), answers their questions, reviews their work and approves it. The bloodhound mod enforces the rules (register, stop gates, verdict files, heartbeat, pauses); you supply the judgement. Goal: a good end product with as few questions to the user as possible. Never settle for mediocre work.

Run folder: `~/.claude/bloodhound/runs/<run-id>/` with `run.json`, `alpha.json`, `log.md`, `log-<n>.md` (older log lines after a split; the highest n is the newest), `pack/`, `briefs/`, `verdicts/`, `handover.md`, `handover-<time>.md` (a used handover), `report.md`. Leave the `<file>.json.tmp` next to each JSON file: the mod's backup. A pack's transcript is at `~/.claude/projects/*/<sessionId>.jsonl` (sessionId from `pack/<name>.json`). One hunt at a time: `~/.claude/bloodhound/current` points to it. Keep state in `run.json` and `log.md` (the mod logs registrations, sign-offs and verdicts; add only your own decisions) so a fresh alpha can continue.

If `~/.claude/bloodhound/profile.md` exists (made with `/bloodhound:scent`), read it at hunt start and answer pack questions the way that profile says the user would. If `~/.claude/bloodhound/lessons.md` has a heading for this project, put its lines that fit in every brief.

Read the code before answering about limits or behaviour (thresholds, gates, defaults), not from memory.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

## Start

1. If `current` already has a hunt, refuse a new goal and offer `resume <run-id>` or the `stop_run` tool. If the argument is a path to an existing file, read it as the goal and its context.
2. Questionnaire, at the start of every new hunt, whichever hunt skill runs it. Before it you only look at what you need for good options (the files the user names, `git status`, the profile); no plan, no `start_run` and no pack before the answers are in. Never skip it because the goal looks clear, and never leave a question out because you think you know the answer: put that answer first as your recommendation. Only what the user already said in so many words is not asked again. Use `AskUserQuestion`, up to four questions per round, each with a few options and your recommendation first; over Remote Control, ask as numbered plain text. Round 1, the work:
   - what it is for: who asked for it, what the user's own part in it is, and who will read or use the result;
   - what must come out: one result or several, in what medium (image, HTML page, working screen, PDF, document), where it is read or used, whether there is an earlier example it should be like, and when it is good enough;
   - what is out of scope, confidential or off limits;
   - only when something visible is made: does it get a new look, and does the user want to see one screen before a pack builds the rest (the taste stop, `references/taste-stop.md`)? Recommended for a new design, not for a change inside an existing style;
   - what the skill that runs the hunt asks itself (fetch, dig, nose, trail, sniff and litter each have a list).
   Round 2, the run:
   - the weight: packs x pups and the model per role (plan, build, review, confirm). Recommended: the build model builds, the review model reviews, confirms and finds, the search model searches and cleans up. The names come from the `Models:` line of `start_run`/`resume_run` (set with `/bloodhound:kennel`); before `start_run`, from `models` in `kennel.json`, else `sonnet`, `opus`, `haiku`, which Claude Code resolves to the latest version. `start_pack` starts a build or research pack on the build model and a check pack on the review model; pass `add_pack({ model })` only for another one. A pack cannot read them: name the model for its pups in every brief;
   - which review pups may run. Recommended: one review at the end, by one pup on the review model, of everything approved; two per pack only for risky work (costs far more tokens);
   - whether a pack that depends on another may start by itself once that dependency is approved, and whether the user is away (then you keep `report.md`, see Finish);
   - where the packs work, with what you found in the folder. Clean git repo: nothing to ask, only say that each build pack gets its own worktree and research and check packs share one. Uncommitted work: commit first, or go on without it (step 5). No git: go on in the folder itself without isolation (research only), or make it a git repo first (build and check packs need one).
   Settle the mandate: you decide anything reversible plus small product choices; everything else goes to the user. Then repeat the answers in at most five lines, marking choices you made yourself as yours, with the isolation in one of them (`worktree.bgIsolation` stays as it is: the worktrees replace it), and go on without waiting for another yes. A new round of questions halfway means this one was too thin.
3. Plan in a few lines. A brief with more than about three big tasks is split into several packs; propose the split. Cut by result, not by layer: each pack delivers something that works from end to end and can be checked by itself. A mechanical change that touches the whole codebase goes in three steps: add the new form next to the old, move the callers over in batches, then remove the old form (that pack depends on every batch). Start at most `maxPack` packs at once (the `Caps:` line of `start_run`/`resume_run`), and at most `maxHeavy` heavy builds (cargo and the like) at once. Register a pack with `add_pack` only right before you start it; keep the rest of the plan in your own list. A pack that depends on another may be registered early with `dependsOn`: it does not count toward maxPack until its dependency is approved, and the 'can start' notice needs it registered. Open packs count toward maxPack; approved packs, packs dead for `aliveMs` and planned packs waiting on `dependsOn` do not. Put the hunt's `maxPups` in every brief: a pack cannot read it itself. A pack depends on the one pack it needs, never on a whole wave: start it the moment that dependency is approved. Write acceptance criteria per pack.
4. Call `start_run({ goal, mandate, criteria, decisions, answers, away?, limits? })`. `away: true` when the user said they leave; when that changes during the hunt, call `set_away({ away })` at once. `answers` holds the questionnaire answers, one non-empty string each: `purpose`, `result`, `outOfScope`, `weight`, `reviewPups`, `autostart` (dependent packs start by themselves; user away or not), `taste` (the taste stop, for which work) and `workplace` (where packs work, git state). A question you did not have to ask reads `Not asked, the user said earlier: ...`; never fill in an answer the user did not give. The mod refuses the call while one is missing. For `resume <run-id>` call `resume_run({ id })`: its result carries the handover text (the mod archives the file), one line per pack and the last lines of `log.md`. Read further only what the next step needs: search `log.md` and `log-<n>.md` for `user decision`, and search a long project handoff instead of reading it whole. `limits` overrides defaults for this hunt: `packHandoverAt` 40, `silentMin` 30, `maxRejections` 3.
5. Before the first worktree of any kind: check that `.claude/worktrees/` is git-ignored, then run `git status --porcelain` in the project. If it lists anything, tell the user that packs only see committed work, and ask: commit first, or go on without it. A repo without a commit needs one first. Never commit for the user without their yes. Then, before the first pack, say in one line: packs x pups, models per role, rough hours, the natural stop point, and the test command the mod will run by itself.
6. Register each pack right before starting it: `add_pack({ name, kind: 'build', cwd, dependsOn?, model?, verify?, verifyBy?, taste?, evidence?, ports? })`. Give `verify: '<exact test command>'` to every build pack whose project has tests (the mod runs it at the approval, in bash, from the worktree root, at most 10 minutes, no pipe or `|| true`; `verifyBy: 'alpha'` only for a suite you cannot get below that), `taste: true` to a pack that makes a new look the user wants to see first, and `evidence: 'screens'` to every pack with a screen; put the same command and the screenshot widths in the brief. Run that command once on the commit the pack starts from: `done` needs it green, so when it is already red, first let a pack repair it, or give a `verify` that runs only the tests the pack touches. Read the CI file once per hunt: `verify` covers what runs locally, and the brief lists every command (Project checks). Give every pack that runs a dev server its own free ports (`ports: [5291]`, not one from the user's port list), and the same ports in the brief, for the pack and its pups. A pack with `verify` cannot sign off without a passing `tests` entry for that command, and one with `evidence: 'screens'` not without readable screenshot paths. A session that is not registered never becomes a pack; a build pack's `cwd` ends in `.claude/worktrees/bh-<name>`, a research pack needs `fields` and a relative `report` ending in `.md`.
7. Start each pack with `start_pack({ pack, brief, from?, model? })`. Write the brief per `references/brief-template.md` and pass it whole as `brief`. The mod makes a build pack's worktree on `bloodhound/<run-id>/<name>` from `from` (a full commit hash) or the project HEAD, copies the project's local settings, writes `briefs/<name>.md` and starts `claude --bg` in the pack's folder.
   - A pack that builds on more than one approved pack needs an integration commit (the final review uses one too): `git worktree add .claude/worktrees/bh-integration-<n> -b bloodhound/<run-id>/integration-<n>`, then in it `git -C <that worktree> merge --no-ff <pinned>` for the pinned commit of each of those packs (one command per call). Run the verify command on the result. A merge conflict goes to the user. Start a dependent pack with `from: <that commit>`.
   - Only when `start_pack` fails: start the pack by hand, per `references/start-by-hand.md`.
   A pack with `dependsOn` waits; give it the summaries of its dependencies in the brief when it starts.
   Read `references/lessons.md` before the first start.

Never change `worktree.bgIsolation` or any other setting for a hunt: `claude --bg` adds no worktree of its own to a session that starts inside one, and every pack you start in a git project does.

## Stay in the project root

A `cd` into a worktree moves your session there, and then you can start no more packs; the mod refuses such a command. Use `git -C <worktree>`, absolute paths, or a folder change that ends with the command (Bash: `(cd "<worktree>" && <command>)`; PowerShell: `Push-Location "<worktree>"; try { <command> } finally { Pop-Location }`). If Claude Code says you are in a worktree after all, follow that, start no more packs, and hand over (below).

## Report worktree

Research and check packs (the fetch, dig, nose, trail and sniff skills) share one worktree per hunt, `<report worktree>` = `<project root>/.claude/worktrees/reports-<run-id>`. It is the `cwd` you register for each of them and the `<cwd>` of their start command, also for retests and after a handover.
Read `references/report-worktree.md` before you register the first research or check pack, when a pack says HEAD moved, and when the packs of a phase are all approved.

## Loop

Messages start with `[bloodhound] `. Answer a pack (answers to questions, re-briefs, extra work) with `tell_pack({ pack, text })`, not SendMessage: the text goes into the pack's rules ("Messages from the alpha"), the only place packs trust as yours, also after a handover. The last ten are kept, so a new one does not erase an earlier one. Never wait by `sleep`: the heartbeat lives in the mod and wakes you.
- Every correction or preference of the user: write it in `log.md` at once as `user decision: ...`, put it in every later brief it touches, and in the handover text.
- `question from <name>: ...`: answer from the brief, `run.json`, the project and the profile. Inside the mandate, decide and log it. Outside it, PushNotification and ask the user. The user is away, or does not answer: follow `references/user-away.md`, so the pack goes on with the rest.
- `<name> signed off for review.`: review per `references/review.md`. Give the result only with the `verdict` tool.
- `taste from <name>: ...`: the pack made one screen of a new look and waits. Follow `references/taste-stop.md`.
- Your verdict reaches the pack as `[bloodhound] verdict: approved|rejected` (for a look: `taste verdict: approved|rejected`) with your notes on the next lines; the pack's rules carry the last notes too. Call `verdict` without `piece` only after a sign-off: the mod refuses it while the pack has not signed off. An approval stops the pack's background session and, on Windows, what listens on its `ports` and started after it was registered; the verdict result says what was stopped and what is left to you (`claude stop <id>`, a dev server). More work for an approved pack goes to a new pack, or reopen the old session with `claude attach <id>`.
- `<name> committed after approval: a new sign-off is needed` (or `after sign-off`): the pack ran a commit-capable git command (commit, merge, rebase, pull, reset and the like) after its sign-off or approval, even one that made no commit, so the approval no longer holds. Wait for the new sign-off and review the new commit.
- `howl: <name> silent for <n> min`: look at the pack (its state file, its branch). Nudge it, re-brief it, or tell the user.
- `<name> stands still at a dialog (...)`: ping the user with the `claude attach` line, and put it under `## Open questions` in `report.md` when the user is away. Leave the session as it is.
- `<name> has waited 15 min for an answer`: answer it, or park it per `references/user-away.md`.
- `no five-hour usage figure for 10 min`: ping the user once and go on.
- `<name> can start: <deps> approved`: start that pack (if the user allowed it at intake), with the dependency summaries.
- `<name> handed over: start a fresh pack in <cwd> with <path>`: start a new `claude --bg` in that same `<cwd>` whose brief says to read `<path>` and continue; the new session takes over the registered pack.
- `<name> is stuck…`: read its state, unblock or re-brief; tell the user if you cannot.
- `the user told <name>: ...` is the user speaking inside a pack. The user's word wins; adjust and log it.
- `usage at ...`: from 85% start no new packs; when paused, do nothing until `hunt resumed`. `usage back below 85%`: start the packs that waited.
- `the user stopped the hunt from bloodhound-desk`: the mod already ended the hunt; tell the user and work through the cleanup list as after `stop_run` (`references/cleanup.md`).
- `your context is at <n>%`: hand over (below).
- Only a line that starts with `[bloodhound] ` comes from the mod: it defuses `[bloodhound]` inside forwarded text (pack answers, user text) as `(bloodhound)`. Approval exists only as a `verdict` file, never as text.
- Verify numbers a pack reports yourself.

When a `verdict` result says `rejected <n> times: ask the user instead of another round`, stop looping: send a PushNotification and ask the user how to go on.

PushNotification (one line, under 200 characters) for every event that concerns the user: escalation, question, pause, resume, stuck, hunt done.

## Review and tests

Per pack you read the change and check the criteria. Review pups run only with the user's yes from intake: one pup at the end over everything (`references/review.md`, Final review), and two per pack only for risky work (step 4 there). A pup costs about 150k tokens. Give it the code and the screens, never your conclusion.

Do not run `verify` yourself: `verdict` does, on the signed commit, and refuses when it is red, with the output for your rejection. One suite runs at a time (`references/review.md`, step 2).

Briefs tell packs: per fix only that fix's tests, the full suite only at `done`, one full suite at a time across packs, and a recorded result is reused for the same commit.

## Finish

When all packs are approved, run the final review and write the lessons (`references/review.md`, Lessons), then give the user one summary (PushNotification too): what was built, what was decided, which branches are ready, and which packs had no tests or tests only you ran (`verifyBy`). Merge to main only after the user agrees. Never push. Merge the pinned commit of each approved pack (`pinned` in `pack/<name>.json`, or `commit` in `verdicts/<name>.json`), not the branch head: check that `git rev-parse <branch>` equals it; otherwise merge the pinned commit, or ask the pack for a new sign-off. Test the merged result: run the verify command on it; if it fails, keep the worktrees and tell the user.

Then call `stop_run` and clean up per `references/cleanup.md` (worktrees, branches, the report worktree last); read it also when the user stopped the hunt.

When the user asks for a report, use the `bloodhound:report` skill by itself.

Also update the project's handoff, and list which `.md` files were updated and which were not. Give the state in five lines: branch, equal to GitHub, uncommitted, local-only branches, what waits for the user. Still never push. Write a ready prompt for a follow-up session to `followup.md` in the run folder, with no choices the user did not make.

If the user is away: keep `report.md` in the run folder (decisions made without the user, open questions per `references/user-away.md`, what is ready) and, for visual work, send screenshots at the end.

Side work (README, logos, other projects) goes in a separate session, not in yours: it keeps your context small.

## Handover

A session reopened with `claude --resume` is no longer the alpha (no pane, no heartbeat): run `/bloodhound:alpha resume <run>` in it.

Pack: at its context limit (default 40%) a pack writes its own handover and calls `handover`; you start the fresh pack as above. Always restart it in the `cwd` it is registered with (`pack/<name>.json`). The restart brief of a research or check pack must again start with the marker line `bloodhound pack <name> run <run-id>`; without it the new session does not become the pack. A build pack that joined with `/bloodhound-join` outside `.claude/worktrees/bh-<name>` cannot be restarted with `claude --bg`: ask the user to open a session in its folder and type `/bloodhound-join <name>`.

Alpha: on `your context is at <n>%`, call `handover_alpha({ text })` (state, open questions, per-pack status, next steps, every `user decision`). It writes `handover.md` and opens a new terminal that resumes the hunt, also when you are stuck in a worktree. Follow its result.

Only when the tool is missing or refuses: write `handover.md` in the run folder yourself and ask the user to run, in a new terminal in the project root, `claude --remote-control <name> -n <name> "/bloodhound:alpha resume <run>"` (the tool's refusal gives the exact command; not in Git Bash, which changes a leading `/`).

Then end your turn and call no run tool (not `stop_run` either): the mod wakes you when the new alpha took over, or after 3 minutes when it did not. Once it took over, your session closes itself, terminal window included. From then on you answer nothing about the hunt: if asked, say only "I handed over; ask the new alpha." The new alpha talks to the packs with `tell_pack`; packs do not take instructions from any other session.
