# A correction round

Read this when the user types `/bloodhound:alpha again <run-id> <points>`, or comes back with points on a finished hunt.

1. One small point (a word, a colour, one bug): say that an ordinary session is faster and cheaper, and stop there unless the user still wants a hunt.
2. Read `report.md`, `log.md` (`user decision`) and the verdicts of the old hunt, and look where its work is now: `git merge-base --is-ancestor <pinned> <branch>` per approved pack. Work that was never merged is where the correction starts from.
3. Ask only what the points leave open, and what must come out. The other answers of the old hunt still hold: do not ask them again.
4. `start_run({ follows: '<run-id>', goal, mandate, criteria, decisions, answers: { purpose, result } })`. `result` holds the points themselves, numbered. An answer you do give replaces the old one; one you leave out comes from the old hunt, marked `From <run-id>`. A hunt from before 0.13 has no answers: then run the whole questionnaire.
5. One pack takes all points together, unless two of them have nothing to do with each other. Its brief lists them numbered, with the lines of the old `user decision`s that touch them. Start it `from` the commit that holds the old work.
6. Something visible: `evidence: 'screens'`, with a screenshot of each point before and after, same page and same width. No taste stop, unless the user asks for a new look.
7. At the end, answer per number: done, or not and why.
