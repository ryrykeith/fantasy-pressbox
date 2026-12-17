---
id: "cb77f985-2985-4569-9441-1d97220fb82d"
type: "change"
title: "Validate weight sets and fail loudly on mismatch"
slug: "validate-weight-sets-and-fail-loudly"
intent: "Weights are documented as needing to sum to 1.0 but nothing checks it, and nothing checks that the resolved format actually has a weight set.\n\nACCEPTANCE\n- A weight set that does not sum to 1.0 (within a small tolerance) is reported at config load with the actual sum and the offending format.\n- A format type with no weight set is a loud error naming the missing key, not a silent fallback to dynasty weights.\n- doctor surfaces both checks."
touches:
  - "ac2c8227-bc26-433d-8162-8e07dfacc506"
priority: "medium"
---
