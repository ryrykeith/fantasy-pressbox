---
id: "054e679c-345d-41cb-b854-3948af4e29b4"
type: "task"
title: "Add the length option and the short rankings layout"
slug: "add-the-length-option-and-the-short"
description: "READ FIRST. The contract is docs/plans/image-cards.md; follow it exactly, and if the code makes part of it impossible, stop and say so instead of changing it. \n\nOPTION. src/options.mjs: length, --length, short or full, default short, for rankings, preview, recap and trade-report, and read by catch-up. Refuse any other value by name. imessage always builds full. Per run only: do not touch the league file. In this task only rankings has a short layout; the other three build full until their own tasks land, and must not claim to be short.\n\nPROMPT BLOCKS. Add length blocks to src/promptTemplate.mjs, in the style of the format blocks: one for short, one for full, malformed markup refused. They must be able to sit beside format and if blocks. Do not write a second prompt file: the playoff, rivalry and draft rules would drift apart. context.length is \"short\" on a short edition and absent on a full one.\n\nFULL IS UNCHANGED. Before editing a prompt, save what full builds today as a fixture, for each league format, and test that full still equals it byte for byte.\n\nSHORT RANKINGS. The layout is in the contract. Replace the list of what each post must cover, rather than adding to it: 200 characters cannot hold a roster core, a result, a case for and a case against. Ask for less than each limit (about 160 for the body, 50 for VERDICT), since writers run over. Drop the tiers post, correct the x/total example and every other mention of tiers. Keep the JSON block, movement, first-edition, skipped-week and catch-up rules.\n\nCUSTOM PROMPTS. A league folder with its own prompt file has no length blocks. It builds full, context.length stays absent, and the CLI says why in one line.\n\nTESTS. The option on the CLI, in --help and through editionOptions; the default; full equal to the fixture; short rankings for dynasty and redraft; a custom prompt file; imessage; catch-up with each length. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "--length accepts short and full, defaults to short, and is listed in OPTIONS for the four editions"
  - "A full edition's prompt is byte for byte the one built before this change"
  - "A short rankings prompt states the contract's labels and limits and asks for no tiers post"
  - "A custom prompt file builds full and the CLI says so"
  - "npm test passes"
priority: "high"
source: "website feature request, image cards, 2026-12-26"
blockedBy:
  - "5dddd235-6752-4046-8ff3-a17bb3bce5c4"
---
