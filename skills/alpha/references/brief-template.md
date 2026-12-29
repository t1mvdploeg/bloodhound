# Brief template

One brief per pack, written in full before the pack starts. A pack rejects permissions given in later messages, so everything it may do goes in here.

## What and why
The task in a few lines, and the reason behind it. The pack should be able to make small choices in the spirit of the goal. If the pack depends on another pack, paste that pack's approved summary here.

## Decisions and permissions
Every decision the user made and every permission the pack needs, up front: spending money, editing project instruction files, calling other AI tools, installing dependencies, touching shared config. Later messages do not count as permission. If it is not listed, the pack must ask via `ask_alpha`.

## Pieces
Split the work into pieces of at most a few hours each, in order. After a piece that later work builds on, the pack commits and calls `checkpoint({ piece, commit, evidence })`, then keeps working: it is a line in the log and nobody answers. In doubt about a piece it uses `ask_alpha`. No checkpoint for the last or only piece: call `done`. A brief with more than about three big tasks should have been split into packs instead.

## Taste stop
Only for a pack registered with `taste: true`: name the one screen or page to make first, at which width, and what the user is choosing (style, layout, tone). The pack commits it, calls `checkpoint({ piece: 'taste', evidence, screens })` and stops; it builds the rest after the yes.

## Acceptance criteria
A checklist the alpha will tick off one by one. Include a quality bar: what to look at, how good is good enough. For UI: which screens, at which widths, and "would a good designer ship this". Name how each criterion is verified (command, screenshot path). Always one for docs: those this change makes untrue are listed and updated, or "none, searched for ...".

## Size of the change
Copy this into every build brief: build the smallest change that meets all criteria. Use what the project already has before you add something new. Before you change a shared function, search every caller; fix a fault at its source, not in one caller. Add nothing that was not asked for, and name in `done` what you left out on purpose. Never cut input checks, error handling that prevents data loss, security, accessibility or the tests of new logic.

## Verify in
Where the result is checked: browser, device, real data, widths. How the screens are made (e.g. Playwright via `npx`).

## Limits
What the pack must not do: files or areas off limits, no push, no merge, no killing processes it did not start (close only its own browser, never all instances), no work outside its worktree. Never `sleep` to wait: run long work in the background and you are woken when it ends. Do not start a pup swarm beyond what the brief allows.

## Project checks
Required. Every command the project's CI runs, one per line, each marked: in `verify`, run apart, or why it cannot run here. No CI: say so.

## Tests
Before the first edit, measure the test baseline and record it with `baseline({ command, summary })`; edits are refused until it exists. While working, run only the tests of the piece or fix at hand. Run the full suite once, at `done`, and not while another pack's full suite is running. Rerun a red test once before calling it red.

## How to sign off
Commit everything (`done` is refused with uncommitted or untracked files left, so remove or git-ignore scratch files; loose screenshots may stay), wait for your pups, then call `done({ summary, evidence, commit })` with the full commit hash (`git rev-parse HEAD`, not a short one), test output compared to the baseline, and screenshot paths. If the pack has a `verify` command (put it in the brief), `done` also needs `tests: { command, commit, passed, summary }` with that exact command on that commit; if it has `evidence: 'screens'`, `screens: [paths]` to readable screenshots. Without them `done` is refused. If no file had to change, pass `noChange` with the reason. Signing off is a tool call, not text. Questions go to `ask_alpha`, never to the user. Do not wait for "go on". A commit after approval needs a new sign-off. At the context limit, write the handover and call `handover({ path })`.
