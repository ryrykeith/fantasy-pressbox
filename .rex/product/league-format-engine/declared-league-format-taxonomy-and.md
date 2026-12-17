---
id: "c750f1eb-2d36-4204-9e92-47524cddc656"
type: "capability"
title: "Declared league format taxonomy and resolution"
slug: "declared-league-format-taxonomy-and"
priority: "critical"
---

Introduce an explicit format type that the operator can declare and the tool can partly detect, then thread the resolved value through the context builder.

Sleeper exposes enough to infer dynasty (settings.type == 2 or taxi_slots) and superflex, but NOT guillotine — the commissioner runs that manually, so Sleeper still reports head-to-head matchups. Declaration must therefore win over detection, and the resolved format must be visible in doctor output so a user can see what the tool thinks their league is before generating anything.
