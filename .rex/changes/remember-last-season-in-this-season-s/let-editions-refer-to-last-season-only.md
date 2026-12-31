---
id: "c9995f84-6a11-4ba9-ba39-bd5eb6f2b2c6"
type: "task"
title: "Let editions refer to last season, only from its summary"
slug: "let-editions-refer-to-last-season-only"
shortTitle: "Last season in the prompts"
summary: "Next season's previews, recaps and rankings can call back to last year accurately, without inventing anything."
description: "Setting: editorial.yml refer_to_last_season (true or false; default true, and it does nothing without a summary). It travels in settings.editorial already.\n\nContext: context.lastSeason is the summary of the season directly before, trimmed to what the edition can use, plus earlier champions by year when their summaries are on file. For preseason, weekly and postseason rankings, the preview and the recap. Not the trade, waiver or long-range editions.\n\nNames: show the team's name now, with `formerly` when it changed, as previous rankings do. A roster whose manager changed since: mark it, and never credit the new manager with last season.\n\nPrompts: make the system.md paragraph conditional (its \"Nothing from an earlier season is on file\" stays for a league with no summary). Fix leagueAgeNote and the missing-previousRankings note, so the first edition of a second covered season says there is no ranking yet THIS season instead of calling itself the first edition. New rules: at most two references to last season per edition, only where they bear on the point; state nothing beyond the summary; storylines are the operator's words, to use and never to embellish.\n\nNo movement arrows across seasons: a new season starts with none. The preseason ranking may name where a team finished.\n\nAn edition built for a past week still takes nothing from later weeks. Last season is before every week, so it is allowed. Update docs/prompt-design.md and the full-prompt fixtures."
acceptanceCriteria:
  - "With a summary, the prompt carries lastSeason and no longer says nothing is on file; without one, prompts are byte for byte as today"
  - "refer_to_last_season: false removes lastSeason and keeps the rule against describing earlier seasons"
  - "The first ranking of a second covered season does not call itself the first Fantasy Pressbox edition"
  - "A renamed team and a roster with a new manager are both marked (test)"
  - "No edition shows a movement arrow measured against another season"
priority: "high"
source: "owner request 2026-12-30: plan all four season-to-season gaps"
blockedBy:
  - "c9ac06b6-cba9-49a2-917f-d9f41b4f9443"
---
