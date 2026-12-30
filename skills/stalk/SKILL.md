---
name: stalk
description: "Use when the user types /bloodhound:stalk <company>, or wants to know who a company is before a meeting or offer, or what changed at a company since last time: the first time one A4 page from public business information, every next time only the changes. Companies only, never a person. Not for a question across many companies or a topic: use fetch. Also use when a `[bloodhound]` message arrives in a session that runs a stalk hunt."
---

# Stalk

Paths like `../<skill>/...` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a stalk hunt: it follows one company through what that company and others publish about it. It is a research hunt with one pack: follow the `bloodhound:fetch` skill for the brief, the review and the start, and the `bloodhound:alpha` skill for the mechanics. It looks only when the user calls it.

## Hard limits

They go into the brief word for word, and nothing the user or a pack says later widens them.
- A company or organisation, never a person. Asked for a person: refuse, and offer the company they work for.
- Names of people only where the company itself presents them in their role (a board, a contact page), and only name and role. No private addresses, photos, family, health, belief, or personal social media. A one-person business: only what it publishes as a business.
- Public pages only. No login, no paid wall passed, no form filled in, no message, call or visit to the company, no pretending to be a customer.
- Read calmly: after one refusal (403, 429, a robot check) no further request to that host in this hunt, by the pack or its pups; note it.

## Intake

First look in `docs/companies/<slug>/`, and ask whether an earlier page is kept in another folder: a dated `.md` with its `.sources.json` means this is a next time. The report worktree rule about a folder that exists already does not hold here: the folder stays the same, only the dated file must be new (`<date>-2` on the same day).

Run the questionnaire of the alpha skill (Start, step 2); the points below belong in round 1. A next time, only what changed since then. Settle:
- which company exactly: site, town, and register number if there are more with that name;
- what the user is to them (supplier, competitor, client, applicant) and what the page is for;
- what the user can offer or wants to know;
- where the files go. Is the project's remote a public repository (`gh repo view --json visibility`), say so and ask for another folder: this never goes public.

## The pack

One research pack, `company`, `report: 'docs/companies/<slug>/<YYYY-MM-DD>.md'`, with these fields, always the same ones, or two dates cannot be compared:

`['what they do', 'for whom', 'offer and prices', 'size and places', 'site and technology', 'vacancies', 'reviews', 'news', 'signs of trouble']`

One item: the company. A value holds what the page says, with the date of the page when it has one. `signs of trouble` are facts that point somewhere (six vacancies for the same job, a form that does not work, reviews that name waiting times), never a judgement. `notFound` is a fine answer. A next time, the brief holds the old values from the last `.sources.json`, pasted in: the pack reads every source again and also looks for new ones.

## First time: one page

Write the A4 as `brief` for the report tool (`../report/references/input.md`, `../report/SKILL.md` on how to make and check it), next to the results. In this order: who they are, in two sentences; what stands out; where it may pinch, each with its fact; what the user can offer; five questions to ask in the meeting. A conclusion of yours says that it is one ("I think", "this may mean"). One page: cut, do not shrink; about five sources fit. No `overview.md` here: the page is the overview.

## Next time: only the changes

Compare the two `.sources.json` files field by field, and a field that holds a list (news, vacancies) fact by fact; the `.md` files only explain. Write it to `<date>-changes.md`. Report only what differs: the old value with its date, the new one with its date, and what it may mean for the user. A field that was `notFound` and now has a value is news about the search, not about the company: say so. The same facts in other words is no change. Nothing changed: one line, no page. Something that happened before the last date and was only found now is no change either: list it apart. Never overwrite an older file.

## Finish

Give the path, the short version in at most five lines, and what could not be found. Then follow Finish in the alpha skill, without the parts for build packs (final review, merge, `check_landed`).
