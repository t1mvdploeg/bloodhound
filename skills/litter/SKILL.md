---
name: litter
description: "Use when the user types /bloodhound:litter <goal>, or wants several design variants built side by side by separate sessions and then wants to pick one: one build pack per variant, each with screenshots as evidence, filed as a round in the mockup gallery. Also use when a `[bloodhound]` message arrives in a session that runs a variants hunt."
---

# Variants

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a variants hunt. The hunt mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `tell_pack`, `stop_run`, the `[bloodhound]` messages, worktrees, no `sleep`, PushNotification on escalation, handover): follow that skill for everything not said here. This skill adds what is specific to variants. Nothing goes into the real site.

## Intake

Run the questionnaire of the alpha skill (Start, step 2: both rounds, never skipped); the points below belong in round 1. Settle, besides the questions the alpha skill always asks:
- the subject (a screen, logo, component), as a short slug, for example `landing`;
- the medium (image, HTML page, working screen, PDF, document), where it is read or used, and whether there is an earlier example it should be like;
- how many variants: default 3, at most `maxPack` at once (the `Caps:` line of `start_run`);
- no taste stop here: choosing between the variants is the result, so `answers.taste` says so;
- what differs between them (for example layout, tone, density). One line per variant.

## Start

1. Call `start_run({ goal, mandate, criteria, decisions, answers })`. Criteria: every variant is finished and presentable, shows its screenshots, and differs from the others as agreed.
2. Say in one line how heavy the hunt is (packs, model, roughly how many hours), before registering the first pack.
3. Per variant, label `3A`, `3B`, `3C`, register a build pack right before you start it (open packs count toward `maxPack`; keep the other variants in your own list): `add_pack({ name: 'v3a', kind: 'build', cwd: <project>/.claude/worktrees/bh-v3a, evidence: 'screens' })`. Names are letters, digits, `_` and `-`; the cwd must end in `.claude/worktrees/bh-<name>`. Optional `model` is available. Mockup packs skip `verify`: this is the one exception to the alpha rule that every build pack with tests gets one.
4. Start each pack as the alpha skill says (worktree, settings copy, brief in `briefs/<name>.md`, `claude --bg`). Its brief says: write only in `mockups/<subject>/round-<n>/<letter>/` (`<n>` is the gallery round, `<letter>` is `a`, `b`, `c`); do not touch the real site; at sign-off pass the screenshot paths in `screens` with `done`.


## Review

On `<name> signed off for review.` open the screenshots and the files. Approve on "finished and presentable", not on "best": ranking the variants is the user's job. Reject only for what is broken, unfinished, off the agreed difference, or outside `mockups/<subject>/round-<n>/<letter>/`. Give the result only with `verdict({ pack, approved, notes, commit })`, with the full hash of the commit you reviewed (a build pack's approval is refused without it); review as the alpha skill says (mockup packs skip verify).

## Finish

1. When every pack is approved, take each pack's pinned commit (`pinned` in `pack/<name>.json`, or `commit` in `verdicts/<name>.json`).
2. Copy that variant's files into the main checkout, uncommitted, without merging: `git archive <commit> mockups/<subject>/round-<n>/<letter> | tar -x`, or `git show <commit>:<path>` per file. Run it from the project root.
3. File the round with the `mockup-gallery` skill.
4. Ask the user to pick with `AskUserQuestion` (A, B, C, none, mix), with a one-line description per variant.
5. Follow Finish in the alpha skill (`stop_run`, cleanup, one summary). Do not commit or push unless the user asks.

Building the chosen variant into the real site is a new hunt (`/bloodhound:alpha`), not part of this one.
