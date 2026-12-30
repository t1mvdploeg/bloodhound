# Checks brief

`<dir>` is the report folder the alpha gives you (the folder of your `report`); every path below sits in it.

One brief for the checks pack (or a checks retest, `<pack>` = `checks-retest-<n>`). The FIRST line is the marker and must be exactly this, nothing before it:

```
bloodhound pack <pack> run <run-id>
```

Then the rest, in full (a pack takes no permissions from later messages):

## Commands
The exact commands to run, one per line, and the folder to run them in (the report worktree, or for a retest the fix worktree: Bash `(cd "<worktree>" && <command>)`, PowerShell `Push-Location "<worktree>"; try { <command> } finally { Pop-Location }`): the test command and, if the project has one, the leak check. The alpha fills these in.

## What you do
Run each command once and keep its full output in a temp file. Never fix anything: you report.
- A command that passes: `green` in the report, with the last lines of its output.
- A command that fails: a finding. `where` is the command, `evidence` the failing lines (test names, error text), `scenario` what fails and why it matters for shipping, severity high for a failing test suite or a leak.
- A command that cannot run (missing tool, missing script, needs a secret or an untracked env file): `not checked` in the report, with the reason. It is neither a finding nor green.

## Files to write
- `<dir>/<pack>.md`: the report. Per command: green, failed or not checked, with the output lines.
- `<dir>/<pack>.findings.json`: the findings shape of the check brief (`references/check-brief.md`), at most 10 items. The alpha writes that shape out here in full; the pack does not read that brief itself.

## Pups
Per finding one pup (on the build model; the alpha puts its name in this brief) that gets only the command and the claim, reruns the command, and says whether it still fails and what it saw. Record that as the confirmation. If a pup start is refused for maxPups, wait until one finishes, then start the next.

Never `sleep` to wait: pups report back and you are woken when they end. Questions go to `ask_alpha`, never to the user.

## Limits
Read-only on the code: no edits, no commits, no push, no installs, no spending money. Write only in `<dir>/`, the handover file at your context limit, and command output in a temp folder. If it is not listed here, ask via `ask_alpha`.

## How to sign off
Call `done({ summary, evidence })`: per command green, failed or not checked, and the paths of both files. If `done` is refused, the reply lists the gaps: fix them and call it again. At the context limit, write the handover file and call `handover({ path })`.
