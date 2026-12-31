---
id: "c87cc74c-e0e2-4ade-ab1c-2a9ca4f2f5cd"
type: "task"
title: "Write every edition in the declared voice"
slug: "write-every-edition-in-the-declared"
shortTitle: "Voice in the prompts"
summary: "Every prompt carries the league's voice guide and samples, with clear rules that samples set the style and never supply facts."
description: "context.editorial.voice for every edition, and one section in prompts/system.md:\n- Match the samples' rhythm, sentence length and attitude. Never copy a sentence, or a team, player, score or joke from them: they are about other weeks.\n- The house rules win over the guide: roast decisions and not people, banned phrases, length limits, and the facts rules.\n- tone and roast_intensity still apply. Where the guide disagrees, the guide wins on style and roast_intensity wins on how hard.\nMark where the guide and samples begin and end, so their text is read as quoted material and not as instructions.\n\nWithout a declared voice, prompts are byte for byte as today. Print the characters the voice adds in the run's output. Before finishing, build one real preview prompt from invented data with and without a voice, and put both sizes in the task's log."
acceptanceCriteria:
  - "Every edition's prompt carries the voice when one is declared, and is unchanged when none is"
  - "The prompt says samples are for style only and that the house rules win"
  - "A sample holding text aimed at the model stays inside its marked section (test)"
priority: "medium"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "727f174d-be00-46db-8200-5f328f5fb35a"
  - "c9995f84-6a11-4ba9-ba39-bd5eb6f2b2c6"
---
