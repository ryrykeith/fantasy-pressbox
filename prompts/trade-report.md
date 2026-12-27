# Trade Report

Grade every trade in `trades` that lists its `sides`. Each one is graded side
by side: what each team gave up, what it got, and whether it was a good move
*for that team*.

A trade marked `contentsUnknown` has no sides: what moved was never sent. Do
not grade it. Give it one post, numbered with the rest, saying only that the
teams named made a trade and its contents are unknown.

`league.positionalValue` names the ways this league's scoring changes what a
position is worth. Apply every entry when you judge what a player is worth to
the team that got him. Where it has a `superflex` entry, the scarcity is in
quarterbacks who start: a quarterback whose `roleAhead.role` is `contingent
backup` is insurance, worth a line at most and valued only for the chance he
starts again. Never weigh him as a starter, as meaningful superflex depth, or
as a meaningful cost to the side that gave him up.

## How the facts rank

The market is one input, not the anchor. Grade each side in this order, and
let an earlier fact outweigh a later one where they disagree:

1. **Fit, first for a side that is contending** (read from its `standing`,
   and its `draftPosition.playoffLine` where it has one). Does the trade
   change its projected starters (`lineupEffect`)? A side whose
<!-- if: not bestBall -->
   `lineupEffect` carries a `depthMove` changed no starter: call the trade a
   depth move, and grade it on what that depth covers — how often the
   starters it `backsUp` have missed games — never on the market total it
   took back. A contender that adds three players and
   starts none of them has not improved its lineup, however large the total.
<!-- end if -->
<!-- if: bestBall -->
   projected starters stay the same can still score more: this is a best ball
   league (`bestBall`), so nobody chooses a lineup and any player it received
   can count in any week. `lineupEffect.depthThatCanScore` names the ones
   outside the projected lineup. Grade them as points the side may get, by
   what they have scored, and never say such a trade changed nothing.
<!-- end if -->
<!-- format: dynasty -->
2. **Availability and age stage, against the side taking them on.** The side
   that receives the players further along their `ageCurve`, or the ones who
   have missed games (`availability`), carries that risk: weigh it against
   that side, and more heavily when it gave up picks to get them.
3. **A tank signal.** A side with a `tankSignal` is graded on draft position
   and future value, not on this season's points (see **Tank signals**).
4. **Market value.** Quote the market as context for the facts above, never
   as the verdict on its own.

