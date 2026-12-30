---
name: trail
description: "Use when the user types /bloodhound:trail <url | path> [flows] [fix], or wants a site or app tested as a user by several sessions, one flow each, in Claude in Chrome with screenshots, every fault confirmed by a second look, and optionally fixed and retested until the flow is green. Not for one known bug that needs its cause found: use bite. Also use when a `[bloodhound]` message arrives in a session that runs a qa hunt."
---

# Trail

Paths like `references/<name>.md` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a qa hunt. The hunt mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `tell_pack`, `stop_run`, the `[bloodhound]` messages, no `sleep`, PushNotification on escalation, handover): follow that skill for everything not said here. This skill adds what is specific to qa. A qa pack is a `check` pack with `evidence: 'screens'`: the mod refuses `done` while its findings file has gaps, while a finding's evidence is not a screenshot that exists, while fewer pups were started than there are findings, when a clean flow passes no screenshots, or when the HEAD of its folder moved during the check. You review substance, not paperwork.

## Scope

- `<url>`: the site to test. Run from the git project the site belongs to; reports go there. If the site has no local project, ask the user which git project folder holds the report. Without a git project, do not start: a check pack needs one.
- `<path>`: a project folder whose app you start yourself (see Which commit ran). If a server of this project already runs on its fixed port (the user's port list; their CLAUDE.md says where), ask whether to test that one instead; its commit is not verified. Never stop a server you did not start.
- Which commit ran: the HEAD check covers the report worktree, not the app. For an app you start yourself, install and build what it needs in the report worktree and start it there, on a free temporary port that is not in the user's port list. Stop that server before the cleanup. If that is not possible (it needs untracked files, or the user wants the server that is already running), and always for a `<url>` you did not start, the report and `overview.md` say `commit not verified`. Only a server started in the report worktree counts as verified.
- `[flows]`: the flows to test, for example `signup checkout`. Without them, propose the flows in the intake.
- `fix` as the last word: after the qa, build fixes and retest them (see Fix and retest).

Claude in Chrome must be connected: packs and their pups click in the user's Chrome, each in a tab of its own.

## Intake

Run the questionnaire of the alpha skill (Start, step 2: both rounds, never skipped); the points below belong in round 1. Settle:
- the URL, or how the app starts, as above;
- the flows: one pack per flow, each a short list of steps and what the user should see at the end;
- the test account, if a flow needs one, and whether the user is logged in on that site in Chrome now (packs share Chrome's cookies, so they would act as that account). Prefer a local or staging app. Never a real account or real payment without the user saying so in this intake;
- the screen widths: desktop (the Chrome window as it is) by default; mobile 390 only if asked;
- the models: the flow pack and the confirm pups the review model (finding faults is judgement work).

Name a topic slug (for example `shop-2026-11`). Reports go to `docs/qa/<topic>/` in the project.

## Weight and caps

Before starting, say in one line how heavy the hunt is: the number of flows, up to 10 findings per flow with one review-model pup each, plus the fix and retest rounds with `fix`. Also say where the hunt can stop. There is one browser, so only one session uses Claude in Chrome at a time over the whole hunt: one flow or retest pack at a time, inside a pack the confirm pups one after another, and build packs never use Claude in Chrome (they check with tests; the retest checks the screen). Caps: 10 findings per flow, 2 review rounds per pack, 3 retest rounds per flow.

## Start

1. Call `start_run({ goal, mandate, criteria, decisions, answers })`. Criteria: every flow ran to its end or to the fault that stops it, every finding has steps, a screenshot and a confirmation, and with `fix` every confirmed fault of medium and higher has a green retest. `<report worktree>` below is the absolute path of the report worktree (see Report worktree in the alpha skill): `add_pack` makes it.
2. For the first flow, register the pack (register each next flow only right before you start it; open packs count toward `maxPack`): `add_pack({ name: <flow>, kind: 'check', cwd: <report worktree>, report: 'docs/qa/<topic>/<flow>.md', evidence: 'screens', model })`. Names are letters, digits, `_` and `-`.
3. Write the brief per `references/qa-brief.md` (`<pack>` = `<flow>`, `<dir>` = `docs/qa/<topic>`) to a file in the run folder, `briefs/<flow>.md`. Its FIRST line must be exactly `bloodhound pack <flow> run <run-id>`. Never put the brief on the command line as typed text.
4. Start the pack with `start_pack({ pack, brief })` (see the alpha skill): it starts the session in the report worktree, with the marker line first; the brief file you wrote is written again with the same text. A check pack needs a project with git. Only when that fails, from the project root, start the pack in the report worktree by hand (`<cwd>` is `<report worktree>`; stay in the project root, see the alpha skill) with the file's content. Bash: `(cd "<cwd>" && claude --bg --name bh-<flow> --model <model> --permission-mode auto "$(cat "<file>")")`. PowerShell: `Push-Location "<cwd>"; try { claude --bg --name bh-<flow> --model <model> --permission-mode auto (Get-Content -Raw "<file>") } finally { Pop-Location }`. The project folder must be trusted; if `claude --bg` says it is not, ask the user to run `claude` there once.
5. Start the next flow only after the previous pack is approved: one browser, one clicker.

## Review

On `<name> signed off for review.` read the report, the findings file and a few screenshots yourself (Read shows the image). Look for:
- whether the flow was walked to its end, or stopped at the first screen;
- whether each finding's steps match its screenshot, and the screenshot shows the fault;
- whether the confirmations convince: a `confirmNote` that restates the claim, or names no screen the pup saw, is not a confirmation;
- severities: a flow the user cannot finish is high, wrong numbers or data are high, a cosmetic fault is low.

Give the result only with `verdict({ pack, approved, notes })`. A rejection carries a numbered list. After a second rejection, ask the user: stop and ask, with a PushNotification.

If a pack says the HEAD moved, put the report worktree back on its recorded commit as in Report worktree of the alpha skill. Do not register the pack again.

## Finish without fix

When every flow is approved, write `docs/qa/<topic>/overview.md` yourself: per flow green or red, then the confirmed faults by severity (critical first), each with the flow, the steps and the screenshot path, then the rejected findings in a line each. Give the user the overview and follow Finish in the alpha skill.

## Fix and retest (with `fix`)

1. Group the confirmed faults of medium and higher into build packs (about three big tasks per pack at most), as in the alpha skill: worktree, brief, `verify` where the project has tests, the normal review. Their brief says: do not use Claude in Chrome. Low faults stay in the overview.
2. When a fix is approved, check that `git -C <worktree> rev-parse HEAD` is the approved commit. Then install and build in that worktree as the project needs (a fresh worktree has no `node_modules`, build output and only the env files that `.worktreeinclude` lists), and start the app from it on a temporary port. The port must not be in the user's port list and must be free; check before starting. Note the server's process id.
3. Register a retest pack in the report worktree, not in the fix worktree: `add_pack({ name: <flow>-retest-<n>, kind: 'check', cwd: <report worktree>, report: 'docs/qa/<topic>/<flow>-retest-<n>.md', evidence: 'screens', model })`. Its brief (`<pack>` = `<flow>-retest-<n>`) is the same flow against the temporary URL, plus the fix commit. One retest at a time, and no other Chrome user while it runs. While a retest runs against a build pack's worktree, give that build pack no new work.
4. Green (no confirmed faults) means the flow is done. Red means a new fix round on the same build pack, then a new retest with the next `<n>`. After 3 rounds for one flow, ask the user.
5. Stop the temporary server yourself once its retest is approved, and check that the port is free again.

Each fix is retested on its own; there is no integration branch, and merging waits for the user. Add the retests to `overview.md`, then follow Finish in the alpha skill (`stop_run`, cleanup, one summary). Do not commit or push unless the user asks.

At finish, and when you stop or escalate early, tell the user in one line that a pack may have left a Chrome tab or window open (after a handover or a crash it cannot close it), and stop every temporary server you started.

## Handover

As in the nose skill: the old alpha ends its turn and answers nothing more about the hunt; a pack at its context limit calls `handover`, and you restart it in its registered `cwd` with a brief whose first line is again the marker, followed by: read the handover file and continue; do not redo finished steps. The old pack closes its tabs before handing over; a tab it left open belongs to the old session, and the new one cannot close it.
