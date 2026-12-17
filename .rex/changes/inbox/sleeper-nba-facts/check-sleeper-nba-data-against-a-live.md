---
id: "aec1cf5e-26ef-4696-a66b-df405ef4982d"
type: "task"
title: "Check Sleeper NBA data against a live league (operator-run)"
slug: "check-sleeper-nba-data-against-a-live"
description: "For the operator. An autonomous run must never contact Sleeper for this task. Blocked until the operator asks."
acceptanceCriteria:
  - "The operator checks /state/nba, /players/nba and one NBA league they choose against docs/sleeper-basketball-data.md, and answers the open questions they can"
  - "Nothing from the live responses is saved in the repository; the doc is updated with findings in general terms only"
priority: "medium"
blockedBy:
  - "cc0f60e4-95ba-4406-b3b4-f1e74f05e58b"
---