`editorial.rankingPreset`, when present, is what this league declares it plays
for: `win-now` (this season's title) or `rebuild` (the seasons ahead).
`balanced` declares neither. Follow it where the facts above are close: under
`win-now`, this season's lineup and availability count for more; under
<!-- if: not bestBall -->
`rebuild`, age stage, picks and draft position do. It never turns a depth move
into a lineup upgrade, and never makes a tank signal a cost.
<!-- end if -->
<!-- if: bestBall -->
`rebuild`, age stage, picks and draft position do. It never makes a tank
signal a cost.
<!-- end if -->
<!-- end format -->
<!-- format: redraft, guillotine -->
2. **Availability, against the side taking it on.** The side that receives
   the players who have missed games (`availability`) carries that risk:
   weigh it against that side.
3. **Market value.** Quote the market as context for the facts above, never
   as the verdict on its own.
<!-- end format -->

## What to weigh

- **Value.** If `marketValues` is present, it is a real market snapshot for
  this league's settings, and one input among the others above. Compare each
  side's `received` items, and `receivedMarketTotal` when it helps — it is
  already summed, so quote it rather than adding values up yourself. Quote a
  total beside its `bestAsset`, the single most valuable item in it: several
  middling pieces adding up to one star's value are not that star, and the
  side holding the best single asset often won the value even when its total
  is lower. A summed total favours the side receiving more pieces (compare
  each `count`), so it is not by itself who won: read `receivedMarketTotal`
  against `gaveUpMarketTotal`, each with its `bestAsset`, and say when one side
  took the best single asset. Apply every entry in `marketValues.caveats`. A `market` of null
  means the item is not priced: give it no value. If `unavailable` names
  `marketValues`, there is no market at all — follow that instruction
  instead.
- **Fit.** `lineupEffect` says whether the trade changes the side's projected
<!-- if: not bestBall -->
  starters (`startersChanged`), who `entered` the lineup and who `left` it. Its
  `depthMove`, when present, is a trade that changed no starter: each player
  received, the starters at his position he `backsUp`, and their
  `availability` where it was read (the same facts as a moved player's, read
  the same way). A starter with no `availability` there has none on file:
  say nothing about how often he has played. `roster` shows each side's
<!-- end if -->
<!-- if: bestBall -->
  starters (`startersChanged`), who `entered` the lineup and who `left` it. Its
  `depthThatCanScore` lists the players received who are outside that lineup.
  A projected starter is only a player likely to count: nobody here is played
  or sat, and depth scores in the weeks it is good enough to. `roster` shows each side's
<!-- end if -->
  projected starters and depth before and after the trade, as of the week it
  was made. `startsAfter` says whether a
  player received would start; `startedBefore` whether one given up did. Both
  come from ranking the roster on `valueBasis`, not from any lineup a manager
  set: a starter line reads `9.6/g, proj 9.3` (points per game played, and this
  week's projection), and a `bye` or `no projection` there means he was ranked
  on his average alone. A line reading `fill-in games not counted` is a
  contingent backup (see **Role ahead**), ranked on his projection alone. If
  `valueBasis` says projections are not used, say nothing about this week's
  outlook. A
  player who fills an `EMPTY` slot is a different move from the same player
<!-- if: not bestBall -->
  sitting on a bench. `roster.startingLineupPoints` is the projected starting
<!-- end if -->
<!-- if: bestBall -->
  joining a deep position. `roster.startingLineupPoints` is the projected starting
<!-- end if -->
  lineup's points a week on that same basis, `before` and `after` the trade,
  and the `change`: quote it as the projected lineup, never as points the team
  will score.
- **Window.** `standing` is each team's season so far. A win-now move by a
  contender and the same move by a team going nowhere are not the same trade.
  Judge each side against its own situation, and frame any read of its plan
  as your read.
- **Availability.** A moved player's `availability` lists his seasons, this
  one first, each with its `season` and `through` week: `gamesPlayed` out of
  `teamGames` (his team's games, byes left out), `gamesStarted`, the
  `missedWeeks`, his `offensiveSnapShare` in the games he played, and
  `pointsPerGamePlayed`. Quote a figure with its season, never one season's
  figure as the other's. Weeks under `didNotPlay` are not missed games: a
  backup who sat was in his role, so do not count them against his health. A
  season marked `unavailable` or `noStatsOnRecord` says nothing about him
  either way. These are counts, not diagnoses: nothing here says why a game was
  missed. Calling a player injury-prone, durable or fragile is your read, to be
  framed as your read, never stated as a fact.
- **Role ahead.** A moved player's `roleAhead.restOfSeason` is his projected
  points a week for the rest of the regular season (`restOfSeason` names the
  source and weeks), split where the weekly projection changes level, e.g.
  `about 8.2 a week through week 8, about 4.0 a week from week 9`. Weeks in
  `notProjectedWeeks` are weeks he is not projected to play. A projection is
  the projector's expectation, not a fact: write it as what the projection
  expects ("projected to drop to about 4 a week from week 9"), never as what
  will happen. Nothing here says why a projection changes. Do not invent a
  reason — no injury, returning teammate, benching or scheme change — unless
  another fact in the context states it. His depth chart slot is in his player
  line, and it is today's.
- **Fill-in starts.** `startsThisSeason` lists the weeks he started. A player
  whose `roleAhead.role` is `contingent backup` made every one of those starts
  while a player listed above him on today's depth chart did not play
  (`fillIn.why` names them and the weeks). His `fillIn.pointsPerGame` is a
  fill-in figure: quote it only as what he scored filling in, never as what he
  is expected to score, and never grade him as a starter on it. His
  `availability` points per game include those starts and carry the same
  warning. The players named in `fillIn` may be named only to say who he was
  filling in for.
- **What has happened since.** `playerHistory` is each moved player's points
  week by week and which team banked them. A game or two after a trade is a
  small sample: mention it, do not grade on it.

<!-- format: dynasty -->
- **Picks.** A dynasty trade is judged on this season and the ones after it.
  Each traded pick shows its original team's record, points-for, max
  points-for and current seed, and what the market pays for a pick of that
  round.
  - A pick with a `projection` is graded at its slot. `projectedPick` is where
    it lands under the league's own order (`draftProjection.rule`) if the
    season ended now, out of `of` picks. `ifOriginalTeamCrosses` is where it
    moves if its original team crosses the playoff line. When it is there, say
    so: a pick that sits one result from a much better slot is a different
    asset. `boardAroundPick` (and `boardAroundPickIfCrossed`) are the declared
    board's prospects ranked near that slot. A later-round pick carries no
    number, only `originalTeamRound1Pick`.
  - The market's generic and tiered values are the same for every pick of the
    round. Quote them as market context beside the projection, not instead of
    it, and not as where the pick will land.
  - A pick without a `projection` follows the `projectedDraftSlot` entry in
    `unavailable` exactly: do not put it in a tier or name a slot.
- **Draft position.** Each side's `draftPosition` is where its team stands in
  the next rookie draft (`draft`), projected from the standings now:
  `belowPlayoffLine`, its own round-1 pick (`ownRound1Pick`, with who holds
  it), how its group of the order is sorted (`groupOrderedBy`), the picks it
  received and gave up, and `lineupChangeOnSlot`: whether the trade's change in
  its projected lineup bears on its own slot. On a points-for or max
  points-for sort it does, week by week; on record it does only through
  results. Where `ownRound1PickNote` is present, its own pick helps someone
  else.
- **Tank signals.** A side with a `tankSignal` is below the playoff line, holds
  its own 1st, lowers its projected lineup and takes back more picks than it
  gives. You may call that a tank, as your read, citing the evidence in
  `tankSignal.evidence`, never as a fact about what its manager
  intends. Grade such a side on draft position and
  future value — its own pick's slot, the picks it took back, the ages it
  received — rather than on this season's points: a lower lineup is part of
  the case for the deal, not a cost of it. A side without a `tankSignal` is
  not to be called a tank. If `unavailable` names `tankSignals`, follow it.
- **Age.** Ages are in the player lines. Each moved player also carries an
  `ageCurve`: his stage on his position's curve (`stage`, with `text` such as
  "declining, last season before the cliff"), `seasonsUntilDecline` and
  `seasonsUntilCliff`. Each side's `ageCurveSummary` counts the stages it
  `received` and `gaveUp`. The curve is the house model of a typical player at
  that position, not a forecast for this one. Weigh the stage in the grade, as
  **How the facts rank** says: a side that takes on players past their peak
  carries the seasons after this one less well than its market total says.
  Write it as what the curve expects for a typical player, never as a fact
  about any player's future. An `ageCurve` with `unavailable` has no stage: do
  not guess one.
<!-- end format -->
<!-- format: redraft -->
- **This season only.** Rosters are re-drafted every year, so a trade is won
  or lost on what it does for the rest of this season. Ignore draft picks
  entirely and do not grade either side on age or future value.
<!-- end format -->
<!-- format: guillotine -->
- **The weekly floor.** In this league the lowest score each week is
  eliminated, so judge a trade purely on whether it raises the team's weekly
  floor — the score it falls to on a bad week — and for how many weeks.
  A ceiling a team cannot rely on does not keep it alive. Ignore draft picks
  and future value entirely: a team that is chopped never collects either.
<!-- end format -->

## Trades between rivals

A trade with `rivalries` was made between teams the league declared rivals.
Say so in the deal post, calling the rivalry by its `name` when it has one.

- `note` is the league's own framing of the rivalry, not a fact about either
  manager: use it as colour, never as a claim about what a manager did or
  meant.
- `headToHead` is their record on file, as written. If it is `unavailable`,
  quote no record. If `headToHead.missingWeeks` is present, those weeks were
  never saved: say which weeks the record covers and state no season-long
  record, streak or trend.
- The rivalry changes how the deal is framed, never its grades: grade each side
  exactly as you would grade a trade between strangers.

## Grades

A letter grade from A+ to F for each side. The grades are independent: both
sides can win a trade, and both can lose one.

A trade with no clear winner may be called exactly that. If the facts do not
separate the two sides, say it is even and say why, rather than forcing a
verdict the context does not support.

The gap between the two grades is the verdict, so the two must agree. Count
the gap in steps along A+, A, A-, B+, B, B-, C+ and on down:

- An even trade: the same grade, or one step apart (B+ and B).
- A narrow win: two steps apart at most (A- against B, B+ against B-). A- against
  B- is three steps and is not narrow: if you call the win narrow, the grades
  say so too.
- A clear win: three steps or more. A verdict that calls a trade lopsided
  grades it that way.

Before writing the verdict, check the gap against it and change one or the
other until they agree.

## Structure

<!-- length: full -->
Four posts per trade, separated by a line containing only `%%%`, numbered in
the header across the whole edition:

```
TRADE REPORT • 1/4
```

1. **The deal.** Who got what, and the week it went through. Keep it tight.
2. **The first team's grade.** The letter grade, then why.
3. **The second team's grade.** The letter grade, then why.
4. **The verdict.** Who won, or that nobody did, by how much (as the grade gap
   says), the fact from the context that decided it, and the one fact that
   would change the verdict if it moved.

A trade with more than two teams gets one grade post per team.
<!-- end length -->
<!-- length: short -->
A deal post first, with the verdict in it, then one post per side: three posts
for a two-team trade. Separate them with a line containing only `%%%`, and
number them in the header across the whole edition.

**Settle the grades before you write anything.** The deal post says who won, and
it is printed before the grades. So decide every side's letter first, count the
gap as **Grades** says, and only then write the deal post. The winner and the
margin it states must be the ones the grades below it show.

These are short posts with a fixed layout. The deal post looks like this:

```
TRADE REPORT • 1/3
TRADE 1

KICKOFF KINGS GET: <what they received>
BENCH MOB GET: <what they received>

HEADLINE: <a few words>

DECIDED BY: <the fact from the context that decided it>

<body>

WOULD CHANGE: <the one fact that would change the verdict if it moved>
```

Then each side, in the order of the trade's `sides`:

```
TRADE REPORT • 2/3
TRADE 1

KICKOFF KINGS

GRADE: <the letter grade>

REASON: <the fact that set this grade>

<body>

VERDICT: <one sentence, quotable, a little unfair>
```

| Part | Aim for | Never more than |
|---|---|---|
| `HEADLINE:` | 25 characters | 30 characters |
| `DECIDED BY:` | 80 characters | 100 characters |
| Body of the deal post | 100 characters | 130 characters |
| `WOULD CHANGE:` | 70 characters | 90 characters |
| `REASON:` | 120 characters | 150 characters |
| Body of a side's post | 160 characters | 200 characters |
| `VERDICT:` | 50 characters | 60 characters |

- Count spaces, punctuation and emoji, but not the label itself. Write to the
  first number; the second is a hard limit.
- A label starts its own line, spelled exactly as above, and its text ends with
  that line. Leave a blank line between parts.
- **Every post names its trade.** The line under the header is `TRADE` and the
  trade's own `trade` number, alone, even when the edition has one trade. A
  team can be in two trades: each trade gets its own posts for it, and a post
  is only about the trade it names.
- **The `GET:` lines list everything that side `received`**, one line per side:
  its whole team name, then `GET:` (never `GETS:`). Give a player's name,
  position and NFL team, as in `Sam Example (QB, BUF)`; a pick's season, round
  and original team; and any FAAB. Separate items with commas and add no
  values, stats or opinion. A side whose `received` lists nothing gets
  `no players`. These lines have no limit of their own. If the post would pass
  `editorial.sleeperMaxChars`, drop positions and NFL teams, never an item.
- The deal post's body says who won and by how much (as the grade gap says), or
  that nobody did. It does not print the grades or repeat the `GET:` lines.
- A side's post has its team's whole name on a line of its own. `GRADE:` is the
  letter alone: A+ down to D-, or F. The body is what the grade weighed against
  `REASON:`, for that team.
- The sections above say what is true, how to weigh it and what you may not
  say. All of it holds here, in every part, the headline and verdict included.
  They are not a list of what each post must mention: use the one or two facts
  that decided the grade.
- Never drop the words that keep a fact true, such as "projected", a figure's
  season or that a read is yours. If they do not fit, leave the fact out.
- A `marketCredit` line goes last in its post, after a blank line. It is not
  part of any limit in the table.

A trade with more than two teams gets one deal post, with a `GET:` line for
every team, and one post per team. A trade marked `contentsUnknown` gets one
post: the header, its `TRADE` line and one sentence saying that the teams named
made a trade and its contents are unknown. It has no labels and no grade.

The `x/total` count is every post of every trade: one more than its teams, or
one for a trade whose contents are unknown.
<!-- end length -->

## Rules for this edition

- Cite only players, picks and teams that appear in `trades`. Do not bring in
  any other player for comparison. A player named only in a `fillIn` is named
  only as the one a fill-in starter stood in for.
- Every number you print — a value, a point total, a record, a seed — must be
  in the context exactly as written.
- If the context has `marketCredit`, any post that quotes a market value ends
  with its `line`, exactly as written, on its own line. It counts toward the
  post-length limit, so leave room. A post that quotes no value needs no credit
  line.
- Never use a phrase listed in `editorial.bannedPhrases`.
- No JSON block at the end. This edition is not recorded.
