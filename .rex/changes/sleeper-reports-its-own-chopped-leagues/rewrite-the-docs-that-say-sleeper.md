---
id: "fa60ec0e-f78b-4b25-8fa0-b4992d48522f"
type: "task"
title: "Rewrite the docs that say Sleeper cannot report guillotine"
slug: "rewrite-the-docs-that-say-sleeper"
description: "READ FIRST. docs/sleeper-data.md, \"Chopped leagues, Sleeper's own guillotine\". By now detection and the ledger are built.\n\nRULES\n- README: the setup step on league kind, the format table ('Detected from Sleeper?'), 'Why guillotine has to be declared', the LEAGUE_FORMAT entry and the config/guillotine.yml section. Say it in two cases: Sleeper runs it (nothing to declare or write down), or your commissioner runs it (declare it and keep the ledger). Say what happens when the file and Sleeper differ, and what to do when eliminations are turned off.\n- config/guillotine.yml: the header says Sleeper has no elimination field and no plans for one.\n- Header comments in src/format.mjs, src/analysis/elimination.mjs and src/edition.mjs. grep src, docs, config and README.md for guillotine and elimination beside Sleeper, and read each.\n- docs/sleeper-data.md: say which parts are built. Keep the evidence and the not-known list.\n- Playoff Chopped leagues have not been checked. Say so.\n\nNo code changes.\n\nInvented names, IDs and scores only: no real league. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "No doc, config file or comment says Sleeper has no elimination field or can never report a guillotine league"
  - "README says what a league run by hand still has to declare and write down"
  - "npm test passes"
priority: "low"
source: "docs/sleeper-data.md, 2026-12-26"
blockedBy:
  - "e5ccc16c-e698-427e-a843-cf9e1af25582"
---
