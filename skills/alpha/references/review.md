# Review

Keep your own context small: let subagents run raw test output and browser work.

1. `git log` of the pack's branch: nothing outside the brief's scope (`done` already checked that the tree is clean, that something changed and that no pup still runs). Note the commit you are judging; the verdict pins it.
2. Typecheck and tests in the pack's worktree, compared with the baseline the pack recorded. "Green" often means "no new red tests". Rerun a red test once before judging it. Reuse a result already recorded for this commit. If the pack has `verify`, leave that command to `verdict`: the mod runs it on the signed commit. Only with `verifyBy: 'alpha'` run it yourself and pass `tests: { commit, passed, summary }`.
3. Screens come first, before any judgement: every screen and width of the brief is there, made from the signed commit (a `Warning: older than the last change` in the sign-off: ask for new ones, unless that file cannot touch the screen), and shows the real page (no blank, cut-off, loading or error screen). One missing or broken: ask for exactly those with `tell_pack` and a new `done`, without a verdict, and review when they are complete.
   UI: dispatch a subagent with its own browser profile (never touch other browsers), screenshots at the widths named in the criteria. Look at them yourself: UI work is not approved without opening the screens yourself.
4. Review pups per pack (only for risky work, when the user agreed at intake): at the pack's first sign-off two reviewers on the review model in parallel, one for design (is it good, is it ugly, would it ship), one for function and test coverage (does it work, what is untested). Give each the branch, the code, the screens and the path of the brief. Do not give them your conclusion or the pack's: independent eyes find what the builder called done. Ask for a numbered list of findings, each with file, screen or test and expected versus actual. The design reviewer works in this order: open the screens and write down what is there, then read the brief, then the code. At a re-review after a rejection, one pup on the review model: give it your rejection notes and the diff since the rejected commit, and ask whether each point is fixed and what the change broke.
5. Go through every acceptance criterion explicitly and mark it met or not met, with evidence. A criterion parked per `user-away.md` is neither: list it as an open question. Check the quality bar, not only the checklist.
6. Verify the pack's reported numbers yourself.

Verdict: always the `verdict` tool, never a typed prefix. The mod logs the verdict itself; add a line to `log.md` only for your own decision.
- all met: `verdict({ pack, approved: true, notes, commit })` with the full hash (`git rev-parse HEAD`) of the commit you reviewed; it must equal the commit the pack signed off with, or the mod refuses. The commit is pinned: a later commit reopens the pack.
- otherwise: `verdict({ pack, approved: false, notes, commit })` where notes is `1) ... 2) ...`. A build pack's rejection names the signed commit too, or the mod refuses it (a research or check pack without a commit: leave it out). Each item concrete and checkable (file, screen, width, test name, expected vs. actual). No vague remarks.
- refused because the tests took too long or the command is wrong: call `add_pack` again with the same name, kind and cwd and a better `verify` (or `verifyBy: 'alpha'`), then give the verdict again.
- refused because the pack changed what judges its work (a test removed, skipped or with fewer assertions, a test script, the CI): open each one in the diff. Honest (the feature is gone, the check moved): give the verdict again with `loosened`, one reason per point. Not honest, or you cannot tell: reject and ask for the test back. `not compared` in the result: look yourself.
- refused because the tests failed: reject with that output. Rerun a red test once first if it looks like chance; a test that comes and goes is a finding too.
- the look of a taste stop: `verdict({ pack, piece: 'taste', approved, by, notes })`, see the loop in the alpha skill.

A rejection point that can hit another pack too (a width, a tap target, a house rule, a missed check) goes at once to the open packs with `tell_pack`, and into every later brief. A pack that is `waiting` gets it together with its answer: any message sets it to work again.

After the third rejection the result tells you to ask the user: push a notification and ask instead of another round.

## Final review
Once, when every build pack is approved and the user agreed to it.

1. Make an integration commit (alpha skill, Start step 7) that holds the pinned commit of every approved pack, and run `verify` on it. With one pack, its pinned commit is that commit.
2. Write the diff to the run folder: `git diff --output=<run folder>/final-review.diff <base>..<commit>`, where `<base>` is the project HEAD the packs started from.
3. Start one pup on the review model with the criteria of every pack and the screens. Name what is parked, so it is no finding. Its order: the screens first, noting what is there, then the criteria, then that file. It starts no subagents and does not rerun the test suite. Ask for two separate lists, so one cannot hide the other, each finding with file, screen or test and expected versus actual:
   - Asked: a criterion that is missing or half done, one that looks done but works differently, and what is in the diff that nobody asked for. Quote the criterion.
   - Built well: bugs, security, data loss, risky logic without a test, a broken rule of the project (name the file with the rule).
4. Only an unmet criterion or real breakage is a reason to fix; list the rest for the user. Approved packs are stopped, so all fixes go to one new pack, started with `from: <integration commit>`; merging its pinned commit brings in the others. Review it yourself, without a second final review.

## Lessons
At the end of the hunt, before the summary to the user and `stop_run`.

1. Read `rejected` in every `verdicts/<name>.json` (the notes of each rejection, also after the approval) and the `user decision` lines in `log.md` and `log-<n>.md`.
2. Keep only what came back in two or more packs, was passed on to other packs (`alphaMessages` in `pack/<name>.json`), or already stands in the lessons of this project. Another mistake of one pack is no lesson.
3. Something a linter, a test or a CI step could catch: propose that check to the user instead of a line of text. Do not add it yourself.
4. Write the rest to `~/.claude/bloodhound/lessons.md`, under a heading with the full path of the project: at most 10 lines, each one instruction for a brief with how often it occurred (`x3`). Merge with what is there, and drop a line that no longer holds. No secrets, customer names or personal data, and never copy this file into a repo.
5. Name the new lines in the summary, so the user can strike one.
