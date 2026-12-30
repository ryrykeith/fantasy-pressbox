---
id: "422d443b-e3fb-444e-b12f-e71b8359a44f"
type: "change"
title: "Let a league say its losers bracket decides last place"
slug: "let-a-league-say-its-losers-bracket"
summary: "Some leagues play the losers bracket for last place, and Sleeper does not say so. A league can now declare it once, so its playoff previews and recaps can say what the game is for without hand-edited prompts."
intent: "Core treats a losers-bracket game's stakes as unknown and the prompts forbid mentioning last place. That stays the default. Two of the operator's leagues do play the losers bracket for last place, and their week 16 and 17 prompts had to be edited by hand.\n\nDECIDED 2026-12-30\n- One optional setting, off by default, that says both things at once: the losers bracket decides last place, and which way it runs. LOSERS_BRACKET_LAST_PLACE in the league's .env, with the value lower-score-advances or higher-score-advances. Empty or absent means off.\n- An .env key, like LEAGUE_FIRST_SEASON, because it is one value and that route already reaches setup, doctor and the league file.\n- The direction is never inferred from Sleeper. In both leagues the lower scorer advanced in every losers-bracket game so far, which is why the setting has to say it: Sleeper's w there is not the higher scorer.\n- Off builds the same prompts as today, byte for byte, at both lengths. On changes both lengths, since the operator's edits were to facts, not to layout.\n- The league file carries it as an optional key, written only when set. parseLeagueFile refuses unknown keys, so a file from a league that uses the setting cannot be opened by an older core; every other league's file still can.\n\nMust not hold up \"Cover and awards cards for recaps and previews\". Its second task needs that change's cards to exist."
acceptanceCriteria:
  - "With the setting on, the deciding game is called the last-place game in the preview and recap prompts and in the cards' label"
  - "With it off, every prompt and card is unchanged"
  - "Setup, doctor, export-league and import-league all keep the setting"
  - "Nothing reads the direction from Sleeper's bracket"
touches:
  - "2621e81a-fd89-4ddb-bd1d-0bf2c610e18e"
  - "44b18efd-6560-4493-bd64-2a9dc09b2cb3"
  - "ecd9940f-ee03-42a2-bf49-77fb5753005e"
priority: "medium"
source: "ndx-capture: website feature request item 6, 2026-12-30"
---
