---
id: "bd665b91-ee51-4aa9-a8ad-9b9951a1274d"
type: "change"
title: "Lineup solver: players who can't start"
slug: "lineup-solver-players-who-can-t-start"
intent: "Whether Sleeper players on IR (reserve) or the taxi squad should be left out of the optimal-lineup solver, as ESPN IR players are since 443e528.\n\nAdded to the ESPN epic at the operator's request (2026-10-13), so it ships in the same PR (feat/espn-football).\n\nToday src/analysis/week.mjs treats every player in a Sleeper week's matchup `players` list as a lineup candidate. If that list includes IR or taxi players, lineup efficiency and potential points can count a player the manager could not have started.\n\nSleeper keeps no roster history, so who was on IR or taxi in a past week is unknown. The solver was validated by reproducing Sleeper's published season potential points (ppts). So the rule must come from a check against a real league, not from reasoning."
touches:
  - "2e03e9e6-8eb1-4897-9e23-e2f045eac825"
priority: "medium"
tags:
  - "sleeper"
  - "lineup"
---
