---
id: "e5ccc16c-e698-427e-a843-cf9e1af25582"
type: "task"
title: "Setup and league files for a Chopped league"
slug: "setup-and-league-files-for-a-chopped"
description: "READ FIRST. docs/sleeper-data.md, \"Chopped leagues, Sleeper's own guillotine\". By now a Chopped league is detected and its chops are read from Sleeper. Setup still says neither can happen.\n\nRULES\n- setup.mjs: say Sleeper cannot tell a guillotine league only when it did not. With providerChops 'reported', the detected format is the default answer and formatChoices marks it as what Sleeper reports, with nothing new asked. With 'off', say Sleeper eliminates nobody there. When LEAGUE_FORMAT is already set to something else, keep it as the default, as now, and say the two differ.\n- 'Your eliminations': when Sleeper reports the chops, say so, and that guillotine.yml is only for correcting one. The empty file is still written.\n- src/init.mjs: the comments on FORMAT_CHOICE_LABELS and formatChoices.\n- A league file (src/leagueFile.mjs) with no declared format imports as before and is detected when opened. inspectLeague's `detected` can now be guillotine, and its weekly editions must then be the survival ones.\n\nTESTS. Setup on a stub Chopped league, new and with redraft saved; eliminations off; an ordinary league's setup output unchanged; a league file round trip; inspectLeague live and from a snapshot.\n\nDOCS. In docs/architecture.md, the setup section, plus one line on what the website sees: detected can be guillotine.\n\nInvented names, IDs and scores only: no real league. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "Setup offers guillotine as the default for a Chopped league and does not say Sleeper cannot tell"
  - "An ordinary league's setup is unchanged"
  - "inspectLeague lists the survival editions for a detected guillotine league"
  - "npm test passes"
priority: "medium"
source: "docs/sleeper-data.md, 2026-12-26"
blockedBy:
  - "0278c934-a172-40a9-9cae-73da497cb4e9"
  - "427a83b5-3a47-43f4-8dd1-fc6fa22e5299"
---
