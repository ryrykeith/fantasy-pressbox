---
id: "bd900d8e-380d-4a70-8cae-1720af72c3bf"
type: "task"
title: "Work out the week's bracket games, byes and stakes"
slug: "work-out-the-week-s-bracket-games-byes"
summary: "Turn the raw brackets into plain facts for one week: each game's seeds and what it decides, who has a bye, who is out, and who waits in the next round."
description: "Depends on: Read Sleeper's winners and losers brackets. WHAT TO ADD: src/analysis/bracket.mjs, a pure function bracketWeek({ brackets, league, week, teams, standings }) that returns null before playoffWeekStart and otherwise { round, roundsTotal, games, byes, waiting, eliminated, unknowns }. Round r is played in week playoffWeekStart + r - 1 only when league.playoffRoundType is 0 (one week per round, as both operator leagues are); for any other value return null with a reason in unknowns rather than guess a multi-week round (normalize playoff_round_type onto the league in src/sleeper/normalize.mjs next to playoffTeams). Each game: bracket (winners|losers), round, match, the two teams (roster id, name, seed), the Sleeper matchup_id it corresponds to (matched by the roster pair in this week's matchups), and stakes: in the winners bracket, the round name counted back from the last round (final, semifinal, quarterfinal) and, for a row with place, the place it decides (1 championship, 3 third place, 5 fifth place); a winners game in an earlier round decides who advances. Seeds: the winners bracket seeds are the playoff field from src/analysis/playoffField.mjs (Sleeper default seeding, wins then points for); losers-bracket seeds continue from playoffTeams + 1 in the same order. byes: teams with no game this week whose bracket row in a later round names them directly, with that later game's opponent slot (for example 'plays the winner of match 1'). waiting: for each game, who its winner (and loser, where a row takes it) meets next. eliminated: teams in neither bracket's games this week and not waiting. Losers bracket: report its games, byes and the row structure, but its stakes are 'unknown' until the operator-run check says whether advancing means winning or losing; record in unknowns which way the byes lean (in both operator leagues the losers-bracket byes went to the two lowest seeds) without concluding from it. Tests with a made-up 12-team league."
acceptanceCriteria:
  - "Before playoffWeekStart, or with a playoffRoundType other than 0, the result is null and the reason is named"
  - "In round 1 of a 6-team field the winners bracket yields two games (seeds 3v6, 4v5 or as Sleeper pairs them), two byes for seeds 1 and 2 naming who they meet, and each game's next opponent"
  - "Every bracket game is tied to its Sleeper matchup_id; a bracket game with no matching matchup is reported in unknowns, not dropped"
  - "Losers-bracket stakes are reported as unknown, never as a consolation or toilet-bowl claim"
priority: "high"
source: "operator review session 2026-12-17"
blockedBy:
  - "e79459d1-b1c8-4361-a489-bbee0e81377c"
---
