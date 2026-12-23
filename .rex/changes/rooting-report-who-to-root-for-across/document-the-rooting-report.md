---
id: "12e3d75c-895c-4aed-a2ca-ae9e9f3abcd0"
type: "task"
title: "Document the rooting report"
slug: "document-the-rooting-report"
description: "README: what the report answers, how the weights work with one worked example (invented players and leagues), the command and its options, what is left out and why, and that it uses no AI. Say plainly that it is separate from the league coverage. docs/architecture.md: where src/rooting.mjs sits, that it is shared by the CLI and the website, and that it never builds a prompt. docs/sleeper-data.md: the user endpoints, the 200-with-null answer for an unknown username, the private-looking keys never read, and the matchup shapes for best ball, guillotine and byes. Do not bump the version or write a release section: the release task does that."
acceptanceCriteria:
  - "The README example's arithmetic matches what buildRootingReport returns, checked by a test"
  - "docs/sleeper-data.md lists each new endpoint and every left-out case"
priority: "medium"
source: "operator idea session 2026-12-23"
blockedBy:
  - "d34e2fa8-9eb7-4d59-a6b2-02ca60b9c869"
---
