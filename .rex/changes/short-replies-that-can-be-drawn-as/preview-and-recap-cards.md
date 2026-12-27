---
id: "3dc8dddb-7a46-4386-83e4-e1f037dcd6c1"
type: "task"
title: "Preview and recap cards"
slug: "preview-and-recap-cards"
description: "READ FIRST. The contract is docs/plans/image-cards.md; follow it exactly, and if the code makes part of it impossible, stop and say so instead of changing it. Extends replyCards.\n\nPREVIEW. Match a post to its game by both team names. WATCH names are checked against that team's starters, whole name only: \"Sam Example\" is not \"Sam Example Jr.\". One not found gives unknown_player and a null, and the other team's stays. The predicted winner and scores come from the JSON block, matched by both teams in either order; the margin is their difference. A winner who does not have the higher score, or level scores, gives invalid_value and a null margin. With no block the card is made with prediction null. Carry bracket, seeds, rivalry, underway and points so far.\n\nRECAP. Everything but headline, body and verdict is from cardFacts. A tie has no winner and margin 0. The pick is null when none was recorded.\n\nThe opening, picks, awards and byes posts make no card and no note.\n\nTESTS. The contract's samples; a tie; a bye week and an odd team count; a losers-bracket game; a preview already begun; an unset lineup; no pick; a rename between pick and result; a game post naming one team only. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "Preview and recap replies return one card per game, shaped as in the contract"
  - "A WATCH name that is not one of the team's starters is never shown"
  - "A losers-bracket game is marked losers and a tie has no winner"
  - "npm test passes"
priority: "high"
source: "website feature request, image cards, 2026-12-26"
blockedBy:
  - "ad18d551-1713-47df-95ae-8bc31a6879c4"
  - "9a506b2e-f0f2-4434-8363-8f7fcb13d813"
---
