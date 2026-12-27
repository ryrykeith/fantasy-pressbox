---
id: "9b642f59-52be-45b8-8100-621292ac5191"
type: "task"
title: "Short layout for trade reports"
slug: "short-layout-for-trade-reports"
description: "READ FIRST. The contract is docs/plans/image-cards.md; follow it exactly, and if the code makes part of it impossible, stop and say so instead of changing it. Uses the length blocks from the length option task.\n\nLAYOUT. The deal and the verdict become one post, first, then one post per side: three posts for a two-team trade. Every post of a trade starts with its TRADE n line under the edition header; n is the trade's place in context.trades, so give each trade that number in the context of a short edition. The deal post lists what each side got, one \"<TEAM> GET:\" line per side, because the text version has to say it.\n\nORDER OF THINKING. The deal post states the winner before the grades are printed. Tell the model to settle both grades first, and keep the rule that the grade gap and the verdict agree.\n\nKEEP. How the facts rank, the tank signal rules, the credit line on any post that quotes a market value, and one short post for a trade whose contents are unknown. A trade of three or more teams has a deal post and one post per team. The full prompt keeps its four-post order.\n\nTESTS. Full equals its fixture for dynasty, redraft and guillotine; short for a two-team trade, two trades in one week with a team in both, three teams and unknown contents. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "A two-team trade is three posts in short, with the deal and verdict first"
  - "Each post names its trade number, and the deal post lists what each side got"
  - "The full trade report is byte for byte unchanged"
  - "npm test passes"
priority: "high"
source: "website feature request, image cards, 2026-12-26"
blockedBy:
  - "054e679c-345d-41cb-b854-3948af4e29b4"
---
