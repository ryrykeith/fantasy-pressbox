---
id: "ad18d551-1713-47df-95ae-8bc31a6879c4"
type: "task"
title: "Short layouts for previews and recaps"
slug: "short-layouts-for-previews-and-recaps"
description: "READ FIRST. The contract is docs/plans/image-cards.md; follow it exactly, and if the code makes part of it impossible, stop and say so instead of changing it. Uses the length blocks from the task before this one.\n\nPREVIEW. Each game post: the header lines as now, body, WATCH, PREDICTION as now. WATCH names one starter from each team, spelled as in starters and in the header's order, separated by \" / \"; a team with no lineup set is left out. KEY QUESTION is dropped. Everything the playoff, rivalry and week-already-begun sections forbid still holds in short.\n\nRECAP. Each game post: the header lines as now, HEADLINE, body, VERDICT. The awards post and the prediction record stay, shorter. A game we picked wrong still says so.\n\nBoth: labels on their own line with a blank line between parts, limits from the contract, and ask for less than each limit. The JSON block does not change.\n\nTESTS. Full equals its fixture for both; short carries each label and limit; a playoff week keeps its bracket rules in short; a preview already begun keeps \"so far\"; a rivalry game keeps its rules. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "Short previews and recaps state the contract's labels and limits"
  - "Full previews and recaps are byte for byte unchanged"
  - "Playoff, rivalry and week-already-begun rules appear in short prompts too"
  - "npm test passes"
priority: "high"
source: "website feature request, image cards, 2026-12-26"
blockedBy:
  - "054e679c-345d-41cb-b854-3948af4e29b4"
---
