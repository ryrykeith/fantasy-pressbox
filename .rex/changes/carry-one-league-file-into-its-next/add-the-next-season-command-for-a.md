---
id: "a0ea87d3-2337-4b02-a986-28b17ca7f6fb"
type: "task"
title: "Add the next-season command for a league folder"
slug: "add-the-next-season-command-for-a"
shortTitle: "next-season command"
summary: "One command moves a league folder to its new Sleeper ID, after finishing the old season and showing what will change."
description: "`fantasy-pressbox next-season <league id> [--recreated] [--yes]` in src/cli.mjs, over the core step.\n\nOrder matters: finish the old season first. When completed weeks are unsettled, offer catch-up through the OLD ID before anything changes; without a terminal, stop and name the command. Then print the plan and ask. On yes, write config/seasons.yml, then the .env last, changing only the lines that change: keep every other line, comment and key exactly as it is, and never print a key's value (src/lib/envText.mjs).\n\ndoctor: when the season on file is over and the provider reports it complete, say how to move to the next one. README and --help get a short section."
acceptanceCriteria:
  - "On a copy of an invented folder the command changes only .env and config/seasons.yml; every data/ and output/ file is identical"
  - "An unfinished season is caught up through the old ID first, or the command stops and says how"
  - "Other .env lines, comments and keys are untouched and no key value is printed (test)"
  - "Running it twice with the same ID changes nothing and says so"
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "1b57dd64-bdfd-46d2-b687-a2ea70791dc5"
---
