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
  <img src="https://img.shields.io/badge/version-0.18.3-FA5252" alt="version 0.18.3">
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

## Which command do I need?

**Start with `alpha`.** It is for everything that has to be made: code, a site, or a document that needs research first. It splits the job over several sessions, has it done and checks it. If you only ever use `alpha`, you use Bloodhound well.

The other commands each do one thing, in a fixed way. Find your line:

| You want | Type |
| --- | --- |
| Something built or changed | `alpha build the export feature` |
| Your documents read and turned into something | `alpha read docs/ and write an advice report` |
| To choose from a few designs first | `litter a new pricing page` |
| A bug gone that keeps coming back | `bite the total is wrong in February` |
| To know if it can go live | `sniff` |
| One question answered | `fetch which invoice tools have an API?` |
| Everything about a subject | `unleash heat pumps in old houses` |
| To know a company before a meeting | `stalk Acme Ltd` |
| Ideas for your project | `prowl` |
| To know how somebody else’s app works | `dig path/to/app.exe` |
| To send the result to someone | `report` |
| To present the result | `show` |

Every command starts with `/bloodhound:`, so `/bloodhound:alpha build the export feature`.

### Questions you may have

**Can `alpha` do research too?** Yes, as part of a job: it looks things up, checks the sources and then makes what you asked for. Take `fetch` when the answer is all you need.

**`alpha` checks its own work. Why is there a `sniff`?** `alpha` checks what it made in this hunt. `sniff` checks what is there, whoever made it, and uses the app like a visitor.

**`fetch` or `unleash`?** `fetch` answers one question in one round. `unleash` follows every lead it finds, for hours or days, and costs many times more. Not sure: `fetch`.

**Can `alpha` work on while I am away?** Yes. Say so when it asks its questions. It works until everything is approved, waits when your usage limit is reached and goes on after the reset. Questions for you go on a list. It never merges, pushes, deletes or spends money without your yes. Your computer has to stay on.

**Can I unleash `alpha`?** Not in one command: `unleash` finds out, `alpha` makes. Run them one after the other: `unleash` the subject, read the result, then `alpha build this, based on docs/unleash/<subject>/`. `alpha` stops when your goal is met; it does not keep improving by itself.

**In what order?** For something new: `prowl` for the idea, `litter` for the look, `alpha` to make it, `sniff` before it goes live, `show` to present it. Skip what you do not need.

## All commands

### Make something

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/alpha-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/alpha-dark.png">
  <img src="assets/commands/alpha-light.png" alt="The hound lifts its head and howls; two smaller hounds come trotting in" align="right" width="400">
</picture>
<code>/bloodhound:alpha &lt;goal&gt;</code><br><b>“Make this for me.”</b><br>Splits the work over several sessions, checks every part and comes back with one summary. <code>alpha again</code> corrects a finished hunt, <code>alpha resume</code> picks one up.
</p>
<br clear="right">

### Fix or choose something

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/bite-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/bite-dark.png">
  <img src="assets/commands/bite-light.png" alt="The hound grabs a fleeing bug and shakes it until it falls apart" align="right" width="400">
</picture>
<code>/bloodhound:bite &lt;bug&gt;</code><br><b>“This bug keeps coming back.”</b><br>One bug you know. Proves the cause with a failing test first, then repairs it.
</p>
<br clear="right">

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/litter-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/litter-dark.png">
  <img src="assets/commands/litter-light.png" alt="Three different pups hop in front of the hound; one is chosen" align="right" width="400">
</picture>
<code>/bloodhound:litter &lt;goal&gt;</code><br><b>“Let me choose from a few designs.”</b><br>Makes several versions side by side. You pick one.
</p>
<br clear="right">

### Check something

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/sniff-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/sniff-dark.png">
  <img src="assets/commands/sniff-light.png" alt="The hound sniffs a parcel, a tick appears and the parcel leaves" align="right" width="400">
</picture>
<code>/bloodhound:sniff</code><br><b>“Can this ship?”</b><br>Reads the code, uses the app like a visitor and runs your tests. One list of bugs, with <i>ready</i> or <i>not ready</i> on top.<br><br>Only one part of that:<br><code>sniff code [all | pr &lt;nr&gt;]</code> reads the code<br><code>sniff app &lt;url&gt;</code> clicks through the app, with screenshots<br><br>Add <code>fix</code> and it repairs what it finds, from medium severity up, and checks again.
</p>
<br clear="right">

