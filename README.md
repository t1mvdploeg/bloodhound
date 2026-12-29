<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.png">
    <img src="assets/logo-light.png" alt="Bloodhound: an ASCII-art hound with its nose to the ground, following a trail of blood drops, above the word BLOODHOUND with BLOOD in red" width="560">
  </picture>
</p>

<p align="center">
  <b>Sniffs out work that only looks done.</b><br>
  One Claude Code session runs your other sessions and does not let go until everything is checked.
</p>

<p align="center">
  <a href="https://github.com/t1mvdploeg/bloodhound/actions/workflows/ci.yml"><img src="https://github.com/t1mvdploeg/bloodhound/actions/workflows/ci.yml/badge.svg" alt="ci"></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-D97757" alt="Claude Code plugin">
  <img src="https://img.shields.io/badge/version-0.15.0-FA5252" alt="version 0.15.0">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

Run three Claude Code sessions at once and you become the bottleneck. You answer every question, check every result, and find out an hour later that one of them quietly stopped.

Bloodhound gives that job to one session, the **alpha**. You hand it a goal. It plans the work, starts worker sessions (**packs**), answers their questions, reviews what they build and comes back with one summary. You only decide what is really yours: merges, deletions, money and product choices.

```
claude plugin marketplace add t1mvdploeg/bloodhound
claude plugin install bloodhound@bloodhound
```

Then, from a fresh session in your project:

```
/bloodhound:alpha build the export feature
```

<p align="center">
  <img src="assets/pane-run.png" alt="The alpha pane in a live hunt: one pack needs a decision, the other is approved, with context, cost and usage per hunt" width="316">
</p>

<p align="center"><i>The alpha pane during a real hunt: one pack needs a decision, one is approved.</i></p>

## How a hunt goes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/diagram-dark.png">
  <img alt="Diagram: you, the alpha with its heartbeat, three packs in their own worktrees with pups, the message loop and the stop gate." src="assets/diagram-light.png" width="100%">
</picture>

1. The alpha first asks its questions: what it is for, what must come out, what is off limits, how heavy it may be. No hunt starts without the answers. Then it plans and splits the goal into packs.
2. Each build pack works in its own git worktree and branch, so packs never touch each other's files. A pack may start subagents of its own (**pups**).
3. A pack with a question asks the alpha, not you. The alpha decides anything reversible; the rest reaches you as a push notification.
4. A finished pack signs off with a commit. The alpha reviews it and approves or rejects that exact commit. After three rejections it asks you instead.
5. When every pack is approved you get one summary, after one final review of everything if you said yes to it. Merging waits for your yes; it never pushes.

## Why you can trust "done"

A prompt that says "check your work" is a request. These are code: they run in the plugin's mod, the part that hooks into Claude Code itself.

