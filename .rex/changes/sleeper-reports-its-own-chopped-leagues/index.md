---
id: "ba23a6fb-4080-4205-97d2-38f3a7feb27f"
type: "change"
title: "Sleeper reports its own Chopped leagues"
slug: "sleeper-reports-its-own-chopped-leagues"
summary: "Recognise a league Sleeper runs as Chopped, and take each week's elimination from Sleeper instead of working it out from scores."
intent: "Research: docs/sleeper-data.md, \"Chopped leagues, Sleeper's own guillotine\". Our code says no API can report a guillotine league. Sleeper does, for the ones it runs itself: settings.type 3, and each chopped team's week in roster.settings.eliminated. A type 3 league can also have eliminations turned off (settings.disable_elimination 1), and a league run by hand on an ordinary Sleeper league still reports nothing. DECIDED by the operator, 2026-12-26: detect guillotine when type is 3 and eliminations are on. A declared LEAGUE_FORMAT still wins. RECOMMENDED, not confirmed yet: for each week, config/guillotine.yml wins, then Sleeper's week, and scores with an emptied roster are used only where Sleeper runs no eliminations; every disagreement is printed and names both teams. Each task's first line says whether it waits for that answer. Best ball (.rex/changes/best-ball-leagues, another branch) is separate: a Chopped league can be best ball too."
acceptanceCriteria:
  - "doctor says when Sleeper runs a league as Chopped, and when its eliminations are turned off"
  - "A Chopped league with no declared format is covered as guillotine, and no head-to-head edition is built for it"
  - "Each chop in such a league comes from Sleeper, unless config/guillotine.yml names another team, and then both are named"
  - "A guillotine league run by hand reads exactly as it does today"
touches:
  - "95a2b33b-f430-41cc-9e40-94183aa38c80"
  - "c750f1eb-2d36-4204-9e92-47524cddc656"
  - "8e209368-ac6b-4401-aeda-a406c0cad065"
priority: "medium"
source: "noticed while researching best ball, 2026-12-26"
---
