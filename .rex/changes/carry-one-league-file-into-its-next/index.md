---
id: "1de149b4-270d-4531-b535-694660e4f362"
type: "change"
title: "Carry one league file into its next season"
slug: "carry-one-league-file-into-its-next"
shortTitle: "Season rollover"
summary: "Sleeper gives a dynasty league a new ID every year. This moves a league to its new ID while keeping every earlier season, so next year starts with its history instead of an empty file."
intent: "Gap 1 of 4 (order: rollover, website weeks, season summary, voice).\n\nWHAT WAS FOUND 2026-12-30 (0.6.1)\n- seasons.<year> already holds any number of seasons, and a file with a new leagueId and old seasons validates.\n- league.leagueId is one value: nothing says which ID an earlier season came from. data/league-history/ holds the chain Sleeper reports, but it is a cache and the league file does not carry it.\n- On the command line the only way to roll over is to edit SLEEPER_LEAGUE_ID by hand. Nothing checks that the new ID is the same league, or that the old season was finished first.\n- catch-up captures through the current ID, so an unsettled last week is easily left behind once the ID changes.\n\nRULES FOR EVERY TASK\n- Saved history is never rewritten: no step edits, renames or drops a saved week, ranking, prediction or edition.\n- A fact that is not on file is reported as unavailable, never guessed.\n- Invented leagues, teams and IDs only, in code, tests and docs. Test against copies, never a real league folder.\n- src/core/index.mjs and everything it reaches stay free of node: imports (tests/core-purity.test.mjs).\n\nLeague file version (decided 2026-12-30): serializeLeagueFile writes the LOWEST version that can hold the file, so a league that uses nothing new stays openable by 0.6.1 and by the website until its core copy moves. In memory a file is always the current version. A new key or kind of history needs a version above 1, is left out of the file while it is empty or unset, and only a file that really holds it is written at the higher version. The season rollover change added version 2 (league.seasonIds). The season summary and voice changes add to version 2 only if they ship in the same release; if version 2 has already been published, they take version 3.\n\nRelated and not repeated here: change 584e0ea6 (keep a long league history under the cap)."
acceptanceCriteria:
  - "A league moved to its next season keeps every earlier season byte for byte, and each season says which league ID it came from"
  - "A new ID that is not the same league, renewed, is refused unless the operator confirms it was recreated"
  - "A version 1 league file still imports, and exporting and importing a two-season league gives identical data/ files"
amends: [{"target":"fdfb01d2-e14a-4905-b6b6-5847c5f9fde4","delta":"added","summary":"Carry one league file into its next season","criteria":{"add":[{"id":"c1","text":"The system shall ensure that moving a league to its next season changes no saved week, ranking, prediction or edition."},{"id":"c2","text":"The system shall ensure that every season on file names the league ID it came from, or says that ID is not known."}]},"proposed":"A league keeps one history when its provider gives it a new ID: it moves to its next season with every earlier season kept, and each season names the league ID it came from.","under":"9590f2d2-5844-4b92-8cd8-2fbc4256647a","title":"One history across seasons","type":"capability"}]
touches:
  - "2621e81a-fd89-4ddb-bd1d-0bf2c610e18e"
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
---
