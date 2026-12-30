# Input of report.mjs

One JSON object. Texts may hold `**bold**`. Sources are cited by their place in `sourceList`, counted from 1: `{2}` or `{1,4}` right after the full stop. Every source must be cited somewhere, and every number must exist. Numbers in running text are yours to write; numbers you give as JSON numbers are written by the tool in the style of `lang`, with thousands separators: write a year (`"2026"`) or an exact rate (`"1.375"`) as text. A JSON number has at most two decimals. Amounts: `€17,400` in English, `€ 17.400` in Dutch, also in your own text.

## advice

A cover, contents and method, a one-page summary, chapters, sources.

```json
{
  "kind": "advice",
  "lang": "en",
  "sources": "numbers",
  "title": ["Moving the", "print shop"],
  "subtitle": "Advice on the lease and the timing",
  "by": "A. Writer",
  "for": "Quill Press Ltd",
  "date": "2026-12-14",
  "status": "Draft",
  "summary": {
    "subject": "Quill Press has to leave its building. This report says whether to take the unit on the canal.",
    "conclusion": "Take the canal unit. It costs more per month, but needs no building work.",
    "figures": [{ "value": "€2,400", "caption": "rent per month", "hit": true }],
    "parts": [{ "name": "Lease", "judge": "mid", "text": "Three years, with a rise after that.", "chapter": "lease" }],
    "strong": ["The floor carries the press."],
    "worry": ["The rent rises in year four."],
    "first": "Ask for a written rent cap before signing."
  },
  "method": ["I visited the unit twice and read the draft lease.", { "sources": true }],
  "chapters": [
    {
      "id": "lease",
      "title": "The lease",
      "blocks": [
        { "p": "The draft lease runs for three years.{1} The costs are these:" },
        { "table": { "title": "Costs per month", "note": "In euros.", "head": ["Cost", "Amount"], "rows": [["Rent", 2400], ["Service", 150], { "cells": ["Total", 2550], "kind": "sum", "of": [1, 2] }] } },
        { "h": "What I advise" },
        { "advice": "sign for three years with a right to extend." }
      ]
    }
  ],
  "sourceList": [
    { "title": "Draft lease", "author": "Canal Properties", "year": 2026, "kind": "internal", "read": "2026-12-01", "link": "example.com/lease" }
  ]
}
```

| Field | Limit and meaning |
| --- | --- |
| `title` | 1 to 3 lines, broken by you; short enough for the cover |
| `short` | the header, 70 characters; default: the title |
| `for`, `by`, `status`, `subtitle` | optional except `by`; at most two lines on the cover |
| `date` | `YYYY-MM-DD` is written out in the language |
| `summary` | one page. `conclusion`: the first sentence is the answer, under 90 characters. `figures` up to 4 (value up to 13 characters), `parts` up to 8, `strong` and `worry` up to 5. `judge`: `good`, `mid` or `bad`, printed as "Strong", "Could be better", "Fix first"; `"word"` gives your own word |
| `method` | required: how this was researched, what was not checked. With the contents on one page. `{ "sources": true }` puts the fixed text on how to read the sources there |
| `chapters` | 1 to 12, title about 40 characters; an `id` is used once |
| `sourcesIntro` | optional paragraph above the source list |

### Blocks

- `{ "p": "..." }` paragraph. A sentence that announces a list ends with a colon.
- `{ "h": "..." }` subhead. `{ "list": ["...", "..."] }`.
- `{ "advice": "..." }` set apart, with "My advice:" before it.
- `{ "table": {...} }`: `title`, `note` (the grey line: unit, date), `from` (sources of the whole table, `"1,2"`), `head`, `widths` (percentages, optional), `rows`. A row is a list of cells, or `{ "cells", "kind": "sub" | "sum" | "after", "of": [row numbers, from 1], "from": "3" }`. In a row with `of`, a cell with digits must be readable as a number (`€`, `%`, `+`, `−` are fine; other words go in the note). A cell is text, a number, `null`, `{ "judge": "good" }` (with `"word"` for your own word) or `{ "score": 4, "max": 5 }`. Up to 8 columns; a long table runs on and repeats its head.
- `{ "chart": {...} }`: `type`, `title`, `note`, `from`. A chart that cannot hold its labels is refused: shorten them or use a table.

| `type` | Data |
| --- | --- |
| `parts`: parts of a whole over time | `series` (up to 4 names), `rows` (up to 8, `["2027", [60, 110, 40]]`), `red` (index of the series it is about), `callout` (one line under the last bar) |
| `waterfall` | `start` `["Old", 100]`, `steps` (up to 10, `["Extra work", 20]`), `end` `["New", 120]`; must add up, never below zero |
| `progress`: towards a target | `rows` (up to 8, `[name, certain, uncertain]`), `target`, `targetLabel`, `names`, `percentLabel` |
| `zero`: bars around zero | `rows` (up to 16, `[name, value]`), `red` (index) |
| `options`: options with scores | `names` (2 to 5), `rows` (up to 12, `[point, [score per option]]`), `pick` (index of the advised one), `max` |

