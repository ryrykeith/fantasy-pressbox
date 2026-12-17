---
id: "831d618d-4c25-4a99-be8d-ee4102f156d5"
type: "task"
title: "Build the postseason power rankings"
slug: "build-the-postseason-power-rankings"
description: "prompts/postseason-power-rankings.md exists and src/options.mjs lists a 'postseason' edition that can only be recorded from a reply: no command builds it. Give it a command that runs after the last playoff round and builds the context from the whole season plus bracketResults' placings, so the final ranking agrees with who actually won. Graded nothing (it looks back). The losers bracket's placings are used only once its meaning is known."
acceptanceCriteria:
  - "A command builds the postseason rankings prompt after the last playoff round"
  - "The prompt's context carries the bracket's placings, and the champion cannot be ranked below the runner-up without the prompt saying why"
  - "npm test passes"
priority: "medium"
source: "operator review session 2026-12-17"
blockedBy:
  - "70882dd8-db3b-4def-a95b-8719a1f36ee4"
---
