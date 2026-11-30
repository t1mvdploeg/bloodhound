---
name: dig
description: "Use when the user types /bloodhound:dig <target> [auto], or wants an app, binary, package or site reverse engineered by several sessions with REA (the reverse-engineer-anything skill): a sourced report per part, then optionally a rebuild from that report. Also use when a `[bloodhound]` message arrives in a session that runs a dig hunt."
---

# Dig

Paths like `references/<name>.md` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a dig hunt. The hunt mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `tell_pack`, `stop_run`, the `[bloodhound]` messages, no `sleep`, PushNotification on escalation, handover): follow that skill for everything not said here. Phase 1 works like the `bloodhound:fetch` skill (research packs, every value with a source); phase 2 builds like the alpha skill (build packs with `verify`). This skill adds what is specific to reverse engineering.

## Requirement

Dig needs REA: the `reverse-engineer-anything` skill and its `rea` MCP server. Search your tools with ToolSearch for `rea`. If no `mcp__rea__*` tools come back, tell the user to install `reverse-engineer-anything` and run `rea doctor`, and stop before `start_run`.

`auto` as the last word means: start the rebuild as soon as you approved the report, without waiting for the user (see Between the phases).

## Intake

Use `AskUserQuestion`, a few questions at a time, each with a few options and your recommendation first. Over Remote Control, ask as plain text. First ask what the user wants; the default is a report plus a rebuild. Other answers: a report only, or a comparison of two versions (phase 1 with other fields, for example with REA's `compare_application_versions`). Then settle:
- the target: a path, an installed app, a package, a URL, and which version;
- static only, or runtime evidence too (running the target under REA's capture or tracing tools). Static by default; runtime only with the user's yes, and the brief says so;
- the parts: one pack per part (a feature, a module, a protocol), at most `maxPack` at once;
- whether the user may study and rebuild it: their own software, interoperability, or permission from the owner. If none applies, offer a report only;
- where the rebuild goes: a folder in this project or a new project, and the test command for `verify`;
- the fields per part: `what` (what it does), `where` (function, address, file or endpoint), `evidence` (the REA result it rests on), `confidence`, `openQuestions`; change them if the user wants something else;
- `auto` or not, unless it was the last word;
- the models: packs Opus 5.5 (reading decompiled code is judgement work), pups Sonnet 5.5;
- `worktree.bgIsolation`: research packs need it set to `none`, as in the fetch skill. Ask whether you may set it for this hunt in the project's `.claude/settings.local.json`. On yes, put that yes and the old value (or "not set") in the `decisions` of `start_run`, and restore it at stop as in Finish of the alpha skill. If the user says no or that edit is denied, do not start the packs. After a denial do not try another way: tell the user which key to set, and wait until they have set it.

Name a topic slug (for example `vendor-sync-v3`). Reports go to `docs/reverse/<topic>/` in the user's project.

## Weight and caps

Before starting, say in one line how heavy the hunt is (parts, pups, rebuild packs, roughly how many hours) and where it can stop: after the report. Packs that run heavy engines (Ghidra, IDA, full decompiling) count as heavy builds: at most `maxHeavy` of them at once (see the `Caps:` line of `start_run`; the mod does not enforce this, you do). Caps otherwise as in the fetch skill.

## Phase 1: the report

1. Call `start_run({ goal, mandate, criteria, decisions })`. Criteria: every part has every field with a source, every claim rests on REA evidence or a file, open questions are named; with a rebuild: every rebuild pack passes `verify`.
2. Per part, register the pack right before you start it: `add_pack({ name: <part>, kind: 'research', cwd: <project root>, fields, report: 'docs/reverse/<topic>/<part>.md', model })`. Names are letters, digits, `_` and `-`.
3. Write the brief per `references/dig-brief.md` to `briefs/<part>.md` in the run folder. Its FIRST line must be exactly `bloodhound pack <part> run <run-id>`. Never put the brief on the command line as typed text.
4. Start the pack from the project root as in the fetch skill, with `--model <model>`.

If a pack asks "no REA tools in this session", REA did not reach the background session: stop that pack (`claude stop <session>`), tell the user to check that the `rea` MCP server is configured for all sessions (user scope, not only this one), and start no more packs until it is fixed.

Review as in the fetch skill, plus: redo one REA claim per pack yourself (open the target at that address or file with the REA tool the pack names) and check that the result matches. A claim whose `source` names no tool, target and place is a gap.

## Between the phases

When every part is approved, write `docs/reverse/<topic>/overview.md`: what the target does as a whole, per part a short summary with a link to its report, the open questions, and what a rebuild would need.

- Report only: follow Finish below.
- Without `auto`: send a PushNotification ("dig report ready; start the rebuild?") and ask the user. Wait for their answer; no yes means Finish with the report only.
- With `auto`: go on to phase 2 at once.

## Phase 2: the rebuild

Split the rebuild into build packs (about three big tasks per pack at most) as in the alpha skill: worktree, brief per the alpha skill's brief template, `verify` with the test command from the intake, checkpoints and the normal review. The report is the spec. It is not committed, so a fresh worktree does not have it: each brief gives the absolute paths of the report files in the project root (read-only for the build pack) and names the sections it builds. Every build brief carries this line: "Build from the report (behaviour, interfaces, data shapes); never copy decompiled code." Build packs do not need REA; if one needs a fact the report lacks, it asks via `ask_alpha` and you answer from the report or a short REA check of your own.

## Finish

Add the rebuild (packs, commits, `verify` result) to `overview.md`, then follow Finish in the alpha skill (`stop_run`, cleanup, one summary to the user). Do not commit or push unless the user asks.

## Handover

As in the fetch skill: the old alpha ends its turn and answers nothing more about the hunt; a pack at its context limit calls `handover`, and you restart it from the project root with a brief whose first line is again the marker, followed by: read the handover file and continue; do not redo finished parts.
