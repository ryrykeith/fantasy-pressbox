---
id: "edcb59a3-6db3-4d87-9346-e492a59cbc73"
type: "task"
title: "Save the rooting page from the command and shorten the terminal report"
slug: "save-the-rooting-page-from-the-command"
description: "Add --html to the rooting command (a flag; --format is already taken by the editions and means something else). It saves renderRootingHtml's page and prints its full path. The file is --out's when given, else rooting-week-<n>.html in the current folder; without --html, --out still saves the plain text. Nothing is opened automatically. Say once, beside the path, that the page shows your username and your league and team names, so think before sharing it. With --html the terminal prints a short confirmation and the repeat command (which keeps --html, and --out when given), not the whole report.\n\nThe terminal report uses rootingView too: the league key with letters, weights and matchups at the top; On both sides; then Root for and Root against by group, one line per player in aligned columns: name, position and NFL team, then 'yours A, B' and 'theirs C'. No raw score and no repeated league names. Neutral, leagues left out, the build time and the repeat command stay. No colour codes and no line over 100 columns unless a name forces it. The build time is shown in the reader's own time zone, on the page and in the terminal, such as 'Dec 23, 2026, 5:12 PM CST'.\n\nUpdate src/options.mjs, the help fixture, README.md, docs/architecture.md and the tests. README: show --html near the top of the rooting section, with a short sample of the terminal output from invented names, and correct the line above the commands table that says only init, import-league and check work without a league folder: rooting does too. No version bump and no release section. Also bring renderRootingHtml in src/rootingView.mjs back to the approved mockup in two places: chips use the same green as 'Root for' when the player starts for you (filled) and the same red as 'Root against' when they start for your opponent (outlined, letter in red), instead of blue, with the letter readable on the fill in light, dark and print; and 'On both sides' runs in two columns from 680px up, one below. Filled against outlined and the screen-reader text stay."
acceptanceCriteria:
  - "rooting --html saves one page and prints its path; the page's players and verdicts equal the terminal report's for the same input"
  - "Without --html the command writes no file unless --out is given"
  - "Every player line in the terminal report is one line, with leagues shown only as letters"
  - "The repeat command printed after --html saves the same page again"
  - "The README's sample output is what the command prints for that invented input, checked by a test"
priority: "high"
source: "operator feedback on the week 16 report 2026-12-23"
blockedBy:
  - "0f1cff69-0abe-434e-ac0a-9ac4bca25b1a"
---
