# One round

## 1. Choose

Take the open leads that could change a conclusion most; at most `maxPack` packs at once, and a lead that depends on another waits. Rounds may overlap: when a slow pack still runs, start the next leads that do not need it. Put leads that need the same sources in one pack. Write the round in `log.md`: number, leads, packs, why these.

## 2. The skill per lead

Read the brief of that skill before you write yours; the pack kind and the gates stay as they are there. Reports go to `docs/unleash/<topic>/appendix/round-<n>/<pack>.md`.

| The lead | Skill | Pack |
| --- | --- | --- |
| can be answered from sources | `fetch` (`../fetch/references/research-brief.md`) | research |
| is about one company | `stalk`: its fields and its limits | research |
| how an existing app, site or package is made | `dig` (`../dig/references/dig-brief.md`) | research |
| whether code is any good: somebody's open source, or a try-out | `sniff code` (`../sniff/references/check-brief.md`) | check |
| how something works for its user | `sniff app` (`../sniff/references/qa-brief.md`) | check |
| a claim that can be measured or rebuilt | `alpha`: a try-out, see below | build |
| what a public page of somebody else really does | a try-out that looks: an empty browser profile of its own, no login | build |
| a try-out fails and nobody knows why | `bite`: proof, then causes | build, check |
| what something could look like | `litter`: variants as a try-out | build |
| the report wants to say that a try-out really works | a whole `sniff` on that try-out | check |
| what this means for the user's own projects | `prowl`, once, as the last pack before you deliver | research |

A check pack works in the report worktree, on another commit than a try-out. Give it the scope `<start commit>..<signed hash>` of the try-out and let it read with `git show <signed hash>:lab/<name>/<file>`; for `sniff app` and a whole `sniff`, start the try-out from its own worktree and give the address. Somebody else's code: clone it to a temp folder yourself and give the full path, read only, nothing installed or run.

Every skill is considered in every round; none is run to tick it off. What was not used goes in `skills.md` with the reason.

## 3. Extra lines in every brief

- Search in English and in each language of the places the subject is about; name the languages in the report.
- Open the original: the study, the law, the filing, the code, the maker's own page. An article about it is a road to it, not a source for it.
- Recalculate every figure that carries a conclusion, with the calculation in the report. Two sources that copy each other are one source.
- Loose facts that are no items with the same fields go in a second file next to the report, `<pack>-facts.sources.json`, one field `fact`: the mod does not check that one, so you do.
- Look for who disagrees, and give their strongest argument.
- End the report with `## New leads`: per lead the question, where it came up, and what its answer could change. None is a good answer.
- Never: log in, pay, contact anyone, publish anything, get around a block or a paywall, or build a profile of a person.

## 4. Try-outs

A build pack in its own worktree, named `try-<n>`. It writes only in `lab/<name>/`, commits there, and changes no file of the project. Packages are installed inside that folder only. A downloaded program runs only after the user's yes. The brief says beforehand what is measured, how often, and which outcome would refute the claim; a failed try-out is a result. It starts with one case from end to end, calls `checkpoint` with that figure and how long the rest will take, and then does the rest; the brief gives it a time limit (an hour, unless the lead is worth more). No extra round for a detail that cannot change a conclusion. It writes in its own worktree only, by full path: other packs have a `lab/` too. Give it a `verify` that runs from the worktree root. `start_pack` then warns that it is already red: its tests do not exist yet, so go on.
After the approval take the files from the pinned commit, not from the folder, which may have changed since: `git archive <pinned> lab/<name> | tar -x -C docs/unleash/<topic>/appendix`. The branch is never merged.

## 5. Harvest

After each sign-off: review as the skill of that pack says, update `leads.md`, and add its new leads after the test in SKILL.md. Move approved reports out of the report worktree per round (`../alpha/references/report-worktree.md`).

## 6. Attack

A conclusion you would put on the one page gets a pack of its own (research when sources can refute it, a try-out when it takes a measurement), on the review model, that did not work on it: "Show that this is wrong", with the claim and its sources, and nothing about what you hope. It looks for counter-examples, a better explanation, older or newer data, and errors in the calculation. It survives, it gets smaller, or it is refuted; `leads.md` and the report say which. A conclusion that changed after its attack is attacked once more, at most two attacks in all; what changed after the last one is marked `not attacked in this form`.

## 7. Decide

Write in `log.md`: round, new leads, conclusions that changed, open leads. A small hunt stops after its second round. Otherwise: no new lead in this round and in the one before, no open lead left that could change a conclusion, and every main conclusion attacked: run the `prowl` pack if it fits the subject, then deliver. Otherwise the next round, without asking the user: the clock does that.
