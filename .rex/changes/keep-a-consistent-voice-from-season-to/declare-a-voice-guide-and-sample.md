---
id: "727f174d-be00-46db-8200-5f328f5fb35a"
type: "task"
title: "Declare a voice guide and sample passages"
slug: "declare-a-voice-guide-and-sample"
shortTitle: "Voice guide and samples"
summary: "A short description of how the publication should sound, plus up to three sample passages, saved with the league."
description: "In a league folder: config/voice.md, plain text because src/lib/yaml.mjs has no multi-line strings. Everything before the first \"## Sample\" heading is the guide; each \"## Sample\" section is one passage. In the league file: settings.voice = { guide, samples: [] } or null.\n\nLimits: guide 1,000 characters, up to 3 samples of 800 characters each. Read through src/lib/safeInput.mjs; a refusal names the section and never repeats its text. The package ships a commented example that declares nothing. export-league, import-league and migrate carry it. doctor says whether a voice is declared and how long it is.\n\nSamples are chosen by the operator. Nothing is picked automatically from saved editions."
acceptanceCriteria:
  - "config/voice.md round-trips through export-league and import-league, and migrate copies it"
  - "An over-long guide, a fourth sample and an over-long sample are each refused without repeating the text"
  - "A league with no voice.md has settings.voice null, and the shipped example declares nothing"
priority: "medium"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "c4f5eacd-ad77-4528-9699-9d6fd9b45045"
---
