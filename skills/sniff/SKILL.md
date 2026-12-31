---
name: sniff
description: "Use when the user types /bloodhound:sniff [code [all | pr <nr> | <base>..<head>] | app <url | path> [flows]] [all] [fix], or wants to know whether something is good enough: a release check of everything (code, app and tests in one hunt, with one list of bugs and ready or not ready on top), a code review of a branch, PR or repo by several read-only sessions, or a site or app tested as a user in Claude in Chrome with screenshots; every finding confirmed by a second look, and optionally fixed and retested. Not for one known bug that needs its cause found: use bite. Not for new ideas or what is missing: use prowl. Also use when a `[bloodhound]` message arrives in a session that runs a sniff hunt."
---

# Sniff

Paths like `references/<name>.md` are relative to this skill's folder, also inside those files.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a sniff hunt: the sniff test before something ships. The hunt mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `tell_pack`, `stop_run`, the `[bloodhound]` messages, no `sleep`, PushNotification on escalation, handover): follow that skill for everything not said here. Every pack is a `check` pack, so the mod's check gates apply (findings without gaps, one pup per finding, HEAD unchanged, screenshots in the report folder).

## Which part

| The user types | What runs | Follow |
| --- | --- | --- |
| `sniff code ...` | only a code review | `references/code.md`, and nothing below this table |
| `sniff app ...` | only a user test in Chrome | `references/app.md`, and nothing below this table |
| `sniff`, `sniff all` | everything: code, app and the project's own checks | the rest of this file; read `references/code.md` first, and `references/app.md` too when there is a site or app |

A PR number or a range without `code` means `code`; a URL without `app` means `app`. `fix` as the last word works with all three. After a `sniff code` or `sniff app`, never say that something is ready to ship: the rest was not checked.

## Scope of a whole sniff

- no argument: the diff of the current branch against `git merge-base HEAD <default branch>`, as in the code part;
- `all`: the whole repo;
- `fix` as the last word: after the check, build fixes and retest them (see Fix and retest).

## Intake

