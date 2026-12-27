---
id: "84df9da7-3dff-4f4d-99c8-880e57ba8af8"
type: "change"
title: "Lineup facts an edition can trust"
slug: "lineup-facts-an-edition-can-trust"
summary: "Bench pain names only a swap the league's slots allow, and a preview carries each team's starters, plus the points so far when the week has already begun."
intent: "Two lineup problems seen in week 16 previews. (1) awardFacts.benchPain pairs a team's best bench player with its lowest starter whatever their positions, so a one-QB league was told a benched QB replaced a running back. (2) prompts/weekly-preview.md asks for the players who decide each game, named from the rosters, but the preview context has never held a roster or lineup (true since the first commit; no test or doc says it was meant). Only this week's scores were left out on purpose, because before kickoff they are zeros. Once the first game is played the CLI warns that the week has scores, but the writer is told no game has been played."
acceptanceCriteria:
  - "Bench pain never names a swap the league's starting slots do not allow, including in weeks already saved"
  - "A preview names players only from lineups the context gives it"
  - "A preview built after the week's first game says so and gives the points so far"
touches:
  - "51db802a-5bbd-4092-a03b-cf2cd60d8330"
priority: "high"
source: "week 16 previews on real leagues, 2026-12-24"
---
