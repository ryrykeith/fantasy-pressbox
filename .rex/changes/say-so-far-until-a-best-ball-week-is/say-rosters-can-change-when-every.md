---
id: "3375b3d9-49e0-4afa-b739-3aec932c88fa"
type: "task"
title: "Say rosters can change when every counted league is best ball"
slug: "say-rosters-can-change-when-every"
description: "Found by the website on 0.6.0. The rooting report ends with \"Lineups can change until kickoff\" even when every counted league is best ball, where nobody sets a lineup.\n\nREAD FIRST. src/rootingView.mjs (renderRootingHtml's footer, ROOTING_BEST_BALL_NOTE), src/rootingCommand.mjs (describeRootingReport), docs/best-ball.md.\n\nRULES\n- When at least one league is counted and every counted league has `bestBall: true`: \"Rosters can change until kickoff.\" on the saved page, and \"Rosters can change until kickoff, so run it again before the games.\" in the command's text.\n- With no best ball league, a mix, or no counted league: both outputs stay exactly as they are.\n- Decide it in one place that both outputs use. No field of the report changes, and nothing new is exported from src/core/index.mjs.\n\nTESTS. All best ball, mixed, none and no counted league, for the page and the text. The existing assertions stay as they are. The line still fits 100 columns.\n\nDOCS. docs/best-ball.md, where it describes the rooting report's words and in \"What the website sees\". CHANGELOG.md: add to \"## Unreleased\", making it at the top if there is none.\n\nInvented names, IDs and scores only. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "The page and the command's text say rosters when every counted league is best ball"
  - "Every other report keeps its exact wording"
  - "npm test passes"
priority: "medium"
source: "website session report on 0.6.0, 2026-12-27"
blockedBy:
  - "f0ccd489-e1ee-4c12-bb6f-aee4147905dc"
---
