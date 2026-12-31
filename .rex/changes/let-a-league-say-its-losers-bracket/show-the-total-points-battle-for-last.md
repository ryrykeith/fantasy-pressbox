---
id: "f5a365cd-0ed6-411c-b7fb-4d4544b144b8"
type: "task"
title: "Show the total-points battle for last place on the cover cards"
slug: "show-the-total-points-battle-for-last"
shortTitle: "Show the last-place battle on cover cards"
summary: "Adds the two teams and their running totals to the recap and preview cover cards, for a league that settles last place that way, so the website can draw them."
description: "One new field, last on both recap-cover and preview-cover. The website has to accept it before 0.7.0, so do not change this shape without saying so:\n\nlastPlaceBattle: { fromWeek, toWeek, throughWeek, decided, behindRosterId, margin, teams: [{ rosterId, team, seed, points }] } | null\n\n- Null whenever there is no battle: the setting is not bottom-two-total-points, the week is outside the playoffs, or the bracket or the seeds cannot be read. The key is always there.\n- fromWeek and toWeek are the first and last week that count. throughWeek is the last week in the totals: the week before on a preview, the recap's own week on a recap; null in a preview of the first week.\n- points is a team's total through throughWeek, bye weeks counted; null for both when there is no total yet or a week or score is missing, never 0 for unknown. In a recap of a week with notFinal true it is the total so far.\n- behindRosterId is the team with the lower total, and margin the gap. Level: behindRosterId null and margin 0. No totals: both null.\n- decided is true only on a recap of toWeek with notFinal false and both totals known. Then behindRosterId finished last; when it is null the totals are level and last place is not known.\n- teams has exactly two, the better seed first.\n- label stays null on every losers-bracket game of such a league, on preview-cover and in recap-awards nextRound, also when the two meet: the totals decide it, not that game.\n\nTake the facts from the function the task before this one added, through buildCardFacts (src/cardFacts.mjs) into src/replyCards.mjs. Work nothing out twice. No other card, field, limit or note changes. cardFacts without the key (saved by an earlier build) gives null.\n\nUpdate docs/plans/image-cards.md: the shape, what each field means, and \"lastPlaceBattle\": null in the two cover samples, with one more sample that has a battle, checked through contractSample. Say at the top that this was added after the website accepted the rest. Update docs/architecture.md where it lists cardFacts, and the CHANGELOG's Unreleased section under \"For people building on fantasy-pressbox/core\".\n\nTESTS. A preview and a recap of each of the three weeks; a bye week counted; a missing week; level totals; an unfinished last week; two teams with one name; off and the bracket values give null; a regular-season week gives null; every other card unchanged. Invented league only. Do not bump the version. Run the whole npm test. Commit. Do not push."
acceptanceCriteria:
  - "Both cover cards carry lastPlaceBattle, shaped as in the contract, and null when there is no battle"
  - "The totals on a card are the ones in the prompt for the same edition"
  - "decided is true only for a scored last week with both totals known"
  - "No other card, field, limit or note changes"
  - "npm test passes"
priority: "medium"
source: "operator decision, 2026-12-30: add a card field for the battle"
blockedBy:
  - "628008d9-12ba-479a-aa76-2fda67dd7e58"
---
