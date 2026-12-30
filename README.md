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
  <img src="https://img.shields.io/badge/version-0.17.0-FA5252" alt="version 0.17.0">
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

## Commands

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/alpha-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/alpha-dark.png">
        <img src="assets/commands/alpha-light.png" alt="The hound lifts its head and howls; two smaller hounds come trotting in" width="100%">
      </picture>
      <br><code>/bloodhound:alpha [goal | resume &lt;run-id&gt; | again &lt;run-id&gt; &lt;points&gt;]</code>
      <br><b>Build something.</b> Runs your other sessions and checks their work, or corrects a finished hunt.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/bite-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/bite-dark.png">
        <img src="assets/commands/bite-light.png" alt="The hound grabs a fleeing bug and shakes it until it falls apart" width="100%">
      </picture>
      <br><code>/bloodhound:bite &lt;bug&gt;</code>
      <br><b>Solve one stubborn bug.</b> First a failing test, then the proven cause, then the fix.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/fetch-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/fetch-dark.png">
        <img src="assets/commands/fetch-light.png" alt="The hound runs off and brings back a sheet with a source mark" width="100%">
      </picture>
      <br><code>/bloodhound:fetch &lt;question&gt;</code>
      <br><b>Get an answer with sources.</b> No value without the place it comes from.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/prowl-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/prowl-dark.png">
        <img src="assets/commands/prowl-light.png" alt="The hound sneaks through grass made of brackets and pricks up an ear at a glint" width="100%">
      </picture>
      <br><code>/bloodhound:prowl [folder | subject]</code>
      <br><b>Hear what else your project could do.</b> At most five chances, each with evidence.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/nose-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/nose-dark.png">
        <img src="assets/commands/nose-light.png" alt="The hound sniffs along lines of code; a wrong sign turns red" width="100%">
      </picture>
      <br><code>/bloodhound:nose [all | pr &lt;nr&gt; | &lt;base&gt;..&lt;head&gt;] [fix]</code>
      <br><b>Find the faults in your code.</b> Each one confirmed by a second look.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/trail-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/trail-dark.png">
        <img src="assets/commands/trail-light.png" alt="The hound follows red drops from browser window to browser window and ticks each one" width="100%">
      </picture>
      <br><code>/bloodhound:trail &lt;url | path&gt; [flows] [fix]</code>
      <br><b>Have your site or app tried out as a user.</b> With screenshots.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/sniff-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/sniff-dark.png">
        <img src="assets/commands/sniff-light.png" alt="The hound sniffs a parcel, a tick appears and the parcel leaves" width="100%">
      </picture>
      <br><code>/bloodhound:sniff [all] [fix]</code>
      <br><b>Know if it can ship.</b> Code, user test and checks in one list of bugs.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/stalk-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/stalk-dark.png">
        <img src="assets/commands/stalk-light.png" alt="The hound creeps after a hare and freezes each time it looks round" width="100%">
      </picture>
      <br><code>/bloodhound:stalk &lt;company&gt;</code>
      <br><b>Know a company before you meet it.</b> One page now, only the changes next time. Public business information, never a person.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/dig-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/dig-dark.png">
        <img src="assets/commands/dig-light.png" alt="The hound digs in a ground of zeros and ones until a bone lies bare" width="100%">
      </picture>
      <br><code>/bloodhound:dig &lt;target&gt; [auto]</code>
      <br><b>See how an app or binary works,</b> and maybe rebuild it. Needs REA.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/litter-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/litter-dark.png">
        <img src="assets/commands/litter-light.png" alt="Three different pups hop in front of the hound; one is chosen" width="100%">
      </picture>
      <br><code>/bloodhound:litter &lt;goal&gt;</code>
      <br><b>Pick from design variants</b> made side by side.
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/unleash-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/unleash-dark.png">
        <img src="assets/commands/unleash-light.png" alt="The hound pulls at its chain until a red link snaps, and it is off" width="50%">
      </picture>
      <br><code>/bloodhound:unleash &lt;subject&gt;</code>
      <br><b>Find everything about a subject.</b> Round after round, with all of the above, until nothing new turns up. Runs for hours or days and asks every 8 hours whether to go on. The most expensive command by far.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/report-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/report-dark.png">
        <img src="assets/commands/report-light.png" alt="A sheet fills with text and a chart; the hound signs it with a red paw print" width="100%">
      </picture>
      <br><code>/bloodhound:report [run-id | folder] [numbers | apa]</code>
      <br><b>Send a document.</b> The results as an A4 PDF.
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/show-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/show-dark.png">
        <img src="assets/commands/show-light.png" alt="Curtains open on the hound on a podium next to a slide with a growing chart" width="100%">
      </picture>
      <br><code>/bloodhound:show [run-id | folder]</code>
      <br><b>Show slides while you talk.</b> HTML and PDF, in the look of your project.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/kennel-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/kennel-dark.png">
        <img src="assets/commands/kennel-light.png" alt="Pups look out of a dog house while the tally above it changes" width="100%">
      </picture>
      <br><code>/bloodhound:kennel [maxPack 6 maxPups 8 | models build sonnet | reset]</code>
      <br><b>Set how many sessions run and on which models.</b>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcset="assets/commands/scent-still.png">
        <source media="(prefers-color-scheme: dark)" srcset="assets/commands/scent-dark.png">
        <img src="assets/commands/scent-light.png" alt="The hound sniffs at an old boot and a trail starts from it" width="100%">
      </picture>
      <br><code>/bloodhound:scent [weeks]</code>
      <br><b>Let the alpha answer as you would.</b> A local profile of how you decide.
    </td>
  </tr>
