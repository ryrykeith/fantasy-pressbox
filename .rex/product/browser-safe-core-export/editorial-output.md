---
id: "ecd9940f-ee03-42a2-bf49-77fb5753005e"
type: "capability"
title: "Editorial output"
slug: "editorial-output"
statement: "Rank emoji modes, and posts that keep their blank lines in Sleeper."
criteria: [{"id":"c1","text":"The system shall ensure that formatPost tests cover CRLF, trailing spaces and runs of blank lines, and leave single blank lines alone."},{"id":"c2","text":"The system shall ensure that looksCollapsed is true for a highlighted copy of a multi-paragraph invented edition, and false for the same text with its blank lines."},{"id":"c3","text":"The system shall ensure that check and record print the warning for a collapsed reply."},{"id":"c4","text":"The system shall ensure that the copy-button advice appears in the getting-started steps and in record's help."},{"id":"c5","text":"The system shall ensure that INCLUDE_EMOJI=false gives mode none; a ranking_emoji table in editorial.yml gives custom."},{"id":"c6","text":"The system shall ensure that --emoji none overrides the league's setting for that run only."},{"id":"c7","text":"The system shall ensure that with none, the built prompt tells the model to print no rank emoji."},{"id":"c8","text":"The system shall ensure that each custom entry must be a single emoji grapheme (checked with Intl.Segmenter); anything else is refused."}]
priority: "high"
---

Rank emoji modes, and posts that keep their blank lines in Sleeper.
