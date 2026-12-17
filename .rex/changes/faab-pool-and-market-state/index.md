---
id: "f36cf83f-9806-4e3c-bc19-3bb64dd1a714"
type: "change"
title: "FAAB pool and market state"
slug: "faab-pool-and-market-state"
intent: "The waiver market IS the story in a guillotine league — every chop dumps a full roster of talent onto the wire.\n\nWHAT\n- Remaining FAAB per surviving team. league.waiverBudget and team.waiverBudgetUsed are already normalized in src/sleeper/normalize.mjs, so this is mostly plumbing.\n- The pool released by the most recent chop: which players hit the wire and their quality.\n- Bid history from transactions: normalizeTransactions already captures waiver_bid, so winning bids on released players can be reported.\n\nACCEPTANCE\n- Context carries remaining FAAB per survivor and FAAB spent to date.\n- The players released by each elimination are identifiable and attributable to the team that was chopped.\n- Overlaps with the transactions epic — reuse that work rather than duplicating transaction normalization."
touches:
  - "95a2b33b-f430-41cc-9e40-94183aa38c80"
priority: "high"
---
