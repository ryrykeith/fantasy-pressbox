---
id: "af6950e8-0782-43c3-b609-fb72560e67e2"
type: "task"
title: "Say when a past week's roster list includes taxi and IR players, and save them going forward"
slug: "say-when-a-past-week-s-roster-list"
description: "READ FIRST (2026-12-17). Found reviewing 9411b93 on a copy of an operator league: a past week's roster (teamsAsOfWeek in src/asOfWeek.mjs, shown by rosterView in src/promptContext.mjs near line 210) is Sleeper's matchup players list, which holds every rostered player, taxi squad and injured reserve included. One team showed 37 players for week 9 against 30 today: 4 of today's taxi players and 3 of today's IR players sat in the plain roster list. The rosterSlots unavailable entry (promptContext.mjs near 2242) only says not to call a player taxi or IR, so a model reads all 37 as active depth. Two parts. (1) Wording: when taxiIds or reserveIds is null, the rosterSlots why says the roster list includes any taxi-squad and injured-reserve players, which ones is not known, and the instruction says not to count the whole list as available depth or name a player as a starter option on that basis. (2) Going forward: when captureWeek (src/pipeline.mjs, the raw bundle saved near line 1240) captures a week live (not backfilled), save each roster's taxi and reserve ids with it (Sleeper's /rosters taxi and reserve, already normalized as taxiIds and reserveIds in src/sleeper/normalize.mjs near 311). readLeagueAsOf then uses them for that week, so a later backfill splits the roster as the week had it. A backfilled capture saves none (its lists are today's). An old bundle without them reads as before. ESPN's import route is untouched unless it already has the lists. Tests: a week with saved slot lists shows roster, taxiSquad and injuredReserve split and no rosterSlots entry; a week without them gets the new wording; a backfilled capture saves no slot lists; a current-week edition is unchanged. Fixtures use made-up names and ids."
acceptanceCriteria:
  - "A past week without saved slot lists says its roster list includes taxi and IR players and not to read it all as active depth"
  - "A week captured live saves each roster's taxi and reserve ids, and a later past-week edition splits the roster with them"
  - "A backfilled capture saves no slot lists, and an old bundle without them still reads"
  - "A current-week edition is unchanged"
  - "npm test passes"
priority: "high"
source: "operator review of 9411b93, 2026-12-17"
---
