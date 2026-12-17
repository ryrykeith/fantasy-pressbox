---
id: "b36d9dee-c87d-41aa-8837-ca7ac23a5f7d"
type: "change"
title: "Pass prompts and default config in as text"
slug: "pass-prompts-and-default-config-in-as"
intent: "READ FIRST (2026-10-13, after ESPN merged to main as #8): Owner decisions 2026-10-13: core supports ESPN on the IMPORT route only (the cookie fetch stays CLI-only, like --generate); a league file STRIPS member IDs, owners[] and first/last names from saved ESPN pages.\n- loadByeWeekTable has three callers now, all in src/pipeline.mjs (around lines 146, 364 and 605); the first is the ESPN week reader's lazy byeWeeks function. All three take the loaded assets.\n- config/bye-weeks.2026.yml was regenerated from nflverse (header only). Its asset path is unchanged.\n\npromptContext.mjs reads prompts/*.md from PACKAGE_ROOT, with workspace overrides. config.mjs reads config/editorial.yml, rankings.yml and bye-weeks.<season>.yml from disk.\n\n- Add loadAssets(readText), where readText(path) returns a package file's text by its path from the package root, e.g. 'prompts/system.md'.\n- The CLI's readText reads the disk and keeps workspace prompt overrides. The website's fetches the same file from jsDelivr at the pinned version.\n- buildPrompt, systemPromptOnly, taskPromptOnly and loadByeWeekTable take the loaded assets instead of reading files."
acceptanceCriteria:
  - "No module on core's path calls readFileSync or existsSync"
  - "Workspace prompt overrides still win, and describePromptOverrides still reports them"
  - "A test builds every edition's prompt from an in-memory asset map, and it matches the disk-loaded prompt exactly"
  - "A missing file's error still names it, as 'Missing prompt file: prompts/<file>' does today"
touches:
  - "6e0579cb-bfd4-49d2-a7ea-43f7d6cdbf82"
priority: "high"
run: {"tier":"standard","models":{"claude":"claude-sonnet-5-5"}}
---
