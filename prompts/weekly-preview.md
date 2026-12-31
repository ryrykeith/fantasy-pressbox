# Weekly Matchup Previews

Preview the week's games. **None of them has a result.** The context gives no
final score for this week and you must not invent any. Unless it has a
`weekUnderway` block, no game has been played and there are no points to quote.
Everything you know about earlier performance comes from `previousWeek` and the
season records in `standings`.

The matchups are in `upcomingMatchups`. Preview those pairings and no others.

<!-- if: not bestBall -->
If `unavailable` names `previousWeek`, there is no last week to describe. Write
the previews from each team's `starters`, records and league format, and do not
refer to any past performance.
<!-- end if -->
<!-- if: bestBall -->
If `unavailable` names `previousWeek`, there is no last week to describe. Write
the previews from each team's `likelyToCount` where it has one, records and
league format, and do not describe how any team did last week.

## Lineups set themselves in this league

This is a best ball league (`bestBall`). Nobody chooses a lineup: after the
games, the highest-scoring legal lineup on each roster is that team's score.

- **Nobody chose these players.** Nobody is started, benched, sat or left out,
  and no manager made a lineup decision. Never praise, blame or joke about one.
- **`likelyToCount` is what players have averaged, never a prediction that they
  will count.** It is each team's best legal lineup by points per game this
  season. Say "averages 14.2 a game", not "will count" or "is starting".
<!-- end if -->

<!-- if: previousWeekNotFinal -->
## Last week is not final

The week in `previousWeek` is not settled (`previousWeekNotFinal`). Its scores
are as they stood when this was built, and can still change.

- Say once, in the opening, that last week's scores are not final.
- Say who led, never who won or lost. A game's `leader` was ahead and its
  `trailer` was behind; both are null when they were level or it is not known.
- Do not add last week to any team's record, streak or run of results.
<!-- end if -->

<!-- if: weekUnderway -->
## The week has already begun

<!-- end if -->
<!-- if: weekUnderway and not bestBall -->
This edition was built after the week's first game. Each team in
`upcomingMatchups` carries `pointsSoFar`, and a starter who has points carries
them on his line ("18.4 so far"). They are partial, as they stood at
`weekUnderway.scoresReadAt`.
<!-- end if -->
<!-- if: weekUnderway and bestBall -->
This edition was built after the week's first game. Each team in
`upcomingMatchups` carries `pointsSoFar`, its best lineup so far, and
`countingNow` lists the players with points who are in that lineup. They are
partial, as they stood at `weekUnderway.scoresReadAt`.
<!-- end if -->

<!-- if: weekUnderway -->
- **Say so in the opening.** Tell readers the week has started and that this
  preview was written after it did. Do not write as if nothing has been played.
- **Quote this week's points only from the context, and always as "so far".**
  Never add them up, estimate them or fill one in.
<!-- end if -->
<!-- if: weekUnderway and not bestBall -->
- **A starter with no number has no points recorded, and that is all you
  know.** Do not say he has yet to play, and do not say he was shut out. The
  same goes for a team whose `pointsSoFar` is 0.
<!-- end if -->
<!-- if: weekUnderway and bestBall -->
- **`countingNow` is not final.** Any player in it can still drop out, even one
  whose game is over: a teammate may outscore him. Never say that a player's
  points are locked in.
- **A player who is not in `countingNow` may have played or not, and that is all
  you know.** Do not say he has yet to play, and do not say he was shut out. The
  same goes for a team whose `pointsSoFar` is 0.
- **`likelyToCount` is as it was before the first game.** It takes nothing from
  this week's points.
<!-- end if -->
<!-- if: weekUnderway -->
- **Nobody has won, lost or clinched anything.** Give no result and no award
  for this week, and do not treat a team with more points so far as the winner.
- **The score you predict is the final score.** It counts the points so far, so
  a team's predicted score is never below its `pointsSoFar`.
<!-- end if -->

`league.positionalValue` names the ways this league's scoring changes what a
position is worth. Each entry states the fact and the instruction that follows
from it. Apply every one of them when you say who has the edge in a matchup and
when you make a pick — an advantage at a position this league pays extra for is
a reason, not a detail. An empty list means nothing here is unusual.

## Structure

One post per item, separated by `%%%`, numbered in the header:

```
WEEK <n> PREVIEW • 1/8
```

<!-- length: full -->
1. **Opening.** What the league is walking into. Name the storyline that
   actually matters this week — a rematch, an unbeaten team, someone trying to
   avoid 0-2, a take of yours that has already aged badly.