- **A pack cannot just stop.** Until it has signed off, it is sent back to its brief.
- **Approval pins a commit.** A typed "approved" changes nothing, and a later commit needs a new sign-off.
- **Tests are run again, by code.** Give a pack a test command and the plugin runs it itself on the signed commit. Red means no approval, whatever a model says. (A suite over 10 minutes is left to the alpha, and marked so.)
- **Loose ends are refused.** No sign-off with uncommitted files, without a change, or while a subagent still runs.
- **You see a new look first.** If you want, a design pack makes one screen and builds the rest after your yes.
- **Screens are required** when a pack must show its work: no screenshots, no sign-off.
- **Silence is noticed.** A timer, not a model, flags a pack that has been quiet for 30 minutes. One stuck at a permission prompt is flagged after about 2 minutes. A pack that waits more than 15 minutes for the alpha is reported to you.
- **Limits are watched.** At 40% context a pack or the alpha hands over to a fresh session. From 85% of the five-hour usage window no new packs start; at 95% the hunt pauses until the reset.
- **Stop from the desk.** [Bloodhound Desk](https://github.com/t1mvdploeg/bloodhound-desk), a separate desktop app, shows your hunts and can stop one.
- **Cost includes the alpha.** The hunt cost is the packs plus the alpha, and it survives a handover.

## A report to send on

`/bloodhound:report` turns the results of a hunt, or a folder with results, into an A4 PDF for people who were not there. An advice report has a cover, contents, a one-page summary, chapters, charts and sources (numbered or APA 7). A release check is short and says what holds the release and what was not checked. `/bloodhound:fetch` offers it; after any other hunt you ask for it.

<p align="center">
  <img src="assets/report.png" alt="Three pages of an invented example report about replacing a library boiler: the cover, the one-page summary and a page with a cost table and a chart" width="100%">
</p>

<p align="center"><i>An invented example, made by the plugin's report tool.</i></p>

It needs Node, and Edge, Chrome or Chromium (set `BLOODHOUND_BROWSER` to use another one). Without a browser it writes an HTML file to print yourself. It never overwrites a file. English and Dutch are built in; another language needs its own labels.

## Commands

| Start with | What it does |
| --- | --- |
| `/bloodhound:alpha [goal \| resume <run-id>]` | Build something, or continue a hunt in a fresh alpha |
| `/bloodhound:fetch <question>` | Sourced research: up to `maxPack` packs (default 3), one per domain; no value without a source |
| `/bloodhound:nose [all \| pr <nr> \| <base>..<head>] [fix]` | Code review by read-only packs, one angle each; every finding gets a second look |
| `/bloodhound:trail <url \| path> [flows] [fix]` | Test a site or app as a user in Claude in Chrome, one flow per pack, with screenshots |
| `/bloodhound:dig <target> [auto]` | Reverse engineer an app or binary with REA: a sourced report per part, then a rebuild from that report on your yes |
| `/bloodhound:sniff [all] [fix]` | Release check in one hunt: code review, a user test of the site, and your tests and leak check; one Markdown list of the bugs to fix, headed ready or not ready |
| `/bloodhound:litter <goal>` | Up to `maxPack` design variants side by side, with screenshots |
| `/bloodhound:report [run-id \| folder] [numbers \| apa]` | The results as an A4 PDF; starts no hunt |
| `/bloodhound:kennel [maxPack 6 maxPups 8 \| models build sonnet \| reset]` | Show or set the caps and models for new hunts; starts no hunt |
| `/bloodhound:scent [weeks]` | A local profile of how you decide, so the alpha can answer for you; starts no hunt |

| During a hunt | What it does |
| --- | --- |
| `/bloodhound-status` | Show the state of the hunt and open the pane |
| `/bloodhound-join [name]` | Make an open session a pack |
| `/bloodhound-done [summary]` | Sign a pack off for review |
| `/bloodhound-stop` | End the hunt and list what to clean up |

With `fix`, confirmed findings of medium severity and up become build packs with the normal review. `trail` and `sniff` retest each fix.

## Good to know

- **Requirements.** Claude Code 2.1.322 or newer with mods, `git`, and a project folder you have trusted (run `claude` there once). `/bloodhound:trail` (and `/bloodhound:sniff` with a site) also needs Claude in Chrome connected; `/bloodhound:dig` needs REA (the `reverse-engineer-anything` skill).
- **Models.** By default `sonnet` builds, `opus` reviews and `haiku` searches. Change them with `/bloodhound:kennel`.
- **Fresh session.** Start one after installing or updating: an old session keeps the previous version loaded. Until you start a hunt, the plugin does nothing.
- **Worktrees.** `.claude/worktrees/` must be in your `.gitignore`. Packs only see committed work; the alpha asks first when something is uncommitted. The plugin changes no Claude Code settings.
- **Not included.** Unattended nights with keep-awake or deadlines, Codex or other non-Claude sessions, a daemon. One hunt at a time.
- **Cleanup.** `/bloodhound-stop` lists the worktrees, branches and sessions to remove; nothing is deleted for you. State lives in `~/.claude/bloodhound/`. Uninstall with `claude plugin uninstall bloodhound@bloodhound`.

Pre-release, MIT license, CI on Ubuntu, Windows and macOS. Expect rough edges. Not tested yet: the PDF tool on macOS and Linux (until CI has run this version), and a report on a real printer.

Tools, messages, limits and the run folder: [docs/reference.md](docs/reference.md)
