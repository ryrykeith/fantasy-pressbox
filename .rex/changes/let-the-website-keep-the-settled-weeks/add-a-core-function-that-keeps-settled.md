---
id: "a35d1901-6415-468b-845a-be92631f7751"
type: "task"
title: "Add a core function that keeps settled weeks from a build"
slug: "add-a-core-function-that-keeps-settled"
shortTitle: "keepSettledWeeks"
summary: "A shared function that copies only finished weeks into the league, and never overwrites what is already saved."
description: "keepSettledWeeks({ from, into, league }), browser-safe and exported from src/core/index.mjs. For league.season only:\n- raw and snapshots: copy a week when isSettledSnapshot says it is settled in `from` and not in `into`. Keep the snapshot's own savedAt and backfilled flag.\n- market: copy a week when `into` has none. The first fetch for a week is the one that counts, as it is on the command line.\n- Nothing else: no player-stats, player-projections or league-history (caches), and no rankings, predictions or editions (recordEdition's job).\nAn unsettled week is never copied. Returns the weeks kept, by kind, for the caller to show.\n\nsaveSnapshot stamps savedAt but spreads the snapshot after it, so a copied savedAt wins: cover that with a test.\n\nMeasure what this adds for a full season with scripts/measure-league-file.mjs. That script fails today: its stand-in Sleeper does not answer winners_bracket (added with the playoff bracket work). Fix the fixture first.\n\nCLARIFIED 2026-12-30, after the season rollover merged:\n- raw and snapshot of a week go together. When a week is copied, both replace whatever unsettled copy `into` holds; when `into` already has the settled snapshot, neither is touched, even if its raw bundle is missing.\n- \"An unsettled week is never copied\" is about raw and snapshots. Market values are copied for any week `into` has none for, settled or not, because the first fetch, usually before kickoff, is the one that counts.\n- `from` is never changed, and nothing copied shares an object with it, so a later edit of one cannot reach the other.\n- ESPN: a league file never carries a member ID or a person's name (serializeLeagueFile refuses one). Check what a raw ESPN bundle in a build's store holds. If it can hold them, copy it through the same stripping leagueFileFromWorkspace uses, and test that a file made afterwards serializes.\n- The kinds are all ones version 1 already has, so a league file that only gained weeks must still be written as version 1. Test it.\n- Document the function in docs/architecture.md. Do not bump the version or edit CHANGELOG.md. Never read or write under the home folder's leagues."
acceptanceCriteria:
  - "Settled weeks missing from the league are copied with their savedAt and backfilled flag unchanged"
  - "A settled week already in the league is not replaced, and an unsettled one is never copied"
  - "Market values for a week already saved are kept as they are"
  - "scripts/measure-league-file.mjs runs again, and the size of a season is written in the task's log"
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "c4f5eacd-ad77-4528-9699-9d6fd9b45045"
---
