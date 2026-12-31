---
id: "c9ac06b6-cba9-49a2-917f-d9f41b4f9443"
type: "task"
title: "Build and save a season summary"
slug: "build-and-save-a-season-summary"
shortTitle: "Build the season summary"
summary: "Turns a finished season into a short saved record: who won, how everyone finished, and which calls were right or badly wrong."
description: "A pure module (for example src/analysis/seasonSummary.mjs) plus a store kind season-summary/<season>/summary.json, carried in the league file as seasons.<year>.summary (one entry, \"summary\").\n\nFacts, each with rosterId and the team name as of the season's end:\n- champion and runner-up, from the winners bracket's championship game (src/analysis/bracket.mjs; note that `p` is not documented by Sleeper). No bracket: unavailable. A best ball or guillotine league: only what that format has (last team standing).\n- final regular-season standings: place, record, points for; who made the playoffs\n- the season's highest score, biggest blowout and closest game, with week and both teams\n- the publication's record: preseason or first ranking against the finish (biggest riser and faller), predictions right and wrong, best and worst call. Leave out rankings written after the fact, as withQuotability does.\n- declared rivalries: that season's meetings\nAlso: which weeks were on file, and `missing`, a list of what could not be worked out and why.\n\nStorylines: optional, the operator's own words, in config/storylines.yml by season (up to 8 lines of 200 characters), with the same limits and refusal rules as config/rivalries.yml (a refusal never repeats the text).\n\nCommand: `fantasy-pressbox season-summary [--season <year>]` prints it and saves it. next-season builds it when the season is settled. A season still under way is refused. Rebuilding replaces the summary: it is derived, not history.\n\nAim for under 6 KB of JSON for a 12-team league."
acceptanceCriteria:
  - "An invented full season gives the right champion, standings, extremes and best and worst calls (test)"
  - "Missing weeks, no bracket and no recorded editions each give an entry in `missing`, never a guess or a zero"
  - "Teams are matched by roster ID through a mid-season rename"
  - "A 12-team summary is under 6 KB, and it round-trips through the league file and a league folder"
  - "A season still under way is refused in plain words"
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "c4f5eacd-ad77-4528-9699-9d6fd9b45045"
  - "a35d1901-6415-468b-845a-be92631f7751"
---
