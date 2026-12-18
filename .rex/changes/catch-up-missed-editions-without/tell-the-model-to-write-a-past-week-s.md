---
id: "c6433f99-8bb8-48c4-94e6-167cc54f3e2c"
type: "task"
title: "Tell the model to write a past week's edition as of that week"
slug: "tell-the-model-to-write-a-past-week-s"
description: "READ FIRST (2026-12-17). An edition built after its week needs to say so in the context and the prompt. Add a context field (e.g. writtenAfterTheFact: { week, builtAfterWeek }) on any edition for a week before the current one, and a prompt section (system.md or each of weekly-preview.md, weekly-recap.md, power-rankings.md, only when the field is present, the way playoff sections are) telling the model: write as of the end of week N (a preview: before week N's games); nothing after it has happened; no foreshadowing, no 'would go on to', no later trades, injuries, renames or results, even ones the model knows from real NFL news after that week; use each team's name as given. Say nothing about this on a current-week edition. Tests: the field and section appear on a past-week edition and not on a current one, for all three editions."
acceptanceCriteria:
  - "A past-week preview, recap and ranking each carry the written-after-the-fact field and instructions"
  - "A current-week edition carries neither"
  - "npm test passes"
priority: "high"
source: "operator review session 2026-12-17"
blockedBy:
  - "35da8288-3ae0-4bc9-98d4-2569d6597217"
  - "7079e41d-119e-44b4-a1ad-eeda753c6c2c"
---
