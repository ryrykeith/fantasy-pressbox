---
id: "a219147c-1622-47e0-b075-9785a8c4f029"
type: "change"
title: "Cover and awards cards for recaps and previews"
slug: "cover-and-awards-cards-for-recaps-and"
summary: "The opening post of a recap or preview and the recap's awards post get image cards, so every important post in a short edition can be shared as a picture."
intent: "replyCards makes cards only for games in previews and recaps, so the opening and closing posts have no image. This adds three card kinds: recap-cover, recap-awards and preview-cover. The website has drawn the first two; the preview cover is not drawn yet.\n\nRULES THAT STAY THE SAME\n- Short, non-iMessage editions only. Full-length prompts stay byte for byte the same (tests/fixtures/full-prompts/).\n- Every number and team comes from cardFacts, context or the JSON block, never from prose. Unknown is null, never guessed and never 0.\n- Text is never cut. Over the limit gives an over_length note and the full text.\n- Additive only: existing card kinds, fields and note codes keep their meaning. An older reply does gain missing_label notes for the lines it never had.\n- Pure and browser-safe. Names and reply text are untrusted plain text, read in linear time.\n- Tests and examples use invented leagues, teams and players.\n\nDECIDED ON REVIEW, 2026-12-30 (different from the website's request)\n1. A cover or awards card is made only when at least one post in the reply was matched to one of this week's games. Otherwise there are no cards and status is none. A recap has no JSON block to vouch for it, so last week's reply pasted by mistake would put its headline over this week's scores.\n2. The opening is looked for only above the first post matched to a game, and never in a post that carries a game post's full set of labels. A recap's game posts have a HEADLINE too, so \"the unmatched post with a HEADLINE\" alone would take a game post with a misspelled team for the opening.\n3. The awards post is found by a line that says only AWARDS, before posts are matched to games. Its new VERDICT line would otherwise make it look like a game post.\n4. Award roster ids stay out of the prompt. Award facts go into the context as they are, so adding ids there would change full-length prompts.\n5. nextRound is also null in an unfinished week: nobody has advanced yet.\n6. notFinal is true for any week the provider has not scored, in every league, not only best ball. Prompts keep saying \"so far\" only where they do now (best ball, weekNotFinal).\n7. cardFacts saved by an earlier version gives the cards it gave before and none of the new ones: it cannot say what is unknown.\n\nShips in 0.7.0. The losers-bracket last-place setting is a separate change and must not hold this one up; until it lands, label is null for every losers-bracket game."
acceptanceCriteria:
  - "A short recap reply gives a recap-cover and a recap-awards card, and a short preview reply gives a preview-cover, beside the game cards it gave before"
  - "Every number and team on the new cards comes from league data, also when two teams share a name"
  - "Full-length prompts are byte for byte the same as in 0.6.1"
  - "A reply that matches none of the week's games gives no cards and status none"
  - "docs/plans/image-cards.md describes all three kinds, and its samples are what replyCards returns"
touches:
  - "726d4eea-6cc3-4314-ab26-e30038011712"
  - "ecd9940f-ee03-42a2-bf49-77fb5753005e"
priority: "high"
source: "ndx-capture: website feature request, cover and awards cards, 2026-12-30"
---
