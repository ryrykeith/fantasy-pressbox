---
id: "422d443b-e3fb-444e-b12f-e71b8359a44f"
type: "change"
title: "Let a league say how its last place is decided"
slug: "let-a-league-say-its-losers-bracket"
shortTitle: "Let a league say how last place is decided"
summary: "Some leagues play the losers bracket for last place, and at least one settles it by total points between its bottom two teams across the playoff weeks. Sleeper says neither. A league can now declare it once, so its playoff previews, recaps and image cards can say what is at stake without hand-edited prompts."
intent: "Core treats a losers-bracket game's stakes as unknown and the prompts forbid mentioning last place. That stays the default. Two of the operator's leagues play the losers bracket for last place, and their week 16 and 17 prompts had to be edited by hand. A third settles last place outside Sleeper altogether.\n\nDECIDED 2026-12-30\n- One optional setting, off by default. LAST_PLACE in the league's .env, with one of three values. Empty or absent means off.\n  - losers-bracket-lower-score-advances: the losers bracket decides last place, and the team that scores less moves on toward it.\n  - losers-bracket-higher-score-advances: the same, and the team that scores more moves on.\n  - bottom-two-total-points: the two lowest regular-season finishers (11th and 12th of 12) add up their points over every playoff week, and the lower total finishes last. It does not matter whom Sleeper pairs them with, or that Sleeper gives one a bye: Sleeper scores a team on a bye too.\n- It was first planned as LOSERS_BRACKET_LAST_PLACE with the first two values. Renamed before anything was built, because the third has nothing to do with the losers bracket.\n- An .env key, like LEAGUE_FIRST_SEASON, because it is one value and that route already reaches setup, doctor and the league file.\n- The direction is never inferred from Sleeper. In both bracket leagues the lower scorer advanced in every losers-bracket game so far, which is why the setting has to say it: Sleeper's w there is not the higher scorer.\n- Off builds the same prompts as today, byte for byte, at both lengths. On changes both lengths, since the operator's edits were to facts, not to layout.\n- The league file carries it as an optional key, written only when set, and a file that holds it is schema version 2.\n- The operator chose to show the total-points battle on the cover cards, which needs one new field on recap-cover and preview-cover. The website has to accept it before 0.7.0.\n\nIts later tasks need the cards of \"Cover and awards cards for recaps and previews\" to exist."
acceptanceCriteria:
  - "With a losers-bracket value on, the deciding game is called the last-place game in the preview and recap prompts and in the cards' label"
  - "With bottom-two-total-points on, every playoff preview and recap says where the two teams' totals stand, and the cover cards carry it"
  - "With it off, every prompt is unchanged and no card says anything about last place"
  - "Setup, doctor, export-league, import-league and next-season all keep the setting"
  - "Nothing reads the direction from Sleeper's bracket"
touches:
  - "2621e81a-fd89-4ddb-bd1d-0bf2c610e18e"
  - "44b18efd-6560-4493-bd64-2a9dc09b2cb3"
  - "ecd9940f-ee03-42a2-bf49-77fb5753005e"
priority: "medium"
source: "ndx-capture: website feature request item 6, 2026-12-30"
---
