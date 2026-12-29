# Check brief

`<dir>` is the report folder the alpha gives you (the folder of your `report`); every path below sits in it.

One brief per angle pack. The FIRST line is the marker and must be exactly this, nothing before it:

```
bloodhound pack <angle> run <run-id>
```

Then the rest, in full (a pack takes no permissions from later messages):

## What to check
The scope: the diff command (for example `git diff <merge-base>..HEAD`) or the file list. Check only this scope, plus what it calls or is called by when needed to judge it. The HEAD of your folder must not move during the check: if it does, `done` is refused. Never check out anything there. If it moved, call `ask_alpha`; the alpha puts it back, and you check again what you read in the meantime.

Reading the code: for a `pr <nr>` or `<base>..<head>` scope the checkout may be another branch than the one under review. Read the reviewed code with `git show <head>:<path>` and the diff with `git diff <base>...<head>` (a PR: `gh pr diff <nr>`; the alpha gives you the head hash from `gh pr view <nr> --json headRefOid`, fetched with `git fetch origin <oid>`), never from the working tree.

## Angle
One angle: `<angle>` (bugs, security, performance, test coverage or dead code). Say here what counts as a finding for it:
- bugs: wrong behaviour you can show with an input or a sequence of steps;
- security: a way for someone to read, change or run what they should not, with the steps;
- performance: a cost that grows with real input, with the input that makes it hurt;
- test coverage: a changed behaviour or branch that no test would notice breaking, with the break that slips through;
- dead code: code that nothing reaches, with the search that shows it.

No findings of taste (naming, style) and no "might be". A finding without a scenario is not a finding.

## Files to write
- `<dir>/<angle>.md`: the report. Scope, what you read, per finding a short section.
- `<dir>/<angle>.findings.json`, exactly this shape:

```json
{
  "scope": "what was checked (diff, files, flow)",
  "items": [
    {
      "id": "B1",
      "title": "...",
      "where": "path:line or flow/step",
      "severity": "low|medium|high|critical",
      "evidence": "...",
      "scenario": "input or steps → failure",
      "confirmed": true,
      "confirmNote": "what the confirmer saw"
    }
  ]
}
```

`items` may be empty (a clean result is valid); `scope` may not. Write the file as you go. At most 10 findings: keep the most severe and list the rest in one line in the report.

## Confirm every finding
Start one pup per finding (on the model the alpha names in this brief, else `opus`), and give it only this prompt:

> Here is a claim about this code: <title> at <where>. Scenario: <scenario>. Read the code (for a pr or range scope with `git show <head>:<path>`, never the working tree) and say whether it holds, with what you saw. Read only: do not run the project's app or its code, do not edit, install or commit, and touch no real data. You do not get the finder's reasoning.

Do not add your evidence or reasoning. Set `confirmed` to true only when the pup says it holds; put what it saw in `confirmNote`. A finding the pup refutes: set `confirmed` to false and keep its note (the alpha lists it as rejected). Do not argue with the pup; if you think it is wrong, say so in the report.

## Waiting
If a pup start is refused for maxPups, wait until one finishes, then start the next; you still owe every pup the brief asks for.

Never `sleep` to wait: pups report back and you are woken when they end. Questions go to `ask_alpha`, never to the user. Do not stop to ask whether to go on.

## Limits
Read-only on the project. Write only the two files above and the handover file if you reach your context limit. No scratch files: keep notes in the report, everything goes in the report folder. No edits to code, no commits, no push, no installs, no spending money; do not run the project's app or touch real data. If it is not listed here, ask via `ask_alpha`.

## How to sign off
Call `done({ summary, evidence })`: summary of the findings in a few lines, evidence is the paths of both files, how many findings and how many confirmed. `done` is refused while the findings file has gaps, while fewer pups were started than there are findings, or when the HEAD of your folder moved during the check; the reply says which. Fix it and call again; on a moved HEAD ask the alpha. At the context limit, write the handover file and call `handover({ path })`.
