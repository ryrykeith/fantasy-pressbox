---
id: "427a83b5-3a47-43f4-8dd1-fc6fa22e5299"
type: "task"
title: "Detect a Chopped league as guillotine"
slug: "detect-a-chopped-league-as-guillotine"
description: "WAITS FOR THE OPERATOR: they have not confirmed that a type 3 league with eliminations on is covered as guillotine by itself, and that one with eliminations off is not. Do not start until they have.\n\nREAD FIRST. docs/sleeper-data.md, \"Chopped leagues, Sleeper's own guillotine\". \n\nRULES\n- detectFormatType (src/sleeper/normalize.mjs) returns 'guillotine' when providerChops would be 'reported'. Check that before dynasty. Eliminations off stays 'redraft', as today, and doctor's line from the first task explains it. A league with type 3 has not been seen with taxi slots.\n- A declared format still wins. When it differs from a detected guillotine, an edition command prints one warning with both. It does not stop.\n- UNDETECTABLE_FORMAT_TYPES (src/format.mjs) is no longer true. Replace it with what is: a guillotine league run by hand cannot be detected. Its users are parseDeclaredFormatType's error, doctor's hint in src/cli.mjs, and comments in src/edition.mjs. The refusal of a survival edition must stop saying Sleeper cannot report the format.\n- detectedType is in league.format, so a Chopped league already declared guillotine will show it in its prompts. That is the only prompt change allowed for a declared league.\n- Snapshots already saved hold detectedFormat 'redraft'. They are never rewritten. Check that nothing reads that as the league's format while the live one is known.\n\nTESTS. Detected with no declaration; eliminations off; declared redraft, dynasty and guillotine on a Chopped league; types 0 to 2, and a taxi squad, as before; the messages; survival-preview, chop-recap and survival-rankings end to end on a stub Chopped league with LEAGUE_FORMAT empty. The two 'never guillotine' assertions in tests/normalize-format.test.mjs use types 2 and none, so they stay.\n\nDOCS. docs/sleeper-data.md and the format section of docs/architecture.md.\n\nInvented names, IDs and scores only: no real league. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A Sleeper league with type 3 and eliminations on resolves to guillotine with nothing declared, and its three editions build"
  - "A type 3 league with eliminations off, and every other league, resolves as it does today"
  - "A declared format wins, and a warning names it and what Sleeper reports when they differ"
  - "No message says Sleeper cannot report a guillotine league"
  - "npm test passes"
priority: "medium"
source: "docs/sleeper-data.md, 2026-12-26"
blockedBy:
  - "67d37933-adc3-4e5c-9278-edd0ba12dd3a"
  - "327e7eec-add9-4d52-8c55-53153f959480"
---
