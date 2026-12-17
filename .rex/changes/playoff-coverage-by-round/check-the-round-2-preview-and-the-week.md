---
id: "820eb20b-2c6c-453f-8c2a-5845ecc67783"
type: "task"
title: "Check the round 2 preview and the week 15 recap on live league copies (operator-run)"
slug: "check-the-round-2-preview-and-the-week"
description: "BLOCKED UNTIL WEEK 15 IS SCORED (after Monday 2026-12-21). On copies of both operator league folders, never the live ones, run node <checkout>/src/cli.mjs recap for week 15 and preview for week 16. Confirm the recap's results match the week's scores, that Sleeper's bracket has filled round 2's slots (or that the context names the games they come from when it has not), and that the round 2 preview names the semifinals, the fifth-place game and the losers bracket's round 2 without stakes. Record in docs/sleeper-data.md, dated, when Sleeper set each round-1 row's w and l and filled round 2's slots. Print no league ids or team names into the repo."
acceptanceCriteria:
  - "Both copies' week 15 recaps name the right advancing and eliminated teams"
  - "Both copies' week 16 previews name the semifinals with seeds and the fifth-place game"
  - "docs/sleeper-data.md records when the bracket was filled in, with the date"
priority: "high"
source: "operator review session 2026-12-17"
blockedBy:
  - "70882dd8-db3b-4def-a95b-8719a1f36ee4"
---
