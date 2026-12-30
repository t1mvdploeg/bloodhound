---
name: show
description: "Use when the user types /bloodhound:show [run-id | folder], or wants the results of a hunt or a project as slides to show while they talk, to a client, a board or their team: one HTML file to click through and a landscape PDF, in the look of the project it is about. Not for a document people read by themselves: use report. Starts no hunt."
---

# Show

Paths like `scripts/...` and `references/...` are relative to this skill's folder.

You write the slides as one JSON file; `scripts/show.mjs` checks it and makes `<name>.html` and `<name>.pdf`. Someone stands next to these slides and talks: a slide holds one thought, the rest is said.

## What to read

As in the report skill: a folder, a run id (`~/.claude/bloodhound/runs/<run-id>/`, its `log.md`, `report.md` and `pack/*.json` name the reports and screenshots), or the last hunt of this session. Read the results themselves, not only their summary, and open every image you want to use.

## Ask, in one round

Always ask, also when you think you know:
1. **For whom is it?** A client or board: what was wrong, what works now, what happens next. No costs of the hunt, packs, tests or branches. The user's team: also the choices that were made, what is open and who decides.
2. **What should they do or decide afterwards?** That becomes the slide before the last. "Nothing, only know it" is fine.
3. The language, how long the user talks (about a minute per slide), and the name and contact line for the last slide.

## The look

The base is that of the report: a dark first and last slide, serif headings, white in between, one accent. The project the slides are about gives the rest. Look in this order: `DESIGN.md` or a brand guide, the CSS variables, the live page.
- `accent`: the colour of its buttons and links; `dark`: its darkest brand colour (none: leave it out); `paper` and `ink`: the background and text of its pages.
- `headFont`, `bodyFont`: its own font files, when they are in the project and its licence allows embedding. A site that loads an open font from a font service: ask once whether you may download that file (one weight per role, woff2). Else leave them out.
- `logoDark`: its logo for a dark background. Only a dark logo: leave it out rather than recolour it.

A project without a look of its own gets the base as it is. Say in one line what you took from where.

## Write

Format, kinds and limits: `references/input.md`. Save it next to the results as `show.json`.

- The usual order: `title`, `statement` (what it is about in one sentence), `compare` or `screen`, `numbers`, `steps`, `statement` with `"ask": true`, `close`. Leave out what you have no material for: six good slides beat ten.
- Put the point in the words, not the subject: "Members can now renew online", not "Results".
- Every number, name and claim comes from the results. An estimate says so in `note`. No number that means something: no `numbers` slide.
- Before and after show the same place at the same width. No such pair: leave the images out, never pair two different places. Crop to what matters: text in an image must be readable from the back of a room.
- No run ids, pack names, paths of this machine or anything about how Bloodhound works. Check images for names, addresses and data of real people: they go along to everyone who gets the file.

## Make it

```
node "<this skill's folder>/scripts/show.mjs" <show.json> [--out <name>]
```

A message that starts with `show:` names the slide: fix that one and run again. `note:` lines say what of the project's look could not be used. It never overwrites a file.

Then look at every page of the PDF with your Read tool: is it one thought, is the image readable, does the next slide follow from it? Fix and run again. If the Read tool cannot show the pages, say that you did not see them.

Give the user both paths, the number of slides and what you left out. Tell them how it works: arrow keys or a click go on, a click on the left goes back, `F` is full screen, on a phone it scrolls. Send nothing to anyone.
