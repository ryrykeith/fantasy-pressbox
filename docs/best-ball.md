# Best ball

Research for best ball support, 2026-12-26, and the design it led to. The design
is built, for Sleeper leagues:

| Part | Where it is described |
|---|---|
| `league.bestBall`, and slots filled by every position Sleeper lists for a player | [sleeper-data.md](sleeper-data.md#best-ball) |
| A week's scores and awards | [architecture.md](architecture.md#best-ball-weeks) |
| The preview | [prompt-design.md](prompt-design.md#context-conditional-sections) |
| Recaps and rankings | [editorial-model.md](editorial-model.md#best-ball) |
| Trade and waiver reports, tank watch, future stock, five-year plan, bye exposure | [architecture.md](architecture.md#best-ball-weeks) |
| The rooting report | [below](#the-rooting-report) |
| `init`, `doctor`, the league file and the status report | [below](#edition-by-edition) |
| What a page built on `fantasy-pressbox/core` has to handle | [below](#what-the-website-sees) |

Not built: anything for ESPN ([why](#espn)). Not checked against a real league: a
dynasty best ball league, one with playoffs, and one that is also Chopped.

In a best ball league nobody sets a lineup. After the games, each team's
highest-scoring legal lineup is counted for it.

How sure each statement is:

- **Sleeper says**: on a Sleeper help page or in its API documentation.
- **Checked**: read from Sleeper's public API on 2026-12-26, in one 12-team
  redraft best ball league whose ID is published in an open-source project's
  tests ([source 5](#sources)). Week 16 was being played, so one read showed
  settled weeks, a week under way and weeks to come.
- **Reported**: measured by other people's public projects, not by us.
- **Not known**: nothing below settles it. Do not assume an answer.

## The kinds of best ball

| Kind | How it is decided | On Sleeper |
|---|---|---|
| Head-to-head | One opponent a week, a win-loss record | Yes. **Sleeper says** best ball is "head-to-head only" [1] |
| Total points | Most points over the season | Not as a mode. **Sleeper says** a league that wants this reads the points in its standings [1] |
| Tournament | Pods on total points, then single-week knockout rounds, as on Underdog [8] | No Sleeper page we read describes one. People do run contests across many ordinary Sleeper leagues [5] |
| With or without moves | Classic best ball is draft-only | Either. **Sleeper says** waivers, free agents and trades are off by default and the commissioner can turn them on at any time [1] |
| Redraft or dynasty | Whether rosters carry over | Two separate settings, below |

## Telling that a Sleeper league is best ball

- **Checked:** `league.settings.best_ball` is `1`. **Reported:** `0` in an
  ordinary league [6], and it can be missing: one library handles a null [4].
  No other value was seen. Read truthy as yes, and a missing one as no.
- **Sleeper says** the commissioner changes it under "Lineup Type", for a new
  league or one in progress [1]. So it can change during a season, and a saved
  week may have been played under the other rule. Sleeper reports only the
  current setting.
- Sleeper's API documentation does not mention `best_ball` or the values of
  `settings.type` [2]. The setting is observed, not promised.
- **It is separate from the league type.** `settings.type` is read as 0
  redraft, 1 keeper, 2 dynasty [4]. The checked league has `type: 0` with
  `best_ball: 1`. A dynasty league with `best_ball: 1` was not seen, but
  nothing in the settings rules it out.
- **Reported:** two live leagues with `settings.type: 3`, one best ball and one
  not, gave every team a `matchup_id` of its own [6]. Another project reads
  type 3 as Chopped, Sleeper's own guillotine league [3]. So best ball can be
  combined with that too. We have not checked such a league.

What else differed in the checked league:

| Setting | Value | Meaning |
|---|---|---|
| `disable_trades`, `disable_adds` | `1`, `1` | Trades and pickups are off. Read these, not `best_ball`: a commissioner can turn them on |
| `roster_positions` | 8 starting slots, 9 `BN` | The same slot names as any league |
| `playoff_week_start` | `0` | No playoffs: both brackets were `null` and all six pairings went on through week 18. `playoff_teams` was still `6` |
| `reserve_slots`, `taxi_slots` | `0`, `0` | **Sleeper says** neither is supported in best ball "this season" [1] |

## Matchups, standings, playoffs

- **Checked:** every week had six `matchup_id`s with two teams on each. The
  pairing rule in [sleeper-data.md](sleeper-data.md#matchup-pairing) holds.
- The type 3 report above shows a best ball league with no opponents can
  exist. Whether a team has one is read from the pairing, never from the flag.
- **Checked:** wins, losses and `fpts` are kept as usual. `fpts` equals `ppts`
  for all 12 teams, because the best lineup is the lineup.
- **Reported:** best ball leagues with playoffs have ordinary brackets [3]. We
  have not checked one.

## What Sleeper sends before, during and after a week

This decides the design.

| When | `starters` | `points` |
|---|---|---|
| After the week settles | The best lineup, in slot order | **Checked:** that lineup's total |
| During the week | A placeholder that does not follow the scores | **Checked:** the placeholder's total, below the real best lineup for all 12 teams, by up to 44 points |
| Before the week | A placeholder: the current one, repeated | 0. **Reported:** one roster had all eight as `"0"`, an empty slot [6] |

Three other projects measured the same thing, and one compared it with the
score Sleeper's own app showed during the week: the app shows the best lineup
so far, the API does not [3][5][7].

So, for a best ball league:

1. A settled week can be read as it is.
2. `starters` before or during a week names nobody who is known to count. It
   must never be printed, counted or judged.
3. A score during a week has to be worked out from `players_points`.

How soon after the last game Sleeper settles a week is **not known**.
`last_scored_leg` was 15 while week 16 was being played, so it marks the last
settled week, as it does for other leagues.

### Does our solver give the same score?

Nearly. `bestLineup` (`src/analysis/lineup.mjs`) matched Sleeper's `points` for
176 of 180 team weeks (12 teams, weeks 1 to 15). On a published fixture of a
second league it matched 12 of 12 in the settled week and was above Sleeper for
12 of 12 in the unsettled one [3].

All four misses were one player. Sleeper lists him as `position: "DB"` and
`fantasy_positions: ["DB", "WR"]`, and `normalizePlayer` read only `position`,
so our solver thought no slot could take him. The same gap hid every fullback
(`FB`, eligible as `RB`). It was not a best ball problem: it lowered potential
points in every Sleeper league that rostered one.

**Closed.** The solver now goes by `fantasy_positions`
([sleeper-data.md](sleeper-data.md#players)), and its answer is tested against
every possible lineup on small made-up rosters. Read again with the fix, all 180
team weeks match.

## What went wrong before

Run on the checked league with the code at `e7aa5db`. All four are closed:

- **Recap awards were noise.** Every team was 100% efficient with 0 left on the
  bench, so "manager of the week" and "lineup malpractice" went to whoever sorted
  first. In a week with the player above, one team read 121.5% efficient. Closed:
  a best ball week has neither the awards nor the figures.
- **A preview, or anything built during the week, was wrong.** The placeholder was
  printed as each team's starters and its total as the points so far. Closed: the
  placeholder is never read.
- **Records rebuilt from saved weeks were empty.** `playoff_week_start: 0` was
  read as "playoffs began in week 0", so 0 of 15 weeks counted. This affected any
  league without playoffs, not only best ball. Closed: `noPlayoffs`
  ([sleeper-data.md](sleeper-data.md), "Playoff brackets").
- **The rooting report left the league out**, on purpose, and said so. Whether
  a reader's complaint was about this, or about a league the flag missed, is
  **not known**. Closed: the league is counted.

## ESPN

**Not known to exist there.** ESPN's page on league types (updated 2026-08-11)
lists Standard and League Manager leagues, and neither it nor the scoring page
mentions best ball [9][10]. ESPN has published a guide to playing best ball
[11], but the page did not load, so what it says about ESPN's own leagues is
not known. A library that reads both platforms writes `best_ball = FALSE` for
every ESPN league [4]. Nothing to detect, so nothing is planned.

## Design

### A setting beside the format, not a fourth format

Decided by the operator, 2026-12-26.

`league.bestBall`, true or false, next to `medianGame`. The format stays
dynasty, redraft or guillotine. It is not a field of `league.format`, because
every prompt prints that object whole.

A format says what the season is for: whether rosters carry over, whether picks
are worth anything, whether teams are knocked out. Best ball says only who picks
the lineup. A league has one answer to each. As a fourth format, a dynasty best
ball league would have to give up one of them, and with it either its future
picks and age curves or its best ball rules. Every place that asks "is this
dynasty?" would need a second case. Superflex is already kept apart from the
format for the same reason.

People still see it as a kind of league: `Dynasty, best ball`.

There is no declared override: Sleeper reports the setting, so nobody needs to
type it.

### Edition by edition

| Edition | Change |
|---|---|
| Rankings (all), strength rating | The rating's `lineup` part already averages each week's best legal lineup, so it is right. The prompt must say lineups set themselves, so depth scores points instead of covering for injuries |
| Preview | No `starters` lines before kickoff. Name the players likeliest to count, from each team's roster and what they have scored, labelled as that. During the week, work out the best lineup so far for `pointsSoFar` |
| Recap, chop recap | Settled weeks only. The lineup is the best lineup. No efficiency, potential points, bench pain, manager of the week or lineup malpractice. Good replacements are facts: who counted for the first time, points by position |
| Trade report | `lineupEffect` ranks a full roster and still works. A trade that changes no projected starter is not "depth only" here: the player can count any week |
| Waiver report | Off when `disable_adds` is 1, saying so. The trade report the same with `disable_trades` |
| Tank watch | Max points-for equals points-for, so a draft order by either is the same. Nobody can tank by benching players, and the prompt should not suggest it |
| Future stock, five-year plan, bye exposure | Never today's `starters`, the placeholder. The starters are the best legal lineup by points scored in the settled weeks, named as that, or not known |
| Catch-up | Nothing of its own. Settled weeks are right, and it follows each edition |
| `init` | No new question. It prints what was found, and writes nothing for it |
| `doctor` | The format line reads `Redraft, best ball (detected from Sleeper)` |
| League file | Each saved week carries `league.bestBall`. It is not in `settings`, which holds only what a folder declares |
| `inspectLeague` | `league.bestBall`: what Sleeper says now, else the newest saved week that says, else null |

### The rooting report

Count the league. More points from any rostered player can never lower a best
ball score, so "root for your players, against your opponent's" is right for
the whole roster. What is not known is whether a given player's points will
count, and the report says that.

- Both sides: every rostered player who can fill one of the league's starting
  slots, less anyone in a reserve or taxi slot (whether Sleeper counts those in
  best ball is **not known**, so they are left out).
- The league is marked best ball in the report's data. The terminal and
  the page mark it too, and the page says "on your roster" instead of "starts
  for you". Both print one note: *Best ball: his points count only if he makes
  the best lineup.*
- When every counted league is best ball, the closing line says rosters can
  change until kickoff, not lineups.
- No opponent is still `no-opponent`. The `best-ball` left-out reason goes.
- A roster with nobody usable is `no-players`, not `no-lineup`: nobody sets a
  lineup there, so none can be empty.

**How much one player weighs.** Decided by the operator, 2026-12-26: the first
choice below. The checked
league has 17 usable players a team for 8 slots. At the league's full weight,
17 names a side enter the report where another league adds 8 or 9, and a
fourth-string back in the top league ranks beside a sure starter. The choices:

1. **Full weight, sure starters first (chosen).** One rule to explain, and
   the weight still means "how much this league matters". Among players with
   equal scores, those who start somewhere come first.
2. **Half weight.** About half of a roster counts each week, so it is fair on
   average. But it halves a star who counts nearly every week.
3. **By projection.** Only the likeliest best lineup counts. It is the closest
   to other leagues, but it needs projections for every player, and it guesses.

## What the website sees

Every change to what `fantasy-pressbox/core` returns or accepts, compared with
0.5.0. "Any league" marks a change that is not only for best ball. A field that is
"only there" in some case is absent otherwise, not false.

### Exports

- **New:** `ROOTING_BEST_BALL_NOTE`, the sentence "Best ball: his points count only
  if he makes the best lineup."
- No export was removed or renamed.

### The league (`openLeague`, and `league` from `prepareEdition`)

| Field | What it holds |
|---|---|
| `bestBall` | New, always there. True when lineups set themselves. False on ESPN. It is not in `league.format` |
| `noPlayoffs` | New, any league, always there. True when Sleeper says the league plays none. False on ESPN, which does not say |
| `playoffWeekStart` | Any league. Null where Sleeper sends 0. With `noPlayoffs: false`, null still means not known |
| `tradesOff`, `pickupsOff` | New, any league, always there. True when that kind of move is switched off now. False on ESPN |

Each record in `players` has a new `positions` list on Sleeper, every position he
can start at. `position` is still the one to print.

`league` from `prepareEdition` has today's setting. An edition about a past week
goes by the rule that week was played under, so ask whether `context.bestBall` is
there, not `league.bestBall`.

### The status report and the league file

- `inspectLeague(...).league.bestBall`: new. True, false, or null when not known:
  nothing is saved, or every saved week is from 0.5.0 or earlier. Do not show null
  as "no".
- A saved week's `league` in `seasons.<year>.snapshots` has a new `bestBall`. No
  top-level key or setting was added and `schemaVersion` is still 1, so older files
  import here and 0.5.0 can read new ones.
- A saved best ball week's `analysis` has no `potentialPoints`, `lineupEfficiency`
  or `optimalLineup` on a team, and no `benchPain`, `managerOfTheWeek` or
  `lineupMalpractice` award. One saved before the week settled has `notFinal: true`,
  and can have null `points` with `pointsUnavailable`, as in `thisWeek`
  [below](#the-context).
- A saved week's `byeExposure` entry has `scoredWeeks` in a best ball league, or
  `startersUnavailable` in place of `weeks`.
- A saved `draftOrder` in a league with no playoffs has `noPlayoffs: true`, and
  each slot's `inPlayoffField` is null (any league).

### Image cards (`cardFacts` and `replyCards`)

No field was added, removed or renamed. What changes is what some hold:

- **`starters`** (`cardFacts`, preview) is not a lineup in a best ball league. It
  holds the players the prompt listed as likely to count, in the same shape. It is
  null when none was listed: in week 1, in a preview built after its week was
  played, and for a team with nobody to go by.
- **`watch`** (preview card) is matched against that list, so do not call him a
  starter. It is null when there was no list.
- **`pointsSoFar`** (preview) is the best lineup so far, and can go to another
  player's points later. It is null when that lineup cannot be worked out.
- **When a team's score is not known** (recap; a player has no position on file and
  the week is not settled), that team's `score` is null. The game's
  `winnerRosterId`, `margin` and `tie` are null, `pick.correct` is null, and
  `topScorers` is empty, even though the other team's score is known.
- **A recap card does not say that its week is not final.** One built before
  Sleeper settles the week still has a `winnerRosterId`, a `margin` and
  `topScorers`, all as they stood. Look for `context.weekNotFinal`, and label the
  card "so far". From 0.7.0 the recap's cover and awards cards do say it, in
  `notFinal` ([image-cards.md](plans/image-cards.md#cover-and-awards-cards)).
- Trade cards and ranking cards are unchanged.

Three notes are reworded, in any league. Their codes are the same:

| Code | `reason` now |
|---|---|
| `unknown_player` | "WATCH has a name that could not be matched to a player listed for *team*." It said "one of *team*'s starters" |
| `unknown_player` | "WATCH has a name that could not be matched to a player listed for either team." It said "one of either team's starters" |
| `missing_label` | "WATCH names no player for *team*." It said "names no starter" |

### The rooting report

- **Left-out codes.** `best-ball` is gone. `no-players` is new: "You have no active
  player who can fill a starting slot in this league."
- `findManagerLeagues` returns a best ball league with `canCount: true` and a null
  `reason` and `code`. Whether anyone can count is known only once
  `loadRootingReport` has read the week.
- **The mark.** `bestBall: true` is only there on a best ball league, in `leagues`,
  and on that league's entries in each player's `leagues`. `rootingView` keeps both.
  Pass it on a league given to `buildRootingReport`, with every player who could
  count for each side as its `starters`.
- **Words.** In a marked entry a player is "on your roster" or "on your opponent's
  roster". He does not start. Say `ROOTING_BEST_BALL_NOTE` once when any counted
  league is marked. `renderRootingHtml` does all of this, adds "best ball" beside
  the league's name, and says in its key what a filled and an outlined letter mean.
- **Closing line.** New in 0.6.1. When at least one league is counted and every
  counted league is marked, `renderRootingHtml` ends the page with "Rosters can
  change until kickoff." With no marked league, a mix, or no counted league it says
  "Lineups can change until kickoff." as before. No field or export changed, so a
  surface that writes its own closing line has to make the same choice.
- **Order.** At equal scores, players who start in an ordinary league come before
  those only on best ball rosters. With no best ball league the order is as before.

### Building an edition (`prepareEdition`)

- A best ball `preview` or `survival-preview` first saves any earlier weeks missing
  from the store, so it can make more requests than before.
- `message` on an edition that was not built can add "This league has trades
  switched off.", "This league has pickups switched off." or "This league has trades
  and pickups switched off." (any league).
- `buildPrompt` refuses an empty trade or waiver report with the same words added
  (any league).
- New refusals for a league with no playoffs (any league). They are errors with no
  code:
  - a tank watch whose draft order splits teams on the playoffs: "This league has no
    playoffs, but the rookie draft order in config/rookie-draft.yml puts the teams
    that make the playoffs and the teams that miss them in separate groups, …";
  - a tank watch with no start week declared: "This league has no playoffs, so there
    is no playoff start to work out the middle of the season from. …"
- A five-year plan with no scored week warns "who this best ball team starts is not
  known" in place of "today's starters have no production to report".
- `gradePredictions` has a new `reason` on an entry it could not grade: "a score is
  not known".

### The context

`prepareEdition` returns it as `context`, and `buildPrompt` reads it. All the
fields below are only there when they apply.

**New at the top level**

| Field | When | What it holds |
|---|---|---|
| `bestBall` | A best ball edition | `note`, and what explains the edition's lists: `likelyToCount` and `countingNow` (preview), `depth` (trade and waiver reports), `byeExposure` (survival editions) |
| `weekNotFinal` | A recap, chop recap or ranking built on a best ball week that is not settled | `note` |
| `previousWeekNotFinal` | New in 0.6.1. A preview built before last week, a best ball week, is settled | `note` |
| `tradesOff`, `pickupsOff` | Any league with that move switched off | `note` |

**Changed inside**

| Field | Change |
|---|---|
| `league` | `noPlayoffs: true` is new, and `playoffTeams` is then null (any league) |
| `editorial.awards` | No `manager_of_week`, `lineup_malpractice` or `bench_pain` in best ball |
| `teams[]` | No `potentialPoints` in best ball. In future stock, `startingLineupAge` can read "not known: …", and `byPosition` then has no starting ages |
| `upcomingMatchups[].teams[]` (preview) | No `starters` in best ball. `likelyToCount` and, once the week has begun, `countingNow` are new, as lists of lines. `pointsSoFar` is absent when not known |
| `weekUnderway.note` | In best ball it points to `countingNow`, not to a starter's line |
| `thisWeek`, `previousWeek` | No `potentialPoints` or `lineupEfficiency` in best ball, and no `bestPossibleLineup` in `thisWeek` |
| `thisWeek` when a score is not known | That team's `points` is null, with `pointsUnavailable` saying why. The game has no `leader`, `trailer` or `margin` (null), `awardFacts` is empty, and every `rank` in `scoringOrder` is null |
| `thisWeek` with `weekNotFinal`, `previousWeek` with `previousWeekNotFinal` | Renamed in 0.6.1. Each game, `awardFacts.biggestBlowout` and `awardFacts.closestGame` have `leader` and `trailer` in place of `winner` and `loser`, null when level or not known. `awardFacts.highestLosingScore` is `awardFacts.highestTrailingScore`. A settled week keeps the old names |
| `trades[].sides[].lineupEffect` | No `depthMove` in best ball. `depthThatCanScore` lists the players received who are outside the projected lineup |
| `playerHistory`, `playerHistoryNote` (trades, pickups) | "counted" and "did not count" in best ball, not "started" and "benched" |
| `byeExposure[]` | `unavailable` in place of `weeks` when a best ball team's starters are not known |
| `faabMarket` | Absent with pickups off (any league) |
| `rosterWindow` (future stock) | `startersBasis` in best ball: what the starters are, or `{ unavailable }` |
| `fiveYearPlan` | `startersBasis`, as above. When it is unavailable, `roster` replaces `starters` and `bench`, and `startersPastDecline` and `starterPointsBeforeCliff` in each season are `{ unavailable }` |
| `trades[].sides[].draftPosition` | With no playoffs, `playoffLine` is "none: this league has no playoffs" and `belowPlayoffLine` is null (any league) |
| `currentSeed` (each side of a trade) | Absent with no playoffs (any league) |
| `depthBefore`, `depthAfter` (trades, pickups) | A player listed at two positions is counted at both (any league) |

Those names change only in the context. The saved week's `analysis`, `cardFacts`,
`replyCards` and `previousPredictions` keep their fields and values, so an
unsettled recap card still has a `winnerRosterId`
([above](#image-cards-cardfacts-and-replycards)). The `awards` added to `cardFacts`
in 0.7.0 are the exception: they say `highestTrailingScore` too.

**`unavailable` entries**

| `field` | When |
|---|---|
| `likelyToCount` | New. A best ball preview has nobody to list, for every team or for some |
| `pointsSoFar` | New. A best ball team's points so far cannot be worked out |
| `starters` | New. A best ball five-year plan has no scored week to go by |
| `startingLineups` | Can now also give the reason a best ball lineup could not be worked out |
| `playoffField` | Now also for a league with no playoffs, with its own words (any league) |
| `faabMarket` | Says that pickups are switched off, when they are (any league) |
| `previousWeek` | Its instruction names `likelyToCount` in best ball, not `starters` |
| `otherRosters` | In a five-year plan with trades off, its instruction says to describe no move (any league) |

### Prompts (`loadAssets`)

All 14 shipped prompt files changed. The new text is in `<!-- if: ... -->` blocks,
which now also take `bestBall`, `weekNotFinal`, `tradesOff` and `pickupsOff`, a
`not`, and an `and`. Load the prompts and the code from the same version: 0.5.0
refuses the new conditions, and 0.6.0 refuses `previousWeekNotFinal`, which came
in 0.6.1. A league that is not best ball and has trades and
pickups on gets the same instructions as before.

## Sources

Read 2026-12-26.

1. Sleeper help, [Do you offer Best Ball?](https://support.sleeper.com/en/articles/4100708-do-you-offer-best-ball) (dated 2026-09-24)
2. Sleeper, [API documentation](https://docs.sleeper.com/)
3. Public pull requests that measured best ball scores:
   [dynastygeneral 523](https://github.com/greenpantsisaiah/dynastygeneral/pull/523) (also the fixture),
   [sleeper-nytman 148](https://github.com/JoshSumner/sleeper-nytman/pull/148)
4. ffscrapr, [`sleeper_league.R`](https://github.com/ffverse/ffscrapr/blob/main/R/sleeper_league.R) and [`espn_league.R`](https://github.com/ffverse/ffscrapr/blob/main/R/espn_league.R)
5. [flexspotff 145](https://github.com/chrisparsons83/flexspotff/pull/145), twelve best ball leagues run as one contest; its tests name the league we checked
6. browser-harness, [notes on Sleeper's API](https://github.com/browser-use/browser-harness/blob/main/agent-workspace/domain-skills/sleeper/scraping.md)
7. [nfl-draft-helper 129](https://github.com/carnade/nfl-draft-helper/pull/129)
8. Fantasy Life, [Underdog contest guide](https://www.fantasylife.com/articles/best-ball/best-ball-contest-guide-five-strategies-for-five-contests-on-underdog), read in search results only
9. ESPN help, [League types](https://support.espn.com/hc/en-us/articles/46844252151572-League-Types-in-ESPN-Fantasy) (updated 2026-08-11)
10. ESPN help, [Scoring formats](https://support.espn.com/hc/en-us/articles/360003914032-Scoring-Formats) (updated 2026-11-12)
11. ESPN, [How to play best ball](https://africa.espn.com/fantasy/football/insider/story/_/id/40673495/how-play-best-ball-fantasy-football-roster-rules-guide) (404 when read)
