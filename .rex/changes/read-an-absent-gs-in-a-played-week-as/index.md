---
id: "782b729e-6fa1-495e-8db2-2f848c16db50"
type: "change"
title: "Read an absent gs in a played week as no start"
slug: "read-an-absent-gs-in-a-played-week-as"
intent: "Found in the second review 2026-10-24 of feat/trade-analyzer, after 'Read an active week with no gp as not played' (20b7bbae, commit 9b6eddc), regenerating a real week 7 trade report on a copy of a league folder. Sleeper's per-player stats endpoint leaves zero-valued fields out of a week's stats. 20b7bbae handled the case of gp. gs is the same: in a week with gp 1 a player who came off the bench has no gs field. Observed 2026-10-24 for a third-string quarterback in 2026: week 2 gp 1, no gs, 10 of 74 offensive snaps (a relief appearance); weeks 4 and 5 gp 1, gs 1 (fill-in starts while the starter was out); weeks 3 and 6 active with no gp; week 1 null. In 2025 none of his 3 games played carried gs. normalizePlayerStats (src/sleeper/playerStats.mjs) reads an absent gs as null (unknown). Two consequences on that report: (1) the contingent-backup check in src/analysis/projectedRole.mjs returned 'Not known: Starts were not reported for every game he played', so the fill-in starts were not recognised; (2) seasonAvailability (src/analysis/availability.mjs) then called him a 'regular starter (started most of the games he played)', 2 starts of 3, and listed weeks 1, 3 and 6 as missed games. That is the 'a backup reads as fragile' misreading the availability task was written to stop. For 2025 his role read 'role not known'. WHAT TO CHANGE: in a week whose stats has gp of 1 or more, an absent gs is 0 starts, not unknown. Document it in docs/sleeper-data.md as observed 2026-10-24: Sleeper omits zero-valued stats in a played week. Do not extend the rule to off_snp or the points fields: a played week without them stays null, and the existing gamesStartedUnknown wording stays for any case that is still unknown. Check the order of the two rules: a player whose every start came while a player above him on today's depth chart did not play is a contingent backup, and those starts must not make him a regular starter, as the role-ahead task intended. Also name the players in the CLI warning 'Stats could not be read for N rostered player(s)' (src/edition.mjs) and in valueBasis's count, so an unscored player can be traced. Test with an invented quarterback (no real names, invented ids) modelled on the observed weeks above, with an invented starter above him who did not play in weeks 4 and 5. He must read as a contingent backup with fill-in starts in weeks 4 and 5, his 2026 weeks 1, 3 and 6 as 'did not play (backup)' with nothing missed, and his 2025 role not 'role not known'. A regular starter whose played weeks all carry gs must read exactly as before."
acceptanceCriteria:
  - "In a week with gp of 1 or more, an absent gs reads as 0 starts; an absent off_snp or points field still reads null"
  - "An invented third-string quarterback modelled on the observed weeks is a contingent backup with fill-in starts in weeks 4 and 5, and his weeks with no game read 'did not play (backup)', none missed"
  - "His 2025 season, all games played with no gs, does not read 'role not known'"
  - "A regular starter whose played weeks all carry gs reads exactly as before"
  - "The CLI warning and valueBasis name each player whose stats could not be read"
  - "docs/sleeper-data.md states that Sleeper omits zero-valued stats in a played week, observed 2026-10-24; npm test passes"
touches:
  - "2e03e9e6-8eb1-4897-9e23-e2f045eac825"
priority: "high"
source: "second review of feat/trade-analyzer, 2026-10-24"
---
