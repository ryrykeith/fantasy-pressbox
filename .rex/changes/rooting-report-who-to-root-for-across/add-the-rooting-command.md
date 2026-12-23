---
id: "d34e2fa8-9eb7-4d59-a6b2-02ca60b9c869"
type: "task"
title: "Add the rooting command"
slug: "add-the-rooting-command"
description: "fantasy-pressbox rooting --username <name> prints the rooting report from src/rooting.mjs. It needs no league folder: no .env, no requireLeague, and nothing written to a folder unless asked. In a terminal it lists the person's leagues numbered and asks for their order of importance (Enter keeps the order shown), then prints the report. Without asking: --leagues <id>,<id> in order of importance, or <id>:<weight> for the person's own numbers (0 ignores one); without a terminal and without --leagues it uses the order Sleeper returned and says so. --week <n> picks a week, default Sleeper's current one. With league IDs and no --username, it asks which team is theirs in each; without a terminal it says a username is needed. Output is plain text: Root for, Root against and Neutral, strongest first, each player with position, NFL team, score and the leagues that decide it; then the leagues counted with their weights and opponents, any out of the title race labelled; then the leagues left out and why; then when it was built, and that lineups can change until kickoff. End with the command that repeats it without questions. --out <file> also saves it. Declare options in src/options.mjs (cliOnly where the website has its own control), list the command in --help, and update tests/fixtures/help-commands-and-options.txt. Cache the player list in the OS cache folder, never the current folder. Print player and league names through the same safe-text rules other commands use. SECOND ATTEMPT (2026-12-23): the first attempt's work is staged and good; keep it and fix only these. (1) docs/espn-data.md's coverage matrix needs a rooting row, or tests/espn-coverage-matrix.test.mjs fails: the command is Sleeper only and reads no league folder, so say it is not offered for ESPN. (2) That test's source scanner reads the bare quote in the regex /'/g in src/rootingCommand.mjs quoteForShell as the start of a string; write it without a quote inside a regex, and leave the scanner alone. (3) Ctrl-C or Ctrl-D at a rooting question loops forever printing 'readline was closed', because askUntil catches every error and asks again. The catch-up questions in src/cli.mjs have the same loop. Use one shared askUntil for both: a closed or aborted prompt stops the command with a short message, a non-zero exit and nothing written; only a parse error asks again. Test it without a real terminal by giving the helper its input and output streams, for a bad answer then a good one, and for a closed prompt. Run the whole npm test before finishing, not only the new files."
acceptanceCriteria:
  - "rooting runs in an empty folder with no .env and creates no file there"
  - "--leagues with an unknown id, a negative weight or a repeated id is refused before the report is built, naming the bad part"
  - "The printed repeat command gives the same players and scores when run again on the same data"
  - "Every league the person has appears either as counted or as left out with its reason"
  - "--generate is not accepted by the command and no AI provider setting is read"
priority: "high"
source: "operator idea session 2026-12-23"
blockedBy:
  - "685ec0d3-c8b6-415c-9ecc-2515ae331117"
---