`parts`, `waterfall`, `progress` and `zero` take `prefix` (`"€"`) and `suffix` (`"%"`). Put `"fixed": true` on a table or chart that must not move to fill a page.

### Sources

`kind`: `report`, `web`, `internal`, `interview`, `article`, `book`, `news`, `law`. A missing field stops the tool. `null` means: looked for, the source has none; never write `null` for something you did not look up.

| `kind` | `numbers` needs | `apa` needs |
| --- | --- | --- |
| `report`, `web`, `internal` | `title`, `publisher` or `author`, `link`, `read` | and `author`, `year`; a web page takes `date` (full) |
| `article` | `title`, `journal` or `author`, `doi`; without a DOI `link`, `read` | and `author`, `year`, `journal`; optional `volume`, `issue`, `pages` |
| `book` | as `article` | `title`, `author`, `year`, `publisher`, `doi`; optional `edition` |
| `news` | `title`, `publisher` (the paper), `link`, `read` | and `author` (may be `null`), `date` |
| `law` | `title`, `link`, `read` | and `date`; `publisher` such as `wetten.overheid.nl` |
| `interview` | `title`, `publisher` or `author`, `link`, `read` | `author` as `[{ "last", "initials" }]`, `read`; it appears in the text only |

`author` is an organisation (text) or people (`[{ "last": "Van Dam", "initials": "P." }]`). `read` and `date` are `YYYY-MM-DD`. A book or article on paper has `"doi": null, "link": null`. A `link` is a web address (http or https, without spaces), never a path on a machine: for an internal document or report that is not online write `"link": null` and describe it in the title. A `doi` starts with `10.`. Dates must exist. A table holds at most 26 notes with sources. `live: true` for a page that is made to change (English APA then gives the date read; Dutch always does). Not supported: two authors with the same surname and year who must be told apart by initials (the tool refuses; use `numbers`), court rulings, chapters in books, social media.

## release

The release check: one page, more when the findings need it. No cover, no sources.

```json
{
  "kind": "release",
  "lang": "en",
  "project": "Lantern Supply",
  "date": "2026-12-12",
  "commit": "7c41e9a",
  "branch": "release-2.4",
  "intro": "Can version 2.4 of the web shop go live? Three parts were on the list.",
  "verdict": { "state": "not ready", "text": "My advice is to wait. A coupon can be used twice." },
  "figures": [{ "value": 1, "caption": "confirmed problems" }, { "value": "2 of 3", "caption": "parts checked" }],
  "parts": [
    { "name": "Buying a lantern", "status": "red", "result": "1 problem holds the release." },
    { "name": "Test suite", "status": "green", "result": "All tests pass." },
    { "name": "Order emails", "status": "not checked", "result": "The test shop has no mailbox." }
  ],
  "findings": [{ "title": "One coupon, used twice, makes the order free", "severity": "critical", "where": "checkout, step 6" }],
  "first": "Make the server accept a coupon once per order.",
  "notChecked": [{ "what": "Real payments", "why": "All orders were paid with a test card." }]
}
```

`findings` holds the confirmed ones only. A finding holds the release unless it is `low` (or says `"holds": false`). `status`: `green`, `red` or `not checked`. `state` is `ready`, `not ready` or `not fully checked` (the first line of the overview), in these English words for every `lang`; the tool prints the word of the language, and the reason goes in `text`. The tool refuses `ready` with a red or unchecked part or a finding that holds, and a red part or `not ready` without a finding that holds.

## brief

Exactly one A4 page, for someone who reads it just before a meeting. No cover, no contents. More than one page is refused: cut, never shrink.

```json
{
  "kind": "brief",
  "lang": "en",
  "title": "Harbour Bakery",
  "by": "A. Writer",
  "date": "2026-12-14",
  "intro": "A bakery with two shops that also delivers to offices.{1}",
  "figures": [{ "value": 2, "caption": "shops" }],
  "blocks": [
    { "h": "Where it may pinch" },
    { "list": ["Orders for offices come in by phone only.{1}"] },
    { "h": "Ask them" },
    { "list": ["How many calls does an office order take?"] }
  ],
  "sourceList": [{ "title": "Ordering for offices", "publisher": "Harbour Bakery", "kind": "web", "read": "2026-12-13", "link": "harbourbakery.example/offices" }]
}
```

`blocks` are those of an advice report, up to 30. `figures`, `by` and `sourceList` are optional; every source is cited.

## Another language

`"lang"` is `en` or `nl`. For another language set `lang` and give your own words in `"labels"`; the names are those of `LABELS.en` in `scripts/lang.mjs`. Plain text only.
