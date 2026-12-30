# Cause brief

One brief per suspected cause. It is a check brief (`../../nose/references/check-brief.md`: marker line, files, confirming, waiting, limits, sign-off) with these differences. Paste both into one text for the pack; it cannot read this folder.

`<dir>` is `docs/bite/<topic>`, `<angle>` is `cause-<n>`.

## What to check
- The bug: what happens, what should happen, and the full proof test with the commit it is in (`git show <pinned of proof>:<path>`).
- The one claim this pack tests: "<claim>". Other causes belong to other packs; note what you see of them in one line.
- What is ruled out already, with the reason.

## How
Try to prove the claim wrong first. Name what you would see if it is true and what you would see if it is false, then look.

You may run the code, only in a throwaway copy outside the report worktree: `git worktree add --detach <temp folder>/<angle> <pinned of proof>`, install what it needs there, change what you like, and take it away afterwards (`git worktree remove --force` on that folder only). The report worktree itself stays on its commit and unchanged. No real data, no real account.

## What counts
- Proven: a change that touches only this cause makes the proof test pass, and taking it back makes it fail again. Put both outputs in `evidence`.
- One finding at most: the cause. `where` is the line where it starts, `scenario` the path from there to what the user sees.
- Ruled out: `items` is `[]`, and `scope` says what you saw that cannot be if the claim were true.
- Neither: say so in the report with what is missing. Do not make it look proven.

## Confirm
The pup gets the claim, the place, the scenario and the two commands that show it, never your reasoning. It may run them in a throwaway copy of its own.
