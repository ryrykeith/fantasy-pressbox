---
id: "a0ea87d3-2337-4b02-a986-28b17ca7f6fb"
type: "task"
title: "Add the next-season command for a league folder"
slug: "add-the-next-season-command-for-a"
shortTitle: "next-season command"
summary: "One command moves a league folder to its new Sleeper ID, after finishing the old season and showing what will change."
description: "`fantasy-pressbox next-season <league id> [--recreated] [--yes]` in src/cli.mjs, over the core step.\n\nOrder matters: finish the old season first. When completed weeks are unsettled, offer catch-up through the OLD ID before anything changes; without a terminal, stop and name the command. Then print the plan and ask. On yes, write config/seasons.yml, then the .env last, changing only the lines that change: keep every other line, comment and key exactly as it is, and never print a key's value (src/lib/envText.mjs).\n\ndoctor: when the season on file is over and the provider reports it complete, say how to move to the next one. README and --help get a short section.\n\nCORRECTED 2026-12-30, after the core step landed (src/nextSeason.mjs). Where this differs from the text above or the first criterion, this wins:\n- Use planNextSeason and applyNextSeason; print plan.notes. Do not repeat their checks. Write only what differs between the folder's settings and the moved file.\n- .env lines that may change: the league ID, and the season, week and first-season keys when the plan clears or sets them (a cleared key is emptied or its line removed, the rest of the file byte for byte). Nothing else.\n- Declared eliminations are the season's. When config/guillotine.yml declares any, rename that file to config/guillotine.<old season>.yml, so the operator keeps their list and nothing reads it; refuse before writing anything if that name is taken. When it declares none, leave it alone. Say in the plan that it will be renamed.\n- Order of writes: config/seasons.yml, then the guillotine rename, then .env last. If the command is interrupted, running it again must finish the move, not refuse or record a wrong ID.\n- An existing config/seasons.yml keeps its comments and other lines; add the new line only.\n- ESPN keeps its ID: \"next-season\" with no ID moves only the season. On ESPN_ROUTE=fetch pass the opened league as \"opened\". Never put a cookie or member ID in output.\n- --yes skips the question, not a refusal. Without a terminal and without --yes, print the plan, change nothing and say how to go on.\n- Tests use invented leagues and temporary folders only. Do not read or write anything under the home folder's leagues. Do not bump the version or edit CHANGELOG.md."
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
