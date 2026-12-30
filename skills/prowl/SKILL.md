---
name: prowl
description: "Use when the user types /bloodhound:prowl [folder | subject], or asks what else a project could do, what is missing, or for ideas and next steps with evidence instead of a brainstorm. Three packs look through the eyes of the user, the project and the outside; at most five chances come out. Not for faults in code: use sniff. Not for answering one question: use fetch. Also use when a `[bloodhound]` message arrives in a session that runs a prowl hunt."
---

# Prowl

Paths like `../<skill>/...` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a prowl hunt: it goes through a project looking for chances nobody asked for. It is a research hunt: follow the `bloodhound:fetch` skill for packs, brief, review and start, and the `bloodhound:alpha` skill for the mechanics. It builds nothing and reports no bugs.

## Intake

Run the questionnaire of the alpha skill (Start, step 2: both rounds, never skipped); the points below belong in round 1. Settle:
- who the project is for, and what the user wants more of (visitors, less work, trust, sales, fun);
- what it must never become, and what is off the table;
- how big an idea may be: an evening, a week, more;
- whether the packs may look at comparable products outside;
- where the files go: `docs/ideas/` by default. In a public repository say so, and offer a private folder: reports can quote notes and plans. Name in the brief which private files a pack may not read.

Read `docs/ideas/ideas.md` if it exists, and ask whether ideas are kept elsewhere (a handoff, private notes): what was chosen or turned down earlier. An idea that was turned down comes back only with evidence that is new since then, and says so.

## Packs

Three research packs, in the report worktree, `report: 'docs/ideas/<date>/<eye>.md'` (`<date>-2` when that folder exists), all with `fields: ['what', 'for whom', 'evidence', 'size', 'risk']`:

| Pack | Looks through |
| --- | --- |
| `user` | the eyes of someone who uses it: every page, screen, command and text in order. Where do they stop, do something twice, or leave to do it elsewhere? |
| `project` | what is almost there: half-built functions, notes and plans, data that is stored and never shown, work the project's people do by hand |
| `outside` | comparable products: what they have that fits here, and what people ask for or complain about |

The brief is that of fetch, with these additions:
- an item is one chance, at most eight per pack. `evidence` is a file with its line, a page, or a source outside; its `source` is that place. "Users would like this" is no evidence. The pack opens every line it names: a line that is not there goes back.
- `what`, `size` and `risk` are the pack's own judgement; their `source` is the place it rests on.
- `size` is a guess and says so: small (an evening), medium (days), large (weeks), with the part that makes it so.
- a bug is no chance: one line under "Seen in passing" in the report, no more.

## Choose

You judge, not the packs. Put the chances side by side, merge doubles (found by more than one eye is a sign in its favour), and check the evidence of each one you keep: open the file or the page. Then keep at most five. Fewer good ones is a fine result; never fill the list. Leave out what the project has already (search for it), what every product has for no reason, and what the user put off the table.

## Finish

Write `docs/ideas/<date>/overview.md`: per chance a name, what it is in two sentences, for whom, the evidence with its place, size, risk, and a sketch in text of what someone would see or do. Say which one you would take first and why. At the end one line per chance that fell off with the reason, and the bugs seen in passing (for `/bloodhound:sniff code`).

Show the user the list and ask with `AskUserQuestion` which ones they want (over Remote Control as numbered text). Then write to `docs/ideas/ideas.md`, one line per idea: date, name, chosen or turned down or open, and the reason in the user's words. The user is away: every idea is `open`, without a reason. Nothing is built here: a chosen idea is `/bloodhound:alpha`, or `/bloodhound:litter` when the look comes first. Then follow Finish in the alpha skill, without the parts for build packs (final review, merge, `check_landed`).
