---
id: "35da8288-3ae0-4bc9-98d4-2569d6597217"
type: "task"
title: "Build a past week's edition from that week's league facts"
slug: "build-a-past-week-s-edition-from-that"
description: "READ FIRST (2026-12-17). Building any edition for a week before the current one must use only what was true at the end of that week (for a preview: before its games). Found on a copy of an operator league, rankings --week 9 built after week 14: teams[].record is today's (promptContext.mjs near 1888 reads the current standings), each roster and its injury tag is today's roster (thisWeek's game sides already carry the week-9 record, so the week's snapshot has what is needed), and the same roster is 'Lawn Gnomes' in thisWeek (from the week 9 snapshot) and 'Gnome Patrol' in teams (today). Fix in prepareEdition (src/edition.mjs near 515) and the context builders: standings and records through week N only, from the snapshots on disk; each team's roster as Sleeper's week-N matchup data lists it (players and starters), not the current roster; no injury tags unless that week's snapshot saved them; transactions and sinceLastEdition only through week N (sinceLastEdition already looks right; check); team names: the name each roster went by in week N where a live (non-backfilled) snapshot records it, else today's name, used for that roster everywhere in the prompt; each renamed team also lists its other names with the weeks seen so the model never treats them as two teams (teamIdentity.mjs and teamIdentityFor at edition.mjs:420 already map names to roster ids; reuse them). A current-week edition must come out unchanged. Applies to rankings, preview and recap alike. Market values, pick ownership and the strength rating are the next task; leave them. Tests: a fixture season with a rename after week 9 and a trade after week 9; a week-9 ranking built with weeks 1-14 on disk has week-9 records, rosters and names and nothing from weeks 10+; a current-week ranking is byte-identical to before. Fixtures use made-up names and ids; the repo is public. Match the surrounding style and comment density."
acceptanceCriteria:
  - "A week-9 edition built with weeks 1-14 on disk has week-9 records, rosters, transactions and nothing from weeks 10+"
  - "Each roster appears under one name throughout the prompt, its week-9 name where a live snapshot records it"
  - "A renamed team's other names are listed with the weeks they were seen"
  - "A current-week edition is unchanged"
  - "npm test passes"
priority: "high"
source: "operator review session 2026-12-17"
---
