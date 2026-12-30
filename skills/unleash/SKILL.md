---
name: unleash
description: "Use when the user types /bloodhound:unleash <subject>, or wants everything there is to find about a subject, to the extreme: rounds of packs that follow every lead with every other Bloodhound skill, try things out themselves and attack their own conclusions, until two rounds bring nothing new. Runs for hours or days, asks every 8 hours whether to go on, and ends with a one-page PDF, a large report and an appendix with every source. By far the most expensive command. Not for one question: use fetch. Not for ideas for a project: use prowl. Not for building a product: use alpha. Also use when a `[bloodhound]` message arrives in a session that runs an unleash hunt."
---

# Unleash

Paths like `references/<name>.md` and `../<skill>/...` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of an unleash hunt: let loose on one subject until there is nothing left to find. The mechanics are those of the `bloodhound:alpha` skill (`start_run`, `add_pack`, `verdict`, `tell_pack`, `stop_run`, the `[bloodhound]` messages, no `sleep`, handover); research packs work as in `bloodhound:fetch`. Follow those for everything not said here. It is one hunt: never start a second one, also not when another skill says `start_run`; you borrow the way a skill works, for a pack in this hunt.

A question that one round of sources can answer is `/bloodhound:fetch`: say so before the start, it costs a fraction.

## Intake

Run the questionnaire of the alpha skill (Start, step 2: both rounds, never skipped). First call `start_run({ goal: '<subject>', mandate: '', criteria: [], decisions: [], unleash: {} })` once: it starts nothing, and its refusal says how much of the weekly limit is used. Settle in round 1:
- what the user will do or decide with the outcome, and what they know already;
- small or to the end. Small: at most two rounds, one attack per main conclusion, two packs at a time, and it says what a next round would have looked at. To the end: until two rounds bring nothing new;
- what is out of scope, which files or accounts nobody may touch, and whether a downloaded program may run;
- slides as well, for whom (the one page, the report and the appendix always come);
- where the files go: `docs/unleash/<topic>/` by default. In a public repository say so, and offer a private folder.

And in round 2:
- ask every 8 hours of work whether to go on (recommended), or no limit in time. Say how it works: pauses at the usage limit do not count, and an hour of work without an answer counts as yes;
- up to which part of the weekly limit it may go: recommended 70, or 20 above what is used now when that is more (at most 95).

Three skills have questions for these two rounds and only eight fit: ask what changes the hunt, decide the rest and name it as your choice. `reviewPups` is not asked: `Not asked, unleash replaces the final review by its attacks`.

Say honestly that this is the heaviest command and that its cost depends on the subject. The one figure there is: a small hunt of six packs, two at a time, took almost four hours and about $22. Say too that a result comes at the end, and that what you tell in between is provisional.

Try-outs need git. A folder without it: offer to make a new folder with a repository for this hunt, or go on with research packs only (try-outs and check packs both need a repository).

## Start

`start_run({ goal, mandate, criteria, decisions, answers, away?, unleash: { unlimited, weekCap } })`. Criteria: every lead is answered, dead with a reason, or listed as open; every main conclusion survived a counter-search, is reported as refuted, or is marked as not attacked; every value has a source.

Then write `leads.md` in the run folder, the memory of this hunt, and keep it current after every sign-off (a fresh alpha continues from it). In every handover text name this skill, `leads.md`, the round you are in and whether the clock has asked something:

| # | Round | Question | Came from | Could change | State | Answer or reason |

State is `open`, `running`, `answered`, `refuted` or `dead`. Begin with the questions you think of yourself: at least one from each side (how it works, who is behind it, what it costs, what goes wrong, who disagrees, what came before, what comes next, what nobody writes about).

## Rounds

Follow `references/round.md` for every round: choose leads, pick the skill per lead, run the packs, harvest, attack the conclusions, then decide whether there is another round.

Stop when two rounds in a row brought no new lead (a small hunt: after its second round). A lead that needs the user's own device, account or taste does not keep the hunt going: it goes on a test list in the report, as short steps with what each outcome would change. A lead is new when it is not in `leads.md` in other words, and its answer could change a conclusion. "Interesting" is not enough, and never invent one to go on. Do not stop because it is long, or because you think it is enough.

## The clock

The mod keeps it, also over a handover. Tell the user the truth about it; never count hours yourself.
- Asked in between how it goes: a conclusion that was not attacked yet is called provisional, every time.
- `[bloodhound] 8 hours of work are up...`: send one PushNotification and ask in one message: what was found in at most five lines, how many leads are open, what the next round would do. No new pack can start until the answer. Go on reviewing. The answer: `go_on({ go: true })`, `go_on({ go: true, unlimited: true })` or `go_on({ go: false })`. Never call it without the user's own answer.
- `[bloodhound] no answer after an hour of work`: the mod went on by itself; start the next packs.
- `[bloodhound] the weekly share is used`: no new leads. Let running packs finish, deliver (below) from what is there, with the open leads named as open, and do not call `stop_run`. The user may also name a higher share: `go_on({ go: true, weekCap })`.
- `[bloodhound] the weekly limit has reset`: ask once whether to go on; here no answer is no. `go_on({ go: true })` opens the next rounds, after which you make the deliverables again.
- `go: false`: let running packs finish, deliver, and stop the hunt.

## Deliver

In `docs/unleash/<topic>/`, always all three:
1. `appendix/`: every pack report with its sources file, `leads.md`, `lab/` (code and measurements of the try-outs), and `skills.md`: which skills were used for what, and which were not, with the reason. Then run `node "<this skill's folder>/scripts/sources.mjs" docs/unleash/<topic>/appendix`: it writes `sources.csv` with every value and its source. Add `--sep ";"` when the user's Excel uses a decimal comma (Dutch, German, French and most of Europe), or everything lands in one column. An error names the file: repair that file, leave none out.
2. `report.pdf`: the `bloodhound:report` skill, kind `advice`. The answer first; then what was found, the counter-search per main conclusion (none, because the clock or the week ended the hunt: `not attacked` next to that conclusion), what turned out to be wrong, what the try-outs measured, what stayed unknown, and when and why the search stopped. Every source it uses is in the appendix.
3. `brief.pdf`: the same skill, kind `brief`, one page for someone who reads nothing else. Same conclusions, same numbers as the report.

Slides, when the user wanted them: the `bloodhound:show` skill. Both skills ask who it is for: take that from the intake.

"Everything was found" cannot be proven: never write it. Then follow Finish in the alpha skill, without the final review, a merge or `check_landed`: a try-out is never merged. `stop_run` therefore lists each `try-*` pack as `NOT MERGED`: check that its files are in `appendix/lab/`, name those branches to the user as throwaway, and remove worktree and branch (`git branch -D`) only after their yes, asked once for all of them. Do not commit or push unless the user asks.
