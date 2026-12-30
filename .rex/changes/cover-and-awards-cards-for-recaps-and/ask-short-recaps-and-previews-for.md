---
id: "98b4435b-6036-4aa2-a5fe-ccf30a463225"
type: "task"
title: "Ask short recaps and previews for headline and verdict lines"
slug: "ask-short-recaps-and-previews-for"
summary: "Short recaps and previews start with a headline, and the recap's awards post ends with a one-line verdict, so the new cards have words to show."
description: "READ FIRST: docs/plans/image-cards.md is the contract. Changes prompts/weekly-recap.md and prompts/weekly-preview.md inside <!-- length: short --> blocks only. The full-length prompts must stay byte for byte the same (tests/fixtures/full-prompts/, tests/edition-length.test.mjs). No code changes expected.\n\nRECAP OPENING. A line beginning HEADLINE: comes first, then the body as now. Ask for 60 characters, never more than 70. Follow the wording weekly-power-rankings.md uses for its opening. In the last round of a settled week the opening already has to name the champion first: say that the headline does it. The byes line, the graded record and the rest of the opening stay in the body.\n\nRECAP AWARDS POST. Its first line after the edition header is AWARDS and nothing else, then one line per award as now, any next-round games the playoff section asks for, and last the one closing sentence, now on a line beginning VERDICT:. Ask for 50 characters, never more than 60. It replaces the closing sentence; do not ask for both. Show the post's layout in a fenced example with made-up content, as the matchup post has. When the context gives no awards, the AWARDS line and the VERDICT: line still stand.\nA byes post must not have an AWARDS line, and byes do not go in the awards post.\n\nPREVIEW OPENING. A line beginning HEADLINE: comes first, then the body as now; 60 and 70. It names no result. With weekUnderway it goes by the points so far, and with previousWeekNotFinal it calls last week's scores \"so far\" or leaves them out.\n\nA WEEK THAT IS NOT FINAL (weekNotFinal). HEADLINE: and VERDICT: go by the scores so far: who leads, never who won, lost, advanced or is champion; the verdict is about what the week still has to settle.\n\nThe tables of limits and the sentence \"The limits are for matchup posts\" need the new parts. Labels start their own line and the text ends with that line, as elsewhere.\n\nTESTS (tests/edition-length.test.mjs): the short recap and preview ask for each new line with its two numbers, settled and unfinished, best ball and not; the full ones contain none of it and match the fixtures.\n\nAdd to the CHANGELOG's Unreleased section that these two prompt files changed, and that a league folder with its own copy keeps working without the new lines. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A short recap prompt asks for HEADLINE: in the opening, and an AWARDS line and VERDICT: in the awards post, with the contract's numbers"
  - "A short preview prompt asks for HEADLINE: in the opening"
  - "In a best ball week that is not final, both lines are told to go by the scores so far"
  - "The full-length and iMessage prompts are byte for byte unchanged"
  - "npm test passes"
priority: "high"
source: "ndx-capture: website feature request, cover and awards cards, 2026-12-30"
blockedBy:
  - "77fb956d-9be4-4abc-8c21-6cb927220bf3"
---
