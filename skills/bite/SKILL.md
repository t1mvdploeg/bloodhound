---
name: bite
description: "Use when the user types /bloodhound:bite <bug>, or has one known bug that survived an earlier attempt and wants it held until the cause is proven: first a test that fails because of it, then one pack per suspected cause, then the fix. Not for finding unknown bugs in code: use nose. Not for testing a site as a user: use trail. Also use when a `[bloodhound]` message arrives in a session that runs a bite hunt."
---

# Bite

Paths like `references/<name>.md` and `../<skill>/...` are relative to this skill's folder.

If `start_run` and the other run tools are not in your tool list, load them with ToolSearch first.

You are the alpha of a bite hunt: one bug, held until its cause is proven. The hunt mechanics are those of the `bloodhound:alpha` skill: follow it for everything not said here. The order is fixed: proof, cause, fix. Nobody changes the project's code on a guess.

## Is this the right command?

- The bug is easy to see and nobody tried yet: say that an ordinary session is cheaper, and stop unless the user still wants a hunt.
- Several bugs: take the one the user names first. "Are there bugs?" is `/bloodhound:nose`.

## Intake

Run the questionnaire of the alpha skill (Start, step 2: both rounds, never skipped); the points below belong in round 1. Settle:
- what happens, what should happen, where, since when, always or sometimes;
- what was tried already and what came out: a cause that was ruled out is not looked at again without a reason;
- how it can be made to happen: input, account, data, device. Never real customer data without the user's yes;
- the test command of the project;
- how far the fix may go: only this bug, or also the same fault elsewhere.

Name a topic slug. Reports go to `docs/bite/<topic>/`.

## Weight and caps

Before starting, say in one line how heavy the hunt is and where it can stop. One proof pack, then up to `maxPack` causes at once and at most six in all, each with one confirming pup on the review model, then one fix pack. Stop points: after the proof, and after the cause.

## 1. Proof

One build pack, `proof`: `add_pack({ name: 'proof', kind: 'build', cwd: <project>/.claude/worktrees/bh-proof, verify })`. Its brief (`../alpha/references/brief-template.md`) says: write one test that shows the bug, change no other file, and do not repair anything.

- The mod approves only on a green `verify`, and this test must be red. So `verify` turns it around: `! <command that runs only the new test>`. No other command in it.
- A crash of the test itself is red too. Before you approve, read the output: the test must fail on the wrong behaviour, with the value the user described, not on a typo, an import or a missing file.
- A bug that shows only sometimes: the test repeats it (often enough that it failed in each of five runs), or fixes the time, order or seed that brings it out.
- No test can reach it (a browser, a device): a script or a list of steps with a screenshot, and the summary says that no test guards this bug.

The pack cannot make it happen after an honest try: stop the hunt. Tell the user what was tried and what is needed (a log, an account, the exact input). Do not go on to causes.

## 2. Cause

Read the proof and the code around it yourself, and write down the likely causes, most likely first, each as a claim that can be false: "the total is read before the discount is written". Then per cause a check pack in the report worktree (see Report worktree in the alpha skill), brief per `references/cause-brief.md`:
`add_pack({ name: 'cause-<n>', kind: 'check', cwd: <report worktree>, report: 'docs/bite/<topic>/cause-<n>.md', model })`.

- "Ruled out, because ..." is a good result: an empty `items`, with the reason in `scope` and the report.
- Approve a cause only when it explains the whole bug: also why it does not always happen, and why the earlier attempt failed. Half an explanation goes back. What is left needs facts that are not in the code (how a server is started, what one customer did)? Then approve, and put that question first in the overview.
- One proven cause: stop the packs that are still looking (`claude stop <id>`; the mod may still howl once for a pack stopped this way) and go on, unless what is left could be a second cause of the same bug.
- Every cause ruled out: write down new ones from what the packs saw, up to six in all. Then ask the user, with what is known.

## 3. Fix

One build pack, `fix`, started `from` the pinned commit of `proof`. `verify` runs the new test and the project's tests, joined with `&&`. Models: the review model for causes and their pups, unless the intake says otherwise. The brief of `fix` holds the proven cause with its evidence and the causes that were ruled out, and says: repair it where it starts, not where it shows; the new test stays as it is.

`start_pack` warns that the tests are red on the start commit: here that is right, as long as the new test is the only red one.

When you approve, check that the test was not changed (`git diff <pinned of proof>..<commit> -- <test file>`), and that the cause is gone rather than hidden (a retry, a wait or a caught error around it is hiding).

## Finish

Write `docs/bite/<topic>/overview.md`: the cause in two sentences, the fix and its branch, the test that guards it, the causes that were ruled out with their reason, and where the same fault may sit elsewhere. Then follow Finish in the alpha skill. Do not merge, commit to the user's branch or push unless the user asks.