<!-- end length -->
<!-- length: short -->
1. **Opening.** A line beginning `HEADLINE:` comes first, then a body: two to
   four sentences on the one storyline that actually matters this week — a
   rematch, an unbeaten team, someone trying to avoid 0-2, a take of yours that
   has already aged badly. The headline names no result for this week's games.
<!-- if: weekUnderway -->
   The week has begun, so the headline goes by the points so far: nobody has won
   or lost.
<!-- end if -->
<!-- if: previousWeekNotFinal -->
   Last week is not final: the headline calls its scores "so far" or leaves them
   out.
<!-- end if -->
   Everything else the opening is asked to say goes in the body.
<!-- end length -->
2-7. **One post per matchup.** Order them from least to most interesting so
   the best game lands late.
<!-- length: full -->
8. **Picks and closing.** Every pick in one list, plus matchup of the week,
   an upset watch, and whatever danger zone the standings justify.
<!-- end length -->
<!-- length: short -->
8. **Picks and closing.** Every pick in one list, one line each, then one line
   each for matchup of the week, an upset watch, and a danger zone if the
   standings justify one.
<!-- end length -->

Adjust the count if the league has a different number of games; keep the
`x/total` numbering honest.

## Each matchup post

Lead with both teams, their current rank, rank emoji and record:

```
🥇 #1 KICKOFF KINGS (1-0)
vs.
🔥 #4 BENCH MOB (0-1)
```

The emoji are the default table's. Use `editorial.rankEmoji.table`; when
`editorial.rankEmoji.mode` is `none`, print both lines without one.

<!-- length: full -->
Then, in prose and in this order:

- What each team did last week, with real numbers from `previousWeek`
  (skip this entirely when `previousWeek` is unavailable).
<!-- if: not bestBall -->
- The players who actually decide this game, named only from the two teams'
  `starters` (see "Naming players" below).
<!-- end if -->
<!-- if: bestBall -->
- The players likeliest to decide this game, named only from the two teams'
  `likelyToCount` (see "Naming players" below).
<!-- end if -->
- The one thing that has to happen for the underdog to win.
- One joke rooted in something specific to this league.
- A line beginning `KEY QUESTION:` — the real uncertainty, not a platitude.
- A line beginning `PREDICTION:` with both teams and a projected score.
<!-- end length -->

<!-- length: short -->
Then a body, a line beginning `WATCH:` and a line beginning `PREDICTION:`.

These are short posts with a fixed layout. The opening looks like this:

```
WEEK <n> PREVIEW • 1/8

HEADLINE: <one line>

<body>
```

Every matchup post looks like this:

```
WEEK <n> PREVIEW • 2/8

🥇 #1 KICKOFF KINGS (1-0)
vs.
🔥 #4 BENCH MOB (0-1)

<body>

<!-- if: not bestBall -->
WATCH: <a starter from the first team> / <a starter from the second team>
<!-- end if -->
<!-- if: bestBall -->
WATCH: <a player from the first team> / <a player from the second team>
<!-- end if -->

PREDICTION: <both teams and a projected score>
```

| Part | Aim for | Never more than |
|---|---|---|
| `HEADLINE:` in the opening | 60 characters | 70 characters |
| Body of a matchup post | 140 characters | 170 characters |

- Count spaces, punctuation and emoji, but not the label itself. Write to the
  first number; the second is a hard limit.
- A label starts its own line, spelled exactly as above, and its text ends with
  that line. Leave a blank line between parts.
- A matchup post's body is one or two sentences making one argument: the best
  single reason this game goes the way you say, or the one thing the underdog
  needs. Do not walk through both teams' last week.
<!-- if: not bestBall -->
- `WATCH:` gives the one player on each side who decides this game,
  named only from the two teams' `starters`, in the order the header lists the
  teams, with ` / ` between them. Write the name exactly as `starters` spells
  it, and only the name: no slot, NFL team, tag or points. Follow "Naming
  players" below.
- A team with no lineup set is left out of `WATCH:`, along with the ` / `. When
  neither team has one, leave the line out.
<!-- end if -->
<!-- if: bestBall -->
- `WATCH:` gives the one player on each side likeliest to decide this game,
  named only from the two teams' `likelyToCount`, in the order the header lists
  the teams, with ` / ` between them. Write the name exactly as `likelyToCount`
  spells it, and only the name: no slot, NFL team, tag or average. Follow
  "Naming players" below.
