---
id: "bc547602-4322-4eeb-b7d8-713323a2ccf7"
type: "task"
title: "Recaps and rankings that know lineups set themselves"
slug: "recaps-and-rankings-that-know-lineups"
description: "WAITS FOR THE OPERATOR: they have not confirmed that best ball is a setting (league.bestBall) and not a fourth format. Do not start until they have.\nWAITS FOR feat/image-cards to be on main and merged into this branch: it changes the same prompts and src/promptContext.mjs.\n\nREAD FIRST. docs/best-ball.md, \"Edition by edition\". prompts/weekly-recap.md and prompts/chop-recap.md ask for \"points left on the bench\" and lineupEfficiency, config/editorial.yml has the awards bench_pain and lineup_malpractice, and prompts/system.md offers leaving points on the bench as something to roast. The ranking prompts treat depth as cover for injuries.\n\nRULES, when league.bestBall is true\n- The recap and chop recap do not ask for, or allow, a joke or a judgement about a lineup, a start or a sit. A conditional section says so and says what is fair: the draft, trades, pickups, and players whose points did not count (benchHighlights) as luck or depth, not a decision.\n- awardsView drops bench_pain, lineup_malpractice and any award for managing a lineup, the way it already drops the matchup awards for a format without them. Other awards stay.\n- prompts/system.md is shared: whatever it says about benches must not reach a best ball league as an instruction.\n- All ranking prompts: one conditional paragraph. A deep roster scores in best ball, because the best of it counts each week. The strength rating's lineup part is already the best legal lineup and is not changed. Say what its depth part measures and that it understates depth here.\n- Preseason, survival, postseason and future-stock rankings get the same paragraph.\n\nTESTS. Each edition's prompt for a best ball league holds none of: efficiency, left on the bench, benching or starting as a decision. Other leagues' prompts are unchanged.\n\nDOCS. docs/editorial-model.md.\n\nInvented names, IDs and scores only. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "No recap prompt for a best ball league asks about a lineup decision or offers an award for one"
  - "Every ranking prompt for a best ball league says that depth scores"
  - "Prompts for other leagues are unchanged"
  - "npm test passes"
priority: "medium"
source: "docs/best-ball.md, 2026-12-26"
blockedBy:
  - "fa0b0291-1fb8-4cd5-86cf-798a495d2371"
---
