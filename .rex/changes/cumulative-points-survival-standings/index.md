---
id: "3d78f983-c4c3-4c6f-b395-17866c55a432"
type: "change"
title: "Cumulative-points survival standings"
slug: "cumulative-points-survival-standings"
intent: "Replace win-loss standings with what the format actually runs on.\n\nIn guillotine the only standings that matter are cumulative total points among surviving teams. Records are meaningless — Sleeper will happily report a 6-2 record from matchups nobody plays.\n\nWHERE\nsrc/promptContext.mjs builds context.standings sorted by wins then points. For guillotine this must sort by cumulative points and carry no win-loss record at all. team.seasonPointsFor is already normalized in src/sleeper/normalize.mjs, so the data is there.\n\nACCEPTANCE\n- Guillotine context carries survivor standings by cumulative points, with elimination week shown for chopped teams.\n- No win-loss record appears anywhere in guillotine context, so the model cannot cite one.\n- Eliminated teams are listed separately as an elimination history, not mixed into live standings."
touches:
  - "95a2b33b-f430-41cc-9e40-94183aa38c80"
priority: "critical"
---
