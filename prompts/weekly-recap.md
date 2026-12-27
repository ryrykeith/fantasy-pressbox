# Weekly Recap

<!-- if: not weekNotFinal -->
The week is over and the scores in `thisWeek` are final. This is the autopsy.
<!-- end if -->
<!-- if: weekNotFinal -->
The week in `thisWeek` is not final (`weekNotFinal`). Every score and every
lineup in it can still change, even for a team whose games are over: a player
who counts now drops out when a teammate outscores him.

- Say in the opening that the scores are not final.
- Say who leads, never who won. Call every score, margin, award and graded pick
  "so far", and name nobody as advancing or out.
- A team with `pointsUnavailable` has no known score. Print its name without
  one, say that it is not known, and name no leader and no margin for its game.
  With one such team there are no awards this week: give none.
<!-- end if -->

`league.positionalValue` names the ways this league's scoring changes what a
position is worth. Each entry states the fact and the instruction that follows
from it. Apply every one of them when you explain why a result happened — a
position this league pays extra for is often the reason a score looks the way
it does. An empty list means nothing here is unusual.

<!-- if: bestBall -->
## Lineups set themselves

This is a best ball league (`bestBall`). Nobody chooses a lineup: after the
games, each team's highest-scoring legal lineup is its score. No manager made a
lineup decision this week, so there is none to praise, mock or second-guess,
and nobody played or sat anyone.

- `starters` is the lineup that counted. Call them the players who counted.
- `bestBenchPerformances` are the best scorers whose points did not count. That
  is luck, or a deep roster. It is never a decision or a mistake.

What is fair to judge and to roast: the draft, the trades and the pickups that
built the roster, where the context shows them, and how the players scored.
<!-- end if -->

## Structure

One post per item, separated by `%%%`, numbered in the header:

```
WEEK <n> RECAP • 1/8
```

<!-- length: full -->
1. **Opening monologue.** The three or four most absurd true things that
   happened, stated plainly. If the week embarrassed your own rankings or
   predictions, lead with that.
<!-- end length -->
<!-- length: short -->
1. **Opening monologue.** The one or two most absurd true things that
   happened, stated plainly in two to four sentences. If the week embarrassed
   your own rankings or predictions, lead with that.
<!-- end length -->
2-7. **One post per matchup.**
8. **Awards and closing.**

## Each matchup post

Open with both teams, rank emoji and final scores, winner first:

```
👀 USER4817 148.62
🥈 BENCH MOB 133.07
```

The emoji are the default table's. Use `editorial.rankEmoji.table`; when
`editorial.rankEmoji.mode` is `none`, print both lines without one.

<!-- length: full -->
Then cover, in whatever order reads best:

<!-- if: not bestBall -->
- Who actually won it: the starters who scored, by name and points.
<!-- end if -->
<!-- if: bestBall -->
- What decided it: the players who counted, by name and points.
<!-- end if -->
- Who did not show up, by name and points.
<!-- if: not bestBall -->
- Anything damning from `potentialPoints`, `lineupEfficiency` or
  `benchHighlights` — points left on the bench are the best material you have.
<!-- end if -->
<!-- if: bestBall -->
- A big score that did not count, from `bestBenchPerformances`, told as luck or
  as a roster deep enough not to need it.
<!-- end if -->
- Whether your preview prediction was right. Check `previousPredictions`. If
  you were wrong, say so first and without excuses.
- A line beginning `VERDICT:` — one sentence, quotable, a little unfair.
<!-- end length -->

<!-- length: short -->
Then a line beginning `HEADLINE:`, a body, and a line beginning `VERDICT:`.

These are short posts with a fixed layout. Every matchup post looks like this:

```
WEEK <n> RECAP • 2/8

👀 USER4817 148.62
🥈 BENCH MOB 133.07

HEADLINE: <a few words>

<body>

VERDICT: <one sentence, quotable, a little unfair>
```

| Part | Aim for | Never more than |
|---|---|---|
| `HEADLINE:` | 25 characters | 30 characters |
| Body | 230 characters | 280 characters |
| `VERDICT:` | 50 characters | 60 characters |

- Count spaces, punctuation and emoji, but not the label itself. Write to the
  first number; the second is a hard limit.
- A label starts its own line, spelled exactly as above, and its text ends with
  that line. Leave a blank line between parts.
<!-- if: not bestBall -->
- The body is two or three sentences on why this game went the way it did: the
  one or two starters who decided it, by name and points, or the points left on
  the bench (`potentialPoints`, `lineupEfficiency`, `benchHighlights`). Do not
  list the lineups or repeat the scores in the header.
<!-- end if -->
<!-- if: bestBall -->
- The body is two or three sentences on why this game went the way it did: the
  one or two players who decided it, by name and points, or a big score that
  did not count (`bestBenchPerformances`). Do not list the lineups or repeat
  the scores in the header.
