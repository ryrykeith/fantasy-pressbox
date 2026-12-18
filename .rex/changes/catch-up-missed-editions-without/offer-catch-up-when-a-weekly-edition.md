---
id: "20c47ca2-f802-4e49-9183-4f92a1852c28"
type: "task"
title: "Offer catch-up when a weekly edition finds missed weeks"
slug: "offer-catch-up-when-a-weekly-edition"
description: "READ FIRST (2026-12-18): catch-up now builds missed editions (src/catchUp.mjs; src/cli.mjs catchUpEditions and buildCliEdition). Offer that; do not rebuild it. Also fix one line while here: each catch-up build prints 'Building rankings for week 5 (week chosen from --week).' because buildCliEdition passes the week as if typed. It should say the week came from catch-up. READ FIRST (2026-12-17). When preview, recap or rankings finds completed weeks with no recorded ranking (it already prints 'No ranking was recorded for weeks 8, 9, ...', src/edition.mjs near 963-978), say how many weeks are missing and name catch-up with the exact command. In a terminal, offer to run it first (y/N, default No), then continue with the requested edition. With --generate or no TTY, never prompt; print the line only. doctor already lists weeks with no ranking (capability criterion c21); make it name the same command. Tests: the line and command appear when weeks are missing and not when none are; no prompt without a TTY."
acceptanceCriteria:
  - "A weekly edition with missed rankings names catch-up with the command, and offers to run it in a terminal"
  - "No prompt with --generate or without a TTY"
  - "npm test passes"
priority: "medium"
source: "operator review session 2026-12-17"
blockedBy:
  - "ec4038ae-2c0d-466f-b5a6-aedc01551c19"
---
