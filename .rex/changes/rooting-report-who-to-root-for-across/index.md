---
id: "8151c4f2-f27e-40f4-ab22-63ab629804db"
type: "change"
title: "Rooting report: who to root for across every Sleeper league"
slug: "rooting-report-who-to-root-for-across"
summary: "Give a Sleeper username, put your leagues in order of importance, and get a list of players to root for, root against or feel neutral about this week. It is worked out by arithmetic, with no AI and no prompt."
intent: "Someone in several Sleeper leagues often has a player on their own team in one league and against them in another. This report answers who to root for this week. It is computed directly: no LLM call and no prompt. Rule (operator decision 2026-12-23): each league has a weight, by default from the order of importance (with n leagues: n, n-1 ... 1), or the person's own numbers, 0 meaning ignore. A player scores plus the weight in each league where the person starts them, minus the weight in each league where their opponent starts them. Above 0 is root for, below 0 root against, exactly 0 with a start on each side is neutral. Tried on one operator's four week 16 matchups: 56 starters, 6 on both sides; equal weights left 5 neutral, ranked weights left none. Rejected: 'the top league always wins', since a big weight gives the same effect. The code is shared (browser-safe core), so the CLI and the website give the same answer. Sleeper only for now."
acceptanceCriteria:
  - "From a Sleeper username and an order of leagues, the report lists players to root for, against and neutral for the week, each with the leagues that decide it"
  - "The same input always gives the same report; no AI provider is called and no prompt is built"
  - "A league that cannot be counted is listed with the reason, never dropped silently"
amends: [{"target":"1ea112a1-7e2f-46ad-b394-3d8d949ff021","delta":"added","summary":"Rooting report: who to root for across every Sleeper league","criteria":{"add":[{"id":"c1","text":"The system shall ensure that a player's score is the sum of the weights of leagues where the person starts him minus the weights of leagues where their opponent does."},{"id":"c2","text":"The system shall ensure that every league of the person is either counted or listed as left out with the reason."},{"id":"c3","text":"The system shall ensure that the report calls no AI provider and builds no prompt."},{"id":"c4","text":"The system shall ensure that no private field of a Sleeper user is returned, stored or printed."}]},"proposed":"Given a Sleeper manager and the importance of each of their leagues, the core works out which players to root for, root against or feel neutral about in a week, by arithmetic alone and the same way on every surface.","under":"dfc42402-f65b-43a5-9b60-4fea54743f7a","title":"Rooting report","type":"capability"}]
priority: "high"
source: "operator idea session 2026-12-23"
---
