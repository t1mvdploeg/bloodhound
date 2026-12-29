# Start a pack by hand

Read this only when `start_pack` fails. "Stay in the project root" is a section of the alpha skill.

- Only when `start_pack` fails, start the pack by hand, from the project repo, one command per call (no `&&` or `;`: they trigger permission prompts on the phone): `git worktree add .claude/worktrees/bh-<name> -b bloodhound/<run-id>/<name>`. Copy the project's `.claude/settings.local.json` into the worktree; a fresh worktree has no `.claude/` folder, so make it first. If the copy is denied, do not try another way: go on without it and tell the user. Write the brief to `briefs/<name>.md` (never as typed text on the command line: it contains backticks and `$`). Then start the session in `<cwd>`; this is the one command that may chain (see Stay in the project root):
  - Bash: `(cd "<cwd>" && claude --bg --name bh-<name> --model <model> --permission-mode auto "$(cat "<file>")")`.
  - PowerShell: `Push-Location "<cwd>"; try { claude --bg --name bh-<name> --model <model> --permission-mode auto (Get-Content -Raw "<file>") } finally { Pop-Location }`.
- The project folder must be trusted; if `claude --bg` says it is not, ask the user to run `claude` there once.
