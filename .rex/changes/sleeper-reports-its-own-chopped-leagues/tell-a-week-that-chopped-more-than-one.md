---
id: "3883bfb4-554b-4579-9875-17733ade0609"
type: "task"
title: "Tell a week that chopped more than one team"
slug: "tell-a-week-that-chopped-more-than-one"
description: "WAITS FOR THE OPERATOR: they have not said whether leagues that chop several teams in a week are wanted. Sleeper's Playoff Chopped leagues do it (up to four a round) and first draft in January 2027. Do not start until they have, and until one such league has been checked: its type, week numbers and eliminated weeks are not known.\n\nREAD FIRST. docs/sleeper-data.md, \"Chopped leagues, Sleeper's own guillotine\". The ledger already keeps two teams Sleeper chopped in one week. The rest assumes one.\n\nRULES\n- config/guillotine.yml takes a list of teams for a week as well as one name. One name reads as before.\n- A week's record names every team chopped. Read each user of history, record.eliminated and candidate: src/eliminationReport.mjs, gradeChopPrediction in src/rankingGrades.mjs (it takes the first chop of a week), src/analysis/danger.mjs (one chop line), src/analysis/faab.mjs and prompts/chop-recap.md (one team at margin 0).\n- A prediction is right when it names any team chopped that week. The chop line is the best score among the teams chopped.\n- Scores alone never say how many teams go. Only Sleeper or the file does.\n\nTESTS. Two and four teams in a week, from Sleeper and from the file; a graded prediction; the released players of each; a one-chop week unchanged, prompts included.\n\nDOCS. config/guillotine.yml, README's section on it, docs/architecture.md.\n\nInvented names, IDs and scores only: no real league. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A week that chopped several teams names all of them in the ledger, doctor and the chop recap"
  - "A week that chopped one team reads as it does today"
  - "npm test passes"
priority: "low"
source: "docs/sleeper-data.md, 2026-12-26"
blockedBy:
  - "0278c934-a172-40a9-9cae-73da497cb4e9"
---
