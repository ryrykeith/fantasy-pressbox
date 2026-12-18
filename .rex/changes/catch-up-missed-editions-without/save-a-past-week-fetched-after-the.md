---
id: "7079e41d-119e-44b4-a1ad-eeda753c6c2c"
type: "task"
title: "Save a past week fetched after the fact as backfilled"
slug: "save-a-past-week-fetched-after-the"
description: "READ FIRST (2026-12-17). Found reviewing 1a4b497 on a copy of an operator league: with week 9's snapshot and raw bundle deleted, rankings --week 9 (run after week 14) fetched week 9 through captureWeek({ ...ctx, week }) in prepareEdition (src/edition.mjs near 684), which passes no backfilled flag. Week 9 was saved as a live capture: its snapshot carries today's team names ('Gnome Patrol' where the week had 'Lawn Gnomes'), and since 1a4b497 its raw bundle carries today's taxi and reserve lists as slotLists. readLeagueAsOf then trusted both (namesInWeek and teamIdentity skip only backfilled snapshots; normalizeWeekRosters reads slotLists), so the week-9 prompt showed today's names and today's taxi/IR split as week 9's, with no rosterSlots note, and every later edition reading week 9 trusts them too. Only weeks catchUpWeeks fetches are flagged today. Fix where it covers every caller: in captureWeek (src/pipeline.mjs), a week fetched when it is before the league's last scored week (week < league.lastScoredWeek) is saved as backfilled whatever the caller passed; the week just scored (week === lastScoredWeek, the Tuesday recap's capture) and the current week stay live. A league that reports no last scored week keeps the caller's flag. Settled weeks already on disk are not fetched again and are untouched. Tests (stub provider, made-up names and ids): with week 9 missing and lastScoredWeek 14, a week-9 ranking saves week 9 backfilled with no slotLists, shows the week's names from history or today's names with the rosterSlots note, never presents today's taxi/IR split as week 9's; a capture of the last scored week stays live with slotLists; catchUpWeeks behaves as before; a current-week edition is unchanged."
acceptanceCriteria:
  - "A past week fetched after the fact (week before the last scored week) is saved backfilled, with no slotLists, by every caller"
  - "Its edition does not present today's names or today's taxi/IR lists as that week's"
  - "A capture of the last scored week and of the current week stays live"
  - "A current-week edition is unchanged"
  - "npm test passes"
priority: "critical"
source: "operator review of 1a4b497, 2026-12-17"
---
