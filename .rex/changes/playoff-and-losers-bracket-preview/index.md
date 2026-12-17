---
id: "26dbd858-1f8a-4096-9f36-f825efc011ce"
type: "change"
title: "Playoff and losers bracket preview"
slug: "playoff-and-losers-bracket-preview"
summary: "In playoff weeks the preview knows the bracket: which games are elimination games, which are in the losers bracket, who has a bye and who waits in the next round."
intent: "Both operator leagues (12 teams, playoff_teams 6, playoff_week_start 15, playoff_round_type 0) reached round 1 on 2026-12-17. The preview built that day (fantasy-pressbox preview, week 15) wrote four ordinary matchups and listed the four teams with no game as bare roster ids in context.unpairedTeams. It did not know that two games were winners-bracket elimination games, that two were losers-bracket games, that seeds 1 and 2 had byes into round 2, or that the two worst teams had byes in the losers bracket. Sleeper publishes both brackets (GET /league/<id>/winners_bracket and /losers_bracket, docs.sleeper.com 'Getting the playoff bracket'); the tool reads neither. This epic reads them, resolves the week's round into games with seeds, stakes and next opponents, and gives the weekly preview that context in playoff weeks, so 'preview' and 'record --task preview' stay the operator's Thursday routine and picks are graded as before. Open question carried through the epic: the docs do not say whether a losers bracket's w names the team that advances (toilet bowl, losers advance) or the higher scorer (consolation); nothing may assume either until the operator-run check settles it. Examples are described generically: the repo is public and carries no real league's names."
amends: [{"target":"fe1d1163-70b3-4f77-af2b-df7041cba082","delta":"added","summary":"Playoff and losers bracket preview","proposed":"In playoff weeks the preview reads the league's winners and losers brackets and covers each game's seeds, stakes, byes and next opponents, without claiming what the losers bracket decides until that is verified.","under":"45d586e8-b0f8-4e25-bcd1-9ce8e8b306f6","title":"Playoff bracket coverage","type":"capability"}]
priority: "high"
source: "operator review session 2026-12-17"
---
