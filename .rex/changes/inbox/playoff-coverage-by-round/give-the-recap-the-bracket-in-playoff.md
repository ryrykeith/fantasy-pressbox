---
id: "70882dd8-db3b-4def-a95b-8719a1f36ee4"
type: "task"
title: "Give the recap the bracket in playoff weeks"
slug: "give-the-recap-the-bracket-in-playoff"
description: "In a recap of a week at or after playoffWeekStart, read the week's saved brackets (captureWeek already fetches them in playoff weeks) and add, in src/analysis/bracket.mjs, a pure bracketResults: for each game of the round, who won it. A winners-bracket game is decided by Sleeper's bracket w when it is set (it settles ties and is what the bracket advances), else by the scores; when the two disagree, Sleeper's w is used and the disagreement is reported in unknowns; a tie with no w is unknown. Then the next round's games with every slot filled that can be (Sleeper's own roster ids, else this week's winners-bracket results), who sat this round out on a bye and whom they now meet, whose season ended this week, and in the last round the placings each place game decides (champion and runner-up, third and fourth, fifth and sixth). A losers-bracket game is reported by its scores only: its w is not read as a result, and its next pairing is named only once Sleeper fills it. src/edition.mjs gives the recap that result like previewBracket gives the preview; src/promptContext.mjs adds each game's bracket, round and result to context.thisWeek.games and a context.bracket with the next round, byes, eliminations, placings and unknowns; prompts/weekly-recap.md gains a Playoff weeks section: winners-bracket games first, said as elimination results; byes and the next round's games named; losers-bracket games in their own posts by score only, never called consolation or toilet bowl; the final week opens with the champion; post count follows the games played. Rankings editions are left as they are."
acceptanceCriteria:
  - "A recap of a scored playoff week names who advanced, who is out of the championship race, and the next round's games with the byes in them"
  - "A recap of the last round names the champion, runner-up and every other place the bracket decides"
  - "A tie, or Sleeper's w disagreeing with the scores, is reported, not guessed at"
  - "Losers-bracket games carry scores only and no stakes while their stakes are unknown"
  - "A regular-season recap's context is unchanged"
  - "npm test passes"
priority: "high"
source: "operator review session 2026-12-17"
---
