# Sleeper Data

Sleeper's read API is public: no key, no account, no authentication. Base URL:

```
https://api.sleeper.app/v1
```

## Endpoints used

```
GET /league/{league_id}                     settings, scoring, roster slots
GET /league/{league_id}/users               managers and team names
GET /league/{league_id}/rosters             rosters, records, season totals
GET /league/{league_id}/matchups/{week}     weekly scores and lineups
GET /league/{league_id}/transactions/{week} trades, waivers, free agents
GET /league/{league_id}/traded_picks        future draft capital
GET /league/{league_id}/winners_bracket     the playoff bracket (playoff weeks only)
GET /league/{league_id}/losers_bracket      the losers bracket (playoff weeks only)
GET /league/{league_id}/drafts              draft metadata
GET /draft/{draft_id}/picks                 draft results
GET /state/nfl                              the current NFL week
GET /players/nfl                            every NFL player (~15 MB)
GET /user/{username}                        a person's user ID and display name (rooting report only)
GET /user/{user_id}/leagues/nfl/{season}    the leagues a person is in (rooting report only)
```

The two `/user` endpoints are used only by the rooting report, which starts
from a person rather than a league. See
[the rooting report reads a person](#the-rooting-report-reads-a-person-not-a-league).

An earlier season is a league of its own, with its own `league_id`. The league
endpoints still answer for it (checked 2026-12-30 for matchups, rosters, the
winners bracket and transactions), so its weeks can be fetched after the fact
(`season-summary --season <year> --fetch`). Each league names the season before
it in `previous_league_id`.

Two more, outside `/v1` and outside Sleeper's documented API, are listed under
[Observed, not documented](#observed-not-documented-player-stats-and-projections).

## Field notes

### Working out the week

`league.settings.leg` is the league's current week. `/state/nfl` is the
fallback. Neither is ever hard-coded, and both can be overridden with `--week`.

### Scores are split in two

Sleeper stores points as an integer plus a separate hundredths field:

```json
{ "fpts": 161, "fpts_decimal": 68 }   // 161.68
{ "ppts": 180, "ppts_decimal": 14 }   // 180.14 potential points
```

`src/sleeper/normalize.mjs` recombines them. Nothing downstream should see the halves.

### Matchup pairing

**Two matchup objects with the same `matchup_id` are opponents.** That is the
whole pairing rule. A null `matchup_id` means the team has no opponent that
week; those are reported as unpaired rather than dropped.

### The weekly median

`league.settings.league_average_match` is `1` when each team also gets a win or
a loss every regular-season week against the median of that week's scores.
`normalizeLeague` reads it as `medianGame`, true only for `1`.

Sleeper's own `wins`, `losses` and `ties` count both results, so a record
totals two a week. **Checked 2026-12-26** on one 12-team league: adding a
result against the week's median (the mean of the middle two scores) to each
regular-season week's matchup result gave Sleeper's record for all 12 teams.

Two cases are **not known**, and `recordsThrough` (`src/asOfWeek.mjs`) assumes
an answer for each: a score equal to the median is a tie, and a team with no
opponent still gets a median result.

### Best ball

`league.settings.best_ball` is `1` when Sleeper counts each team's best lineup
after the games and nobody sets one. It can also be `0` or missing.
`normalizeLeague` reads it as `bestBall`, true for any truthy value. It is
separate from the league type, so a dynasty league can be best ball too. What
Sleeper sends for such a league before, during and after a week is in
[best-ball.md](best-ball.md).

### Trades and pickups switched off

| Field | Read as | Meaning |
|---|---|---|
| `league.settings.disable_trades` | `tradesOff`, true only for `1` | No trades |
| `league.settings.disable_adds` | `pickupsOff`, true only for `1` | No waiver claims or free-agent pickups |

A best ball league starts with both off, but any league can have either, so read
these and not `best_ball`. Sleeper reports only today's setting. The commissioner
can change it at any time, so a move already made is on file and still reported.
The settings are not in Sleeper's API documentation: `1` was seen in the league
[best-ball.md](best-ball.md#telling-that-a-sleeper-league-is-best-ball)
describes. Any other value, or none, is read as on.

### Chopped leagues, Sleeper's own guillotine

**What is built.** Detection, the elimination ledger, `doctor` and setup all use
what Sleeper reports. The fields are read in `src/sleeper/normalize.mjs`:

- `normalizeLeague` returns `providerChops`: `'reported'` when `type` is 3,
  `'off'` when it is 3 and `disable_elimination` is set, null for any other
  league. `last_chopped_leg` is not read.
- `detectFormatType` returns `guillotine` when `providerChops` is `'reported'`,
  asked before dynasty. `'off'` is redraft, as is a league run by hand.
- `normalizeTeams` returns `choppedWeek`: `eliminated` when it is a whole number
  above 0, else null.

`doctor` uses `providerChops` for a line under Format: it says Sleeper runs the
league as Chopped, and that `LEAGUE_FORMAT` should be guillotine when it is
declared as anything else. In a guillotine league, declared or detected, the
elimination ledger takes each chop from `choppedWeek` when `providerChops` is
`'reported'` ("The elimination ledger" in `docs/architecture.md`). A declared
format still wins; an edition of a Chopped league declared as another format
prints one warning naming both.
Setup offers guillotine as the default when it is detected.

**What is not built or checked.** The `chopped` transaction, `last_chopped_leg`
and `tiebreaker_rank` are not used. Playoff Chopped leagues have not been
checked: see "Not known" below.

Sleeper runs guillotine leagues itself and calls them Chopped. Its
[help page](https://support.sleeper.com/en/articles/12005468-introduction-to-chopped-leagues)
(dated 2026-11-11) says: a redraft league with no matchups; the lowest score
each week is chopped and that roster goes to waivers; no playoffs. A tie goes
to total season points. In week 1 the team with the earlier draft position is
chopped.

The [API documentation](https://docs.sleeper.com/) names none of this. The
fields were **checked 2026-12-26** on two leagues whose IDs public projects
print in their own documentation: a finished 16-team one and an 8-team one
still playing. The projects are not named here, because each belongs to a
manager in its league.

| Field | What it held |
|---|---|
| `league.settings.type` | 3 in both. 0, 1 and 2 are redraft, keeper and dynasty |
| `league.settings.last_chopped_leg` | the last week a team was chopped (15 in the finished league). Missing in the other, where nobody has been |
| `league.settings.disable_elimination` | 1 in the 8-team league, missing in the other. See below |
| `roster.settings.eliminated` | the week that team was chopped. Missing on a team still alive |
| `matchup_id` | every team had its own, every week |
| `playoff_week_start`, `playoff_teams` | 0, and missing. Both brackets answer `null` |

**The finished league.**

- `eliminated` ran from 1 to 15, one team a week, and one team had none: the
  winner. In all 15 weeks it was the lowest scorer among the teams still in.
- A chopped team's `players` is `null`. **It keeps its owner**, unlike the
  hand-run leagues `src/analysis/elimination.mjs` describes.
- After its chop a team keeps a matchup row, with 0 points and no players.
  After the last chop (weeks 16 to 18) those rows held players and points
  again, so points alone do not say who is alive.
- Each chop is one completed transaction of type `chopped`, dropping the whole
  roster. In the four weeks checked (1, 2, 3 and 15) it held exactly the
  players of that week's matchup row, and was dated between 04:22 and 05:23 UTC
  on the Tuesday, soon after the Monday night game.
- Our own ledger, working from scores and rosters alone (before it read
  `eliminated`), named all 15 chops. Asked about week 5 it named the first 5,
  then warned about the 10 teams chopped later, because it saw only that their
  rosters are empty today.

**Type 3 does not mean Sleeper is chopping anyone.** In the 8-team league
`disable_elimination` is 1. Its project says one team goes out every two weeks,
on two-week totals. Sleeper showed no `eliminated` week and a full roster for
all 8 teams after 15 weeks. So its chops, if any, are kept somewhere else.
[Another project](https://github.com/edgecdec/declan-fantasy-football/blob/HEAD/src/lib/betting/guillotineData.ts)
reads the field the same way.

**Said by others, not checked by us:**

- A new Chopped league has type 3 but no `last_chopped_leg` until its first
  chop (the finished league's project).
- Right after a chop, a roster can carry its `eliminated` week while the league
  still shows the old `last_chopped_leg` (declan-fantasy-football, same file).
- Two more projects read type 3 as Chopped:
  [sleeper-nytman](https://github.com/JoshSumner/sleeper-nytman) and
  [triplecrown](https://github.com/sengi12/triplecrown). A third,
  [browser-harness](https://github.com/browser-use/browser-harness/blob/HEAD/agent-workspace/domain-skills/sleeper/scraping.md),
  saw two live type 3 leagues where every team had its own `matchup_id`.

**Not known:**

- What `eliminated` says after a tie, after a stat correction changes the
  lowest score, or after a commissioner puts a chopped team back.
- Whether a commissioner can chop by hand in a league with eliminations off,
  and whether that sets `eliminated`.
- Whether a regular-season league can chop several teams in one week. Sleeper's
  [Playoff Chopped](https://support.sleeper.com/en/articles/19072912-introduction-to-playoff-leagues)
  leagues do, up to four a round. They first draft in January 2027. Their
  `type`, their week numbers and whether they set `eliminated` are not known,
  nor what `type` the Playoff Points mode has.
- What `tiebreaker_rank`, `draft_position` and `locked` on `roster.settings`
  hold. All three were seen. The names suggest an answer, and we read none.
- Whether type 3 has ever meant anything else.

A league run by hand on an ordinary Sleeper league has none of these fields. It
still has to be declared.

### Lineups

- `starters` — an array of player IDs, **positionally aligned with the
  league's `roster_positions`**. Index 0 is the first starting slot. An empty
  slot is the string `"0"`.
- `starters_points` — the same order, as numbers.
- `players` — every player on the roster.
- `players_points` — points for all of them, keyed by ID.

Bench is `players` minus `starters`.

**Checked 2026-10-13:** `players` includes reserve (IR) and taxi players, and
Sleeper's `ppts` treats them as lineup candidates. The solver keeps them, so
its potential points and lineup efficiency match the figure Sleeper shows
managers. Method and counts are under [Verifying changes](#verifying-changes).

`normalizeWeek` turns these into WeekData rosters (`docs/architecture.md`).
The `"0"` empty-slot marker becomes null there, and in a team's `starterIds`.
Nothing past `src/sleeper/` reads these field names.

### Roster positions

`league.roster_positions` lists starting slots followed by bench slots:

```json
["QB","RB","RB","WR","WR","WR","TE","FLEX","FLEX","SUPER_FLEX","BN","BN", ...]
```

Filtering out `BN`, `IR` and `TAXI` leaves the starting lineup. Format is
derived from this, never assumed: `SUPER_FLEX` present (or more than one `QB`)
means Superflex.

### Scoring

`league.scoring_settings` — `rec` is points per reception (`0.5` is half PPR),
`bonus_rec_te` is the tight end premium.

### Players

`/players/nfl` is roughly 15 MB and Sleeper asks that it be fetched at most
once a day. The CLI caches it at `data/cache/players-nfl.json`
(`src/diskPlayerCache.mjs`; the one-day rule is `src/playerCache.mjs`) and
refreshes it after 24 hours, or on demand with `--refresh-players`.

A player has two position fields. `position` is the one Sleeper files him
under, and the one every edition prints. `fantasy_positions` is a list, and it
decides which slots he can fill: a two-way player can be `DB` with
`["DB", "WR"]`, and a fullback `FB` with `["RB"]`. `normalizePlayer` keeps the
list as `positions`, or `[position]` when Sleeper sends none. Only
`src/analysis/lineup.mjs` reads it (`canFill`), and it never reaches a prompt.

Player IDs are resolved to names in the normalizer. **A raw player ID must
never reach a prompt** — the model cannot know who `9228` is, and will guess.

### Transactions

Raw transactions are roster IDs pointing at player IDs, which is both
unreadable and large. `normalizeTransactions` turns them into readable lines
and keeps only completed moves.

### Draft picks, spent and future

`/traded_picks` returns every pick that has changed hands, for any season. Each
entry has `roster_id` (whose pick it originally was), `owner_id` (who holds it
now) and `previous_owner_id`.

**Most of them are usually worthless to analysis.** A league's first season runs
a startup draft, so the overwhelming majority of traded picks are for that
draft and were consumed by it. In the development league, 23 of 25 traded picks
were spent 2026 startup picks and only 2 were real future rookie capital.

A pick counts as capital only if its draft has not been held:

```
season > league.season                      → future
season === league.season and status is
  pre_draft or drafting                     → future
otherwise                                   → spent
```

The normalizer maps Sleeper's `status` to `league.draftStatus` (`pre_draft`,
`drafting` or `complete`) and the traded picks to `{ season, round,
originalRosterId, ownerRosterId, previousOwnerRosterId }`. `isFuturePick`
(`src/league/draftCapital.mjs`) reads only those fields and implements exactly
that, and it filters two places:
`normalizeFutureDraftCapital` (which builds the per-team picture) and
`normalizeTransactions` (so a trade of spent picks does not appear as news).

Sleeper only reports picks that *moved*, so a complete picture means starting
each team at `settings.draft_rounds` picks per future season and applying the
deltas. Note that `draft_rounds` reflects the **current** setting: a league that
ran a 30-round startup and has since switched to a 5-round rookie draft reports
5, which is the right baseline for future seasons.

### Playoff brackets

`/winners_bracket` and `/losers_bracket` (docs.sleeper.com, "Getting the
playoff bracket"; the HTTP example there misspells the second as
`loses_bracket`) each return an array of rows, one per game:

| Field | Meaning |
|---|---|
| `r` | round, from 1 |
| `m` | match id, unique within its bracket only |
| `t1`, `t2` | the two roster ids, null until decided |
| `t1_from`, `t2_from` | `{ "w": m }` or `{ "l": m }`: the slot is filled by that match's `w` or `l` |
| `w`, `l` | the winning and losing roster, once the game is played |
| `p` | **not documented.** See below |

`fetchWeek` asks for both only for a week at or after
`settings.playoff_week_start`, and saves them in the week's raw bundle as
`winnersBracket` and `losersBracket`, exactly as returned. The brackets fill in
as games are played, so each week's bundle keeps the state it was fetched in.
`normalizeBracketRow` (`src/sleeper/normalize.mjs`) reads a row as `{ bracket,
round, match, slots, winner, loser, place }`, keeping a filled slot's
`from` match beside its roster.

**Observed 2026-12-17**, two 12-team leagues with `playoff_teams` 6,
`playoff_week_start` 15 and `playoff_round_type` 0, before round 1 was
played. Each bracket had 7 rows over 3 rounds: two round-1 games; two round-2
rows whose `t1` is a team that skipped round 1 and whose `t2` comes from a
round-1 winner; one round-2 row fed by the two round-1 losers; and two
round-3 rows. The winners bracket's byes went to seeds 1 and 2, the losers
bracket's to the two lowest seeds.

**A league with no playoffs** sends `playoff_week_start` 0. Observed on one
league: both bracket endpoints answered `null`, every team was paired through
week 18, and `playoff_teams` was still 6. `normalizeLeague` tells three cases
apart:

| `playoff_week_start` | `playoffWeekStart` | `noPlayoffs` |
|---|---|---|
| a week | that week | `false` |
| `0` | `null` | `true`: the league plays none |
| missing | `null` | `false`: not known |

With `noPlayoffs`, records count every week, no bracket is requested, and no
seed or playoff field is given. `playoffTeams` still holds what Sleeper sends
and means nothing. A rookie draft order that splits teams on the playoffs is
refused with that reason; one that orders every team together still works. The
tank watch needs a declared start week, since there is no playoff start to
halve the season by. Such a league's season is taken to be over when Sleeper's
`status` is `complete`.

Two things are **not known**, and nothing in the code assumes either:

- **`p`** appears on rows but is not in Sleeper's documentation. In both
  leagues it was 5 on the round-2 row fed by round-1 losers, and 1 and 3 on
  the round-3 rows, which reads as the place the game decides. It is carried
  as `place` and described as Sleeper's undocumented field wherever it is
  used.
- **What a losers-bracket row's `w` means.** The documentation does not say
  whether `w` is the team that scored more (a consolation bracket, where
  winning is good) or the team that advanced (a toilet bowl, where losing
  advances). The losers bracket's stakes stay unknown unless the league
  declares them (below).

**Observed 2026-12-30**, weeks 15 to 17 of 12-team leagues with six teams in the
losers bracket: in every round-1 and round-2 losers game `w` was the lower
scorer. The round-3 row fed by the `w` of both round-2 games had `p` 1, the one
fed by their `l` had `p` 3, and the round-2 row fed by both round-1 `l` had
`p` 5. Nothing in the code reads a direction from this: another league may play
it the other way.

**The last-place game.** With `LAST_PLACE` set to a losers-bracket value, the
league says which scorer moves on, and `src/analysis/lastPlaceGame.mjs` finds the
deciding game from `p` and from which slot each game feeds, never from a row's
own `w` or `l`:

| Declared | The last-place game | With six teams |
|---|---|---|
| `losers-bracket-lower-score-advances` | the bracket's final: `p` 1, in its last round | round 3 |
| `losers-bracket-higher-score-advances` | the game for the lowest place: the highest `p`, one less than the number of teams in the bracket | round 2 |

Either way the lower scorer of each game on the way is headed for it, and its own
lower scorer finishes last. When `p` is missing or the feeds do not fit, there is
no last-place game and the stakes stay unknown. A losers bracket with eight teams
(a 14-team league) has not been seen: the tests assume the same shape with a
round-1 game in place of each bye, where the two games are `p` 1 and `p` 7 in
round 3.

**A team on a bye still has a score.** Its `/matchups/{week}` entry has a null
`matchup_id` and real `points`, seen in saved weeks of three 12-team leagues. A
week's analysis lists only teams with an opponent, so
`src/analysis/lastPlaceBattle.mjs` (`LAST_PLACE=bottom-two-total-points`) reads
the week's rosters instead. An entry with no `points` is not known, never 0.

### Taxi and reserve

`roster.taxi` and `roster.reserve` hold IDs also present in `roster.players`.
They are separated in the roster view so a taxi stash is not mistaken for
active depth.

## The rooting report reads a person, not a league

`src/sleeper/rooting.mjs` (through `createAccountClient` in
`src/sleeper/client.mjs`) starts from a username and reads, per league, only
endpoints already listed above, plus the two user endpoints.

### The user endpoints

- `GET /user/{username}` answers the user object. The username is
  percent-encoded into the path.
- `GET /user/{user_id}/leagues/nfl/{season}` answers an array of league
  objects. The season comes from `/state/nfl`, never typed.

**An unknown username is HTTP 200 with the body `null`, not a 404.** Both
`getJson` paths therefore end in null (404 returns null, and a 200 whose JSON
is `null` returns it too), and `findManagerLeagues` treats a null user, or one
with no `user_id`, as "no such user" and says so by the name the person typed.
A league ID Sleeper does not know is a 404 and is also null; the league is then
left out as unreadable (by username) or refused (by league ID).

### Keys never read

The user object carries private fields (observed: `email`, `phone`,
`real_name`, `token`). Only `user_id` and `display_name` are read from it.
Nothing else is kept, returned, written or put into an error message;
`tests/rooting.test.mjs` plants all four in a stub and fails if any value
appears in a result or a message.

### Matchup shapes the report must tell apart

All from `/league/{league_id}/matchups/{week}`, read for the person's roster
and its opponent (rosters sharing a `matchup_id`, as in
[Matchup pairing](#matchup-pairing)). The empty-slot marker `"0"` in
`starters` is dropped, so only real starters are counted. The report counts
starters only, never `players`, except in a best ball league, where it is the
other way round: `starters` is a placeholder until the week settles
([best-ball.md](best-ball.md)), so it is never read there.

| Case | What Sleeper sends | What the report does |
|---|---|---|
| Head-to-head | two entries share a `matchup_id`, each with `starters` | counted: mine against theirs |
| Bye | the roster's `matchup_id` is `null` | left out: `no-opponent` |
| Guillotine | every roster has a `matchup_id` and no other roster shares it | left out: `no-opponent` (it also finds no other roster to pair) |
| Best ball | `league.settings.best_ball` is truthy; lineups are chosen for you after the games | counted, and marked `bestBall`: every player in each entry's `players` who can fill one of the league's starting slots, less those in the roster's `reserve` and `taxi` (today's lists: Sleeper keeps no weekly ones). No opponent is `no-opponent`, as in any league |
| Best ball, nobody usable | none of the person's `players` is left after that | left out: `no-players` |
| Not started | `league.status` is `pre_draft` or `drafting`; there are no lineups | left out: `not-started` |
| No lineup | the person's `starters` hold only `"0"` or are empty | left out: `no-lineup` |
| No team | no roster has the person as `owner_id` or in `co_owners` | left out: `no-team` |
| Unreadable | a request throws, the league or rosters answer null, or a best ball league lists no starting slots | left out: `unreadable`; other leagues still count |
| Wrong season | `league.season` is set and is not `/state/nfl`'s `season` (a dynasty league gets a new `league_id` every year, so last year's link still answers, often `complete`) | left out: `wrong-season`, before every other case but weight 0, and nothing more is read for it |

A weight of 0 is left out as `ignored` without fetching the league's rosters
or matchups. A league with no `season` field is read as before. A league the
person did not list in `--leagues` is left out by the command as `not-listed`
and never read. Given league IDs and no username, the command asks for no
team in a league from another season (`leagueTeams` returns the league's
`season`) and lists it as left out.

### Errors the website tells apart

Messages are for people and are unchanged; a `code` (and, for an HTTP error,
a numeric `status`) says which failure it was:

| Failure | `code` | `status` |
|---|---|---|
| `findManagerLeagues`: Sleeper has no such user | `unknown-username` | none |
| `leagueTeams`: Sleeper has no such league | `unknown-league` | none |
| Any request: the last answer was HTTP 429 after the retries | `rate-limited` | `429` |
| Any request: no answer came at all (network down) | `unreachable` | none |
| Any request: another HTTP error, such as 503 | none | the HTTP status |

## Observed, not documented: player stats and projections

Sleeper serves per-player NFL stats and projections that the league endpoints
do not carry. **None of these endpoints is in Sleeper's documented API.**
Everything below is what was observed when they were probed on 2026-10-22, not
a contract: Sleeper can change or remove them without notice.

```
GET https://api.sleeper.app/stats/nfl/player/{player_id}?season_type=regular&season={season}&grouping=week
GET https://api.sleeper.app/projections/nfl/player/{player_id}?season_type=regular&season={season}&grouping=week
```

These two are what `src/sleeper/client.mjs` calls (`playerStats`,
`playerProjections`): one player's whole regular season, back through earlier
seasons. Two league-wide forms were observed as well and are **not read**:
`/v1/stats/nfl/regular/{season}/{week}` and
`/v1/projections/nfl/regular/{season}/{week}` (every player, one week).

**Observed shape.** An object keyed by week number (`"1"`, `"2"`, …). A week
the player has no stats for (a bye, a missed game) is `null` or absent. A week
with stats is an object; the fields read are:

| Field | Read as | Notes |
|---|---|---|
| `stats.gp` | `gamesPlayed` | **required** in every non-null week, unless the week is a stat row without a game (below) |
| `stats.gms_active` | — | read only to recognise an active week without a game (below); a number when present |
| `stats.tm_def_snp`, `stats.tm_st_snp` | — | read only, with `tm_off_snp`, to recognise a stat row (below); never reported; a number when present |
| `stats.gs` | `gamesStarted` | 0 when absent in a week with `gp` of 1 or more (below); otherwise null when absent |
| `stats.off_snp` | `offensiveSnaps` | null when absent |
| `stats.tm_off_snp` | `teamOffensiveSnaps` | null when absent |
| `stats.pts_std`, `stats.pts_half_ppr`, `stats.pts_ppr` | `points` | the one matching the league's reception scoring; null when absent |
| `team` | the player's NFL team that week | used to place a bye; optional |
| `week` | — | checked to match its key when present |

Projections have the same shape with projected values; `stats.gp` and the
points fields are read.

**Sleeper omits zero-valued fields in a stat row (observed 2026-10-24).** A
field whose value is 0 is left out, so a missing field in a stat row is a 0,
not an unknown. A stat row is a week entry whose `stats` carries at least one
of `tm_off_snp`, `tm_def_snp` or `tm_st_snp` as a number (or has `gp` or
`gms_active`). Three cases were observed:

1. **Active, no snap.** `gp` is 0, so it is absent; `gms_active: 1` is there,
   with the team snap counts and `pos_rank_*`, and no `gs`, `off_snp` or
   `pts_*`. A third-string quarterback had 13 such weeks in 2025 and 3 in
   2026; a receiver had 3 in 2025 (weeks 16-18). Status `active, did not play`.
2. **Inactive.** `gms_active` is 0 too: on his team's roster for the game but
   inactive. The entry is a real stat row (`category: 'stat'`, `team`,
   `opponent`, `game_id`) whose `stats` hold only the team snap counts and
   `pos_rank_*: 999`. A rookie quarterback's 2026 week 2 was one. Status
   `inactive, did not play`.
3. **Off the bench, no start.** `gp` is 1 and `gs` is absent: a relief
   appearance. A third-string quarterback in 2026 had week 2 with `gp: 1`, no
   `gs` and 10 of 74 offensive snaps, and weeks 4 and 5 with `gp: 1, gs: 1`
   (fill-in starts). None of his 3 games played in 2025 carried `gs`. In a
   week with `gp` of 1 or more an absent `gs` is read as 0 starts. The rule
   does not extend to `off_snp` or the points fields: absent in a played week,
   they stay null. A start that is still unknown keeps its "not reported"
   wording.

Cases 1 and 2 are read as a week without a game: `gamesPlayed` 0,
`gamesStarted` 0, and points, offensive snaps and snap share null (never 0);
`teamOffensiveSnaps` is kept. The defensive and special-teams counts and the
`pos_rank_*` fields are used only to recognise the row, never reported.
Availability then treats either like any week without a game: `missed` for a
regular starter (an injured starter is usually inactive), otherwise `did not
play (backup)`; for a player listed above a fill-in starter it counts as
a week he did not play. A week with `gp` is read as before, whether or not
`gms_active` is present.

**Shape check.** `src/sleeper/playerStats.mjs` checks every field above before
anything is read, as `src/espn/shape.mjs` does for ESPN. A `stats` object with
none of `gp`, `gms_active` or a team snap count throws, naming `gp`. A missing `gp`, a
wrong type, a week key that is not a week number, or a 404 throws
`SleeperShapeError` naming the field path (`3.stats.gp is missing`), and the
player is reported unavailable with that message. A missing number is never
read as 0, except `gs` in a played week (above).

**Points.** Sleeper publishes standard, half-PPR and full PPR points only. The
league's rate picks the nearest of the three, the same rule FantasyCalc's
values use (`src/receptionScoring.mjs`). A league paying anything else, one
whose rate is unknown, and a TE-premium league each get a caveat
(`playerPointsScoring` in `src/pipeline.mjs`).

**Byes.** A week with no game is a bye only when the season's bye-week table
(`config/bye-weeks.<season>.yml`, built by `scripts/fetch-bye-weeks.mjs` from
the nflverse schedule) has the player's team off that week; otherwise it is a
missed game. A season with no table shipped leaves such a week `unaccounted`,
never missed, and says which command generates the table.

**Cached per league** (`src/pipeline.mjs`, `readPlayerStats` and
`readPlayerProjections`):

- `data/player-stats/<season>/<player id>.json`: the settled weeks only.
  A settled week is fixed, so a player's season is fetched once, and again
  only when a later week has settled; weeks already saved stay as they were.
- `data/player-projections/<season>/week-<n>.json`: projections as fetched
  for that week, by player. Like the trade-value market, the first fetch for a
  week is the one a re-run reads.

The `playerStats` and `playerProjections` provider capabilities gate both. ESPN
reports them unavailable.

## Verifying changes

Sleeper publishes `ppts` (season potential points), which is an independent
check on the optimal-lineup solver: summing the solver's weekly optimums must
reproduce it. That check was used to validate `src/analysis/lineup.mjs` and is the
first thing to re-run if lineup logic changes.

**Reserve and taxi check (2026-10-13).** The operator ran
`scripts/check-sleeper-reserve.mjs` against their own league's saved weeks. It
prints aggregate counts only.

- In the latest saved week, 33 matchup `players` entries were in their
  roster's reserve and 44 in its taxi squad (judged by today's lists), across
  12 rosters. So `players` includes reserve and taxi players.
- Over 4 saved scored weeks, 12 of 12 rosters matched Sleeper's `ppts` within
  0.01 with the solver as it is, and 4 of 12 when today's reserve and taxi
  players were left out.

Sleeper's `ppts` therefore counts reserve and taxi players as candidates, and
the solver reproduces it exactly. Decision (operator, 2026-10-13): keep
matching Sleeper; no change to the Sleeper solver.