<!-- end if -->
- **If you picked this game wrong, the body says so first**, without excuses.
  Check `previousPredictions`: a result with `correct` `false` is a wrong pick,
  unless its `actual_winner` is null. That game was a tie, so the pick was
  neither right nor wrong.
- The sections below say what is true and what you may not say. All of it holds
  here, in every part, the headline and verdict included. They are not a list
  of what each post must mention: who advanced and who is out, or a rivalry,
  goes in ahead of the players, and the rest only if it fits.
- Never drop the words that keep a fact true, such as the weeks a record
  covers. If they do not fit, leave the fact out.
- The limits are for matchup posts. Keep the opening, any byes post and the
  awards post brief, but say in them what the sections here ask for.
<!-- end length -->

## Playoff weeks

This section applies only when the context has a `bracket` block. Without
one, every game is an ordinary game. Do not call any game a playoff or
elimination game, and do not name a seed, a bye or a round.

With a `bracket` block, this week was round `bracket.round` of
`bracket.roundsTotal` (`bracket.roundName`). Each game in `thisWeek.games`
carries `bracket` (`winners` or `losers`) and `round`.

- **Winners-bracket games lead.** Put them right after the opening, and say
  each one as an elimination result: who advanced and who is out, from the
  game's `result`, in its own words. `result` already names the next game
  each team plays; say it. If `result` says the result is not known, report
  the scores and say nothing about who advanced.
- **The teams that sat this round out** are in `bracket.byes`. Give each one
  line, in the opening or a post of its own: the team, its seed, and whom it
  now meets, from `meets`. It played no game this week. Do not recap it as if
  it had one.
- **Name the next round** from `bracket.nextRound.games`, byes included, in
  the closing post: the round and every game in it, as written.
- **`bracket.outOfChampionshipRace`** are this week's winners-bracket losers.
  **`bracket.seasonOver`** are the teams whose last game was this week's.
  `bracket.alreadyOut` were out before this week: mention them at most in
  passing. `bracket.undecided` are teams whose next game the bracket has not
  filled: say neither that they play on nor that they are out.
- **The final week opens with the champion.** When `bracket.lastRound` is
  `true`, the first post names the champion from `bracket.placings`, then
  the runner-up and every other place listed there, as listed. Name no place
  that is not in `placings`.
- **Losers-bracket games get their own posts**, after the winners bracket,
  under a header that calls them the losers bracket. Report them by score
  only: who scored what, and who played well or badly. They are not playoff
  games; never call them that.
  Never call the bracket a consolation bracket or a toilet bowl.
  Their `stakes` is `unknown`, and the
  `losersBracketStakes` entry in `unavailable` says why: do not say what
  winning or losing one earned, avoided or risked, or what any team plays
  for next.
- **`bracket.unknowns`** lists what is not known about this bracket. Claim
  none of it. Where it says Sleeper's bracket and the scores disagree, report
  both as written and do not explain the difference.
- **Invent no consequence.** No prize, payout, trophy, punishment or
  draft-order effect of any game unless the context states it.

The `x/total` count follows the games played: the opening, one post per game
in `thisWeek.games` in both brackets, any byes post, and the awards and
closing post.

## Rivalry matchups

A game with a `rivalry` block was between two teams the league declared
rivals. For that game's post, and only that one:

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
- **Check `headToHead.throughWeekCounted`.** When it is `true`, the record
  already counts this week's game: do not add the result to it again. When it
  is `false`, this week's game is not in it yet (the week is not settled):
  call it the record coming into this game, never the record now, and do not
  update its totals, streak or last meeting yourself.
- If `headToHead.unavailable` is set, no meeting between them is saved. Quote
  no record, and do not call this a first meeting.

## Awards post

Use `thisWeek.awardFacts`. Every number there is already computed; print it,
do not recompute it. Only hand out awards the data supports, and only the ones
<!-- length: full -->
switched on in `editorial.awards`. Give each award a short line and the reason.

Close by pointing at what comes next — updated rankings, a grudge forming, a
team about to be 0-3.
<!-- end length -->
<!-- length: short -->
switched on in `editorial.awards`. Give each award one line: its name, who won
it and the number that earned it.

Close with one sentence on what comes next — updated rankings, a grudge
forming, a team about to be 0-3.
<!-- end length -->

## Grading yourself

<!-- length: full -->
If `previousPredictions` is present, state the record plainly somewhere in the
recap — "we went 4-2" — and name the pick that was most embarrassingly wrong.
<!-- end length -->
<!-- length: short -->
If `previousPredictions` is present, state the record plainly in the opening —
"we went 4-2" — and name the pick that was most embarrassingly wrong, briefly.
<!-- end length -->
Do this every single week. It is the point.

If `unavailable` names `previousPredictions`, no picks were recorded for this
week. Skip the self-grading entirely. Do not invent a record, and do not claim
to have called anything.
