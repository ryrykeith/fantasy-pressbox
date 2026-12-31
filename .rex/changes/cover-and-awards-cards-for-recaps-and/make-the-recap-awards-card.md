---
id: "78797e68-a31f-40f7-8b66-4a69695fd3df"
type: "task"
title: "Make the recap awards card"
slug: "make-the-recap-awards-card"
summary: "Turns the recap's closing post into an image card with the week's awards and, in the playoffs, the next round's games."
description: "READ FIRST: docs/plans/image-cards.md is the contract. Extends src/replyCards.mjs with recap-awards, which comes last in cards.\n\nFINDING THE POST. By the AWARDS line, before posts are matched to games. The trap: gameHeader passes over a line of words above two teams only in a post that carries one of the game labels, and VERDICT: is one. With its new VERDICT line, an awards post listing two teams that played each other reads as that game's post: it could take the game's card, or give a false unknown_team note. The AWARDS constant in tests/reply-cards-games.test.mjs is already such a post; add a VERDICT line to it and put it above the game's own post in one test.\n- A line that names a team is not the AWARDS line, so a team called Awards keeps its game card.\n- A byes post, a picks post and a post that only mentions awards in its text are never taken.\n- Two AWARDS posts: the last one.\n- The same gate as the cover: at least one post matched to a game, and cardFacts with the new keys.\n\nTHE CARD. Everything but verdict is from cardFacts. verdict has a limit of 60 through checkPart; without the line it is null with a missing_label note. With no AWARDS post there is no card and one missing_label note with post null and field verdict, unless there were no awards to give. The awards post makes no other note.\n\nTESTS: the contract's sample through contractSample; every award key with its unit; one switched off; best ball leaves out the lineup awards; an unfinished week has highestTrailingScore, no highestLosingScore and nextRound null; a tied closest game; a regular-season week and the last round with nextRound null; a semifinal with nextRound, its losers-bracket game left out until both sides are filled and with label null; an undecided winners-bracket side; two teams with the same name; a byes post after the awards post; an old reply with an AWARDS line and no VERDICT. Invented names only.\n\nAdd to the CHANGELOG's Unreleased section. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "A short recap reply gives one recap-awards card, shaped as in the contract"
  - "An awards post that names two opponents never takes that game's card or gives an unknown_team note"
  - "A byes post is never taken for the awards post"
  - "An unfinished week never has highestLosingScore or a nextRound"
  - "An old reply gets its card with verdict null and one missing_label note"
  - "npm test passes"
priority: "high"
source: "ndx-capture: website feature request, cover and awards cards, 2026-12-30"
blockedBy:
  - "bb4cc080-5276-4c43-90c7-aa2ee5efe9f6"
---
