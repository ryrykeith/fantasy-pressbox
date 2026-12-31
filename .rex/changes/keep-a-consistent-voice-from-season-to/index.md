---
id: "2b345811-930e-4e44-b6f3-e74996458789"
type: "change"
title: "Keep a consistent voice from season to season"
slug: "keep-a-consistent-voice-from-season-to"
shortTitle: "Voice guide and saved recaps"
summary: "Lets a league describe its publication's voice and give a few sample passages, so writing sounds the same in every chat and every season. Also saves recaps and reports, which are lost today."
intent: "Gap 4 of 4.\n\nWHAT WAS FOUND 2026-12-30\n- The only voice settings are tone (a word or two) and roast_intensity. No prompt includes any earlier writing.\n- record files previews and rankings only (RECORDABLE_TASKS). Recaps, trade reports and the rest are not in the league file. The league file already accepts any edition's reply under editions, and catch-up already looks for a saved recap.\n\nRULES FOR EVERY TASK\n- Saved history is never rewritten: no step edits, renames or drops a saved week, ranking, prediction or edition.\n- A fact that is not on file is reported as unavailable, never guessed.\n- Invented leagues, teams and IDs only, in code, tests and docs. Test against copies, never a real league folder.\n- src/core/index.mjs and everything it reaches stay free of node: imports (tests/core-purity.test.mjs).\n\nLeague file version (decided 2026-12-30): serializeLeagueFile writes the LOWEST version that can hold the file, so a league that uses nothing new stays openable by 0.6.1 and by the website until its core copy moves. In memory a file is always the current version. A new key or kind of history needs a version above 1, is left out of the file while it is empty or unset, and only a file that really holds it is written at the higher version. The season rollover change added version 2 (league.seasonIds). Release (owner, 2026-12-30): one release, 0.7.0, carries this work and the cover and awards cards (branch feat/nifty-bose-d83cce). The last-place setting planned there, settings.lastPlace (LAST_PLACE in .env), shares version 2: version 2 means \"names earlier seasons' league IDs, or declares last place\". The season summary and voice changes add to version 2 only if they are also in 0.7.0; after 0.7.0 is published they take version 3. SETTLED 2026-12-30: 0.7.0 is published, and version 3 (season summary, storylines) is merged but not released. settings.voice shares version 3, because the season summary and the voice ship in one release. Version 3 then means: a season has a summary, or storylines or a voice are declared."
acceptanceCriteria:
  - "A league's voice guide and samples reach every edition's prompt and travel in the league file"
  - "Every edition's reply can be saved in the league file"
amends: [{"target":"61f6cf12-8580-43e0-941a-9e99140e05dd","delta":"added","summary":"Keep a consistent voice from season to season","criteria":{"add":[{"id":"c1","text":"The system shall ensure that a declared voice reaches every edition's prompt."},{"id":"c2","text":"The system shall ensure that sample passages are used for style only, never as facts."}]},"proposed":"A league can declare how its publication sounds, with a short guide and sample passages, and every edition is written in that voice, in any season.","under":"9590f2d2-5844-4b92-8cd8-2fbc4256647a","title":"A consistent voice","type":"capability"}]
touches:
  - "ecd9940f-ee03-42a2-bf49-77fb5753005e"
priority: "medium"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "627f8b86-a9b3-4818-a830-1b0169530b6a"
---
