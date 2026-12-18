---
id: "b0f45dd8-1d25-4a50-9829-cb79adce7609"
type: "task"
title: "Record backfilled editions and count them as decided"
slug: "record-backfilled-editions-and-count"
description: "READ FIRST (2026-12-17). record (recordEdition and recordBlock, src/edition.mjs near 1074 and 1131) files a pasted ranking or preview. For an edition whose prompt carried writtenAfterTheFact: mark the recorded entry backfilled, and resolve its team names against the names that prompt used (the week's names, see 'Build a past week's edition from that week's league facts'), so a team renamed since lines up. Operator decisions on how it counts: a backfilled ranking recorded on its own sets the next week's movement arrows and the season history, but later editions never quote it as something the league read at the time (find where past rankings and predictions reach later contexts, 'Memory and receipts' in prompts/system.md, and leave backfilled-only weeks out there); a week whose preview was also backfilled and recorded counts as live for both editions: quotable, and the preview's predictions graded by grade. Tests: a backfilled week-8 ranking sets week 9's arrows and is not in week 9's receipts; the same with a recorded backfilled week-8 preview is in the receipts and the preview is graded; a ranking naming a team by its week-8 name records against the right roster after a later rename."
acceptanceCriteria:
  - "A recorded backfilled ranking sets the next week's arrows and is never quoted as published at the time"
  - "A week backfilled with its preview counts as live, and the preview's predictions are graded"
  - "A backfilled edition naming a team by its old name records against the right roster"
  - "npm test passes"
priority: "high"
source: "operator review session 2026-12-17"
blockedBy:
  - "c6433f99-8bb8-48c4-94e6-167cc54f3e2c"
---