### Find something out

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/fetch-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/fetch-dark.png">
  <img src="assets/commands/fetch-light.png" alt="The hound runs off and brings back a sheet with a source mark" align="right" width="400">
</picture>
<code>/bloodhound:fetch &lt;question&gt;</code><br><b>“What is the answer to this?”</b><br>One question, one round of research. Every value has its source.
</p>
<br clear="right">

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/stalk-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/stalk-dark.png">
  <img src="assets/commands/stalk-light.png" alt="The hound creeps after a hare and freezes each time it looks round" align="right" width="400">
</picture>
<code>/bloodhound:stalk &lt;company&gt;</code><br><b>“Who is this company?”</b><br>One page before you meet them. Run it again later and you get only what changed. Public business information, never a person.
</p>
<br clear="right">

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/prowl-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/prowl-dark.png">
  <img src="assets/commands/prowl-light.png" alt="The hound sneaks through grass made of brackets and pricks up an ear at a glint" align="right" width="400">
</picture>
<code>/bloodhound:prowl [folder]</code><br><b>“What is my project still missing?”</b><br>At most five ideas for your own project, each with evidence.
</p>
<br clear="right">

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/dig-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/dig-dark.png">
  <img src="assets/commands/dig-light.png" alt="The hound digs in a ground of zeros and ones until a bone lies bare" align="right" width="400">
</picture>
<code>/bloodhound:dig &lt;target&gt;</code><br><b>“How does this app work inside?”</b><br>Takes somebody else’s app, binary or site apart, and can rebuild it. Needs REA.
</p>
<br clear="right">

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/unleash-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/unleash-dark.png">
  <img src="assets/commands/unleash-light.png" alt="The hound pulls at its chain until a red link snaps, and it is off" align="right" width="400">
</picture>
<code>/bloodhound:unleash &lt;subject&gt;</code><br><b>“Tell me everything about this.”</b><br>A whole file on one subject. Goes round after round, using the other commands, until nothing new turns up. Takes hours or days, asks every 8 hours whether to go on, and is by far the most expensive command.
</p>
<br clear="right">

### Pass it on

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/report-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/report-dark.png">
  <img src="assets/commands/report-light.png" alt="A sheet fills with text and a chart; the hound signs it with a red paw print" align="right" width="400">
</picture>
<code>/bloodhound:report [run-id | folder]</code><br><b>“I have to send this to someone.”</b><br>An A4 PDF they can read without you.
</p>
<br clear="right">

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/show-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/show-dark.png">
  <img src="assets/commands/show-light.png" alt="Curtains open on the hound on a podium next to a slide with a growing chart" align="right" width="400">
</picture>
<code>/bloodhound:show [run-id | folder]</code><br><b>“I have to present this.”</b><br>Slides to talk over, in the look of your project.
</p>
<br clear="right">

### Set it up

<p>
<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/kennel-still.png">
  <source media="(prefers-color-scheme: dark)" srcset="assets/commands/kennel-dark.png">
  <img src="assets/commands/kennel-light.png" alt="Pups look out of a dog house while the tally above it changes" align="right" width="400">
</picture>
<code>/bloodhound:kennel</code><br><b>“Let it work the way I want.”</b><br>How many sessions run at once, and on which models.<br><br><code>kennel profile</code> learns from your earlier sessions how you decide, so the alpha answers as you would. The profile stays on your computer.
</p>
<br clear="right">

