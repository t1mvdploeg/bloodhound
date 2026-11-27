# Review

Keep your own context small: let subagents run raw test output and browser work.

1. `git log` and `git status` of the pack's branch: commits exist, tree is clean, nothing outside the brief's scope.
2. Typecheck and tests in the pack's worktree, compared with the baseline the pack measured. "Green" often means "no new red tests". Rerun a red test once before judging it.
3. UI: dispatch a subagent with its own browser profile (never touch other browsers), screenshots at the widths named in the criteria. Look at them yourself.
4. Judgement work (design, copy, "is this ugly"): dispatch a subagent on the strongest available model. A weaker model's taste is not enough.
5. Go through every acceptance criterion explicitly and mark it met or not met, with evidence. Check the quality bar, not only the checklist.
6. Verify the pack's reported numbers yourself.

Verdict, in `log.md` and to the pack:
- all met: `[watchdog] approved`
- otherwise: `[watchdog] rejected: 1) ... 2) ...` Each item concrete and checkable (file, screen, width, test name, expected vs. actual). No vague remarks.
