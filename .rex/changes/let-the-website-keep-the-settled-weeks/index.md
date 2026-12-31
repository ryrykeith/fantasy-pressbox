---
id: "09928a65-ed49-45ac-a2ab-a32e5abff3b4"
type: "change"
title: "Let the website keep the settled weeks a build fetched"
slug: "let-the-website-keep-the-settled-weeks"
shortTitle: "Keep fetched weeks (core)"
summary: "The website fetches each week's results to write a prompt, then throws them away. This gives it a safe way to keep finished weeks, so a website-only league builds up real history."
intent: "Gap 2 of 4. The package's half; the website's half is in the fantasy-pressbox-dev PRD.\n\nWHAT WAS FOUND 2026-12-30\n- The command line saves every captured week. The website builds against a throwaway store and records only rankings or predictions and the reply, so its league file has no raw weeks, snapshots or trade values.\n- What that costs next year: no rivalry records, no season summary, and no record of the names teams went by. Scores can be fetched again; trade values and team names as of the week cannot.\n\nRULES FOR EVERY TASK\n- Saved history is never rewritten: no step edits, renames or drops a saved week, ranking, prediction or edition.\n- A fact that is not on file is reported as unavailable, never guessed.\n- Invented leagues, teams and IDs only, in code, tests and docs. Test against copies, never a real league folder.\n- src/core/index.mjs and everything it reaches stay free of node: imports (tests/core-purity.test.mjs)."
acceptanceCriteria:
  - "One core function moves settled weeks from a build's store into a league's store, and never replaces a settled week already there"
touches:
  - "2621e81a-fd89-4ddb-bd1d-0bf2c610e18e"
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "1de149b4-270d-4531-b535-694660e4f362"
---
