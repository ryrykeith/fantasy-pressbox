---
id: "fa0b0291-1fb8-4cd5-86cf-798a495d2371"
type: "task"
title: "Preview a best ball matchup without a lineup"
slug: "preview-a-best-ball-matchup-without-a"
description: "WAITS FOR THE OPERATOR: they have not confirmed that best ball is a setting (league.bestBall) and not a fourth format. Do not start until they have.\nWAITS FOR feat/image-cards to be on main and merged into this branch: it changes the same prompts and src/promptContext.mjs.\n\nREAD FIRST. docs/best-ball.md. The preview context (src/promptContext.mjs buildContext, upcomingMatchups) lists each team's `starters`, and prompts/weekly-preview.md says to name players only from them. In a best ball league those are a placeholder.\n\nRULES, when league.bestBall is true\n- No `starters` before kickoff. Each team gets `likelyToCount`: the best legal lineup by points per game played this season, one compact line a player, with the number and what it is. A player on bye or listed Out is not in it. When there is nothing to work from (week 1), the field is absent and `unavailable` says why.\n- Once the week has begun: `pointsSoFar` is the best lineup so far, and the lines show who is in it now. Say it can still change, even for a player who has finished: someone may outscore him.\n- The context says once, in words, that lineups set themselves in this league. Only best ball contexts have it, so other leagues' prompts do not change.\n- The prompt gets a conditional section (the `<!-- if: -->` kind) with that rule: nobody chose these players, nobody is benched or started, and likelyToCount is what they have averaged, never a prediction that they will count. The short layout from feat/image-cards gets it too.\n- Check the reply reader and the preview cards still work with no `starters`.\n- A past week's preview gives no lineup: Sleeper's saved one is the answer to the week, and would give the result away.\n\nTESTS. Before kickoff, under way, week 1, a past week, an ordinary league unchanged; the prompt names the field it is given.\n\nDOCS. docs/prompt-design.md. README, where it describes the preview.\n\nInvented names, IDs and scores only. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A best ball preview never prints Sleeper's starters list before the week is settled"
  - "Points so far are the best lineup so far and are called not final"
  - "A past week's preview does not reveal who counted"
  - "An ordinary league's preview prompt is unchanged"
  - "npm test passes"
priority: "medium"
source: "docs/best-ball.md, 2026-12-26"
blockedBy:
  - "738a4cea-5188-4097-89f4-7cf6bb402bb0"
---
