---
id: "627f8b86-a9b3-4818-a830-1b0169530b6a"
type: "change"
title: "Remember last season in this season's editions"
slug: "remember-last-season-in-this-season-s"
shortTitle: "Season summary"
summary: "Saves a short record of each finished season (champion, standings, best and worst calls, storylines) and lets next season's editions refer to it, if the league wants that."
intent: "Gap 3 of 4.\n\nWHAT WAS FOUND 2026-12-30\n- Only rivalry records read earlier seasons. Rankings, predictions, renames and movement read the current season alone.\n- prompts/system.md tells the model \"Nothing from an earlier season is on file\", always. src/promptContext.mjs#leagueAgeNote says the same, and the note for a missing previous ranking calls it \"the first Fantasy Pressbox edition for this league\". In a second covered season both are untrue.\n- Feeding the model a whole year of saved weeks would be far too long, so editions read a short summary instead.\n\nFacts and opinions stay apart: everything computed comes from saved data with its source; storylines are the operator's own words, declared as rivalries are.\n\nRULES FOR EVERY TASK\n- Saved history is never rewritten: no step edits, renames or drops a saved week, ranking, prediction or edition.\n- A fact that is not on file is reported as unavailable, never guessed.\n- Invented leagues, teams and IDs only, in code, tests and docs. Test against copies, never a real league folder.\n- src/core/index.mjs and everything it reaches stay free of node: imports (tests/core-purity.test.mjs).\n\nLeague file version (decided 2026-12-30): serializeLeagueFile writes the LOWEST version that can hold the file, so a league that uses nothing new stays openable by 0.6.1 and by the website until its core copy moves. In memory a file is always the current version. A new key or kind of history needs a version above 1, is left out of the file while it is empty or unset, and only a file that really holds it is written at the higher version. The season rollover change added version 2 (league.seasonIds). The season summary and voice changes add to version 2 only if they ship in the same release; if version 2 has already been published, they take version 3."
acceptanceCriteria:
  - "A finished season has one short summary, built from saved data, that travels in the league file"
  - "With a summary on file and the setting on, next season's editions may refer to last season, using only what the summary says"
  - "With no summary, or the setting off, no edition describes an earlier season"
amends: [{"target":"c5f22246-ed61-4541-a8de-b4ee08180f50","delta":"added","summary":"Remember last season in this season's editions","criteria":{"add":[{"id":"c1","text":"The system shall ensure that every computed fact in a season summary comes from saved or provider data, and anything missing is listed as missing."},{"id":"c2","text":"The system shall ensure that an edition states nothing about an earlier season that is not in its summary."},{"id":"c3","text":"The system shall ensure that a league can turn references to last season off."}]},"proposed":"Each finished season leaves a short summary built from saved data, and the next season's editions may refer to it, using only what it says, when the league wants them to.","under":"9590f2d2-5844-4b92-8cd8-2fbc4256647a","title":"Last season, remembered","type":"capability"}]
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "1de149b4-270d-4531-b535-694660e4f362"
  - "09928a65-ed49-45ac-a2ab-a32e5abff3b4"
---
