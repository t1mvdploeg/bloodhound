# Cleanup at the end

Read this when the hunt ends: after the user's summary, or after the user stopped it.

Then call `stop_run`. It stops every pack session itself, and its result lists what is left to clean up (worktrees, the branch each worktree really has, sessions it could not stop). Once the user has agreed to the merge, remove the worktrees and branches that were merged, integration worktrees included (`stop_run` does not list those). Ask the user first for anything that was not merged. Then tell the user what stayed and why.

Remove the report worktree last. `git worktree remove` deletes git-ignored files without a word, so that it succeeds proves nothing. First look on disk in the report folder of every registered research and check pack, approved or not, also in folders that git ignores, and move what is there to the project (overwrite nothing; say which reports were not approved). Then run `git -C <report worktree> status --porcelain -uall --ignored=matching` (it names an ignored folder once, not every file in it): anything other than installed or built files (such as `node_modules`), or the copies the mod made of the project's `.claude/settings.local.json` and of the files in `.worktreeinclude` (compare them), stays, and you ask the user. Then a plain `git worktree remove`. If git refuses, look at what is left and ask the user. Never use `--force`.

Only for a hunt started before 0.8.0, when `decisions` in `run.json` hold an old `bgIsolation` value: restore it by editing only that key back to that value; take the key out if it was not set, even if that leaves `{}`. Never delete the file: it may hold other settings. If the edit is denied, do not try another way: tell the user which key to change.