</table>

`report`, `show`, `kennel` and `scent` start no hunt.

| During a hunt | What it does |
| --- | --- |
| `/bloodhound-status` | Show the state of the hunt and open the pane |
| `/bloodhound-join [name]` | Make an open session a pack |
| `/bloodhound-done [summary]` | Sign a pack off for review |
| `/bloodhound-stop` | End the hunt and list what to clean up |

With `fix`, confirmed findings of medium severity and up become build packs with the normal review. `trail` and `sniff` retest each fix.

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

`/bloodhound:report` turns results into an A4 PDF for people who were not there: an advice report with charts and sources (numbered or APA 7), a one-page brief, or a release check. `/bloodhound:show` makes slides to talk over: one HTML file to click through and a PDF, in the colours, letters and logo of the project they are about.

<p align="center">
  <img src="assets/report.png" alt="Three pages of an invented example report about replacing a library boiler: the cover, the one-page summary and a page with a cost table and a chart" width="100%">
</p>
<p align="center">
  <img src="assets/show.png" alt="Four slides of an invented example about renewing library books online, in the green of the library: the title, before and after, the numbers and the next steps" width="100%">
</p>

<p align="center"><i>Invented examples, made by the plugin's own tools.</i></p>

Both need Node, and Edge, Chrome or Chromium (set `BLOODHOUND_BROWSER` to use another one) for the PDF. They never overwrite a file. A report in another language than English or Dutch needs its own labels.

## Good to know

- **Requirements.** Claude Code 2.1.322 or newer with mods, `git`, and a project folder you have trusted (run `claude` there once). `/bloodhound:trail` (and `/bloodhound:sniff` with a site) also needs Claude in Chrome connected; `/bloodhound:dig` needs REA (the `reverse-engineer-anything` skill).
- **Models.** By default `sonnet` builds, `opus` reviews and `haiku` searches. Change them with `/bloodhound:kennel`.
- **Fresh session.** Start one after installing or updating: an old session keeps the previous version loaded. Until you start a hunt, the plugin does nothing.
- **Worktrees.** `.claude/worktrees/` must be in your `.gitignore`. Packs only see committed work; the alpha asks first when something is uncommitted. The plugin changes no Claude Code settings.
- **Not included.** Unattended nights with keep-awake or deadlines, Codex or other non-Claude sessions, a daemon. One hunt at a time.
- **Cleanup.** `/bloodhound-stop` lists the worktrees, branches and sessions to remove; nothing is deleted for you. State lives in `~/.claude/bloodhound/`. Uninstall with `claude plugin uninstall bloodhound@bloodhound`.

Pre-release, MIT license, CI on Ubuntu, Windows and macOS. Expect rough edges. Not tested yet: the PDF tool on macOS and Linux (until CI has run this version), and a report on a real printer.

Tools, messages, limits and the run folder: [docs/reference.md](docs/reference.md)
