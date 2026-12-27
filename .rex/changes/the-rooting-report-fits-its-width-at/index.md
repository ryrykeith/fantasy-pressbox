---
id: "ed99888b-0bea-48de-8509-70678ba8802b"
type: "change"
title: "The rooting report fits its width at any hour"
slug: "the-rooting-report-fits-its-width-at"
summary: "The line saying when the report was built no longer runs past 100 columns late in the morning or evening."
intent: "The report's \"Built ...\" line is 100 columns or fewer only when the day or the hour has one digit. At 10:11 PM on the 26th it is 101, so the report breaks its own width rule and npm test fails for part of every day, which also fails every ndx run's test gate."
acceptanceCriteria:
  - "No line of the report passes 100 columns at any date and time"
touches:
  - "1ea112a1-7e2f-46ad-b394-3d8d949ff021"
priority: "high"
source: "failed test gate, 2026-12-26 22:11"
---
