---
id: "180b1095-b6c2-425d-be38-d67a5ac6d4db"
type: "task"
title: "Save the reply of every edition, not only rankings and previews"
slug: "save-the-reply-of-every-edition-not"
shortTitle: "Save every edition's reply"
summary: "Recaps, trade reports and other editions are kept in the league file too, so past writing can be read again and used as voice samples."
description: "record accepts every edition. For one with no block to file, it saves the reply with store.saveEdition and files nothing else. Keep the two ideas apart in src/options.mjs: `recordable` still means \"files a block for next week\"; add a second field for \"its reply can be saved\". Preview and ranking replies keep today's rules: a pasted reply with no block is refused.\n\n--generate saves the reply too. recordEdition returns what it did, so a surface can say \"saved\" or \"recorded\".\n\nCheck: one trade report per week per file name (week-<n>-trade-report), and a five-year plan is for one team, so a second team's plan in the same week replaces the first. Decide, and say so in the command's output when a saved reply is replaced.\n\ninspectLeague and doctor show saved recaps. Update README and --help."
acceptanceCriteria:
  - "record --task recap saves the reply and changes no rankings or predictions"
  - "A ranking or preview reply with no block is still refused"
  - "catch-up no longer lists a week as missing its recap once the recap is saved"
  - "Replacing a saved reply is reported"
priority: "medium"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "c4f5eacd-ad77-4528-9699-9d6fd9b45045"
---
