---
id: "4fba5be5-5d74-45e5-b6f4-5f79ad9126e8"
type: "task"
title: "Check what the losers bracket's winner means (operator-run)"
slug: "check-what-the-losers-bracket-s-winner"
summary: "After the first playoff week is scored, compare Sleeper's losers bracket with the actual scores to learn whether teams advance by winning or by losing."
description: "Operator-run, after round 1 is scored (week 15 of 2026, final after Monday night 2026-12-21). For each operator league, fetch losers_bracket and matchups/15 and compare each round-1 losers row's w with the higher scorer of that game. If w is always the higher scorer, Sleeper records the losers bracket like the winners bracket and whether advancing is good or bad is a league setting the API does not expose; if w is the lower scorer, Sleeper records who advanced in a toilet bowl. Also check whether the round-2 rows' t2 filled from {w: m} took the higher or the lower scorer. Record the finding with the date and the evidence (generic, no league names) in docs/sleeper-data.md, then replace the 'unknown' losers-bracket stakes in src/analysis/bracket.mjs with what the evidence supports, and only that. Nothing about payouts or draft order follows from it."
acceptanceCriteria:
  - "docs/sleeper-data.md states, with date and evidence, whether a losers row's w is the higher or lower scorer"
  - "Losers-bracket stakes in bracketWeek reflect the finding, or stay unknown if the two leagues disagree"
priority: "medium"
source: "operator review session 2026-12-17"
blockedBy:
  - "bd900d8e-380d-4a70-8cae-1720af72c3bf"
---
