---
id: "ecb6a637-ff4e-4026-a687-3a1ad1113d8c"
type: "task"
title: "Docs for short editions and image cards"
slug: "docs-for-short-editions-and-image-cards"
description: "READ FIRST. The contract is docs/plans/image-cards.md; follow it exactly, and if the code makes part of it impossible, stop and say so instead of changing it. \n\nREADME.md: --length, that short is now the default, how to get the longer posts back, and that a league folder's own prompt file still builds full. docs/prompt-design.md: length blocks, why limits are asked for lower than they are checked, and why full must stay unchanged. docs/architecture.md: cardFacts and replyCards. docs/plans/image-cards.md: mark it built, correct anything the code changed, and check its samples against real output from the test fixtures. CHANGELOG.md \"## Unreleased\": make one clear entry that leads with the changed default. No version bump: the release is its own task. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "README says short is the default and how to ask for full"
  - "Every sample in docs/plans/image-cards.md matches what replyCards returns for the fixtures"
  - "docs/plans/image-cards.md lists every field name or shape that changed from the contract the website accepted on 2026-12-26, or says none did"
  - "npm test passes"
priority: "medium"
source: "website feature request, image cards, 2026-12-26"
blockedBy:
  - "3dc8dddb-7a46-4386-83e4-e1f037dcd6c1"
  - "e03e44ac-0a09-4956-aa86-1c3a6c4acb15"
---
