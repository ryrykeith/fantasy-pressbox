---
id: "c5ddac27-6146-49c6-a3e4-60d8734db7bd"
type: "task"
title: "Read, check and carry the losers-bracket setting everywhere"
slug: "read-check-and-carry-the-losers"
summary: "Adds the setting itself and makes sure setup, the status report and the file the website exports all keep it."
description: "Adds LOSERS_BRACKET_LAST_PLACE (lower-score-advances | higher-score-advances; empty or absent is off) and carries it. No prompt or card changes in this task. The model to follow is LEAGUE_FIRST_SEASON: trace every place that names it (grep LEAGUE_FIRST_SEASON, firstSeason and leagueFirstSeason) and do the same.\n\nWHERE\n- src/settings.mjs: a parser beside parseLeagueFirstSeason. A value that is not one of the two is refused, naming the key and both values.\n- src/config.mjs: config.losersBracketLastPlace, null when off.\n- src/leagueFile.mjs: LEAGUE_FILE_ENV_KEYS; an optional settings.losersBracketLastPlace in OPTIONAL_SETTINGS_KEYS, checked in checkSettings; read in settingsFromFolder; written back in workspaceFromLeagueFile. Unlike firstSeason, leave the key out of the file when the setting is off: an older core refuses a key it does not know, so writing null would stop every league's file from opening there.\n- setup.mjs: setup writes .env from a fixed list of values, so running it again would silently drop the setting. Keep the existing value. Do not add a question.\n- .env.example and README.md (\"Overriding\", beside LEAGUE_FIRST_SEASON): what it says, which value to pick (\"in your losers bracket, does the team that scores less move on, or the team that scores more?\"), and that Sleeper does not report it.\n- doctor: one line saying in words what is declared, when it is. For an ESPN league, or one with no playoffs, say it has no effect.\n- The website builds its own config from the file, so name the settings key and the config key in the CHANGELOG's Unreleased section under \"For people building on fantasy-pressbox/core\".\n\nTESTS. Both values, off, and a bad value refused from .env and from a league file without echoing the file's text; a folder exported and imported again keeps it; a file with the setting off has no such key; a file from before it existed still validates; running setup again keeps it. Invented league only. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A folder with LOSERS_BRACKET_LAST_PLACE set, exported and imported again, has the same line in its .env"
  - "A league file for a league without the setting has no key for it"
  - "A value that is not one of the two is refused, naming the key and the valid values"
  - "Running setup again on a folder keeps the setting"
  - "doctor says what is declared"
  - "npm test passes"
priority: "medium"
source: "ndx-capture: website feature request item 6, 2026-12-30"
---
