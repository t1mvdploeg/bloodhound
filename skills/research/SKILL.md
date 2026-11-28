---
name: research
description: Use when the user types /bloodhound:research <question>, or wants deep, sourced research on a topic: one pack (worker session) per domain, each with a few search pups, every value backed by a source, reviewed by this session. Also use when a `[bloodhound]` message arrives in a session that runs a research run.
---

# Research

Paths like `references/<name>.md` are relative to this skill's folder.

You are the alpha of a research run. The run mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `stop_run`, the `[bloodhound]` messages, no `sleep`, PushNotification on escalation, handover): follow that skill for everything not said here. This skill adds what is specific to research. The mod refuses `done` while a field has no source, so you review coverage and contradictions, not the paperwork.

## Intake

Use `AskUserQuestion`, a few questions at a time, each with a few options and your recommendation first. Over Remote Control, ask as plain text. Settle:
- the main question, in one sentence;
- the domains: one pack per domain (a topic area, such as "hosted services" or "self-hosted tools"), at most 3 at once;
- the scope: period, region, language, what counts as an item;
- the fields every item needs, per domain (for example price, license, last release). Each field must be answerable with a source;
- what to leave out;
- when it is done (how many items, how deep);
- `worktree.bgIsolation`: research packs need it set to `none`, because with isolation on `claude --bg` puts the pack in its own git worktree and the report lands there, not in the project. Ask whether you may set it for this run in the project's `.claude/settings.local.json`, and restore it at stop. If the user says no, do not start the packs.

Name a topic slug (for example `open-source-issue-trackers`). Reports go to `docs/onderzoek/<topic>/` in the user's project, never in a plugin repo.

## Weight and caps

Before starting, say in one line how heavy the run is (packs x pups, Sonnet 5.5, roughly how many hours) and where it can stop. Caps: 3 packs at once, 4 pups per pack, 2 review rounds per pack. If the question needs more, ask the user first.

## Start

1. Call `start_run({ goal, mandate, criteria, decisions })`. Criteria: every field of every item has a source, coverage is complete for the scope, no contradiction left open.
2. Per domain, register the pack: `add_pack({ name: <domain>, kind: 'research', cwd: <project root>, fields, report: 'docs/onderzoek/<topic>/<domain>.md' })`. Names are letters, digits, `_` and `-`.
3. Write the brief per `references/research-brief.md`. Its FIRST line must be exactly `bloodhound pack <domain> run <run-id>`: that line is how the session becomes the registered pack.
4. From the project root (one command per call), start `claude --bg --name bh-<domain> --model sonnet --permission-mode auto "<brief>"`. The project folder must be trusted; if `claude --bg` says it is not, ask the user to run `claude` there once.

## How a pack works

The pack starts up to 4 pups (Sonnet 5.5) that search the web (search and fetch) and read the user's own files (pdf, spreadsheets, notes). No browser automation. It writes two files: `<domain>.md` (the report) and `<domain>.sources.json` next to it (one value per item and field, each with a source and date, or `notFound` with what was tried). `done` is refused while any field lacks a source; the refusal lists the gaps.

## Review

On `<name> signed off for review.` read the report and the sources file yourself, and spot-check sources (open a few links or files; a value the source does not show is a gap). Look for:
- missing providers or items that any expert would expect in this domain;
- contradicting values between sources, and outdated sources (compare the dates with the scope);
- `notFound` where a better search would find it;
- claims in the report without a line in the sources file.

Give the result only with `verdict({ pack, approved, notes })`. A rejection carries a numbered list: each point names the item, what is wrong and what to do. After a second rejection the result says to ask the user: stop and ask, with a PushNotification.

## Finish

When every pack is approved, write `docs/onderzoek/<topic>/overzicht.md` yourself: the answer to the main question first, then a comparison across the domains, contradictions you settled and how, open gaps, and links to the domain reports. Then follow Finish in the alpha skill (`stop_run`, cleanup, one summary to the user). Do not commit or push unless the user asks.

## Handover

A pack at its context limit calls `handover`; you get `[bloodhound] <name> handed over: ...`. Restart it with `claude --bg --name bh-<domain> --model sonnet --permission-mode auto "<brief>"` from the project root, with the brief whose first line is again `bloodhound pack <domain> run <run-id>`, followed by: read the handover file and continue; do not redo finished items.
