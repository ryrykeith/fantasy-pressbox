---
id: "fac74678-297c-4444-a7c8-65375df320ad"
type: "change"
title: "Short replies that can be drawn as image cards"
slug: "short-replies-that-can-be-drawn-as"
summary: "Rankings, previews, recaps and trade reports get a short layout by default, and core turns a short reply into data the website can draw as images."
intent: "One reply should work as text and as images. The AI writes short posts in a fixed layout, and league data supplies every number, so an image cannot carry a wrong score. The full contract, with a sample of each card, is docs/plans/image-cards.md. The operator accepted two choices on 2026-12-26: short is the default everywhere, the CLI included, and short rankings have no tiers post. This ships as a minor release because the default changes. START ONLY AFTER the \"Lineup facts an edition can trust\" change and \"Records that count every result\" are on main: the preview cards read the starting lineups the first one adds."
acceptanceCriteria:
  - "A short edition is the default for the four editions, and full builds the prompts of today unchanged"
  - "replyCards turns a short reply into cards whose numbers come only from league data or the JSON block"
  - "One bad post never stops the other cards, and no text is ever shortened"
  - "The website can use it from fantasy-pressbox/core in a browser"
touches:
  - "726d4eea-6cc3-4314-ab26-e30038011712"
  - "ecd9940f-ee03-42a2-bf49-77fb5753005e"
priority: "high"
source: "website feature request, image cards, 2026-12-26"
---
