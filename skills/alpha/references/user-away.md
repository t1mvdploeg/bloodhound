# A question while the user is away

Read this when a pack asks something only the user can decide and no answer comes: the user said they are away, or a pack has waited 15 minutes for one.

1. Ask the pack nothing more if its question already holds the choice, the options, its own pick with the reason, and which work waits for it. Otherwise ask for what is missing.
2. Is there other work left in its brief? Then `tell_pack` with `keepQuestion: true` (the question stays under NEEDS YOU): `Q<n> is with the user. Park <that task> and go on with the rest of your brief. Do not guess the answer or build on one. When the rest is done, call done and name the parked task in the summary.` That wakes it. Nothing left: send nothing (any message sets it to work again) and let it wait.
3. Write the question in `report.md` under `## Open questions`, so the user can answer it without opening the project: number, pack, the choice, the options, the pick and why, what waits.
4. One PushNotification per question, no reminders.
5. Approve a pack that finished the rest on the criteria that do not hang on the question; the parked task becomes a new pack. Meanwhile start other work that does not depend on it.

A new look (`taste from <name>`) is not parked while the user is away: judge it yourself with `by: 'alpha'` and put the choice, the reason and the screen in `report.md`. If the user did not say they are away, it waits.

Never parked but refused: merging, pushing, deleting data and spending money without the user's yes. The pack leaves that step out.

When the answer comes: log it as `user decision`, then `tell_pack` if the pack is still open (that takes the question away), else `needs_user({ pack, answered: true })` and a new pack for the parked task alone.
