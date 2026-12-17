---
id: "9daa583f-4848-4a9f-b032-aec9db674c75"
type: "change"
title: "Playoff coverage by round"
slug: "playoff-coverage-by-round"
summary: "Each week of the playoffs gets its own coverage: the recap says who advanced, who is out and who plays whom next, the final week names the champion and the places, and a season-closing ranking follows."
intent: "The 0.3.0 preview knows the bracket, but the rest of the playoff run does not. prompts/weekly-recap.md says nothing about playoffs, so the week 15 recap (due Tuesday 2026-12-22 in both operator leagues: 12 teams, 6 in the playoffs, three one-week rounds from week 15) would read as an ordinary week: four games, no word of who was eliminated, who advanced or whom the byes now meet. The final week would end without naming a champion, and prompts/postseason-power-rankings.md has no command to build it. This change gives the recap the bracket in every playoff round (results, next round, final placings), checks the round 2 preview and the week 15 recap on live league copies once week 15 is scored, wires the postseason rankings, and releases 0.3.1 so the installed tool has the recap before Tuesday. The losers bracket stays unknown (see 'Check what the losers bracket's winner means'): scores only, never consolation or toilet bowl, until that check settles it. Fixtures use made-up teams and roster ids; the repo is public."
acceptanceCriteria:
  - "A playoff-week recap names who advanced, who is out of the championship race and the next round's games"
  - "The final week's recap names the champion and every place the bracket decides"
  - "Losers-bracket games are reported by score only while their stakes are unknown"
  - "0.3.1 is on npm before the week 15 recap is due"
priority: "high"
source: "operator review session 2026-12-17"
---
