---
name: report
description: "Use when the user types /bloodhound:report [run-id | folder] [numbers | apa], or wants the results of a hunt, or a folder with results, as a professional A4 PDF to print and send to other people: an advice report or a release check."
---

# Report

Paths like `scripts/...` and `references/...` are relative to this skill's folder.

You write the content as one JSON file; `scripts/report.mjs` checks it and makes the PDF. People print it and act on it, so what is in it must be true.

## What to read

- the argument is a folder: the results in it. A run id: the run folder `~/.claude/bloodhound/runs/<run-id>/`; its `log.md` and `pack/*.json` name the reports in the project. No argument: the last hunt of this session, else ask which folder.
- research: `overview.md`, every `<domain>.md` and `<domain>.sources.json`. Kind `advice`.
- checks: `overview.md`, every `*.findings.json`, and the run's `log.md`. Kind `release`.
- anything else: read all of it first. Kind `advice`.

In a `sources.json`, `source` is the link, and `date` is the day it was read (`read`), not the day it was published. `notFound` means not known: it is no fact and gets no source. A claim in a report that has no source is left out, or the text says it has none.

Title, author and year are often not in the research files. Open the link and take them from the page; `null` only for what the page does not have. A page you cannot open: ask the user. When you may not ask, describe it as the title in square brackets (`[Price page of the supplier]`), and say in `method` that the page was not opened.

## Ask, in one round

Only what you do not know yet: for whom, by whom, the status (for example Draft or Confidential), the language, and for `advice` with sources the source style (`numbers`, the default, or `apa`). The arguments and the hunt's intake already answer some of these. When another skill asks for the report as part of its own end (sniff), ask nothing: leave out what you do not know.

## Write

Format: `references/input.md`. Save it next to the results as `report.json`.

- The answer first. Plain words, short sentences, no jargon the reader does not use.
- Every judgement has its reason. Say what was not checked and what is not known.
- Every amount, date, name, author, year and claim comes from the sources. Never make one up, never round one into another, never fill a gap with what is likely. A missing author or year is `null` if you looked at the source and it has none; if you did not look, look.
- Advice that is your own judgement says so; an estimate says it is one.
- Nothing about how Bloodhound works: no run ids, pack, pup or session names, no paths of this machine. The reader is a client.
- A sum row names what it adds (`of`), so the tool can check it.

## Make it

```
node "<this skill's folder>/scripts/report.mjs" <report.json> [--out <file.pdf>] [--sources numbers|apa]
```

- Give the command a timeout of 10 minutes: a long report takes several.
- A message that starts with `report:` and names a block: fix that block and run it again. Do not drop a source, a number or a finding to get past a check.
- `note:` lines name pages of the chapters with much open space: look at them.
- It never overwrites a file: it adds a number.
- It says `no PDF`: it wrote an HTML file. Tell the user to open it in a browser and print it to PDF, and that nobody looked at the pages.
- There is no `node`: say so, and offer the same content as a Markdown file.

## Look at every page

Open the PDF with your Read tool (`pages: "1-20"`, then on) and look at every page: cut-off or overlapping text, a chart that says something else than the text, a table that is hard to read, a wrong name or amount. Fix the JSON and run again. If the Read tool cannot show the pages here, do not say that you checked them: give the path and ask the user to read every page before sending it.

Then give the user the path, the number of pages, and in one line what was left out or not checked.
