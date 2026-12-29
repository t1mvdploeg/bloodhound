# Research brief

One brief per domain pack. The FIRST line is the marker and must be exactly this, nothing before it:

```
bloodhound pack <domain> run <run-id>
```

Then the rest, in full (a pack takes no permissions from later messages):

## Question and scope
The main question, this domain's part of it, the period and region, what counts as an item, what is out of scope. The reason behind it, so the pack can make small choices.

## Fields
The fields every item needs, with one line each on what counts as a good value. Example topic: open-source issue trackers, fields `license`, `last release`, `self-hostable`.

## Files to write
- `docs/research/<topic>/<domain>.md`: the report. Per item a short section; claims carry their source.
- `docs/research/<topic>/<domain>.sources.json`, exactly this shape:

```json
{
  "fields": ["license", "last release"],
  "items": [
    {
      "name": "Example Tracker",
      "values": {
        "license": { "value": "MIT", "source": "https://example.org/license", "date": "2026-11-20" },
        "last release": { "notFound": true, "tried": "release page, changelog, package registry" }
      }
    }
  ]
}
```

Beside `source` and `date`, add `"title"`, `"author"` and `"year"` to a value when the source page shows them (a report made later needs them); leave them out when it does not, never guess. Every item has every field. A value has a non-empty `source` (url or file path) and the `date` you read it. If you cannot find a value, say `notFound` and what you tried; do not guess. Write the sources file as you go, not at the end.

## Pups
Start at most `maxPups` pups (on the build model; the alpha puts its name and the number in this brief), one per sub-area, and give each its sub-area, the fields, and the output you want back: items with value, source and date. Pups use web search and fetch and read the user's own files (pdf, spreadsheets, notes). No browser automation. You check what they return: open a source when a value looks surprising, and settle contradictions or note them.

## Waiting
If a pup start is refused for maxPups, wait until one finishes, then start the next; you still owe every pup the brief asks for.

Never `sleep` to wait: pups report back and you are woken when they end. Questions go to `ask_alpha`, never to the user. Do not stop to ask whether to go on.

## Limits
Write only the two files above, the handover file if you reach your context limit (see below), and scratch files in a temp folder. No commits, no push, no installs, no spending money. Do not open a browser. If it is not listed here, ask via `ask_alpha`.

## How to sign off
Call `done({ summary, evidence })`: summary of the findings in a few lines, evidence is the paths of both files, how many items and fields, and how many are `notFound`. If `done` is refused, the reply lists the gaps: fix them and call it again. At the context limit, write the handover file and call `handover({ path })`.
