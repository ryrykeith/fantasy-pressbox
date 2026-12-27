---
id: "a8eccf2b-8162-4918-b28b-211c08caaa81"
type: "task"
title: "Trades, pickups and long-range reports in a best ball league"
slug: "trades-pickups-and-long-range-reports"
description: "DECIDED (operator, 2026-12-26): best ball is a setting beside the format (league.bestBall), not a fourth format.\nImage cards (0.5.0) are on main and merged into this branch. Prompts now have a short and a full layout (`<!-- length: -->`): every rule here holds in both.\n\nREAD FIRST. docs/best-ball.md, \"Edition by edition\". Three things are wrong for a best ball league. (1) src/tradeFit.mjs calls a trade that changes no projected starter a depth move, and prompts/trade-report.md says it has not improved the lineup. In best ball that player can count any week. (2) src/analysis/rosterWindow.mjs, byeExposure.mjs and fiveYearPlan.mjs read today's team.starterIds as the team's starters. There it is a placeholder. (3) Sleeper can switch trades and pickups off (settings.disable_trades and disable_adds, both 1 in the best ball league checked), and nothing reads either.\n\nRULES\n- normalizeLeague returns `tradesOff` and `pickupsOff`, true only for 1. They hold in any league, not only best ball. The trade and waiver reports say so when there is nothing to report because of it. A move already made is still reported. Tank watch and the rankings do not suggest a trade or a pickup when it is off.\n- Trade fit in a best ball league: keep the projected lineup before and after, and call the rest of the roster depth that can score. No depthMove judgement. Trade cards (src/cardFacts.mjs tradeFacts) keep their fields and shapes.\n- rosterWindow, byeExposure and fiveYearPlan in a best ball league: the starters are the best legal lineup by points scored over the weeks each already reads, named as that. With no scored weeks they are not known, and the field says so. Never the placeholder.\n- Tank watch: a team cannot lose on purpose by benching players. On Sleeper max points-for equals points-for here, so an order by either is the same.\n\nTESTS. Each of those for a best ball and an ordinary league; trades off with and without a trade already made.\n\nDOCS. docs/sleeper-data.md for the two settings, docs/architecture.md.\n\nInvented names, IDs and scores only. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "No report reads today's starters list for a best ball league"
  - "A trade for depth in a best ball league is not called a move that changes nothing"
  - "A league with trades or pickups off is told so, and is not advised to make one"
  - "An ordinary league with both on is unchanged"
  - "npm test passes"
priority: "medium"
source: "docs/best-ball.md, 2026-12-26"
blockedBy:
  - "babb3aad-9bf1-4f39-b178-f2c8f81f81e2"
  - "38aa4f64-f9bc-4eb4-9bba-b0f5cef6536b"
---
