# Best ball

Research for best ball support, 2026-12-26, and the design it leads to. Built so
far: `league.bestBall`, `doctor`'s format line, slots filled by every position
Sleeper lists for a player, the rooting report, a week's analysis
([architecture.md](architecture.md#best-ball-weeks)), the preview
([prompt-design.md](prompt-design.md#context-conditional-sections)), the recaps
and rankings ([editorial-model.md](editorial-model.md#best-ball)), and the trade
and waiver reports, tank watch, future stock, five-year plan and bye exposure
([architecture.md](architecture.md#best-ball-weeks)). Every edition below is
built.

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

## What goes wrong today

Run on the checked league with the code at `e7aa5db`:

- **Recap awards are noise.** Every team is 100% efficient with 0 left on the
  bench, so "manager of the week" and "lineup malpractice" go to whoever sorts
  first. In a week with the player above, one team read 121.5% efficient
  (closed, above).
- **A preview, or anything built during the week, is wrong.** The placeholder is
  printed as each team's starters and its total as the points so far. (Closed
  for the preview and for points so far.)
- **Records rebuilt from saved weeks are empty.** `playoff_week_start: 0` is
  read as "playoffs began in week 0", so 0 of 15 weeks count. This affects any
  league without playoffs, not only best ball. (Closed: `noPlayoffs`,
  `docs/sleeper-data.md`, "Playoff brackets".)
- **The rooting report leaves the league out**, on purpose and says so. Whether
  a reader's complaint is about this, or about a league the flag missed, is
  **not known**. (Closed: the league is counted.)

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
| `init` | No new question. It prints what was found |
| `doctor` | The format line reads `Redraft, best ball (detected from Sleeper)` |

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
