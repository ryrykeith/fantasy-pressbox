---
id: "8f57b1ad-0f2b-4863-b80d-72df13333642"
type: "task"
title: "Say in the rooting report that a best ball player may not count"
slug: "say-in-the-rooting-report-that-a-best"
description: "WAITS FOR feat/image-cards to be on main and merged into this branch: it changes src/rootingCommand.mjs.\n\nREAD FIRST. The task before this one puts `bestBall: true` on a counted league and on its entries in each player's list. src/rootingView.mjs (the page) and src/rootingCommand.mjs (the terminal) still say \"starts for you\" and \"starts for your opponent\", which is not true in a best ball league: nobody starts anyone.\n\nRULES\n- For a best ball entry say \"on your roster\" and \"on your opponent's roster\". For other leagues the words do not change.\n- The league key marks the league \"best ball\". When at least one is counted, one note reads: \"Best ball: his points count only if he makes the best lineup.\" It is printed once, not per player.\n- Never say or imply a best ball player will play, start or score.\n- The page's words for screen readers follow the same rule, and its filled and outlined chips keep their meaning (yours, theirs) with the key's note corrected.\n- Terminal lines keep to the report's width. Every name still goes through shownText and the escaping there is.\n- With no best ball league, the terminal text and the page are unchanged.\n\nTESTS. Terminal and page with one best ball and one ordinary league, a player in both, and neither.\n\nDOCS. README: the rooting section says best ball leagues are counted and what the note means, and its sample output is rebuilt (tests/rooting-readme.test.mjs). Take best ball out of the examples of leagues left out.\n\nInvented names, IDs and scores only. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "No line says a player starts in a best ball league"
  - "The note that points may not count appears once when a best ball league is counted, and never otherwise"
  - "The terminal text and the page are unchanged for an account with no best ball league"
  - "npm test passes"
priority: "high"
source: "docs/best-ball.md, 2026-12-26"
blockedBy:
  - "e47e9e11-98ab-4cef-a2ab-af8312d2fcfd"
---
