---
id: "44b18efd-6560-4493-bd64-2a9dc09b2cb3"
type: "capability"
title: "Interactive init and league workspaces"
slug: "interactive-init-and-league-workspaces"
statement: "The init flow the workflow is built around: create a league workspace and categorise its format."
criteria: [{"id":"c1","text":"The system shall ensure that the shipped config/rookie-draft.yml declares no order, rounds or start week."},{"id":"c2","text":"The system shall ensure that config/prospects.2027.yml is not tracked in the repository."},{"id":"c3","text":"The system shall ensure that tests/rookie-draft-rule.test.mjs asserts the shipped file declares nothing."},{"id":"c4","text":"The system shall ensure that the operator's workspace outside the repository still shows the rule and board in doctor."}]
priority: "high"
---

The init flow the workflow is built around: create a league workspace and categorise its format.
