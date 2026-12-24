---
id: "b2dbe5fb-e0de-458c-8f3a-6eefee780dcc"
type: "task"
title: "Bump to 0.4.0 and write its changelog section"
slug: "bump-to-0-4-0-and-write-its-changelog"
description: "This runs in the worktree .claude/worktrees/release-0-4-0 on branch release/0.4.0, cut from main at ee4ef52 (PRs #25 and #26 merged). The run's sandbox has no network. Bump package.json (npm version minor --no-git-tag-version, as its own command) and src/version.mjs to 0.4.0, write the CHANGELOG section, run npm test and commit. Do not push, open the PR or create the release; the operator does those after review.\n\nCHANGELOG ## 0.4.0 is for someone running the tool, in the style and length of 0.3.1's bullets. (1) The rooting report (Sleeper): fantasy-pressbox rooting --username <name> says which players to root for, root against or feel neutral about this week across all your Sleeper leagues. No league folder, no AI, no prompt. You put your leagues in order of importance, or give your own weights with --leagues <id>:<weight>; a player gains a league's weight where you start them and loses it where your opponent does. Leagues get letters, players on both sides come first, and the rest are grouped Most, Some, A little. --html saves it as a web page (rooting-week-<n>.html, or --out) that opens offline and prints; it shows your username, league names and team names. Leagues that cannot be counted (best ball, guillotine, byes, not drafted yet) are listed with the reason. Only the user ID and display name are read from a Sleeper account. (2) Fixed: Ctrl-C or Ctrl-D at a catch-up question stops the command instead of asking again forever. (3) For people building on fantasy-pressbox/core: it now exports findManagerLeagues, leagueTeams, weightsFromOrder, loadRootingReport, buildRootingReport, rootingView, renderRootingHtml and rootingBuiltAtText. End with 'Changes for 0.3.1 users': nothing to change; no shipped prompt or config file changed, and saved data is read as it is (check with git diff --stat v0.3.1..HEAD -- prompts config before writing it). Use invented names only. Do not mention pull request numbers."
acceptanceCriteria:
  - "package.json and src/version.mjs both say 0.4.0"
  - "CHANGELOG.md's first section is 0.4.0, and every command, option and export it names exists in the code"
  - "No line of an earlier CHANGELOG section changes"
priority: "high"
source: "operator release request 2026-12-23"
---