Run the questionnaire of the alpha skill (Start, step 2: both rounds, never skipped); the points below belong in round 1. Settle:
- the scope, as above;
- the code angles: bugs and security by default (a light hunt); performance, test coverage and dead code on request;
- whether there is a site or app, and how it starts or where it runs, as in the app part's Scope (port list, port in use). Then the flows, one pack each. No site or app: no flow packs;
- the checks: the test command (from `package.json`, `Cargo.toml`, the project's CLAUDE.md, or ask) and `scripts/leak-check.mjs` if the project has one, with its arguments;
- the oplevercheck: only if the skill `oplevercheck-website` is installed and the project is a site. Offer it; it is not part of the plugin;
- the models: angle, flow and oplevercheck packs and their confirm pups the review model; the checks pack the build model (pass it as `add_pack({ model })`: a check pack starts on the review model otherwise).

Name a topic slug (for example `v1-2-release`). Every report goes to `docs/release/<topic>/` in the project; `<dir>` in the briefs below is `docs/release/<topic>`.

## Weight and caps

Before starting, say in one line how heavy the hunt is (packs, up to 10 findings each with one pup per finding, the fix and retest rounds with `fix`, roughly how many hours) and where it can stop. Caps: `maxPack` packs at once and `maxPups` pups per pack (see the `Caps:` line of `start_run`), 10 findings per pack, 2 review rounds per pack, 3 retest rounds per part. There is one browser: flow, oplevercheck and flow-retest packs run one at a time, as in the app part; angle packs and the checks pack can run beside them.

## Start

1. Call `start_run({ goal, mandate, criteria, decisions, answers })`. Criteria: every part ran or is named as not checked, every finding has a scenario or screenshot and a confirmation, the overview says ready or not ready with the reason. `<report worktree>` below is the absolute path of the report worktree (see Report worktree in the alpha skill): `add_pack` makes it.
2. Register each pack right before you start it (`kind: 'check'`, `cwd: <report worktree>`; open packs count toward `maxPack`; keep the rest in your own list):
   - per angle: `add_pack({ name: <angle>, kind: 'check', cwd, report: 'docs/release/<topic>/<angle>.md', model })`, brief per `references/check-brief.md`;
   - per flow: `add_pack({ name: <flow>, kind: 'check', cwd, report: 'docs/release/<topic>/<flow>.md', evidence: 'screens', model })`, brief per `references/qa-brief.md` (`<pack>` = `<flow>`);
   - checks: `add_pack({ name: 'checks', kind: 'check', cwd, report: 'docs/release/<topic>/checks.md', model })`, brief per `references/checks-brief.md`;
   - oplevercheck (if chosen): `add_pack({ name: 'oplevercheck', kind: 'check', cwd, report: 'docs/release/<topic>/oplevercheck.md', evidence: 'screens', dependsOn: [<flows>], model })`. Its brief is the qa brief (`references/qa-brief.md`) with this task: run the `oplevercheck-website` skill against the site, turn each failed point into a finding (bundle them by severity into at most 10), and send any question the skill wants to ask the user through `ask_alpha`. Every finding needs a screenshot in `<dir>`: for a point that is not visual (headers, a missing legal page), take a screenshot of the page or the response that shows it. The pack writes only in `<dir>` and installs nothing, also when the oplevercheck skill suggests otherwise.
3. Write each brief to `briefs/<name>.md` in the run folder, FIRST line exactly `bloodhound pack <name> run <run-id>`, and start the pack in the report worktree as in the code part.

## Review

On `<name> signed off for review.`: angle packs as in the code part's Review, flow and oplevercheck packs as in the app part's Review, the checks pack by rerunning one failing command yourself and reading what the report lists as not checked. Give the result only with `verdict({ pack, approved, notes })`; after a second rejection, ask the user with a PushNotification.

## Overview

When every pack is approved, or is a flow that could not run without Chrome (see Scope in the app part), write `docs/release/<topic>/overview.md` yourself:
1. The first line is one of three, with the reason in one sentence:
   - `Not ready`: a confirmed finding of medium or higher, or a failing check;
   - `Not fully checked: <parts>`: nothing is red, but a chosen part did not run (for example the leak check script is missing), or a flow or the oplevercheck ran against an app whose commit is not verified (see Which commit ran in the app part). Such a part is `not checked` for this commit, with its result next to it. Never `Ready` while a chosen part is `not checked`;
   - `Ready`: every chosen part ran and is green.
2. `## Bugs to fix`: the confirmed findings that a change in this project can fix, critical first and low ones too, a failing check included. Per bug: a number, the title and severity; where (`file:line`, or the page); what goes wrong and how to repeat it; the fix in a line or two (say so when it is a guess); a link to the screenshot if there is one. Someone who opens only this file can start fixing. No bugs: say so in one line.
3. `## Not in the list`, only when there is something: a line per confirmed finding that no change here can fix, and per part that was not checked, with the reason. Parts the project does not have (no site, so no flows) are not named here and do not block `Ready`.

Nothing else goes in it: no list of green parts and no rejected findings (those stay in the pack reports). Make no PDF; when the user asks for one, use the `bloodhound:report` skill.

Without `fix`, give the user `overview.md` and follow Finish in the alpha skill.

## Fix and retest (with `fix`)

1. Group the confirmed findings of medium and higher into build packs (about three big tasks per pack at most), as in the alpha skill: worktree, brief, `verify` with the test command, the normal review. Their brief says: do not use Claude in Chrome. Low findings stay in the list.
2. When a fix is approved, check that `git -C <worktree> rev-parse HEAD` is the approved commit. Retest each red part on that fix with a new check pack: an approved pack cannot be registered again, so its name is `<part>-retest-<n>`, and it counts toward `maxPack`. Every retest pack runs in the report worktree (`cwd: <report worktree>`, report `docs/release/<topic>/<part>-retest-<n>.md`), never in the fix worktree: a session started in `.claude/worktrees/bh-<name>` can be taken over as that build pack.
   - angle part: the same brief, with the scope `git diff <base>..<fix commit>` and the code read with `git show <fix commit>:<path>`, as in the code part's Scope for ranges;
   - checks part: the same brief, with each command run in the fix worktree (Bash: `(cd "<worktree>" && <command>)`, PowerShell: `Push-Location "<worktree>"; try { <command> } finally { Pop-Location }`);
   - flow part: as in the app part's Fix and retest (temporary server from the worktree on a free port that is not in the user's port list, one at a time), with the report path above.
   While a retest runs against a build pack's fix, give that build pack no new work: a new commit there would move what the retest checks.
3. Green means the part is done; red means a new fix round on the same build pack and a retest with the next `<n>`. After 3 rounds for one part, ask the user.
4. Update `overview.md`: a bug whose retest is green gets `fixed on <branch>, not merged` behind its title and stays in the list (merging waits for the user); a new bug from a retest is added. The first line says `Not ready` until the fixes are merged.

Then follow Finish in the alpha skill. Do not commit or push unless the user asks. At finish, and when you stop or escalate early, tell the user in one line that a pack may have left a Chrome tab or window open, and stop every temporary server you started.

## Handover

As in the code part: the old alpha ends its turn and answers nothing more about the hunt; a pack at its context limit calls `handover`, and you restart it in its registered `cwd` with a brief whose first line is again the marker, followed by: read the handover file and continue; do not redo finished work.
