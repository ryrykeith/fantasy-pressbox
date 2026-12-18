---
id: "0dde53ab-0ebc-43cb-96ab-f309f717e131"
type: "task"
title: "Keep later market values and pick trades out of a past week's edition"
slug: "keep-later-market-values-and-pick"
description: "READ FIRST, added after reviewing 9411b93 (2026-12-17): 'Build a past week's edition from that week's league facts' is done. readLeagueAsOf (src/pipeline.mjs) and src/asOfWeek.mjs are where the past-week path lives; the asOf block in prepareEdition (src/edition.mjs) currently renames futureDraftCapital and strength teams only. (1) A saved market file is not always from its week: a rankings --week 9 run after the fact, with no data/market week-9 file, fetches today's values and saves them as week 9. Trust a saved market only when its fetchedAt falls in or just after that week (before the next week's games); otherwise treat market_value as unavailable for that week. (2) Player ages and NFL teams come from today's player dictionary; give a past week's players their age as of that week (the dictionary has birth dates or ages; work it out) and, where a saved week's data records a player's NFL team, use it. Original description follows. READ FIRST (2026-12-17). After 'Build a past week's edition from that week's league facts'. In a past-week edition the strength rating's market_value component (src/analysis/strength.mjs), the market numbers and marketCredit, and futureDraftCapital (src/analysis/pickCapital.mjs, promptContext.mjs near 2024) all use today's data: FantasyCalc values fetched now and pick ownership after every later trade. Fix: market values only from a market saved during that week (data/market), otherwise the component goes to unavailable with a why, never counted as zero (strength already supports unavailable components); pick ownership as of week N by undoing pick trades recorded after week N, or futureDraftCapital unavailable when a later trade's picks cannot be undone; any draft-order projection as of week N's standings. A current-week edition is unchanged. Tests with a stub provider: a trade of a 2027 1st in week 11 does not show in a week-9 edition; with no week-9 market saved the strength rating lists market_value as unavailable."
acceptanceCriteria:
  - "A pick traded after week N shows with its week-N owner, or futureDraftCapital is unavailable with a reason"
  - "A past-week strength rating uses a market saved that week or lists market_value as unavailable"
  - "A current-week edition is unchanged"
  - "npm test passes"
priority: "high"
source: "operator review session 2026-12-17"
blockedBy:
  - "35da8288-3ae0-4bc9-98d4-2569d6597217"
  - "7079e41d-119e-44b4-a1ad-eeda753c6c2c"
---
