---
id: "149590d1-04a2-484a-a459-529929b462ce"
type: "task"
title: "Fill in an earlier season from its old Sleeper ID"
slug: "fill-in-an-earlier-season-from-its-old"
shortTitle: "Backfill an earlier season"
summary: "Leagues that existed before Fantasy Pressbox can fetch last year's results from Sleeper, so year one can already refer to the past."
description: "Checked 2026-12-30: an earlier season's league ID still answers on Sleeper for matchups, rosters, the winners bracket and transactions. The comment in src/analysis/rivalry.mjs and store.snapshotSeasons' (\"Sleeper serves the current season alone\") is wrong: correct both.\n\n`fantasy-pressbox season-summary --season <year> --fetch`: find that season's ID in league.seasonIds or the previous_league_id chain, open it as its own league, and run catchUpWeeks for it, saving under its own season. Every week is flagged backfilled. Save its ID in the seasons map. Then build the summary.\n\nWhat cannot be recovered is said, not filled in: past trade values, the names teams went by during that season, and our own rankings and predictions.\n\nOnly a season the operator asks for is fetched. Keep to Sleeper's request limits. ESPN: unavailable, in plain words."
acceptanceCriteria:
  - "With a stub client, an earlier season is fetched through its own ID and saved only under its own year"
  - "No file of the current season changes"
  - "The summary lists rankings, predictions and trade values as missing for a fetched season"
  - "Rivalry records then count the fetched season's meetings"
priority: "medium"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "c9ac06b6-cba9-49a2-917f-d9f41b4f9443"
---
