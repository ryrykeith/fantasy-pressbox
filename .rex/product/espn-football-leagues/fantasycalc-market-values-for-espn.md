---
id: "0e167679-1cb2-46fe-ba16-2dde913f0f87"
type: "capability"
title: "FantasyCalc market values for ESPN"
slug: "fantasycalc-market-values-for-espn"
statement: "Price ESPN rosters by joining FantasyCalc on espnId instead of sleeperId."
criteria: [{"id":"c1","text":"The system shall ensure that A test shows an ESPN player with no espnId entry is unpriced, never matched by name."},{"id":"c2","text":"The system shall ensure that sleeper market output and existing saved snapshots read unchanged."},{"id":"c3","text":"The system shall ensure that A snapshot with a mismatched idSpace is fetched again (tested with a fake fetch)."}]
tags:
  - "espn"
  - "fantasycalc"
priority: "medium"
---

Price ESPN rosters by joining FantasyCalc on espnId instead of sleeperId. A player with no matching ID stays unpriced, never matched by name.
