---
id: "20b7bbae-d275-4ce5-aca7-93692f01861e"
level: "task"
title: "Read an active week with no gp as not played, not a shape error"
status: "pending"
priority: "high"
source: "review of feat/trade-analyzer, 2026-10-24"
acceptanceCriteria:
  - "A week with gms_active and no gp normalizes as not played (gamesPlayed 0, points null), never a SleeperShapeError"
  - "A stats object with neither gp nor gms_active is still refused, naming the field"
  - "A backup with active-no-play weeks reads 'did not play (backup)' for them, and a regular starter's such week reads missed"
  - "A player with such weeks is scored in the starter solver and gets availability and roleAhead, not an unavailable entry"
  - "docs/sleeper-data.md lists the shape as observed 2026-10-24"
  - "Tests use an invented player modelled on the observed response; npm test passes"
description: "Found in review 2026-10-24 of 'Sleeper player stats and projections, cached per league' (c8669d28, commit 53a3843), regenerating a real week 7 trade report on a copy of a league folder. checkedPlayerWeeks (src/sleeper/playerStats.mjs) requires stats.gp on every non-null week. Sleeper's per-player stats endpoint also sends weeks where a player was on the active list but took no snap: stats has gms_active: 1, team snap counts (tm_off_snp, tm_def_snp, tm_st_snp) and pos_rank_* fields, but no gp, gs, off_snp or pts_*. Observed 2026-10-24: a third-string quarterback had 13 such weeks in 2025 and 3 in 2026, and a receiver had 3 in 2025 (weeks 16-18). Each throws SleeperShapeError '<week>.stats.gp is missing', which makes the player's whole season unavailable. On that report 16 rostered players were unscored in the lineup solver, and the contingent backup quarterback this epic was built around got no availability and no role ahead. WHAT TO CHANGE: accept a week whose stats has gms_active (a number) and no gp as an active week with no game played. It normalizes like a week with no game: gamesPlayed 0 and gamesStarted 0, with points, offensiveSnaps and the player's snap share absent (null), never 0. Keep teamOffensiveSnaps if useful. The availability rules then apply unchanged: 'missed' only for a regular starter, otherwise 'did not play (backup)'. A contingent-backup check must still see the weeks he did start. Record the week as active (for example status 'active, did not play') so it is distinguishable from a null week. A stats object with neither gp nor gms_active is still a shape error naming the field. Read gms_active only for this; do not start reading pos_rank_* or the defensive and special-teams snap fields. Projections are unchanged unless the same shape appears there. Add the shape to docs/sleeper-data.md (observed 2026-10-24, the fields present). Add a fixture with an invented player and ids (no real names), modelled on the observed response: a backup with active-no-play weeks, a few played weeks, and null weeks. Assert his availability and roleAhead read correctly. Assert that one such week no longer makes a player unavailable or unscored in the solver."
lastModified: "2026-10-25T01:48:00.090Z"
lastModifiedBy: "Ryan Keith <ryan.k@endash.us>"
---
