---
id: "8081b193-f574-4cff-9a34-8d4d8874daa8"
type: "task"
title: "Bump to 0.5.0 and finish its changelog section"
slug: "bump-to-0-5-0-and-finish-its-changelog"
description: "This runs in the worktree on branch release/0.5.0, cut from main at d88f36d. The run's sandbox has no network. Bump package.json (npm version minor --no-git-tag-version, as its own command) and src/version.mjs to 0.5.0, turn the CHANGELOG's Unreleased section into 0.5.0, run npm test and commit. Do not push, open the PR or create the release; the operator does those after review.\n\nCHANGELOG. Rename \"## Unreleased\" to \"## 0.5.0\" and edit that section only, for someone running the tool, in the style of 0.4.0's. Everything it says is already true and checked, so reorder and tighten; do not add claims. (1) Lead with short editions as the new default and --length full as the way back. Keep its bullets, but move the one for people building on fantasy-pressbox/core out into a top-level bullet of its own, \"**For people building on `fantasy-pressbox/core`**\", placed last before the closing section, as 0.4.0 has it. (2) Then the fixes, the ones that change what an edition says first: starting lineups in previews, previews built after the week began, bench pain, weekly median leagues, ties. Then the two small ones, slow reply checks and the rooting report's width. (3) End with \"**Changes for 0.4.0 users**\": editions are shorter unless you add --length full; all four shipped prompt files changed (trade-report, weekly-power-rankings, weekly-preview, weekly-recap) and no config file did (check with git diff --stat v0.4.0..HEAD -- prompts config); a league folder with its own copy of one keeps building full and does not get the new text, so say to copy the shipped file again and redo the edits, and that weekly-preview.md matters most, because an old copy still asks for player names the preview did not have. Move the two \"If your league folder has its own prompts/weekly-preview.md\" bullets here as one point instead of repeating them. Saved data is read as it is.\n\ndocs/plans/image-cards.md, Status sentence only: it is built and released in 0.5.0, the website accepted it on 2026-12-26, and a change to a field name or shape goes to the website before release. Drop the sentence about the chat try still being open and the one naming the branch.\n\nUse invented names only. Do not mention pull request numbers in the CHANGELOG."
acceptanceCriteria:
  - "package.json and src/version.mjs both say 0.5.0"
  - "CHANGELOG.md's first section is 0.5.0, there is no Unreleased section, and every command, option and export it names exists in the code"
  - "No line of an earlier CHANGELOG section changes"
  - "npm test passes"
priority: "high"
source: "operator release request 2026-12-26"
---
