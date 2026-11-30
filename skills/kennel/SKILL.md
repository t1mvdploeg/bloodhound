---
name: kennel
description: "Use when the user types /bloodhound:kennel [maxPack 6 maxPups 8 | reset], or wants to see or set how many packs and pups bloodhound runs at once, or other bloodhound limits. Starts no hunt."
---

# Kennel: the caps for new hunts

Goal: show or change `~/.claude/bloodhound/kennel.json`, the caps every new hunt starts with. The mod reads it once in `start_run`, checks it, and keeps the result in the hunt.

Shape: `{ "limits": { "maxPack": 6 }, "maxHeavy": 2 }`. Keep keys that are already in the file when you change another.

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

## No arguments

Read the file (missing is fine) and show a short table: key, default, kennel value, effective value.

## With arguments or plain words

1. Map the words to keys (`maxPack 6 maxPups 8`, "allow 6 packs").
2. Refuse a value outside the allowed range, and say the range. Never write it.
3. Write the file with the Write tool, merged with what is there.
4. If `maxPack` is above 4 or `maxPups` above 6, add one line: more sessions at once use up the usage limit faster and load the pc harder.

## reset

Ask for confirmation, then delete the file.

## Always say

"Applies from the next hunt; a running hunt keeps its caps." The effective numbers of a hunt are in the `Caps:` line of `start_run` and `resume_run`.
