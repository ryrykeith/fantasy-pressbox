---
id: "00781f8b-1080-4f16-8809-cdd2cff89875"
type: "task"
title: "Print ties in every record"
slug: "print-ties-in-every-record"
description: "READ FIRST. rosterView and teamStandingView (src/promptContext.mjs) print \"5-1-1\". teamWeekView, context.standings and the teams in upcomingMatchups print wins and losses only, so the same team reads \"5-1\". src/tankWatch.mjs and src/tradeDraftPosition.mjs each hold their own copy of the full form.\n\nDO. One exported function formats a record, wins-losses with -ties only when there are any, and null for no record. Every place that prints a record uses it. Put it where src/tankWatch.mjs, src/tradeDraftPosition.mjs and src/promptContext.mjs can all import it without a cycle. It must stay free of Node imports.\n\nStandings sort by wins, then points for. A tie is half a win everywhere else (src/analysis/standings.mjs), so sort the standings the same way and reuse that code.\n\nTESTS. A team with a tie in standings, a recap game, a preview matchup, a ranking and a trade side; no \"-0\" for a team with none; the standings order for two teams a tie apart. Search the prompts for text that assumes a record has two parts. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "A team with a tie shows it in standings, recaps, previews, rankings and trade reports"
  - "A team with no ties prints as before"
  - "One function formats every record"
  - "npm test passes"
priority: "medium"
source: "catch-up rankings on a median league, 2026-12-26"
blockedBy:
  - "8e4c1246-9377-4cc6-a6dd-739fdd0f21fe"
---
