---
id: "6270b9b4-9f46-4912-ae8d-91e4d7920ec8"
type: "task"
title: "Put the rooting report's built time on its own line"
slug: "put-the-rooting-report-s-built-time-on"
description: "READ FIRST. src/rootingCommand.mjs (about line 212) prints one line: \"Built <date and time>. Lineups can change until kickoff, so run it again before the games.\" With a two-digit day and hour it is 101 columns, and tests/rooting-command.test.mjs line 184 allows 100.\n\nDO. Print it as two lines: \"Built <date and time>.\" and then \"Lineups can change until kickoff, so run it again before the games.\" Change nothing else in the report. The saved page (src/rootingView.mjs) already splits them.\n\nTESTS. Update the pattern in tests/rooting-command.test.mjs that reads both on one line. Add a check that does not depend on the clock: the longest date and time, such as Sep 26, 2026, 12:44 PM with a four-letter zone, fits in 100 columns. Do not raise the limit or skip the check.\n\nDOCS. README.md shows the line in a sample. Add one Fixed bullet to CHANGELOG.md \"## Unreleased\". No version bump. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "The built time and the lineup note are on separate lines"
  - "A test checks the longest date and time without depending on the clock"
  - "npm test passes"
priority: "high"
source: "failed test gate, 2026-12-26 22:11"
---
