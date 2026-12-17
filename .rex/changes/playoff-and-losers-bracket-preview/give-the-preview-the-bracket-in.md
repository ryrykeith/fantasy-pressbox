---
id: "0076bbca-6e77-4d5f-a9d1-859f1e127028"
type: "task"
title: "Give the preview the bracket in playoff weeks"
slug: "give-the-preview-the-bracket-in"
summary: "Make the Thursday preview read like a playoff preview: elimination games first, byes named, losers bracket kept separate, picks still recorded and graded."
description: "Depends on: Work out the week's bracket games, byes and stakes. In a week at or after playoffWeekStart with a bracketWeek result, src/promptContext.mjs adds context.bracket (round, roundsTotal, byes, eliminated, unknowns) and gives each entry of upcomingMatchups its bracket, round label, stakes, both seeds and who the winner meets next. context.unpairedTeams today is bare roster ids (week 15 of an operator league showed [1,2,4,12]); in every week, playoff or not, list them as team names, and in a playoff week say for each whether it has a bye or is out. prompts/weekly-preview.md gains a playoff section, used only when context.bracket is present: lead with winners-bracket elimination games and the stakes; give each bye a short line naming who it waits for; put losers-bracket games in their own section and never call them playoff games; while the losers bracket's stakes are unknown, describe those games without saying what winning or losing earns; do not invent prize, payout or draft consequences the context does not state (the rookie draft order comes from config/rookie-draft.yml, which may ignore the losers bracket). The machine-readable predictions block is unchanged, one pick per game in both brackets, so record --task preview and the recap's grading keep working: add a test that records a playoff-week preview reply and grades it against that week's scores. README: one paragraph under the weekly routine saying the preview covers the bracket in playoff weeks; CHANGELOG is left for the release PR."
acceptanceCriteria:
  - "A playoff-week preview context carries bracket, per-game stakes and seeds, and unpairedTeams as names with bye or out"
  - "A regular-season preview's context is unchanged apart from unpairedTeams being names"
  - "prompts/weekly-preview.md's playoff section keeps losers-bracket games apart and makes no claim about their stakes while they are unknown"
  - "A recorded playoff-week preview is graded by the recap like any other week"
  - "Building the week 15 preview against a copy of a league folder produces a prompt naming the byes and the elimination games"
priority: "high"
source: "operator review session 2026-12-17"
blockedBy:
  - "bd900d8e-380d-4a70-8cae-1720af72c3bf"
---
