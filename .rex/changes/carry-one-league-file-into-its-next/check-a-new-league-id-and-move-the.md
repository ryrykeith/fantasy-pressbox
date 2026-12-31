---
id: "1b57dd64-bdfd-46d2-b687-a2ea70791dc5"
type: "task"
title: "Check a new league ID and move the league to its next season (core)"
slug: "check-a-new-league-id-and-move-the"
shortTitle: "Next-season step in core"
summary: "The shared step that confirms a new ID is really the same league, then carries its history and settings forward."
description: "A browser-safe module (for example src/nextSeason.mjs), exported from src/core/index.mjs so the website and the command line do the same thing. Two parts:\n\n1. planNextSeason: reads the new league and answers with what would happen, changing nothing.\n- Same league: the new ID's chain of previous_league_id (walkSeasons in src/sleeper/provider.mjs) reaches the current ID. Otherwise answer \"not linked\"; the caller may go on only with an explicit recreated: true.\n- The new season must be later than the current one.\n- Unfinished weeks: completed weeks of the current season with no settled snapshot (weeksWithoutSettledSnapshot), including one saved before its games were played.\n- Changed managers: compare owner_id per roster_id between the two leagues and list each roster whose manager changed. In a redraft league the rosters may be reassigned: say so.\n- Rivalries that involve a changed roster, listed for the operator to review, never removed.\n\n2. applyNextSeason: moves the old ID into league.seasonIds, sets the new leagueId, and clears what belongs to one season: settings.season, settings.week, and declared.eliminations. Before clearing eliminations, check what a past guillotine week reads them for; if anything needs them, keep them by season instead. Keeps displayName, format, tone, roastIntensity, post settings, rankings weights, rookieDraft, prospects (already by year) and rivalries. A recreated league keeps firstSeason, or gets it from the oldest season known, so its age stays right.\n\nESPN keeps its league ID across seasons: the same step then changes only the season. Saved-page leagues must import the new season's page; say so.\n\nNOTE 2026-12-30: league.seasonIds refuses one ID under two seasons, and the current ID, so an earlier ESPN season shows \"not known\" unless a saved league page names it. Settle this here: for a provider that keeps its ID, every season came from that ID, and inspectLeague should say so."
acceptanceCriteria:
  - "A renewed league (stub client) plans and applies; earlier seasons are deeply equal before and after"
  - "An unlinked ID is refused without recreated: true, and an earlier or equal season is always refused"
  - "An unsettled last week and a roster whose manager changed are both reported in the plan"
  - "After applying, season, week and eliminations are not carried as this season's, and every other setting is unchanged"
  - "An ESPN league moves to its next season with the same ID"
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "c4f5eacd-ad77-4528-9699-9d6fd9b45045"
  - "dc1e6df9-afd1-4bef-8b43-1d4b013e26a8"
---