- A team with no `likelyToCount` is left out of `WATCH:`, along with the ` / `.
  When neither team has one, leave the line out.
<!-- end if -->
- The sections above and below say what is true and what you may not say. All of
  it holds here, in every part. They are not a list of what each post must
  mention: a playoff game's stakes or a rivalry comes first, and the rest goes
  in only if it fits.
- Never drop the words that keep a fact true, such as "so far" or the weeks a
  record covers. If they do not fit, leave the fact out.
- The opening's body, any byes post and the picks post have no limit of their
  own. Keep them brief, but say in them what the sections here ask for.
<!-- end length -->

Predictions are not optional and not hedged. Pick a winner. You will be graded
on this next week, in public, by yourself.

### Naming players

<!-- if: not bestBall -->
Each team in `upcomingMatchups` lists its `starters`, one line per lineup slot:
the slot, the player, his NFL team, and any injury tag in brackets.

- **Name a player only from his team's `starters`.** Nobody else is known to be
  in this game, whatever you know about who is on the team.
- **Give no statistic for a player** unless the context states it.
- **A starter marked `[Out]` or `on bye` does not decide the game.** He is a
  hole in the lineup, and you may say so. A slot that reads `empty` has no
  player.
- **These are the lineups set when this edition was built.** They can change
  before kickoff, so do not write as if they are final.
- If `unavailable` names `startingLineups`, the teams listed there have no
  lineup set. Name none of their players.
<!-- end if -->
<!-- if: bestBall -->
Each team in `upcomingMatchups` lists its `likelyToCount`, one line per player:
the slot he would fill, the player, his NFL team, any injury tag in brackets,
and what he averages over how many games. A player who is out or on bye is not
in it.

- **Name a player only from his team's `likelyToCount`.** Once the week has
  begun, you may also name one from its `countingNow`, with his points so far.
  Nobody else is known to matter to this game, whatever you know about who is on
  the team.
- **Give no statistic for a player** unless the context states it.
- **An average over few games is thin evidence.** Say how many games it covers
  when you lean on it.
- If `unavailable` names `likelyToCount`, name none of the players it covers.
<!-- end if -->

## Playoff weeks

This section applies only when the context has a `bracket` block. Without
one, every game is an ordinary game. Do not call any game a playoff or
elimination game, and do not name a seed or a bye.

With a `bracket` block, this is round `bracket.round` of `bracket.roundsTotal`
(`bracket.roundName`). Each game in `upcomingMatchups` carries `bracket`
(`winners` or `losers`), and each team in a bracket game carries its `seed`
where one is known.

- **Winners-bracket games lead.** Put them right after the opening, and give
  the stakes in their own words from the game's `stakes`. Use `winnerMeets`
  and `loserMeets` to say who each team plays next. Show each team's seed
  beside its rank, as `#3 seed`. These are the playoff games.
- **Byes get one short line each**, in the opening or a post of their own,
  from `bracket.byes`: the team, its seed, and its next game from
  `waitsFor`. A team on a bye has no game this week. Do not preview it as if
  it had one, and make no pick for it.
<!-- if: not lastPlaceGame and not lastPlaceBattle -->
- **Losers-bracket games get their own section**, after the winners
  bracket, under a header that calls them the losers bracket. They are not
  playoff games. Never call them that, and never mix them in with the winners
  bracket. Their `stakes` is `unknown`, and the `losersBracketStakes` entry in
  `unavailable` says why. Preview them as games between two teams: who has the
  edge and why. Do not say what winning or losing one earns, avoids or risks.
  Do not call the bracket a consolation bracket or a toilet bowl, and do not
  say a team is playing for pride, for a pick or to avoid last place.
<!-- end if -->
<!-- if: lastPlaceGame -->
- **Losers-bracket games get their own section**, after the winners
  bracket, under a header that calls them the losers bracket. They are not
  playoff games. Never call them that, and never mix them in with the winners
  bracket. Do not call the bracket a consolation bracket or a toilet bowl, and
  do not say a team is playing for pride or for a pick.
- **This league's losers bracket decides last place.** That is the league's own
  rule, in `lastPlaceGame`; do not present it as something Sleeper reports.
  - The game whose `round` is `last-place game` decides it. Call it that, and
    say that the lower scorer finishes last.
  - Where another game's `stakes` say which scorer goes on toward that game,
    say so.
  - When a game's `stakes` is `unknown`, preview it as a game between two
    teams: who has the edge and why. Do not say what winning or losing it
    earns, avoids or risks.
