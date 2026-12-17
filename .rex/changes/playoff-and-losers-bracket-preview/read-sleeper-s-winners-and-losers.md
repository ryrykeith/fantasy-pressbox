---
id: "e79459d1-b1c8-4361-a489-bbee0e81377c"
type: "task"
title: "Read Sleeper's winners and losers brackets"
slug: "read-sleeper-s-winners-and-losers"
summary: "Download both playoff brackets from Sleeper and save them with each playoff week, so later steps can work out who plays whom and why."
description: "Sleeper serves GET /league/<id>/winners_bracket and GET /league/<id>/losers_bracket (docs.sleeper.com, 'Getting the playoff bracket'; the HTTP block misspells the second as loses_bracket). Each is an array of rows: r round, m match id unique within the bracket, t1/t2 roster ids (null until decided), t1_from/t2_from {w: m} or {l: m} naming the match a slot is filled from, w/l the winning and losing roster once played. A p field appears in rows but is NOT documented; in both operator leagues it is 1, 3 and 5 on the last two rounds' rows, which reads as the place the game decides, so keep it as an undocumented observation, never as a documented fact. Observed 2026-12-17 in two 12-team leagues with playoff_teams 6, playoff_week_start 15, playoff_round_type 0: each bracket has 7 rows over 3 rounds, two round-1 games, two round-2 rows whose t1 is a team that skipped round 1 (a bye) and whose t2 comes from a round-1 winner, a round-2 row fed by the two round-1 losers (p 5), and round-3 rows for p 1 and p 3. WHAT TO ADD: client.winnersBracket() and client.losersBracket() in src/sleeper/client.mjs; fetchWeek in src/sleeper/provider.mjs fetches both when the week is at or after league.playoffWeekStart and saves them as is in the raw bundle (brackets change as games are played, so each week keeps the state it was captured with; weeks before the playoffs make no extra request); a normalizer (src/sleeper/normalize.mjs) that turns a row into { bracket: 'winners'|'losers', round, match, slots: [{ rosterId } | { from: 'winner'|'loser', match }], winner, loser, place } with place the raw p or null. A brackets capability on sleeperProvider (true) and the ESPN provider (false), so ESPN leagues get no bracket rather than an empty one. Add the endpoints and these field notes, with the undocumented p and the unknown losers-bracket w meaning stated as such, to docs/sleeper-data.md. Fixtures use made-up roster ids and team names; the repo is public."
acceptanceCriteria:
  - "A playoff week's raw bundle holds both brackets as Sleeper returned them; a regular-season week's bundle has none and makes no bracket request"
  - "Normalized rows carry bracket, round, match, slots (roster or from-match), winner, loser and place, with tests on a fixture shaped like the observed 7-row, 3-round bracket"
  - "The ESPN provider reports brackets: false and nothing downstream asks it for one"
  - "docs/sleeper-data.md lists both endpoints and marks p and the losers-bracket w meaning as undocumented"
priority: "high"
source: "operator review session 2026-12-17"
---
