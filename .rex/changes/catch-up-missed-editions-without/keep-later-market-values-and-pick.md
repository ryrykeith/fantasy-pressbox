---
id: "0dde53ab-0ebc-43cb-96ab-f309f717e131"
type: "task"
title: "Keep later market values and pick trades out of a past week's edition"
slug: "keep-later-market-values-and-pick"
description: "READ FIRST (2026-12-17). After 'Build a past week's edition from that week's league facts'. In a past-week edition the strength rating's market_value component (src/analysis/strength.mjs), the market numbers and marketCredit, and futureDraftCapital (src/analysis/pickCapital.mjs, promptContext.mjs near 2024) all use today's data: FantasyCalc values fetched now and pick ownership after every later trade. Fix: market values only from a market saved during that week (data/market), otherwise the component goes to unavailable with a why, never counted as zero (strength already supports unavailable components); pick ownership as of week N by undoing pick trades recorded after week N, or futureDraftCapital unavailable when a later trade's picks cannot be undone; any draft-order projection as of week N's standings. A current-week edition is unchanged. Tests with a stub provider: a trade of a 2027 1st in week 11 does not show in a week-9 edition; with no week-9 market saved the strength rating lists market_value as unavailable."
acceptanceCriteria:
  - "A pick traded after week N shows with its week-N owner, or futureDraftCapital is unavailable with a reason"
  - "A past-week strength rating uses a market saved that week or lists market_value as unavailable"
  - "A current-week edition is unchanged"
  - "npm test passes"
priority: "high"
source: "operator review session 2026-12-17"
blockedBy:
  - "35da8288-3ae0-4bc9-98d4-2569d6597217"
---
