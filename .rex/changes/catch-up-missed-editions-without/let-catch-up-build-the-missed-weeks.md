---
id: "ec4038ae-2c0d-466f-b5a6-aedc01551c19"
type: "task"
title: "Let catch-up build the missed weeks' editions"
slug: "let-catch-up-build-the-missed-weeks"
description: "READ FIRST, operator decision (2026-12-18): a catch-up post says it is one. The body stays written as of its week (system.md's 'Written after the fact' section keeps forbidding the model from calling it late), and the CLI adds one label line above the finished post, outside what the model writes, e.g. 'Week 9 power rankings (catch-up edition)', worded per edition (preview, recap, rankings). It goes on every edition built for a past week (context.writtenAfterTheFact present), whether catch-up or --week built it: in the prompt file's paste instructions, telling the operator to post the label line first, and on --generate output, prepended to the finished posts. The label names only the week and the edition, nothing from later weeks. record must accept a pasted post with or without the label line. Tests: a past-week edition's prompt and --generate output carry the label; a current-week edition carries none; record files a labelled post. READ FIRST, added after reviewing 9411b93 (2026-12-17): a past week's preview prints 'week N already has scores. A preview may read strangely.' (src/edition.mjs). In a catch-up, and for any preview built as of a past week, that note is expected and should not print, or should say the preview is built as of before the week's games. Original description follows. READ FIRST (2026-12-17). catch-up (catchUpWeeks, src/pipeline.mjs near 1368; cli.mjs case 'catch-up') saves missing weeks' data only. Extend it: after saving data, find the completed weeks with no recorded ranking (and no recorded preview; recaps are not recorded, so a recap is missing when no recap prompt or edition exists for the week, check how editions/ stores them) and offer them. Operator decisions: the operator chooses which editions to build (rankings, previews, recaps; rankings is the default) and how many weeks. In a terminal, ask (the way init asks questions) which editions and how many weeks, listing the missed weeks; flags for scripts, e.g. --editions rankings,preview,recap and --weeks <n> or a range, with no prompt when flags are given or stdin is not a TTY. Order: oldest week first. Rankings chain: week N+1's arrows measure against week N's recorded ranking, so without --generate build only the oldest missing ranking and say to record it and run catch-up again; with --generate, generate, record and continue week by week up to the count. Previews and recaps do not chain and can all be built in one run. Each prompt lands in output/ under the normal file stem. Update README, --help and the catch-up help line. Tests with a stub provider: missed weeks 8-14 with rankings only builds week 8 only; --editions preview builds every chosen week's preview; --weeks 2 stops after two; a second run after recording week 8 builds week 9."
acceptanceCriteria:
  - "catch-up lists the missed weeks and builds only the editions and number of weeks chosen, oldest first"
  - "Without --generate only the oldest missing ranking is built; with it the chain continues week by week"
  - "Flags work without a terminal prompt"
  - "README and --help describe it"
  - "npm test passes"
priority: "high"
source: "operator review session 2026-12-17"
blockedBy:
  - "35da8288-3ae0-4bc9-98d4-2569d6597217"
  - "0dde53ab-0ebc-43cb-96ab-f309f717e131"
  - "c6433f99-8bb8-48c4-94e6-167cc54f3e2c"
  - "176bfee5-f425-4f2f-ad48-8e8ae8e183bf"
---
