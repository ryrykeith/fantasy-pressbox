---
id: "3908ad92-fb8e-4101-a38c-d4af5c8d0609"
type: "task"
title: "Read a Sleeper league with no playoffs as having none"
slug: "read-a-sleeper-league-with-no-playoffs"
description: "READ FIRST. docs/best-ball.md, \"What goes wrong today\". A Sleeper league that plays no playoffs has settings.playoff_week_start 0 (checked on one: both brackets null, every team paired through week 18, playoff_teams still 6). normalizeLeague passes the 0 on, and everything that asks \"is this week at or after the first playoff week\" says yes from week 1. recordsThrough (src/asOfWeek.mjs) then counts 0 weeks, so a past week's edition has no records. Any league format can have it.\n\nRULES\n- normalizeLeague tells three cases apart: a start week, no playoffs (0), and not known (missing). playoffWeekStart is null for the last two, and a new `noPlayoffs` is true only for 0. src/espn/normalize.mjs: false, unless its own reader already knows better.\n- Read every use of playoffWeekStart and playoffTeams in src (grep both). With noPlayoffs: records count every week; no bracket is fetched or described; no playoff field, seed race or clinching is claimed; tank watch, the postseason edition and the rookie draft order say the league has no playoffs, not that the start week is not known. Where null already does the right thing, leave it.\n- playoffTeams stays as Sleeper sends it, but nothing may read it as a real field when noPlayoffs is true.\n- If src/promptContext.mjs needs a change, keep it to the smallest one: another branch is editing it. Edit no prompt file.\n\nTESTS. A league with 0: records through week 15 count 15 weeks; no bracket request; the postseason edition, tank watch and draft order give a plain reason or work without a playoff field. A league with the field missing reads as before. A league with a start week is unchanged, prompts included.\n\nDOCS. docs/sleeper-data.md, \"Playoff brackets\".\n\nInvented names, IDs and scores only. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A past week's records in a league with playoff_week_start 0 count every played week"
  - "No bracket is requested for such a league"
  - "A league with a playoff start week, and one with the field missing, read as before"
  - "npm test passes"
priority: "high"
source: "docs/best-ball.md, 2026-12-26"
---
