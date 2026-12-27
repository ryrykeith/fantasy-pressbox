---
id: "c32bb7c2-ef56-4de5-9461-33cc90d663de"
type: "change"
title: "Records that count every result"
slug: "records-that-count-every-result"
summary: "In a league that also plays the weekly median, past-week records and playoff seeds come out right, and ties show in every record."
intent: "Two faults make an edition print a wrong record. (1) A Sleeper league can give each team a second result each week against the league median (settings.league_average_match). Sleeper's own records count it, but records rebuilt for a past week do not, so a team that is 11-7 can read as 6-3, and one edition called one team a game clear when three were level. The same leagues also lose their playoff seeds, because the bracket code reads two results a week as playoff games counted into the record. (2) Standings, recaps and previews print wins and losses and drop ties. Image cards (docs/plans/image-cards.md) will draw these records, so both must be right first."
acceptanceCriteria:
  - "A past week's record in a median league equals what Sleeper showed after that week"
  - "A playoff preview or recap in a median league carries seeds"
  - "Every record an edition prints includes ties when a team has any"
touches:
  - "b0e4afdc-50ca-4cf5-956a-b642e3eea0b5"
priority: "high"
source: "catch-up rankings on a median league, 2026-12-26"
---
