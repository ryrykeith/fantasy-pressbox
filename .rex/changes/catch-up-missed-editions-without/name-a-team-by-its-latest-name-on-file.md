---
id: "176bfee5-f425-4f2f-ad48-8e8ae8e183bf"
type: "task"
title: "Name a team by its latest name on file when its week has no live snapshot"
slug: "name-a-team-by-its-latest-name-on-file"
description: "READ FIRST (2026-12-17). Found reviewing 6131165 on a copy of an operator league: with week 9's snapshot gone, rankings --week 9 refetched week 9 and saved it backfilled (correct), so namesInWeek (src/asOfWeek.mjs) found no live names for the week and teamsAsOfWeek fell back to today's name. The roster showed as 'Gnome Patrol', a name first seen after week 9, while the live snapshots had it as 'Lawn Gnomes' through week 7: the nearest name on file before the week is more likely the week's name than today's. Change the fallback: a roster with no live name in week N takes the name from the latest live (non-backfilled) snapshot at or before week N (store.loadTeamNameHistory's entries, the same history otherNamesThrough reads), and today's name only when no live snapshot at or before week N names it. Manager follows the same rule. Every place the prompt names the roster uses that one name (asOf.teams already feeds them all), and otherNamesThrough lists the rest, today's name included only when it was seen through week N. The CLI 'Renamed since then' lines follow the shown name. Catch-up will create exactly these weeks (backfilled, no live names), so this is the common case there. Tests (made-up names and ids): live names 'Old Name' weeks 1-7, today's 'Later Name', week 9 backfilled: the week-9 edition shows 'Old Name' everywhere; a roster with no live snapshot at or before week 9 shows today's name; a week with its own live snapshot is unchanged; a current-week edition is unchanged."
acceptanceCriteria:
  - "A past week with no live snapshot shows each team under its latest live name at or before that week"
  - "Today's name is used only when no live snapshot at or before the week names the team"
  - "Weeks with their own live snapshot, and current-week editions, are unchanged"
  - "npm test passes"
priority: "medium"
source: "operator review of 6131165, 2026-12-17"
---
