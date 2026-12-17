---
id: "53afc1f4-2658-48cd-811c-e12595f23b23"
type: "change"
title: "Projected rookie draft order module"
slug: "projected-rookie-draft-order-module"
intent: "Numbers only, in src/analysis/, consistent with danger.mjs: no prose.\n\nFOR EACH SLOT\n- original team, current owner (Sleeper's traded_picks lists only picks that moved, so start every team owning its own and apply the moves; normalizeFutureDraftCapital already does this and should be reused),\n- which group it falls in, the team's max points-for, and the gap to the slots either side,\n- distance from the top-3 line, which is the race tank watch reports.\n\nTHE CLIFF\nFor teams on the playoff bubble, compute the slot their pick would move to if they crossed the playoff line. In this league that jump is large: on 2026-10-09 Taco Tuesday's pick projected 1.07 and would have moved to 1.02. Report it per bubble team and name the pick's current owner, because the owner is the one with something at stake.\n\nHISTORY\nPersist the projection with each week's snapshot (captureWeek) so movement week over week can be reported without recomputing the past from today's data.\n\nACCEPTANCE\n- Reproduces the 2026-10-09 order from fixtures with that day's records, points-for and max points-for.\n- A traded pick reports its owner, not its original team, everywhere it appears."
touches:
  - "ed4f99d4-03a4-4936-8e8c-a60b951fecf0"
priority: "high"
---