`report`, `show` and `kennel` start no hunt. All options: [docs/reference.md](docs/reference.md#skills).

### During a hunt

| Command | What it does |
| --- | --- |
| `/bloodhound-status` | Show the state of the hunt and open the pane |
| `/bloodhound-join [name]` | Make an open session a pack |
| `/bloodhound-done [summary]` | Sign a pack off for review |
| `/bloodhound-stop` | End the hunt and list what to clean up |

## How a hunt goes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/diagram-dark.png">
  <img alt="Diagram: you, the alpha with its heartbeat, three packs in their own worktrees with pups, the message loop and the stop gate." src="assets/diagram-light.png" width="100%">
</picture>

1. The alpha first asks its questions: what it is for, what must come out, what is off limits, how heavy it may be. No hunt starts without the answers. Then it plans and splits the goal into packs.
2. Each build pack works in its own git worktree and branch, so packs never touch each other's files. A pack may start subagents of its own (**pups**).
3. A pack with a question asks the alpha, not you. The alpha decides anything reversible; the rest reaches you as a push notification.
4. A finished pack signs off with a commit. The alpha reviews it and approves or rejects that exact commit. After three rejections it asks you instead.
5. When every pack is approved you get one summary, after one final review of everything if you said yes to it. Merging waits for your yes; it never pushes. After the merge it checks that every approved commit really landed and runs the tests there.

## Why you can trust "done"

A prompt that says "check your work" is a request. These are code: they run in the plugin's mod, the part that hooks into Claude Code itself.

- **A pack cannot just stop.** Until it has signed off, it is sent back to its brief.
- **Approval pins a commit.** A typed "approved" changes nothing, and a later commit needs a new sign-off.
- **Tests are run again, by code.** Give a pack a test command and the plugin runs it itself on the signed commit. Red means no approval, whatever a model says. (A suite over 10 minutes is left to the alpha, and marked so.)
- **Loose ends are refused.** No sign-off with uncommitted files, without a change, or while a subagent still runs.
- **You see a new look first.** If you want, a design pack makes one screen and builds the rest after your yes.
- **Screens are required** when a pack must show its work: no screenshots, no sign-off.
- **Clashes are told early.** A finished pack is tried against the other finished ones, so you hear of a merge conflict before the day of the merge.
- **Silence is noticed.** A timer, not a model, flags a pack that has been quiet for 30 minutes. One stuck at a permission prompt is flagged after about 2 minutes. A pack that waits more than 15 minutes for the alpha is reported to you.
- **Limits are watched.** At 40% context a pack or the alpha hands over to a fresh session. From 85% of the five-hour usage window no new packs start; at 95% the hunt pauses until the reset.
- **Stop from the desk.** [Bloodhound Desk](https://github.com/t1mvdploeg/bloodhound-desk), a separate desktop app, shows your hunts and can stop one.
- **Cost includes the alpha.** The hunt cost is the packs plus the alpha, and it survives a handover.

## Results to pass on

`report` makes an advice report with charts and sources (numbered or APA 7), a one-page brief, or a release check. `show` makes one HTML file to click through and a PDF.

<p align="center">
  <img src="assets/report.png" alt="Three pages of an invented example report about replacing a library boiler: the cover, the one-page summary and a page with a cost table and a chart" width="100%">
</p>
<p align="center">
  <img src="assets/show.png" alt="Four slides of an invented example about renewing library books online, in the green of the library: the title, before and after, the numbers and the next steps" width="100%">
</p>

<p align="center"><i>Invented examples, made by the plugin's own tools.</i></p>

Both need Node, and Edge, Chrome or Chromium (set `BLOODHOUND_BROWSER` to use another one) for the PDF. They never overwrite a file. A report in another language than English or Dutch needs its own labels.

## Good to know

- **Requirements.** Claude Code 2.1.322 or newer with mods, `git`, and a project folder you have trusted (run `claude` there once). `/bloodhound:sniff` on a site or app also needs Claude in Chrome connected; `/bloodhound:dig` needs REA (the `reverse-engineer-anything` skill).
- **Models.** By default `sonnet` builds, `opus` reviews and `haiku` searches. Change them with `/bloodhound:kennel`.
- **Fresh session.** Start one after installing or updating: an old session keeps the previous version loaded. Until you start a hunt, the plugin does nothing.
- **Worktrees.** `.claude/worktrees/` must be in your `.gitignore`. Packs only see committed work; the alpha asks first when something is uncommitted. The plugin changes no Claude Code settings.
- **Not included.** Unattended nights with keep-awake or deadlines, Codex or other non-Claude sessions, a daemon. One hunt at a time.
- **Cleanup.** `/bloodhound-stop` lists the worktrees, branches and sessions to remove; nothing is deleted for you. State lives in `~/.claude/bloodhound/`. Uninstall with `claude plugin uninstall bloodhound@bloodhound`.

Pre-release, MIT license, CI on Ubuntu, Windows and macOS. Expect rough edges. Not tested yet: the PDF tool on macOS and Linux (until CI has run this version), and a report on a real printer.

Tools, messages, limits and the run folder: [docs/reference.md](docs/reference.md)
