---
id: "c060c39f-e52e-4194-8339-a3b98e29fd49"
type: "task"
title: "Decide a recorded reply's backfilled mark from its prompt, not the week it is pasted"
slug: "decide-a-recorded-reply-s-backfilled"
description: "Found reviewing 0a04f8c. recordEdition decides 'written after the fact' with isWrittenAfterTheFact({ task, league, week }), which reads league.lastScoredWeek at the moment the reply is recorded. A current-week edition whose reply is pasted late is filed as backfilled: e.g. week 14 rankings built while week 14 was the last scored week, recorded with record --task rankings --week 14 after week 15 is scored, is saved backfilled, and the week 15 edition is told never to quote it (withQuotability) although the league read it. A week 15 preview built before its games and recorded after they are scored is also marked backfilled (harmless for grading, wrong on disk). Fix: record decides from the edition's own prompt. The prompt file for the edition (output/<editionFileStem>-prompt.md) carries context.writtenAfterTheFact when, and only when, it was built for a past week; read that. Fall back to isWrittenAfterTheFact only when no prompt file exists for the edition. --generate already passes the flag from its context; keep that. Do not change what counts as a past week anywhere else."
acceptanceCriteria:
  - "A current-week ranking's reply recorded after the next week is scored is saved without backfilled, and the next edition's previousRankings carries no quoteNote"
  - "A preview built before its games and recorded after they are scored is saved without backfilled"
  - "A reply for an edition whose saved prompt carries writtenAfterTheFact is saved backfilled, however late it is recorded"
  - "With no prompt file for the edition, record falls back to the week test and says so"
priority: "high"
source: "review"
---
