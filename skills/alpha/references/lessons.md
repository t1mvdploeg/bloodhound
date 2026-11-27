# Lessons from earlier supervised rounds

- Ask about `worktree.bgIsolation` at every run, not once.
- Start packs in a trusted folder, or they stall on a trust prompt.
- Measure the test baseline first; "green" is often "no new red tests".
- Rerun a red test once before calling it red.
- Never kill all instances of a browser; a pack closes only its own process (own pid or profile, own debugging port).
- Put permissions in the brief up front; a pack rightly refuses a permission given in a later message.
- Signing off is a command (`done`), not a sentence.
- Check a session's own numbers (tests, usage, coverage) yourself.
- Clean up each worktree (and its branch) after merge, or report it.
- Avoid chained shell commands (`&&`, `;`) in what you run; they trigger permission prompts on the phone.
