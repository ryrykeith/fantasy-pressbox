---
id: "5dddd235-6752-4046-8ff3-a17bb3bce5c4"
type: "task"
title: "Return cardFacts from prepareEdition"
slug: "return-cardfacts-from-prepareedition"
description: "READ FIRST. The contract is docs/plans/image-cards.md; follow it exactly, and if the code makes part of it impossible, stop and say so instead of changing it. The prompt context has no roster ids, no points per game, no power rank in a trade report and only text lines for players. prepareEdition (src/edition.mjs) has all of it in hand before it builds the context.\n\nDO. A new pure module builds cardFacts for rankings, preview, recap and trade-report, and prepareEdition returns it beside context (null for other editions). It is plain JSON, so it can be saved and read back. It never enters the prompt: every prompt stays byte for byte as it is.\n\nWHAT IT HOLDS, by roster id: the league name and week; each team's name and record; the last published ranking's order with its week, and its movement basis; for a preview, each game's teams, seeds, bracket, rivalry name, points per game, last week's score, points so far and starters; for a recap, each game's scores, winner, margin, top scorers, record and whether that record already counts this game, and our recorded pick with its grade; for a trade report, each trade's number, sides, items received as structured players, picks and FAAB, and the projected lineup before and after.\n\nRULES\n- Unknown is null, never guessed or 0.\n- Points per game divides by weeks scored, never by wins plus losses: a median league has two results a week.\n- A rank is null when the last ranking was written after the fact and is not quotable.\n- A pick is matched to its game by roster id, so a rename since does not lose it. A tied game was not called right or wrong.\n- Top scorers are all starters level on the most points; a starter with null points is not one.\n- Names come from the same teams the context uses, including a past week's.\n\nTESTS. Each edition; a tie; an odd team count; a first edition; a playoff bye and a losers-bracket game; a median league; a rename between pick and result; three-team and unknown-contents trades; a catch-up week; ESPN where it can build the edition; a JSON round trip. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "prepareEdition returns cardFacts for the four editions, and every prompt is unchanged"
  - "Every fact the contract's cards need is in cardFacts, context or the JSON block, or is null"
  - "A median league's points per game divides by weeks"
  - "npm test passes"
priority: "high"
source: "website feature request, image cards, 2026-12-26"
blockedBy:
  - "8e4c1246-9377-4cc6-a6dd-739fdd0f21fe"
  - "00781f8b-1080-4f16-8809-cdd2cff89875"
---
