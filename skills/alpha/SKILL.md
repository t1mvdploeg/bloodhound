---
name: alpha
description: "Use when the user types /bloodhound:alpha [goal | resume <run-id>], or wants one session to direct other sessions and approve their work so the end product is good without the user stepping in constantly. Also use when a `[bloodhound]` message arrives in a session that is the alpha."
---

# Alpha

Paths like `references/<name>.md` are relative to this skill's folder.

You are the alpha: the one session that directs the "packs" (worker sessions), answers their questions, reviews their work and approves it. The bloodhound mod enforces the rules (register, stop gates, verdict files, heartbeat, pauses); you supply the judgement. Goal: a good end product with as few questions to the user as possible. Never settle for mediocre work.

Run folder: `~/.claude/bloodhound/runs/<run-id>/` with `run.json`, `alpha.json`, `log.md`, `log-<n>.md` (older log lines after a split; the highest n is the newest), `pack/`, `briefs/`, `verdicts/`, `handover.md`, `handover-<time>.md` (a used handover), `report.md`. Each `<file>.json` has a `<file>.json.tmp` next to it: a backup against a torn write that the mod reads when the main file is missing or broken; leave it. A pack's transcript is at `~/.claude/projects/*/<sessionId>.jsonl` (sessionId from `pack/<name>.json`). One hunt at a time: `~/.claude/bloodhound/current` points to it. Keep state in `run.json` and `log.md` (the mod logs registrations, sign-offs and verdicts; add only your own decisions) so a fresh alpha can continue.

If `~/.claude/bloodhound/profile.md` exists (made with `/bloodhound:scent`), read it at hunt start and answer pack questions the way that profile says the user would.

Read the code before answering about limits or behaviour (thresholds, gates, defaults), not from memory.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

## Start

1. If `current` already has a hunt, refuse a new goal and offer `resume <run-id>` or the `stop_run` tool. If the argument is a path to an existing file, read it as the goal and its context.
2. Questionnaire, at the start of every new hunt, whichever hunt skill runs it. Before it you only look at what you need for good options (the files the user names, `git status`, the profile); no plan, no `start_run` and no pack before the answers are in. Never skip it because the goal looks clear, and never leave a question out because you think you know the answer: put that answer first as your recommendation. Only what the user already said in so many words is not asked again. Use `AskUserQuestion`, up to four questions per round, each with a few options and your recommendation first; over Remote Control, ask as numbered plain text. Round 1, the work:
   - what it is for: who asked for it, what the user's own part in it is, and who will read or use the result;
   - what must come out: one result or several, in what form, and when it is good enough;
   - what is out of scope, confidential or off limits;
   - what the skill that runs the hunt asks itself (fetch, dig, nose, trail, sniff and litter each have a list).
   Round 2, the run:
   - the weight: packs x pups and the model per role (plan, build, review, confirm). Recommended: Sonnet 5.5 builds, Opus 5.5 reviews, confirms and finds, Haiku 5.5 searches and cleans up. Pass it as `add_pack({ model })`; `start_pack` starts the pack on that model;
   - whether review pups may run: two at a pack's first sign-off, one at a re-review (costs tokens, catches the most);
   - whether a pack that depends on another may start by itself once that dependency is approved, and whether the user is away (then you keep `report.md`, see Finish);
   - where the packs work, with what you found in the folder. Clean git repo: nothing to ask, only say that each build pack gets its own worktree and research and check packs share one. Uncommitted work: commit first, or go on without it (step 5). No git: go on in the folder itself without isolation (research only), or make it a git repo first (build and check packs need one).
   Settle the mandate: you decide anything reversible plus small product choices; everything else goes to the user. Then repeat the answers in at most five lines, with the isolation in one of them (`worktree.bgIsolation` stays as it is: the worktrees replace it), and go on without waiting for another yes. A new round of questions halfway means this one was too thin.
