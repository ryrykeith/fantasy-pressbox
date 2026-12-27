---
id: "67d37933-adc3-4e5c-9278-edd0ba12dd3a"
type: "task"
title: "Read what Sleeper says about a Chopped league"
slug: "read-what-sleeper-says-about-a-chopped"
description: "READ FIRST. docs/sleeper-data.md, \"Chopped leagues, Sleeper's own guillotine\". Nothing reads these fields today. This task reads them and shows them in doctor. It changes no format, ledger or prompt.\n\nRULES\n- normalizeLeague (src/sleeper/normalize.mjs) returns `providerChops`: 'reported' when settings.type is 3 and settings.disable_elimination is not truthy, 'off' when type is 3 and it is truthy, else null. Do not require last_chopped_leg: it is missing before the first chop. src/espn/normalize.mjs returns null.\n- normalizeTeams returns `choppedWeek`: settings.eliminated when it is a whole number above 0, else null. ESPN teams: null.\n- providerChops is a field of the league, NOT of league.format: buildContext prints league.format whole. Check that no prompt prints a team whole either.\n- doctor, one line under Format (src/cli.mjs), only when providerChops is set. 'reported' and the format is guillotine: Sleeper runs this league as Chopped. 'reported' and it is anything else: the same, and that LEAGUE_FORMAT should be guillotine. Setup always writes LEAGUE_FORMAT, so a Chopped league set up before this most likely says redraft. 'off': Sleeper calls it Chopped but eliminates nobody, so if the league chops by hand, declare guillotine and write each week in config/guillotine.yml.\n- The best ball branch changes the same doctor line. Keep this one separate.\n\nTESTS. type 3 with and without disable_elimination and last_chopped_leg; types 0, 1, 2 and missing; eliminated as a number, 0, missing, a string; an ESPN league; each doctor line; an ordinary league's doctor output and the pinned context fixtures unchanged.\n\nDOCS. The new section of docs/sleeper-data.md says what is now read.\n\nInvented names, IDs and scores only: no real league. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A league with settings.type 3 is marked as chopped by Sleeper, or as chopped with eliminations off, and every other league as neither"
  - "Each team carries the week Sleeper says it was chopped, or none"
  - "doctor tells a Chopped league declared as another format to declare guillotine"
  - "No prompt, ledger or resolved format changes for any league"
  - "npm test passes"
priority: "high"
source: "docs/sleeper-data.md, 2026-12-26"
---
