---
id: "f4e00e0b-574f-45fd-9110-8c4d52a95d2b"
type: "constraint"
title: "Provider boundary (Sleeper only)"
slug: "provider-boundary-sleeper-only"
statement: "Move every Sleeper detail behind a provider interface, without changing any output.\n\nThis ships alone as PR 1 on feat/provider-boundary, before any ESPN code. Each task leaves the 671 existing tests passing, with only import-path changes, and leaves prompt output byte-identical on the fixtures.\n\nDesign: docs/plans/espn-football.md §6. Coupling inventory: §5."
tags:
  - "providers"
  - "refactor"
priority: "high"
---
