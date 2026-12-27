---
id: "e03e44ac-0a09-4956-aa86-1c3a6c4acb15"
type: "task"
title: "Trade cards"
slug: "trade-cards"
description: "READ FIRST. The contract is docs/plans/image-cards.md; follow it exactly, and if the code makes part of it impossible, stop and say so instead of changing it. Extends replyCards.\n\nMATCHING. A deal post is found by its TRADE number and both team names; a side post by its TRADE number and its team. When they disagree, no card and unknown_team. Three or more teams, or unknown contents, give unsupported_trade once per trade and no cards.\n\nGRADE. The one value read from the reply: A+ to D-, or F. Anything else gives invalid_value and null. The result compares the two grades in steps along A+, A, A-, B+ and on down: 0 or 1 is even with no winner, 2 is narrow, 3 or more is clear. It is null unless both grades were read. The deal card needs the side posts for this, so read them all before building it.\n\nCREDIT. creditLine is set on a card when that post quotes a market value, using the test checkPosts already makes, whether or not the writer printed the line. FantasyCalc's terms need it on an image too.\n\nItems, records, ranks and projected lineups come from cardFacts, never from the GET lines.\n\nTESTS. The contract's samples; two trades with a team in both; the same two teams trading twice; a pick and FAAB; each result size and an F; one grade missing; a value quoted without its credit; a guillotine league with no records. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "A two-team trade returns a deal card and two side cards, shaped as in the contract"
  - "The winner and size follow the grade gap, and are null when a grade is missing"
  - "A card whose text quotes a market value carries the credit line"
  - "npm test passes"
priority: "high"
source: "website feature request, image cards, 2026-12-26"
blockedBy:
  - "9b642f59-52be-45b8-8100-621292ac5191"
  - "9a506b2e-f0f2-4434-8363-8f7fcb13d813"
---
