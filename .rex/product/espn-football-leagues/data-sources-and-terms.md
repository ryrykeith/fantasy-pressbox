---
id: "c5b0411e-fed5-4fe2-9155-4588588e9189"
type: "capability"
title: "Data sources and terms"
slug: "data-sources-and-terms"
criteria: [{"id":"c1","text":"The system shall ensure that scripts/fetch-bye-weeks.mjs builds the table from nflverse games.csv (download or a local file argument) and no longer contacts ESPN."},{"id":"c2","text":"The system shall ensure that the YAML header credits nflverse with the CC BY 4.0 licence link and a note of changes."},{"id":"c3","text":"The system shall ensure that LA maps to LAR through src/nflTeams.mjs; an unknown code is still refused."},{"id":"c4","text":"The system shall ensure that tests use a local CSV fixture and never touch the network; the 32-teams, one-bye-each validation still refuses a bad table."},{"id":"c5","text":"The system shall ensure that docs/architecture.md no longer says the table comes from ESPN."},{"id":"c6","text":"The system shall ensure that an edition with market values instructs the credit line, and validate.mjs catches a post that quotes values without 'Values: FantasyCalc (fantasycalc.com)'."},{"id":"c7","text":"The system shall ensure that an edition without market values is unchanged and needs no credit."},{"id":"c8","text":"The system shall ensure that the credit counts toward the length limit."},{"id":"c9","text":"The system shall ensure that README notes FantasyCalc's non-commercial use and credit terms."},{"id":"c10","text":"The system shall ensure that tests cover Sleeper and ESPN contexts."}]
tags:
  - "terms"
  - "data-sources"
priority: "medium"
---

Keep every third-party data source within its terms. Follows the website session's terms review of 2026-10-12; the owner took the recommendations on 2026-10-13.
- Bye weeks come from nflverse's CC-BY-4.0 schedule instead of ESPN's scoreboard, which a script was reading, against Disney Terms §2.B(x).
- FantasyCalc values are credited wherever a post quotes them, as FantasyCalc's terms require. This fixes Sleeper output too.

Ships in the ESPN PR (feat/espn-football).
