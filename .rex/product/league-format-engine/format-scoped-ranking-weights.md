---
id: "ac2c8227-bc26-433d-8162-8e07dfacc506"
type: "capability"
title: "Format-scoped ranking weights"
slug: "format-scoped-ranking-weights"
priority: "high"
---

Make config/rankings.yml weights depend on the resolved format type.

WHY
The current single weight set spends 35% of the ranking on dynasty_value and future_draft_capital. Applied to a redraft league that is straightforwardly wrong — there are no future picks and long-term asset value is irrelevant the moment the season ends. Applied to a guillotine league it is worse than wrong, because survival depends on weekly floor, not asset quality.
