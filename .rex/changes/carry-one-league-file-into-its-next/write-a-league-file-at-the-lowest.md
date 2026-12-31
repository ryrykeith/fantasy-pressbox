---
id: "dc1e6df9-afd1-4bef-8b43-1d4b013e26a8"
type: "task"
title: "Write a league file at the lowest version that can hold it"
slug: "write-a-league-file-at-the-lowest"
shortTitle: "Lowest version that fits"
summary: "A league with nothing new in its file stays openable by older versions and by the website. Only a file that names earlier seasons' league IDs needs the newer version."
description: "Every file the last task's code writes is version 2, so 0.6.1, which the live website runs, refuses it, even for a league with one season. This replaces that task's \"written back as version 2\".\n\nsrc/leagueFile.mjs, serializeLeagueFile: when league.seasonIds is empty, write schemaVersion 1 and leave the seasonIds key out, which is exactly the version 1 shape. When it holds anything, write version 2. Put the choice in one small function beside MIGRATIONS, so a later version adds its own test for \"does this file need me\".\n\nIn memory nothing changes: parseLeagueFile, validateLeagueFile, newLeagueFile and leagueFileFromWorkspace still give the current version with seasonIds present. The check, the ESPN member ID refusal and the size limit still apply to what is written. Never drop a value to reach a lower version.\n\nCheck every other place that writes or compares schemaVersion (grep it in src, scripts and tests). Correct the header comment of src/leagueFile.mjs, docs/architecture.md (the shape, and the sentence on older packages) and the README line that says 0.6.1 and older cannot open a newer file: that is now true only for a file that names earlier seasons' IDs.\n\nChange nothing else. Do not bump the package version or edit CHANGELOG.md. Invented leagues only."
acceptanceCriteria:
  - "A file with no earlier season IDs is written as version 1 with no seasonIds key, and its keys are exactly those version 1 allows (test)"
  - "A file with one earlier season ID is written as version 2 and keeps it (test)"
  - "Both read back deeply equal to what was written, history included (test)"
  - "The README and docs/architecture.md say when an older version can and cannot open a file"
  - "npm test passes"
priority: "high"
source: "owner decision 2026-12-30: keep files openable"
blockedBy:
  - "c4f5eacd-ad77-4528-9699-9d6fd9b45045"
---
