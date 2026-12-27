---
id: "327e7eec-add9-4d52-8c55-53153f959480"
type: "task"
title: "Refuse editions by the league's real format, not only the declared one"
slug: "refuse-editions-by-the-league-s-real"
description: "READ FIRST. src/edition.mjs: refuseOrdinaryEditionInGuillotineLeague and refuseSurvivalEditionWithoutEliminations. Both read config.leagueFormat before Sleeper is contacted, because an undeclared league can never be guillotine today. Detection will end that. This task makes the guards ready first. No Sleeper league is detected as guillotine yet, so no league gets a different edition.\n\nRULES\n- Follow refuseTankWatch and refuseFutureStock: a declared format is refused before Sleeper is contacted, and the resolved league.format.type is checked again once the league is open, before a week is captured or a file written.\n- Early, with nothing declared, neither guard refuses. After opening, a league that is not guillotine is refused a survival edition as now. That costs an undeclared league one extra read before the refusal.\n- grep src and setup.mjs for config.leagueFormat and decide each use. Known: catchUpEditions in src/cli.mjs has the league open, so it reads league.format.type. The help text's weekly routine has no league open, so it stays on the declared format.\n- Keep both checks in buildPrompt.\n\nTESTS. Pass a stub league whose resolved format is guillotine with nothing declared: preview, recap, rankings, preseason rankings and postseason are each refused, nothing is written, and catch-up builds none; the survival editions are allowed. Declared leagues are refused with no request, as today.\n\nDOCS. docs/architecture.md, where it says the declaration alone is enough.\n\nInvented names, IDs and scores only: no real league. CHANGELOG.md: add to the \"## Unreleased\" section, making it at the top if there is none. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A league whose resolved format is guillotine, with none declared, is refused every head-to-head edition before anything is written"
  - "A declared format is still refused before Sleeper is contacted"
  - "npm test passes"
priority: "high"
source: "docs/sleeper-data.md, 2026-12-26"
---
