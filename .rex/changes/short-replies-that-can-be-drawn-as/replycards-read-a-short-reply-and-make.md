---
id: "9a506b2e-f0f2-4434-8363-8f7fcb13d813"
type: "task"
title: "replyCards: read a short reply and make the rankings cards"
slug: "replycards-read-a-short-reply-and-make"
description: "READ FIRST. The contract is docs/plans/image-cards.md; follow it exactly, and if the code makes part of it impossible, stop and say so instead of changing it. \n\nDO. replyCards(reply, { task, context, cardFacts }) in a new pure module, exported from src/core/index.mjs. Use splitPosts, findJsonBlock, looksCollapsed and checkPosts' way of counting characters. This task makes the reader, the notes and the two rankings cards. Previews, recaps and trades return unsupported until their own tasks.\n\nMATCHING. Find a post's team from its header line: the whole team name, ignoring case and curly or straight quotes, with only rank, emoji, seed, record, score and arrow around it. The longest matching name wins, so \"Bench Mob\" does not match a post about \"Bench Mob (and co)\". A name can be only digits (\"2.10\") or only emoji. A prototype of this rule matched all 372 ranking posts and 18 preview games it was tried on. Two teams with the same name give ambiguous_team, never a guess. Never match by position.\n\nREADING. A label is read at the start of a line and its value is that line. The body is what is left after the header lines and labels. A catch-up label above the first post is not part of it. Keep the text as written: never cut, trim to fit or correct it.\n\nNUMBERS. Rank comes from the JSON block; movement from cardFacts; nothing from prose. A block that names an unknown team, repeats a rank or leaves a team out gets a note. The cover holds the whole order from the block, so one bad post does not lose a row.\n\nSAFETY. The reply is a stranger's text. No regular expression may take more than linear time on it, no value may reach a prototype key, and a note's reason names the field and limit but never quotes the reply.\n\nTESTS. The contract's rankings samples as fixtures; each note code that applies; a full-length reply; a collapsed reply; a missing and an unreadable block; a first edition; tied climbs; a week-spanning arrow; a very long hostile line; tests/core-purity.test.mjs and tests/core-packed.test.mjs. Invented league, team and player names only. Add to the \"## Unreleased\" section of CHANGELOG.md (create it if it is missing) and do not bump the version. Run the whole npm test. tests/rooting-command.test.mjs line 184 can fail when the printed date and time are long; that is not yours. Commit. Do not push."
acceptanceCriteria:
  - "A short rankings reply returns a cover and one card per team, shaped as in the contract"
  - "A post with a missing label or a part over its limit still returns its card, with a note and its text whole"
  - "No number on a card comes from the reply's prose"
  - "replyCards is exported from fantasy-pressbox/core and passes the browser purity test"
  - "npm test passes"
priority: "high"
source: "website feature request, image cards, 2026-12-26"
blockedBy:
  - "054e679c-345d-41cb-b854-3948af4e29b4"
---
