---
name: fetch
description: "Use when the user types /bloodhound:fetch <question>, or wants deep, sourced research on a topic: one pack (worker session) per domain, each with a few search pups, every value backed by a source, reviewed by this session. Also use when a `[bloodhound]` message arrives in a session that runs a research hunt."
---

# Fetch

Paths like `references/<name>.md` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a research hunt. The hunt mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `tell_pack`, `stop_run`, the `[bloodhound]` messages, no `sleep`, PushNotification on escalation, handover): follow that skill for everything not said here. This skill adds what is specific to research. The mod refuses `done` while a field has no source, so you review coverage and contradictions, not the paperwork.

## Intake

Use `AskUserQuestion`, a few questions at a time, each with a few options and your recommendation first. Over Remote Control, ask as plain text. Settle:
- the main question, in one sentence;
- the domains: one pack per domain (a topic area, such as "hosted services" or "self-hosted tools"), at most `maxPack` at once;
- the scope: period, region, language, what counts as an item;
- the fields every item needs, per domain (for example price, license, last release). Each field must be answerable with a source;
- what to leave out;
- when it is done (how many items, how deep);
- `worktree.bgIsolation`: research packs need it set to `none`, because with isolation on `claude --bg` puts the pack in its own git worktree and the report lands there, not in the project. Ask whether you may set it for this hunt in the project's `.claude/settings.local.json`. On yes, put that yes and the old value (or "not set") in the `decisions` of `start_run`, and restore it at stop as in Finish of the alpha skill. If the user says no or that edit is denied, do not start the packs. After a denial do not try another way: tell the user which key to set, and wait until they have set it.

Name a topic slug (for example `open-source-issue-trackers`). Reports go to `docs/research/<topic>/` in the user's project, never in a plugin repo.

## Weight and caps

Before starting, say in one line how heavy the hunt is (packs x pups, models per role, roughly how many hours) and where it can stop. Caps: `maxPack` packs at once and `maxPups` pups per pack (see the `Caps:` line of `start_run`), 2 review rounds per pack. If the question needs more, ask the user first.

## Start

1. Call `start_run({ goal, mandate, criteria, decisions })`. Criteria: every field of every item has a source, coverage is complete for the scope, no contradiction left open.
2. Per domain, register the pack right before you start it (open packs count toward `maxPack`; keep the other domains in your own list): `add_pack({ name: <domain>, kind: 'research', cwd: <project root>, fields, report: 'docs/research/<topic>/<domain>.md' })`. Names are letters, digits, `_` and `-`.
3. Write the brief per `references/research-brief.md` to a file in the run folder, `briefs/<domain>.md`. Its FIRST line must be exactly `bloodhound pack <domain> run <run-id>`: that line is how the session becomes the registered pack. Never put the brief on the command line as typed text: it contains backticks and `$`.
4. From the project root (one command per call), start the pack with the file's content. Bash: `claude --bg --name bh-<domain> --model sonnet --permission-mode auto "$(cat <file>)"`. PowerShell: `claude --bg --name bh-<domain> --model sonnet --permission-mode auto (Get-Content -Raw <file>)`. The project folder must be trusted; if `claude --bg` says it is not, ask the user to run `claude` there once.

## How a pack works

The pack starts up to `maxPups` pups (Sonnet 5.5) that search the web (search and fetch) and read the user's own files (pdf, spreadsheets, notes). No browser automation. It writes two files (plus a handover file at its context limit): `<domain>.md` (the report) and `<domain>.sources.json` next to it (one value per item and field, each with a source and date, or `notFound` with what was tried). `done` is refused while any field lacks a source; the refusal lists the gaps.

## Review

On `<name> signed off for review.` read the report and the sources file yourself, and spot-check sources (open a few links or files; a value the source does not show is a gap). Look for:
- missing providers or items that any expert would expect in this domain;
- contradicting values between sources, and outdated sources (compare the dates with the scope);
- `notFound` where a better search would find it;
- claims in the report without a line in the sources file.

Give the result only with `verdict({ pack, approved, notes })`. A rejection carries a numbered list: each point names the item, what is wrong and what to do. After a second rejection the result says to ask the user: stop and ask, with a PushNotification.

Answers to a pack's questions, re-briefs and extra work go with `tell_pack({ pack, text })`, not SendMessage: the text goes into the pack's rules as "Last message from the alpha", the only place the pack trusts as yours (a new message replaces the last).

## Finish

When every pack is approved, write `docs/research/<topic>/overview.md` yourself: the answer to the main question first, then a comparison across the domains, contradictions you settled and how, open gaps, and links to the domain reports. Then follow Finish in the alpha skill (`stop_run`, cleanup, one summary to the user). Do not commit or push unless the user asks.

## Handover

The old alpha, once the new tab is open, ends its turn and answers nothing more about the hunt (if asked: "I handed over; ask the new alpha."); the new alpha uses `tell_pack`.

A pack at its context limit calls `handover`; you get `[bloodhound] <name> handed over: ...`. Restart it from the project root the same way (brief written to `briefs/<domain>.md`, started with the file's content), with the brief whose first line is again `bloodhound pack <domain> run <run-id>`, followed by: read the handover file and continue; do not redo finished items.