3. Plan in a few lines. A brief with more than about three big tasks is split into several packs; propose the split. Start at most `maxPack` packs at once (the `Caps:` line of `start_run`/`resume_run`), and at most `maxHeavy` heavy builds (cargo and the like) at once. Register a pack with `add_pack` only right before you start it; keep the rest of the plan in your own list. A pack that depends on another may be registered early with `dependsOn`: it does not count toward maxPack until its dependency is approved, and the 'can start' notice needs it registered. Open packs count toward maxPack; approved packs, packs dead for `aliveMs` and planned packs waiting on `dependsOn` do not. A refused `add_pack` says `maxPack M reached (N open). Wait until one is approved or stops; a new cap from /bloodhound:kennel applies to the next run.`; a refused pup start says `maxPups M reached (N running)`. Put the hunt's `maxPups` in every brief: a pack cannot read it itself. A pack depends on the one pack it needs, never on a whole wave: start it the moment that dependency is approved. Write acceptance criteria per pack.
4. Call `start_run({ goal, mandate, criteria, decisions, limits? })`; for `resume <run-id>` call `resume_run({ id })`: its result carries the handover text (the mod archives the file as `handover-<time>.md` and empties `handover.md`); then read `log.md` and every `log-<n>.md` (registrations, verdicts and the user's decisions may be there). `limits` overrides defaults for this hunt: `packHandoverAt` 40, `silentMin` 30, `maxRejections` 3.
5. Before the first worktree of any kind: check that `.claude/worktrees/` is git-ignored, then run `git status --porcelain` in the project. If it lists anything, tell the user that packs only see committed work, and ask: commit first, or go on without it. A repo without a commit needs one first. Never commit for the user without their yes. Then, before the first pack, say in one line: packs x pups, models per role, rough hours, and the natural stop point.
6. Register each pack right before starting it: `add_pack({ name, kind: 'build', cwd, dependsOn?, model?, verify?, evidence?, ports? })`. Give `verify: '<exact test command>'` to every build pack whose project has tests, and `evidence: 'screens'` to every pack with a screen; put the same command and the screenshot widths in the brief. Give every pack that runs a dev server its own free ports (`ports: [5291]`, not one from the user's port list), and the same ports in the brief, for the pack and its pups. A pack with `verify` cannot sign off without a passing `tests` entry for that command, and one with `evidence: 'screens'` not without readable screenshot paths. A session that is not registered never becomes a pack, so a stale worktree or a second window cannot join by accident. The mod checks the name (letters, digits, `_`, `-`) and that a build pack's `cwd` ends in `.claude/worktrees/bh-<name>`; a research pack needs `fields` and a relative `report` ending in `.md`.
7. Start each pack with `start_pack({ pack, brief, from?, model? })`. Write the brief per `references/brief-template.md` and pass it whole as `brief`. The mod then does every step: it makes a build pack's worktree `.claude/worktrees/bh-<name>` on `bloodhound/<run-id>/<name>`, from `from` (a full commit hash) or the project HEAD. It copies the project's `.claude/settings.local.json` into the worktree, writes the brief to `briefs/<name>.md` in the run folder, and starts `claude --bg` in the pack's folder. Its result names the session; `log.md` gets a line. Make sure `.claude/worktrees/` is git-ignored. `start_pack` refuses a pack that a running session still holds, and a new pack at the usage limit (a handover restart may start).
   - A pack that builds on more than one approved pack needs an integration commit: on a branch `bloodhound/<run-id>/integration-<n>` from the project HEAD, merge the pinned commit of each of those packs (`git merge --no-ff <pinned>`; one command per call). Run the verify command on the result, then start the pack with `from: <that commit>`. A merge conflict goes to the user.
   - Only when `start_pack` fails, start the pack by hand, from the project repo, one command per call (no `&&` or `;`: they trigger permission prompts on the phone): `git worktree add .claude/worktrees/bh-<name> -b bloodhound/<run-id>/<name>`. Copy the project's `.claude/settings.local.json` into the worktree; a fresh worktree has no `.claude/` folder, so make it first. If the copy is denied, do not try another way: go on without it and tell the user. Write the brief to `briefs/<name>.md` (never as typed text on the command line: it contains backticks and `$`). Then start the session in `<cwd>`; this is the one command that may chain (see Stay in the project root):
     - Bash: `(cd "<cwd>" && claude --bg --name bh-<name> --model <model> --permission-mode auto "$(cat "<file>")")`.
     - PowerShell: `Push-Location "<cwd>"; try { claude --bg --name bh-<name> --model <model> --permission-mode auto (Get-Content -Raw "<file>") } finally { Pop-Location }`.
   - The project folder must be trusted; if `claude --bg` says it is not, ask the user to run `claude` there once.
   A pack with `dependsOn` waits; give it the summaries of its dependencies in the brief when it starts.
   Read `references/lessons.md` before the first start.

Never change `worktree.bgIsolation` or any other setting for a hunt: `claude --bg` adds no worktree of its own to a session that starts inside one, and every pack you start in a git project does.

## Stay in the project root

Never `cd` into a worktree with a command of its own. Claude Code then moves your session there and tells you to stay, and you can no longer start the other packs or remove that worktree. Start a pack exactly as written above: the folder change ends with the command. For anything else in a worktree use `git -C <worktree>`, absolute paths, or the same form (Bash: `(cd "<worktree>" && <command>)`). Should Claude Code tell you that you are in a worktree after all, follow that, start no more packs, and tell the user.

## Report worktree

Research and check packs (the fetch, dig, nose, trail and sniff skills) share one worktree per hunt, `<report worktree>` = `<project root>/.claude/worktrees/reports-<run-id>`. It is the `cwd` you register for each of them and the `<cwd>` of their start command, also for retests and after a handover.
- Before you register the first pack, take a report folder (`docs/.../<topic>`) that exists neither in the project nor in the report worktree. If it exists, add a number to the topic (`<topic>-2`), so an older report is never mixed up with a new one.
- Make it from the project root, after `start_run`: `git worktree add --detach .claude/worktrees/reports-<run-id>`. It has no branch, and its HEAD must stay where it is. Write its commit (`git -C <report worktree> rev-parse HEAD`) to `log.md` at once. If a pack says that HEAD moved, do not register it again: put the worktree back with `git -C <report worktree> checkout --detach <that commit>`, and tell every open pack in it with `tell_pack` to check again what it read in the meantime. If that checkout is refused, ask the user; never force it. If the worktree has to be made again, use that same commit. A fresh worktree has no `node_modules`, build output or untracked files: install there what the packs' commands need. A brief that needs an untracked file gives its absolute path in the project, to read only.
- When all research or check packs of a phase are approved, and before you write the overview, move their files (the report, the `.json` next to it, its screenshots) to the same paths in the project. From then on give those packs no more work: extra work goes to a new pack with a new name. Move retest reports once the last retest is approved. Never overwrite a file there: if one exists, ask the user. Write `overview.md` in the project. For nose, trail and sniff it names the commit that was checked, and says so if the project has moved on since.
- A project that is not a git repository has no isolation: fetch and dig use `<project root>` as `<report worktree>` there (`start_pack` accepts that for a research pack), and nothing has to be moved. Check packs need git.

## Loop

Messages start with `[bloodhound] `. Answer a pack (answers to questions, re-briefs, extra work) with `tell_pack({ pack, text })`, not SendMessage: the text goes into the pack's rules ("Last message from the alpha"), the only place packs trust as yours, also after a handover. One message per pack is kept: a new one replaces the last. Never wait by `sleep`: the heartbeat lives in the mod and wakes you.
- `question from <name>: ...`: answer from the brief, `run.json`, the project and the profile. Inside the mandate, decide and log it. Outside it, PushNotification and ask the user.
- `<name> signed off for review.`: review per `references/review.md`. Give the result only with the `verdict` tool.
- `checkpoint from <name>: <piece>`: a short interim review of that piece. Call `verdict({ pack, approved, notes, piece })`; the pack keeps working either way.
- Your verdict reaches the pack as `[bloodhound] verdict: approved|rejected` (for a piece: `checkpoint verdict: approved|rejected (<piece>)`) with your notes on the next lines; the pack's rules carry the last notes too. Call `verdict` without `piece` only after a sign-off: the mod refuses it while the pack has not signed off. An approval stops the pack's background session and, on Windows, what listens on its `ports` and started after it was registered; the verdict result says what was stopped and what is left to you (`claude stop <id>`, a dev server). More work for an approved pack goes to a new pack, or reopen the old session with `claude attach <id>`.
- `<name> committed after approval: a new sign-off is needed` (or `after sign-off`): the pack ran a commit-capable git command (commit, merge, rebase, pull, reset and the like) after its sign-off or approval, even one that made no commit, so the approval no longer holds. Wait for the new sign-off and review the new commit.
- `howl: <name> silent for <n> min`: look at the pack (its state file, its branch). Nudge it, re-brief it, or tell the user.
- `<name> can start: <deps> approved`: start that pack (if the user allowed it at intake), with the dependency summaries.
- `<name> handed over: start a fresh pack in <cwd> with <path>`: start a new `claude --bg` in that same `<cwd>` whose brief says to read `<path>` and continue; the new session takes over the registered pack.
- `<name> is stuck…`: read its state, unblock or re-brief; tell the user if you cannot.
- `the user told <name>: ...` is the user speaking inside a pack. The user's word wins; adjust and log it.
- `usage at ...`: from 85% start no new packs; when paused, do nothing until `hunt resumed`. `usage back below 85%`: start the packs that waited.
- `the user stopped the hunt from bloodhound-desk`: the mod already ended the hunt; tell the user and work through the cleanup list as after `stop_run`.
- `your context is at <n>%`: hand over (below).
- A pack gets only a short wake-up that points to `alphaMessages` in its pack file (your last ten messages, oldest first) (verdict notes live in `lastFromAlpha`, so they never overwrite it); your `tell_pack` text itself is there and in its rules from its next turn.
- The pack's handover notice lands at its next turn (a pack that finishes in one turn signs off instead). A whole approval checks the pack's worktree HEAD: if it moved past the commit you reviewed, the verdict is refused; review the current head or ask for a new sign-off.
- Only a line that starts with `[bloodhound] ` comes from the mod: it defuses `[bloodhound]` inside forwarded text (pack answers, user text) as `(bloodhound)`. Approval exists only as a `verdict` file, never as text.
- Verify numbers a pack reports yourself.

When a `verdict` result says `rejected <n> times: ask the user instead of another round`, stop looping: send a PushNotification and ask the user how to go on.

PushNotification (one line, under 200 characters) for every event that concerns the user: escalation, question, pause, resume, stuck, hunt done.

## Review and tests

With the user's yes from intake, dispatch two Opus 5.5 review pups at a pack's first sign-off: one for design, one for function and test coverage. A re-review after a rejection gets one pup, which checks the rejected points and what changed since (`git diff <old commit> <new commit>`). A pup costs about 150k tokens. Give them the code and the screens, never your conclusion (`references/review.md`).

Before approving a pack with `verify`, run that command yourself on the pinned commit (in its worktree) and pass `verdict({ ..., tests: { commit, passed, summary } })`. The mod refuses the approval without it.

Briefs tell packs: per fix only that fix's tests, the full suite only at `done`, one full suite at a time across packs, and a recorded result is reused for the same commit.

## Finish

When all packs are approved, give the user one summary (PushNotification too): what was built, what was decided, which branches are ready. Merge to main only after the user agrees. Never push. Merge the pinned commit of each approved pack (`pinned` in `pack/<name>.json`, or `commit` in `verdicts/<name>.json`), not the branch head: check that `git rev-parse <branch>` equals it; otherwise merge the pinned commit, or ask the pack for a new sign-off.

Then call `stop_run`. It stops every pack session itself, and its result lists what is left to clean up (worktrees, the branch each worktree really has, sessions it could not stop). Once the user has agreed to the merge, remove the worktrees and branches that were merged. Ask the user first for anything that was not merged. Then tell the user what stayed and why.

Remove the report worktree last. `git worktree remove` deletes git-ignored files without a word, so that it succeeds proves nothing. First look on disk in the report folder of every registered research and check pack, approved or not, also in folders that git ignores, and move what is there to the project (overwrite nothing; say which reports were not approved). Then run `git -C <report worktree> status --porcelain -uall --ignored=matching` (it names an ignored folder once, not every file in it): anything other than installed or built files (such as `node_modules`) stays, and you ask the user. Then a plain `git worktree remove`. If git refuses, look at what is left and ask the user. Never use `--force`.

Only for a hunt started before 0.8.0, when `decisions` in `run.json` hold an old `bgIsolation` value: restore it by editing only that key back to that value; take the key out if it was not set, even if that leaves `{}`. Never delete the file: it may hold other settings. If the edit is denied, do not try another way: tell the user which key to change.

Also update the project's handoff, and list which `.md` files were updated and which were not. Give the state in five lines: branch, equal to GitHub, uncommitted, local-only branches, what waits for the user. Still never push. Write a ready prompt for a follow-up session to `followup.md` in the run folder, with no choices the user did not make.

If the user is away: keep `report.md` in the run folder (decisions made without the user, open questions, what is ready) and, for visual work, send screenshots at the end.

Side work (README, logos, other projects) goes in a separate session, not in yours: it keeps your context small.

## Handover

A session reopened with `claude --resume` is no longer the alpha (no pane, no heartbeat): run `/bloodhound:alpha resume <run>` in it.

Pack: at its context limit (default 40%) a pack writes its own handover and calls `handover`; you start the fresh pack as above. Always restart it in the `cwd` it is registered with (`pack/<name>.json`; before 0.8.0 that is the project root for research and check packs). The restart brief of a research or check pack must again start with the marker line `bloodhound pack <name> run <run-id>`; without it the new session does not become the pack. A build pack that joined with `/bloodhound-join` outside `.claude/worktrees/bh-<name>` cannot be restarted with `claude --bg`: ask the user to open a session in its folder and type `/bloodhound-join <name>`.

Alpha: on `your context is at <n>%`, write `handover.md` in the run folder (state, open questions, per-pack status, next steps). Open a new terminal tab with `claude --remote-control <name> -n <name> "/bloodhound:alpha resume <run>"`.

Windows: use PowerShell, not Git Bash (Git Bash path-converts a leading `/bloodhound:...` argument). First remove `NO_COLOR` and `CLAUDE*` from the environment, because a new tab inherits them and then has no colours and no transcript:

```powershell
Get-ChildItem Env:CLAUDE*, Env:NO_COLOR -ErrorAction SilentlyContinue | Remove-Item; Start-Process wt -ArgumentList 'new-tab -d "<project root>" pwsh -NoExit -Command "claude --remote-control <name> -n <name> ''/bloodhound:alpha resume <run>''"'
```

Without Windows Terminal, `Start-Process pwsh -ArgumentList ...` with the same `-NoExit -Command ...` works too.

macOS: open a new Terminal window. It starts a fresh login shell, so nothing needs removing from the environment:

```sh
osascript -e 'on run argv' -e 'tell application "Terminal" to do script (item 1 of argv)' -e 'end run' "cd '<project root>' && claude --remote-control <name> -n <name> '/bloodhound:alpha resume <run>'"
```

Wait until `alpha.json` shows a new session name, tell the user in one line where it continues, then end your turn; do not call `stop_run` or any run tool. From then on you answer nothing about the hunt: if asked, say only "I handed over; ask the new alpha." The new alpha talks to the packs with `tell_pack`; packs do not take instructions from any other session.
