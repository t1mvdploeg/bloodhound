---
name: nose
description: "Use when the user types /bloodhound:nose [all | pr <nr> | <base>..<head>] [fix], or wants a code review of a branch, PR or repo by several read-only sessions, each from one angle, with every finding confirmed by a second look. Not for new ideas or what is missing: use prowl. Not for one known bug: use bite. Also use when a `[bloodhound]` message arrives in a session that runs an audit hunt."
---

# Nose

Paths like `references/<name>.md` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of an audit hunt. The hunt mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `tell_pack`, `stop_run`, the `[bloodhound]` messages, no `sleep`, PushNotification on escalation, handover): follow that skill for everything not said here. This skill adds what is specific to audits. The mod refuses `done` on a check pack while its findings file has gaps, while fewer pups were started than there are findings, or when the HEAD of its folder moved during the check; you review substance, not paperwork.

## Scope

- no argument: the diff of the current branch against `git merge-base HEAD <default branch>`;
- `all`: the whole repo;
- `pr <nr>`: `gh pr diff <nr>`;
- `<base>..<head>`: that range.

For `pr <nr>` and `<base>..<head>` the checkout is usually not the reviewed code. Tell packs and pups in the brief to read the code with `git show <head>:<path>` and the diff with `git diff <base>...<head>` (PR: `gh pr diff <nr>`, and `gh pr view <nr> --json headRefOid` then `git fetch origin <oid>` for the head), never the working tree.

`fix` as last word means: after the audit, build fixes (see Finish).

## Intake

Run the questionnaire of the alpha skill (Start, step 2: both rounds, never skipped); the points below belong in round 1. Settle:
- the scope, as above (state the exact command or file list);
- the angles: bugs, security, performance, test coverage, dead code. All five by default; one pack per angle;
- the models: finders and confirmers the review model (a finder is a pack, a confirmer is a pup).

Name a topic slug (for example `feat-login-2026-11`). Reports go to `docs/audit/<topic>/` in the user's project.

## Weight and caps

Before starting, say in one line how heavy the hunt is (packs x up to 10 findings, one review-model pup per finding, roughly how many hours) and where it can stop. Caps: `maxPack` packs at once and `maxPups` pups per pack (see the `Caps:` line of `start_run`), 10 findings per pack, 2 review rounds per pack. If the scope is large, suggest `all` be split by folder and ask first.

## Start

1. Call `start_run({ goal, mandate, criteria, decisions, answers })`. Criteria: the scope is covered per angle, every finding has a scenario and a confirmation, no finding rests on the finder's word alone. `<report worktree>` below is the absolute path of the report worktree (see Report worktree in the alpha skill): `add_pack` makes it.
2. Per angle, register the pack right before you start it (open packs count toward `maxPack`; keep the other angles in your own list): `add_pack({ name: <angle>, kind: 'check', cwd: <report worktree>, report: 'docs/audit/<topic>/<angle>.md', model })`. Names are letters, digits, `_` and `-`. A check pack may only write in its report folder and may not commit. The report must sit in a folder of its own (not the project root, `.git` or `.claude`).
3. Write the brief per `references/check-brief.md` (`<dir>` = `docs/audit/<topic>`) to a file in the run folder, `briefs/<angle>.md`. Its FIRST line must be exactly `bloodhound pack <angle> run <run-id>`: that line is how the session becomes the registered pack. Never put the brief on the command line as typed text: it contains backticks and `$`.
4. Start the pack with `start_pack({ pack, brief })` (see the alpha skill): it starts the session in the report worktree, with the marker line first; the brief file you wrote is written again with the same text. A check pack needs a project with git. Only when that fails, from the project root, start the pack in the report worktree by hand (`<cwd>` is `<report worktree>`; stay in the project root, see the alpha skill) with the file's content, at most `maxPack` at once. Bash: `(cd "<cwd>" && claude --bg --name bh-<angle> --model <model> --permission-mode auto "$(cat "<file>")")`. PowerShell: `Push-Location "<cwd>"; try { claude --bg --name bh-<angle> --model <model> --permission-mode auto (Get-Content -Raw "<file>") } finally { Pop-Location }`. The project folder must be trusted; if `claude --bg` says it is not, ask the user to run `claude` there once.

## How a pack works

The pack reads the scope from one angle and writes two files (plus a handover file at its context limit): `<angle>.md` and `<angle>.findings.json` next to it (scope, and at most 10 items with where, severity, evidence, scenario). For each finding it starts one pup on the review model that gets only the claim and the scenario, not the finder's reasoning, and records whether it holds. The pack changes no code.

## Review

On `<name> signed off for review.` read the report and the findings file yourself. Look for:
- coverage: did the pack look at the whole scope for this angle, or only the first files;
- spot-check a few findings yourself: open the code at `where` and run the scenario in your head;
- whether the confirmations convince: a `confirmNote` that restates the claim, or shows no code it read, is not a confirmation;
- severities that are too high or too low.

Give the result only with `verdict({ pack, approved, notes })`. A rejection carries a numbered list: each point names the finding or the gap, what is wrong and what to do. After a second rejection the result says to ask the user: stop and ask, with a PushNotification.

If a pack says the HEAD moved (its `done` is refused), put the report worktree back on its recorded commit as in Report worktree of the alpha skill. Do not register the pack again.

Answers to a pack's questions, re-briefs and extra work go with `tell_pack({ pack, text })`, not SendMessage.

## Finish

When every pack is approved, write `docs/audit/<topic>/overview.md` yourself: the confirmed findings by severity (critical first), each with where, scenario and which angle; then the rejected findings (not confirmed or refuted) in a line each.

Without `fix`, stop there: give the user the overview. With `fix`, group the confirmed findings of severity medium and higher into build packs (about three big tasks per pack at most), each with `verify` and the normal review of the alpha skill. Low findings stay in the overview. Then follow Finish in the alpha skill (`stop_run`, cleanup, one summary to the user). Do not commit or push unless the user asks.

## Handover

The old alpha, once the new tab is open, ends its turn and answers nothing more about the hunt (if asked: "I handed over; ask the new alpha."); the new alpha uses `tell_pack`.

A pack at its context limit calls `handover`; you get `[bloodhound] <name> handed over: ...`. Restart it in its registered `cwd` the same way (brief written to `briefs/<angle>.md`, started with the file's content), with the brief whose first line is again `bloodhound pack <angle> run <run-id>`, followed by: read the handover file and continue; do not redo finished findings.
