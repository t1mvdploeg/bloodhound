---
name: profile
description: "Use when the user types /bloodhound:profile [weeks], or asks to build or refresh the profile of how they decide, so a bloodhound alpha can answer pack questions the way they would. Starts no run."
---

# Profile: build the user profile

Goal: write `~/.claude/bloodhound/profile.md`, a short profile of how the user decides, so the alpha can answer pack questions the way the user would. Weeks default to 8.

## Privacy (hard rules)

- The profile stays local in `~/.claude/bloodhound/profile.md`. Never copy it into a repo, a brief or a message to anyone else.
- Never put secrets, keys, tokens, passwords or personal data of other people (customers, colleagues, family) in it. Describe patterns, not quotes with such content.
- Show the user the profile before it is used (see the last step).

## Steps

1. Extract the user's typed messages to a temp file (use the plugin's `scripts/` folder):
   `node <plugin>/scripts/user-messages.mjs --weeks <n> > <tmp>/messages.tsv`
   One line per message: `date<TAB>project<TAB>text` (newlines as `\n`, max 2000 chars). Tell the user how many messages there are.
2. Collect memory notes: `~/.claude/projects/*/memory/*.md`, plus any `autoMemoryDirectory` named in `.claude/settings*.json` (project and user level).
3. Vault: if `vault` is not in `~/.claude/bloodhound/config.json`, ask once whether the user has a notes vault (Obsidian or similar) to include, and store the path as `vault` (or `""` for none). If set, read its notes too.
4. Split the material into chunks (about 300 messages or 60 KB each). With many chunks, give each to a subagent in parallel (at most 8), told to return only counted observations in the categories below, with one short anonymised example each. Do not read everything in your own context.
5. Merge the results and write the profile with these sections, each point with how often it occurred (e.g. "x12"):
   - What the user keeps asking for or correcting
   - Preferences when choosing between options (with an example)
   - What the user never wants
   - Quality bar: what the user found ugly, half-done or unacceptable
   - How the user wants to be notified (length, tone, language, timing)
6. Scrub: remove anything that looks like a secret, a key, or another person's data.
7. Show the user the profile in short form and ask whether anything should come out. Apply removals. Only then is the profile final; delete the temp file.

Re-running `/bloodhound:profile` replaces the profile; mention what changed in one line.
