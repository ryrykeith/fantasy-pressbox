---
id: "babb3aad-9bf1-4f39-b178-f2c8f81f81e2"
type: "task"
title: "Read that a Sleeper league is best ball, and say so in doctor"
slug: "read-that-a-sleeper-league-is-best"
description: "READ FIRST. docs/best-ball.md, \"Telling that a Sleeper league is best ball\". Sleeper sets league.settings.best_ball to 1; it can be 0 or missing. src/sleeper/rooting.mjs settingsLeftOut reads the raw field, and nothing else in src does.\n\nRULES\n- normalizeLeague (src/sleeper/normalize.mjs) returns `bestBall`, true when settings.best_ball is truthy, else false. Put it beside `medianGame`, with a comment in that style. src/espn/normalize.mjs returns false.\n- It is a field of the league, NOT of league.format: buildContext prints league.format whole, so a field there would change every prompt. No prompt or context changes in this task.\n- It is not a format type. FORMAT_TYPES, detectFormatType and every edition's `formats` stay as they are.\n- describeFormat (src/format.mjs) takes `bestBall` in its options and adds it to the label: \"Redraft, best ball (detected from Sleeper)\", \"Dynasty, best ball (declared)\". Without it the text is what it was. The doctor line in src/cli.mjs passes league.bestBall. That one line is the only change to src/cli.mjs: another branch is editing the file.\n- settingsLeftOut keeps leaving the league out, with the same code and sentence. Later tasks change that.\n\nTESTS. best_ball 1, 0, missing and null; a dynasty league (type 2) with best_ball 1 is still dynasty and bestBall true; an ESPN league is false; describeFormat with and without it, declared and detected; doctor prints it for a best ball league and prints an ordinary league as before; the pinned context fixtures are unchanged.\n\nDOCS. docs/sleeper-data.md: a short \"Best ball\" field note linking to docs/best-ball.md. docs/architecture.md where it describes medianGame on the league.\n\nInvented names, IDs and scores only. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A Sleeper league with settings.best_ball 1 has league.bestBall true, and every other league false"
  - "doctor names best ball on its Format line, beside the format type"
  - "No prompt or context changes for any league"
  - "npm test passes"
priority: "high"
source: "docs/best-ball.md, 2026-12-26"
---
