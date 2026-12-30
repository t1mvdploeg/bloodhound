---
name: fetch
description: "Use when the user types /bloodhound:fetch <question>, or wants deep, sourced research on a topic: one pack (worker session) per domain, each with a few search pups, every value backed by a source, reviewed by this session. Not for following one company: use stalk. Not for what a project could do next: use prowl. Not for everything there is to find about a subject, over days: use unleash. Also use when a `[bloodhound]` message arrives in a session that runs a research hunt."
---

# Fetch

Paths like `references/<name>.md` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a research hunt. The hunt mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `tell_pack`, `stop_run`, the `[bloodhound]` messages, no `sleep`, PushNotification on escalation, handover): follow that skill for everything not said here. This skill adds what is specific to research. The mod refuses `done` while a field has no source, so you review coverage and contradictions, not the paperwork.

## Intake

Run the questionnaire of the alpha skill (Start, step 2: both rounds, never skipped); the points below belong in round 1. Settle:
- the main question, in one sentence;
- the domains: one pack per domain (a topic area, such as "hosted services" or "self-hosted tools"), at most `maxPack` at once;
- the scope: period, region, language, what counts as an item;
- the fields every item needs, per domain (for example price, license, last release). Each field must be answerable with a source;
- what to leave out;
- when it is done (how many items, how deep).

Name a topic slug (for example `open-source-issue-trackers`). Reports go to `docs/research/<topic>/` in the user's project, never in a plugin repo.

## Weight and caps

Before starting, say in one line how heavy the hunt is (packs x pups, models per role, roughly how many hours) and where it can stop. Caps: `maxPack` packs at once and `maxPups` pups per pack (see the `Caps:` line of `start_run`), 2 review rounds per pack. If the question needs more, ask the user first.

## Start

1. Call `start_run({ goal, mandate, criteria, decisions, answers })`. Criteria: every field of every item has a source, coverage is complete for the scope, no contradiction left open. `<report worktree>` below is the absolute path of the report worktree (see Report worktree in the alpha skill): `add_pack` makes it.
2. Per domain, register the pack right before you start it (open packs count toward `maxPack`; keep the other domains in your own list): `add_pack({ name: <domain>, kind: 'research', cwd: <report worktree>, fields, report: 'docs/research/<topic>/<domain>.md' })`. Names are letters, digits, `_` and `-`.
3. Write the brief per `references/research-brief.md` to a file in the run folder, `briefs/<domain>.md`. Its FIRST line must be exactly `bloodhound pack <domain> run <run-id>`: that line is how the session becomes the registered pack. Never put the brief on the command line as typed text: it contains backticks and `$`.
4. Start the pack with `start_pack({ pack, brief })` (see the alpha skill): it starts the session in the report worktree, with the marker line first; the brief file you wrote is written again with the same text. In a project without git, register the pack with `cwd: <project root>`: `start_pack` then starts it there. Only when that fails, from the project root, start the pack in the report worktree by hand (`<cwd>` is `<report worktree>`; stay in the project root, see the alpha skill) with the file's content. Bash: `(cd "<cwd>" && claude --bg --name bh-<domain> --model <model> --permission-mode auto "$(cat "<file>")")`. PowerShell: `Push-Location "<cwd>"; try { claude --bg --name bh-<domain> --model <model> --permission-mode auto (Get-Content -Raw "<file>") } finally { Pop-Location }`. The project folder must be trusted; if `claude --bg` says it is not, ask the user to run `claude` there once.

## How a pack works

The pack starts up to `maxPups` pups (on the build model) that search the web (search and fetch) and read the user's own files (pdf, spreadsheets, notes). No browser automation. It writes two files (plus a handover file at its context limit): `<domain>.md` (the report) and `<domain>.sources.json` next to it (one value per item and field, each with a source and date, or `notFound` with what was tried). `done` is refused while any field lacks a source; the refusal lists the gaps.

## Review

On `<name> signed off for review.` read the report and the sources file yourself, and spot-check sources (open a few links or files; a value the source does not show is a gap). Look for:
- missing providers or items that any expert would expect in this domain;
- contradicting values between sources, and outdated sources (compare the dates with the scope);
- `notFound` where a better search would find it;
- claims in the report without a line in the sources file.

Give the result only with `verdict({ pack, approved, notes })`. A rejection carries a numbered list: each point names the item, what is wrong and what to do. After a second rejection the result says to ask the user: stop and ask, with a PushNotification.

Answers to a pack's questions, re-briefs and extra work go with `tell_pack({ pack, text })`, not SendMessage: the text goes into the pack's rules under "Messages from the alpha" (the last ten), the only place the pack trusts as yours.

## Finish

When every pack is approved, write `docs/research/<topic>/overview.md` yourself: the answer to the main question first, then a comparison across the domains, contradictions you settled and how, open gaps, and links to the domain reports. In that summary, offer the result as a PDF report (`/bloodhound:report docs/research/<topic>`). Then follow Finish in the alpha skill (`stop_run`, cleanup, one summary to the user). Do not commit or push unless the user asks.

## Handover

The old alpha, once the new tab is open, ends its turn and answers nothing more about the hunt (if asked: "I handed over; ask the new alpha."); the new alpha uses `tell_pack`.

A pack at its context limit calls `handover`; you get `[bloodhound] <name> handed over: ...`. Restart it in its registered `cwd` the same way (brief written to `briefs/<domain>.md`, started with the file's content), with the brief whose first line is again `bloodhound pack <domain> run <run-id>`, followed by: read the handover file and continue; do not redo finished items.
