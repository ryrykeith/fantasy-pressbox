---
id: "96247752-6162-447c-b51e-7fab04b30ae7"
type: "task"
title: "Bump to 0.6.1 and finish its changelog section"
slug: "bump-to-0-6-1-and-finish-its-changelog"
description: "This runs in the worktree on branch release/0.6.1, cut from main at 6c3caec. The run's sandbox has no network. Bump package.json (npm version patch --no-git-tag-version, as its own command) and src/version.mjs to 0.6.1, turn the CHANGELOG's Unreleased section into 0.6.1, run npm test and commit. Do not push, open the PR or create the release; the operator does those after review.\n\nCHANGELOG. Rename \"## Unreleased\" to \"## 0.6.1\" and edit that section only, for someone running the tool, in the style of 0.6.0's. Everything it says is already true and checked: tighten, do not add other claims, and do not drop a fact that changes what someone sees or has to do.\n(1) The unsettled best ball week, with its sub-bullets. Add that playoff recaps name nobody as advancing, out or champion until the week settles.\n(2) The rooting report's closing line.\n(3) One top-level \"**For people building on `fantasy-pressbox/core`**\" bullet: in the prompt's context, for an unsettled best ball week only, `leader` and `trailer` replace `winner` and `loser`, `highestTrailingScore` replaces `highestLosingScore`, and a preview can carry `previousWeekNotFinal`. No export, `cardFacts`, `replyCards` or rooting report field changed. Load prompts and code from the same version: 0.6.0 refuses the new weekly-preview.md.\n(4) End with \"**Changes for 0.6.0 users**\": six shipped prompt files changed (check with git diff --stat v0.6.0..HEAD -- prompts config) and no config file did; name the six. A league folder with its own copy of one keeps working and misses the fix until the shipped file is copied again and its edits redone; it only matters in a best ball league. Move the sentence about this out of the first bullet instead of repeating it.\n\nDOCS. docs/best-ball.md says \"New after 0.6.0\", \"Renamed after 0.6.0\" and \"which came after it\": say 0.6.1 instead, and change nothing else there.\n\nDo not mention pull request numbers in the CHANGELOG. Change no other file."
acceptanceCriteria:
  - "package.json and src/version.mjs both say 0.6.1"
  - "CHANGELOG.md's first section is 0.6.1 and there is no Unreleased section"
  - "No line of an earlier CHANGELOG section changes"
  - "npm test passes"
priority: "high"
source: "operator release request 2026-12-27"
---
