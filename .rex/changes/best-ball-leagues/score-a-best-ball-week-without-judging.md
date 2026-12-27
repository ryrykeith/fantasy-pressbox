---
id: "738a4cea-5188-4097-89f4-7cf6bb402bb0"
type: "task"
title: "Score a best ball week without judging lineups nobody set"
slug: "score-a-best-ball-week-without-judging"
description: "WAITS FOR THE OPERATOR: they have not confirmed that best ball is a setting (league.bestBall) and not a fourth format. Do not start until they have.\n\nREAD FIRST. docs/best-ball.md, \"What Sleeper sends before, during and after a week\" and \"What goes wrong today\". analyzeWeek (src/analysis/week.mjs) works out potentialPoints, lineupEfficiency and optimalLineup per team, and the awards benchPain, managerOfTheWeek and lineupMalpractice. In a settled best ball week every team is at 100% with 0 left, so those awards go to whoever sorts first. During a week Sleeper's starters and points are a placeholder's, and they accuse teams of leaving 44 points on the bench.\n\nRULES, when league.bestBall is true\n- A settled week: starters and points are Sleeper's, which are the best lineup. No side has potentialPoints, lineupEfficiency or optimalLineup, and the three awards are absent, not null. benchHighlights stays: they are points that did not count, not a mistake anyone made.\n- An unsettled week: the lineup and points are the best lineup so far, from every player's points (bestLineup). Mark the analysis so an edition can say it is not final. Use the settled test the pipeline already has; do not write another.\n- When the best lineup so far cannot be worked out (a player with no position on file), say so with a reason. Never fall back to the placeholder.\n- Results, margins, scoring order and team of the week follow from those points.\n- Sleeper reports only the current setting, and a league can switch in mid-season. Save bestBall in the snapshot's `league` (src/pipeline.mjs, beside detectedFormat). A saved week that says which it was is read that way. One saved before this field is read with the league's current setting. Snapshots are never rewritten: when one from a best ball league still holds the three awards and the efficiency fields, take them out as it is read, the way withLegalBenchPain corrects an old award.\n- asOfWeek's season potentialPoints: a best ball week adds the team's points, since they are the same number on Sleeper.\n- A guillotine league can be best ball too. The elimination ledger must read settled weeks as before.\n\nTESTS. A settled week, one under way, one with an unknown player, a guillotine best ball week, an old snapshot, a snapshot saved under the other setting; an ordinary league's analysis unchanged.\n\nDOCS. docs/architecture.md and the award list in docs/editorial-model.md.\n\nInvented names, IDs and scores only. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "No best ball week carries an efficiency, a potential-points figure or an award for setting a lineup"
  - "During a week each best ball team's points are its best lineup so far, never Sleeper's placeholder total"
  - "A saved best ball week is read without those fields, and its file is unchanged"
  - "An ordinary league's week is unchanged"
  - "npm test passes"
priority: "medium"
source: "docs/best-ball.md, 2026-12-26"
blockedBy:
  - "babb3aad-9bf1-4f39-b178-f2c8f81f81e2"
  - "38aa4f64-f9bc-4eb4-9bba-b0f5cef6536b"
---
