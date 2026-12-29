# Review

Keep your own context small: let subagents run raw test output and browser work.

1. `git log` and `git status` of the pack's branch: commits exist, tree is clean, nothing outside the brief's scope. Note the commit you are judging; the verdict pins it.
2. Typecheck and tests in the pack's worktree, compared with the baseline the pack recorded. "Green" often means "no new red tests". Rerun a red test once before judging it. Reuse a result already recorded for this commit. If the pack has `verify`, rerun that exact command yourself on the pinned commit; the approval needs `tests: { commit, passed, summary }` from you.
3. UI: dispatch a subagent with its own browser profile (never touch other browsers), screenshots at the widths named in the criteria. Look at them yourself: UI work is not approved without opening the screens yourself.
4. Review pups per pack (only for risky work, when the user agreed at intake): at the pack's first sign-off two reviewers on the review model in parallel, one for design (is it good, is it ugly, would it ship), one for function and test coverage (does it work, what is untested). Give each the branch, the code and the screens, plus the brief's criteria. Do not give them your conclusion or the pack's: independent eyes find what the builder called done. Ask for a numbered list of findings, each with file, screen or test and expected versus actual. At a re-review after a rejection, one pup on the review model: give it your rejection notes and the diff since the rejected commit, and ask whether each point is fixed and what the change broke.
5. Go through every acceptance criterion explicitly and mark it met or not met, with evidence. Check the quality bar, not only the checklist.
6. Verify the pack's reported numbers yourself.

Checkpoints (`checkpoint from <name>: <piece>`) get the short version: steps 1, 2 and the piece's own criteria, no pups.

Verdict: always the `verdict` tool, never a typed prefix. The mod logs the verdict itself; add a line to `log.md` only for your own decision.
- all met: `verdict({ pack, approved: true, notes, commit, tests? })` (`tests` required with `verify`) with the full hash (`git rev-parse HEAD`) of the commit you reviewed; it must equal the commit the pack signed off with, or the mod refuses. The commit is pinned: a later commit reopens the pack.
- otherwise: `verdict({ pack, approved: false, notes, commit })` where notes is `1) ... 2) ...`. A build pack's rejection names the signed commit too, or the mod refuses it (a research or check pack without a commit: leave it out). Each item concrete and checkable (file, screen, width, test name, expected vs. actual). No vague remarks.
- checkpoint: add `piece` to either form; the pack keeps working.

After the third rejection the result tells you to ask the user: push a notification and ask instead of another round.

## Final review
Once, when every build pack is approved and the user agreed to it.

1. Make an integration commit (alpha skill, Start step 7) that holds the pinned commit of every approved pack, and run `verify` on it. With one pack, its pinned commit is that commit.
2. Write the diff to the run folder: `git diff --output=<run folder>/final-review.diff <base>..<commit>`, where `<base>` is the project HEAD the packs started from.
3. Start one pup on the review model with the criteria of every pack and the screens. Tell it to read that file first, to start no subagents and not to rerun the test suite. Ask for a numbered list of findings, each with file, screen or test and expected versus actual.
4. Only an unmet criterion or real breakage is a reason to fix; list the rest for the user. Approved packs are stopped, so all fixes go to one new pack, started with `from: <integration commit>`; merging its pinned commit brings in the others. Review it yourself, without a second final review.
