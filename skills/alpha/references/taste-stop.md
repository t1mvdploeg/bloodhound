# Taste stop

Read this when you plan a pack that makes a new look, and when `taste from <name>` arrives.

At intake: ask it only for a hunt that makes something visible, and say with it that you judge the look yourself while the user is away. Nothing visible: do not ask, and put `Not asked, nothing visible` in `answers.taste`. The user wants it: register the pack with `taste: true` and fill in "Taste stop" of the brief. A variants hunt (litter) has none: choosing is its result.

When `taste from <name>` arrives:
1. Open the screen yourself. Blank, cut off or broken: that is no look to judge. Reject it with `by: 'alpha'` and what is wrong; do not bother the user with it.
2. The user is there: send the image and a PushNotification, and ask yes or what must change. Pass on what they said, in their words: `verdict({ pack, piece: 'taste', approved, by: 'user', notes })`. No answer yet: this pack waits, the others go on. Never turn silence into a yes.
3. The user is away (they said so, and `away` is set with `start_run` or `set_away`): judge it yourself on their profile, earlier `user decision` lines and the brief, with `by: 'alpha'` and your reason in `notes`. Put the choice, the reason and the screen path in `report.md`.

A no sends the pack back to one new screen. After three rejected screens, ask the user for an example of what they do like before the next one.
