---
id: "dbc29453-667d-4b9f-a1a7-22a143353295"
type: "change"
title: "Rooting report: past-season leagues and clearer refusals"
slug: "rooting-report-past-season-leagues-and"
summary: "A league ID from last season is left out with a reason instead of being scored with last year's lineups, and the website can tell the report's errors apart."
intent: "Found while reviewing 0.4.0: the website session had asked for these and the requests had not reached this repo. A follow-up to change 1e6eabd4 (Release 0.4.0), landing on the same release branch before it is published."
acceptanceCriteria:
  - "A league from another season is never scored in this week's report"
touches:
  - "1ea112a1-7e2f-46ad-b394-3d8d949ff021"
priority: "high"
source: "website session requests, confirmed 2026-12-23"
---
