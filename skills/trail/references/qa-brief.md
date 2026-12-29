# QA brief

`<dir>` is the report folder the alpha gives you (the folder of your `report`); every path below sits in it.

One brief per qa pack: a flow pack (`<pack>` = `<flow>`) or a retest pack (`<pack>` = `<flow>-retest-<n>`). `<pack>` names the marker and every path; `<flow>` only names the steps. The FIRST line is the marker and must be exactly this, nothing before it:

```
bloodhound pack <pack> run <run-id>
```

Then the rest, in full (a pack takes no permissions from later messages):

## What to test
- URL: `<url>`. For a retest, this is the temporary URL, and it runs the fix commit `<hash>`.
- Screen width: `<desktop | 390>`. Desktop means the window as it is: do not resize it. For a mobile width, first read the window size with `javascript_tool` (`[outerWidth, outerHeight]`), then use `resize_window`. Keep that width until every confirm pup is done, and put the old size back before you close your tab.
- Test account: `<account or none>`. Before the first step, check whether the site already shows someone as logged in (the user's Chrome shares its cookies). If it shows any account other than the test account, call `ask_alpha` before you go on. Never log out or log in without the alpha's yes, never use another account, and never pay or send anything real.
- The flow `<flow>`, step by step, with what the user should see after each step and at the end:
  1. ...

Walk the whole flow. If a fault blocks a step, note it and try the obvious way around (reload, go back) once; then stop the flow there.

## Chrome
- Load the Claude in Chrome tools with ToolSearch in one call (`tabs_context_mcp`, `tabs_create_mcp`, `navigate`, `computer`, `find`, `form_input`, `read_page`, `javascript_tool`, `resize_window`, `tabs_close_mcp`). Call `tabs_context_mcp` with `createIfEmpty: true` first. If that made an empty tab, work in it; otherwise open a tab of your own with `tabs_create_mcp`.
- Work only in your own tab(s). When done, close every tab you opened, including the one `createIfEmpty` made. Never touch the user's other tabs.
- Trigger no dialogs (`alert`, `confirm`, a file picker): they freeze the browser. Skip a button that would open one and note it in the report. A form you filled in can ask "Leave site?" when its tab closes: before closing, submit or clear it, or navigate the tab to `about:blank`.
- Do not sleep to wait for a page; read it again or take a new screenshot.

## Screenshots
- Take one with the `computer` tool, action `screenshot`, `save_to_disk: true`. It is saved as a JPEG under the temp folder, and the result gives the path.
- Copy it with a shell command to `<dir>/<pack>/<nn>-<step>.jpg` (`<nn>` = 01, 02, ...). The Write tool cannot write images. `done` only accepts images inside `<dir>/`, never the temp path.
- Take at least one per step that matters, and always one of the end state or of the fault.

## What is a finding
A finding is something a user would notice: an error, a wrong value, a step that does not work, something missing that the flow promises, or a layout that hides what is needed. Each finding has the steps, what you expected, what you saw, and the screenshot. No findings of taste, and no "might be".

## Files to write
- `<dir>/<pack>.md`: the report. The URL, width, each step with what you saw and its screenshot path, then the findings.
- `<dir>/<pack>.findings.json`, exactly this shape:

```json
{
  "scope": "flow <flow> on <url> at <width>",
  "items": [
    {
      "id": "Q1",
      "title": "...",
      "where": "<flow>/step <n>",
      "severity": "low|medium|high|critical",
      "evidence": "<dir>/<pack>/03-total.jpg",
      "scenario": "steps → what went wrong, and what was expected",
      "confirmed": true,
      "confirmNote": "what the confirmer saw"
    }
  ]
}
```

`evidence` is the path of one screenshot that exists. `items` may be empty (a clean flow); `scope` may not. Write the file as you go. At most 10 findings: keep the most severe. Never write another pack's files: an approved report stays as it is.

## Confirm every finding
Confirm only after you have walked the whole flow. Do not use Chrome yourself while a pup runs. Start one pup per finding (on the model the alpha names in this brief, else `opus`), **one after another**: one browser, one clicker. Give it only this prompt:

> Load the Claude in Chrome tools with ToolSearch and call tabs_context_mcp with createIfEmpty true. Work in a tab of your own at <url>, at <width> (do not resize), touch no other tab and trigger no dialogs. Do these steps: <steps>. Expected: <expected>. Say whether the fault holds and what you saw. Take a screenshot with save_to_disk true, copy it with a shell command to <dir>/<pack>/<id>-confirm.jpg, and close every tab you opened. Change no code and no real data beyond these steps. You do not get the finder's reasoning.

Set `confirmed` to true only when the pup says it holds; put what it saw in `confirmNote`. A finding the pup does not see: set `confirmed` to false and keep its note.

## Waiting
If a pup start is refused for maxPups, wait until one finishes, then start the next; you still owe every pup the brief asks for.

Never `sleep` to wait: pups report back and you are woken when they end. Questions go to `ask_alpha`, never to the user. Do not stop to ask whether to go on.

## Limits
Read-only on the code: no edits, no commits, no push, no installs, no spending money. Write only in `<dir>/` (your report, your findings file, your screenshots) and the handover file at your context limit. Do not start or stop servers: the alpha runs the app. If it is not listed here, ask via `ask_alpha`.

## How to sign off
Call the `done` tool yourself (the user's `/bloodhound-done` passes no screenshots) with `done({ summary, evidence, screens })`:
- summary: the flow's result in a few lines; for a retest, the fix commit;
- evidence: the paths of both files, how many findings and how many confirmed;
- screens: the screenshot paths in `<dir>/<pack>/`. Always pass them, also when the flow is clean.

`done` is refused while the findings file has gaps, while a screenshot is missing or outside the report folder, while fewer pups were started than there are findings, or when the HEAD of your folder moved; the reply says which. Fix it and call again. At the context limit, close your tabs, put the window size back, write the handover file (which step you are on) and call `handover({ path })`.
