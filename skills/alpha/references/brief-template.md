# Brief template

One brief per pack, written in full before the pack starts. A pack rejects permissions given in later messages, so everything it may do goes in here.

## What and why
The task in a few lines, and the reason behind it. The pack should be able to make small choices in the spirit of the goal.

## Decisions and permissions
Every decision the user made and every permission the pack needs, up front: spending money, editing project instruction files, calling other AI tools, installing dependencies, touching shared config. Later messages do not count as permission. If it is not listed, the pack must ask via `ask_alpha`.

## Acceptance criteria
A checklist the alpha will tick off one by one. Include a quality bar: what to look at, how good is good enough. For UI: which screens, at which widths, and "would a good designer ship this". Name how each criterion is verified (command, screenshot path).

## Limits
What the pack must not do: files or areas off limits, no push, no merge, no killing processes it did not start (close only its own browser, never all instances), no work outside its worktree.

## How to sign off
Measure the test baseline first. Rerun a red test once before calling it red. Then call `done({ summary, evidence })` with commits on the branch, test output compared to the baseline, and screenshot paths. Signing off is a tool call, not text. Questions go to `ask_alpha`, never to the user. Do not wait for "go on".
