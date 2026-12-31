---
id: "1ab66a4f-488d-4717-92c5-ac97f8b06af3"
type: "task"
title: "Finish the docs for the cover and awards cards"
slug: "finish-the-docs-for-the-cover-and"
summary: "Brings the contract, the guides and the changelog in line with what was built, ready for the website to accept."
description: "After the code is in. Read each document against the code, not against the other tasks.\n\n- docs/plans/image-cards.md: remove the \"coming in 0.7.0\" marks, move anything clarified while building into \"Clarified while building\", and check the notes table: what missing_label now means for an opening and an awards post, and that status is none when no post matched a game. Every sample is what replyCards returns (contractSample tests).\n- docs/prompt-design.md and docs/architecture.md: wherever they say which posts have cards, or describe the short recap and preview layouts, cardFacts or award facts.\n- README.md: only where it says what a short edition or its cards contain.\n- CHANGELOG.md, Unreleased: one entry for people running the tool (the new lines in short recaps and previews; two prompt files changed; a league folder's own copy keeps working without them), and one under \"For people building on fantasy-pressbox/core\" with the three kinds, the new cardFacts keys, the rule that a site ignores kinds it does not know, that an older reply now gets missing_label notes, and that prompts and code come from the same version.\n\nDo not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "docs/plans/image-cards.md matches the code for all three kinds and no longer calls them planned"
  - "The CHANGELOG's Unreleased section covers the change for users and for people building on core"
  - "No document still says the opening and awards posts make no card"
  - "npm test passes"
priority: "medium"
source: "ndx-capture: website feature request, cover and awards cards, 2026-12-30"
blockedBy:
  - "98b4435b-6036-4aa2-a5fe-ccf30a463225"
  - "78797e68-a31f-40f7-8b66-4a69695fd3df"
---
