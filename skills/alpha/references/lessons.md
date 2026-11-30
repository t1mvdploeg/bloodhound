# Lessons from earlier supervised rounds

- Never change a Claude Code setting for a hunt. Packs start inside a git worktree, so background isolation leaves them alone.
- Start packs in a trusted folder, or they stall on a trust prompt.
- Measure the test baseline first; "green" is often "no new red tests".
- Rerun a red test once before calling it red.
- Never kill all instances of a browser; a pack closes only its own process (own pid or profile, own debugging port).
- Put permissions in the brief up front; a pack rightly refuses a permission given in a later message.
- Signing off is a command (`done`), not a sentence.
- Check a session's own numbers (tests, usage, coverage) yourself.
- Avoid chained shell commands (`&&`, `;`) in what you run; they trigger permission prompts on the phone.
- Split a brief with more than about three big tasks into several packs and review each one. One pack with nine tasks, looked at after hours, comes back with a long list at once.
- Start a pack as soon as its own dependency is approved, not when the whole previous wave is done.
- Put "per fix, only that fix's tests; the full suite at `done`" in the brief. Otherwise a pack runs the full suite dozens of times.
- Never wait with a long `sleep`. The mod's heartbeat and howl wake you; background tasks wake a pack.
- An approval belongs to one commit. If the pack commits again, it needs a new sign-off; pin the commit in the verdict.
- Read the code before answering questions about limits and thresholds. Check a session's own context numbers; do not assume it is far from its limit.
- Keep side work (README, diagram, logos, renaming, other projects) out of the alpha session; it costs context the hunt needs.
- Reviews by two independent Opus reviewers (design, function and coverage) with the code and screens, not your conclusion, found real defects that builders had called done.
- Merge only with the user's yes; what may be cleaned up afterwards is in Finish in the alpha skill.
