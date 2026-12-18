---
id: "c4514278-cb0b-44d3-86f9-82d181eb991d"
type: "task"
title: "Decide playoff games from scores only once the week is final"
slug: "decide-playoff-games-from-scores-only"
description: "READ FIRST. bracketResults (src/analysis/bracket.mjs, the per-game loop near line 393) decides a winners-bracket game from the scores whenever Sleeper's bracket has no w for it. A recap run before Sleeper scores the week therefore treats partial or 0-0 scores as final: on an unplayed week every game gets the unknown 'ended tied at 0', and mid-game the recap would say a team advances and the other is out of the championship race. Fix: in that loop, fall back to the scores only when Number.isInteger(league.lastScoredWeek) && league.lastScoredWeek >= week (league is already a parameter). Otherwise leave the game undecided (winner null, decidedBy null) and push one unknown saying the week is not final yet and Sleeper's bracket has no result, so the result is not known; keep the existing tie and missing-score unknowns for a final week. Sleeper's own w still decides the game whatever lastScoredWeek says, and the scores-vs-Sleeper disagreement unknown should only fire once the week is final (partial scores disagreeing with a recorded w is not news). Everything downstream (next-round slots, outOfTitleRace, placings) already follows the outcomes, so check it stays undecided rather than adding a second gate. Also fix the grammar in recapGameView (src/promptContext.mjs, near line 1607): 'advance to' becomes 'advances to', matching 'is out'. Use the playoff fixture in tests/fixtures/playoff-league.mjs and extend tests/recap-bracket.test.mjs. Match the surrounding style and comment density; fixtures use made-up names and ids."
acceptanceCriteria:
  - "A week-15 recap with lastScoredWeek 14 and no w in the bracket decides no winners-bracket game, names no one as advancing or out, and has a not-final unknown for each game instead of 'ended tied at 0'"
  - "With lastScoredWeek 14 and partial scores that differ, the game is still undecided and the next round's slots stay 'the winner of match N'"
  - "With lastScoredWeek 14 and Sleeper's w set, the game is decided by Sleeper as before, with no scores-disagree unknown"
  - "With lastScoredWeek >= 15 every existing recap-bracket test passes unchanged apart from the wording fix"
  - "Result text reads 'X advances to …'"
  - "npm test passes"
priority: "high"
source: "operator review of 2ed84ba, 2026-12-17"
---
