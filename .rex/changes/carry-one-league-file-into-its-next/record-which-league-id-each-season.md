---
id: "c4f5eacd-ad77-4528-9699-9d6fd9b45045"
type: "task"
title: "Record which league ID each season came from (league file version 2)"
slug: "record-which-league-id-each-season"
shortTitle: "League ID per season"
summary: "The league file learns which Sleeper ID each season used, so old seasons can always be traced and refilled."
description: "src/leagueFile.mjs. Add league.seasonIds: { \"<year>\": \"<league id>\" } for seasons other than the current one. league.leagueId stays the current ID. In a league folder the same map is config/seasons.yml (add it to CONFIG_FILES and to the files src/workspace.mjs#leagueConfigFiles copies); it is declared, so it survives deleting the league-history cache.\n\nMove LEAGUE_FILE_SCHEMA_VERSION to 2 and add MIGRATIONS[1], which adds an empty map. Validate like league.leagueId (1 to 20 digits) and seasonName; refuse the same ID under two seasons.\n\nsrc/inspect.mjs: list the seasons on file, each with its ID or \"not known\". The league-mismatch problem must not fire for an earlier season whose ID is in the map.\n\nUpdate the shape in the header comment of src/leagueFile.mjs and docs/architecture.md."
acceptanceCriteria:
  - "A version 1 file parses, reads with an empty map, and is written back as version 2"
  - "config/seasons.yml round-trips through export-league and import-league, and migrate copies it"
  - "A bad season, a bad ID and one ID under two seasons are each refused, naming the field"
  - "inspectLeague lists every season on file with its league ID, or says the ID is not known"
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
---
