---
id: "bb4cc080-5276-4c43-90c7-aa2ee5efe9f6"
type: "task"
title: "Make the recap and preview cover cards"
slug: "make-the-recap-and-preview-cover-cards"
summary: "Turns the opening post of a recap or preview into a cover image card with every score or matchup of the week."
description: "READ FIRST: docs/plans/image-cards.md is the contract. If the code makes part of it impossible, stop and say so. Extends src/replyCards.mjs (recapCards, previewCards, gameCards) with recap-cover and preview-cover. The cover comes first in cards.\n\nFINDING THE OPENING, as the contract says. The traps:\n- A recap's game posts carry HEADLINE and VERDICT. One whose team name is misspelled matches no game, and must not become the cover.\n- Look only above the first post matched to a game, so posts are matched before the opening is chosen.\n- The opening makes no unknown_team note of its own.\n- No post matched to a game: no cover, no new note beyond the ones that already say which games were not matched, and status none.\n- cardFacts from an earlier version, without the new keys: the same cards and notes as before, no cover.\n\nLIMITS: headline 70 for both, through checkPart. An older reply gives headline null and a missing_label note. When the whole opening is missing, the note has post null and field headline, as rankings does.\n\nEXISTING TESTS build openings with no HEADLINE and expect no notes. Give those fixtures a HEADLINE instead of loosening the assertions, and keep one old reply as a test of its own. Card positions in existing tests move by one where they index cards directly.\n\nTESTS (tests/reply-cards-games.test.mjs): the contract's two samples through contractSample; a regular-season week; a semifinal with a bye; a final week with placings; an unfinished week; a tie; no recorded picks; a 14-team league with all seven games; two teams with the same name (their game has no recap card, but the cover lists it with the right roster ids); a game the reply skipped is still on the cover; a misspelled first game post is not taken for the opening; last week's reply gives none; an old reply; an over-long headline kept whole; a preview already underway; hostile text still read in linear time (extend the existing test). Invented names only.\n\nAdd to the CHANGELOG's Unreleased section. Run the whole npm test, core-purity included. Commit. Do not push."
acceptanceCriteria:
  - "A short recap reply gives a recap-cover and a short preview reply a preview-cover, shaped as in the contract"
  - "The cover lists every game of the week, also one the reply skipped"
  - "A misspelled game post is never the cover"
  - "A reply that matches no game gives status none and no cards"
  - "An old reply gets its cover with headline null and one missing_label note"
  - "Existing cards are unchanged field for field"
  - "npm test passes"
priority: "high"
source: "ndx-capture: website feature request, cover and awards cards, 2026-12-30"
blockedBy:
  - "91e05307-f85b-48d7-90c7-3c336494c814"
---
