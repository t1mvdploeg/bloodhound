---
name: kennel
description: "Use when the user types /bloodhound:kennel [maxPack 6 maxPups 8 | models build sonnet | profile [weeks] | reset], or wants to set bloodhound up: how many packs and pups run at once, which models it uses, other limits, or a profile of how they decide, so the alpha can answer pack questions the way they would. Starts no hunt."
---

# Kennel: how bloodhound is set up

`profile [weeks]`, or a question for a profile of how the user decides: follow `references/profile.md` and skip the rest of this file. Everything else is about the caps and models for new hunts.

Goal: show or change `~/.claude/bloodhound/kennel.json`, the caps and models every new hunt starts with. The mod reads it once in `start_run`, checks it, and keeps the result in the hunt.

Shape: `{ "limits": { "maxPack": 6 }, "maxHeavy": 2, "models": { "review": "opus" } }`. Keep keys that are already in the file when you change another.

| Key | Default | Allowed |
| --- | --- | --- |
| `maxPack` (packs open at once) | 3 | 1-12 |
| `maxPups` (pups per pack at once) | 4 | 1-16 |
| `maxHeavy` (heavy builds at once, advice only) | 2 | 1-12 |
| `noNewAt` (no new pack above this usage %) | 85 | 10-100 |
| `pause5hAt` (pause at this 5-hour usage %) | 95 | 10-100 |
| `pauseWeekAt` (pause at this weekly usage %) | 98 | 10-100 |
| `handoverAt` (alpha hands over at this context %) | 40 | 20-100 |
| `packHandoverAt` (pack hands over at this context %) | 40 | 20-100 |
| `aliveMs` (ms without a heartbeat before the alpha counts as dead) | 180000 | 90000-3600000 |
| `silentMin` (minutes a pack may stay silent) | 30 | 1-1440 |
| `maxBlocks` (stop-gate blocks in a row) | 3 | 1-100 |
| `maxTotalBlocks` (stop-gate blocks per pack) | 12 | 1-100 |
| `maxRejections` (rejections before asking the user) | 3 | 1-100 |

Counts (`maxPack`, `maxPups`, `maxHeavy`, `maxBlocks`, `maxTotalBlocks`, `maxRejections`, `silentMin`) must be whole numbers. `maxPack`, `maxPups` and `maxHeavy` are the usual ones; the other keys go in `limits`, `maxHeavy` sits next to it.

## Models

`models` sits next to `limits`, not inside it: `build` (default `sonnet`; builds and researches), `review` (default `opus`; reviews, confirms, finds) and `search` (default `haiku`; searches and cleans up). The aliases resolve to the latest version, so they never go stale; an exact id such as `claude-sonnet-5-6` is allowed. A name is 1-60 letters, digits or `. _ : [ ] -`; an invalid one falls back to the default. Set one with the same steps as a cap; to reset only the models, take the key out.

## No arguments

Read the file (missing is fine) and show a short table: key, default, kennel value, effective value (the models too). Below it one line: the date of `~/.claude/bloodhound/profile.md`, or that there is no profile yet (`/bloodhound:kennel profile`).

## With arguments or plain words

1. Map the words to keys (`maxPack 6 maxPups 8`, "allow 6 packs").
2. Refuse a value outside the allowed range, and say the range. Never write it.
3. Write the file with the Write tool, merged with what is there.
4. If `maxPack` is above 4 or `maxPups` above 6, add one line: more sessions at once use up the usage limit faster and load the pc harder.

## reset

Ask for confirmation, then delete `kennel.json`. The profile stays.

## Always say

"Applies from the next hunt; a running hunt keeps its caps and models." What a hunt uses is in the `Caps:` and `Models:` lines of `start_run` and `resume_run`.