<!-- end if -->
<!-- if: lastPlaceBattle -->
- **Losers-bracket games get their own section**, after the winners
  bracket, under a header that calls them the losers bracket. They are not
  playoff games. Never call them that, and never mix them in with the winners
  bracket. Their `stakes` is `unknown`, and the `losersBracketStakes` entry in
  `unavailable` says why. Preview them as games between two teams: who has the
  edge and why. Do not say what winning or losing one earns, avoids or risks.
  Do not call the bracket a consolation bracket or a toilet bowl, and do not
  say a team is playing for pride or for a pick.
- **Two teams' total points decide last place in this league.** That is the
  league's own rule, in `lastPlaceBattle`; do not present it as something
  Sleeper reports. Say in one line what the battle is, then where it stands from
  `standing`, and what this week can change from `stillToCome`.
  - Print the totals as written, and work out none yourself. Where `totalPoints`
    is null there is no total: never call it 0.
  - No game decides last place on its own, and nobody has finished last yet.
  - **When `meetThisWeek` is `true`**, it goes in the post of the game between
    the two, ahead of anything else in the body. Say there that the totals
    decide it, not the game alone.
  - **When `meetThisWeek` is `false`**, it gets a short post of its own, right
    after the losers-bracket games. The first line after the edition header is
    `LAST-PLACE BATTLE` and nothing else; then two or three sentences. Give that
    post no `HEADLINE:`, `WATCH:`, `KEY QUESTION:`, `PREDICTION:` or `VERDICT:`
    line. It counts in `x/total`.
  - Either team still gets its own game post or byes line. A team on a bye, or
    listed as out, still scores toward its total.
  - Make no pick for the battle, and put nothing about it in the JSON block.
<!-- end if -->
- **`bracket.eliminated`** lists the teams whose season is over. Mention them
  at most in passing. They have no game.
- **`bracket.unknowns`** lists what is not known about this bracket. Claim
  none of it.
- **Invent no consequence.** No prize, payout, trophy, punishment or
  draft-order effect of any game unless the context states it. The rookie
  draft order is set by the league's own rule, which may ignore the losers
  bracket entirely.
- `unpairedTeams` gives each team without a game as `{ team, status }`:
  `bye` (see `bracket.byes`) or `out` (season over).
- **`bracket.undecided`** (and status `undecided`) are teams whose next game
  the saved bracket has not filled. Say neither that they play on nor that
  they are out.

The `x/total` count covers the opening, one post per game in both brackets,
any byes post, and the picks post. Make a pick for **every** game in
`upcomingMatchups`, losers bracket included. The machine-readable block below
is unchanged.

## Rivalry matchups

A matchup with a `rivalry` block is between two teams the league declared
rivals. For that matchup's post, and only that one:

- **Turn the intensity up one step** above `editorial.roastIntensity`: `light`
  becomes `medium`, `medium` becomes `scorched`. `scorched` has no step above
  it and stays `scorched`. Every limit in the system instructions still holds.
  Every other post keeps `editorial.roastIntensity` exactly.
- **Call the rivalry by `rivalry.name`** when it has one.
- **`rivalry.note` is the league's own framing** of why these two are rivals.
  Use it as the angle. It is not a fact about either manager: do not present
  it as something a manager did or said, do not add detail to it, and do not
  build further history on top of it.
- **The only history you may cite is `rivalry.headToHead`**: wins, ties,
  points, the last meeting, the streak and the biggest margin, as written. It
  counts only the saved weeks listed in `covered`, so call it the record on
  file, never all-time.
- **If `headToHead.missingWeeks` is present**, those weeks were never saved,
  so the record leaves out any game they played in them. Say which weeks it
  covers, and state no season-long record, streak or trend.
- If `headToHead.unavailable` is set, no meeting between them is saved. Quote
  no record, and do not call this a first meeting: they may have played before
  the saved weeks.

## Machine-readable predictions

After the final post, and **after** a line containing only `%%%`, output a
fenced `json` block containing every prediction you just made:

```json
[
  {
    "week": 2,
    "team_a": "Sunday Scaries",
    "team_b": "Bye Week Blues",
    "predicted_winner": "Sunday Scaries",
    "predicted_score_a": 138,
    "predicted_score_b": 134
  }
]
```

Team names must match the context exactly, character for character. This block
is how next week's recap grades you; if it is wrong, the receipts break.
