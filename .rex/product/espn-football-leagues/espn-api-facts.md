---
id: "4d2bba70-01e9-48f7-bca5-8ac89f8b92ba"
type: "capability"
title: "ESPN API facts"
slug: "espn-api-facts"
criteria: [{"id":"c1","text":"The system shall ensure that every claim and table in docs/espn-data.md carries a label (operator-checked, verified or assumed) and a source."},{"id":"c2","text":"The system shall ensure that no code table entry is filled from memory; unreadable sources are listed under Open questions."},{"id":"c3","text":"The system shall ensure that no real league data appears in the doc."},{"id":"c4","text":"The system shall ensure that an 'Open questions' section lists every assumed fact the test-league check must confirm."}]
tags:
  - "espn"
  - "docs"
priority: "high"
---

Write down what ESPN's unofficial API provides, labelling each fact as operator-checked, verified or assumed with a named source. The result is docs/espn-data.md.

The two live-check tasks are blocked: one waits until the operator asks, the other until a test league exists. An autonomous run must never call ESPN for them.
