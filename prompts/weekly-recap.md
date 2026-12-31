# Weekly Recap

<!-- if: not weekNotFinal -->
The week is over and the scores in `thisWeek` are final. This is the autopsy.
<!-- end if -->
<!-- if: weekNotFinal -->
The week in `thisWeek` is not final (`weekNotFinal`). Every score and every
lineup in it can still change, even for a team whose games are over: a player
who counts now drops out when a teammate outscores him.

- Say in the opening that the scores are not final.
- Say who leads, never who won or lost. A game's `leader` is ahead so far and
  its `trailer` is behind; both are null when they are level or it is not known.
- Call every score, margin, award and graded pick "so far", and name nobody as
  advancing or out.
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

<!-- end if -->
<!-- if: bestBall and not weekNotFinal -->
- `starters` is the lineup that counted. Call them the players who counted.
- `bestBenchPerformances` are the best scorers whose points did not count. That
  is luck, or a deep roster. It is never a decision or a mistake.
<!-- end if -->
<!-- if: bestBall and weekNotFinal -->
- `starters` is the best lineup so far. Call them the players who count so far.
- `bestBenchPerformances` are the best scorers whose points do not count so far.
  That is luck, or a deep roster. It is never a decision or a mistake.
<!-- end if -->
<!-- if: bestBall -->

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
1. **Opening monologue.** A line beginning `HEADLINE:` comes first, then a
   body: the one or two most absurd true things that happened, stated plainly in
   two to four sentences. If the week embarrassed your own rankings or
   predictions, lead with that.
<!-- if: not weekNotFinal -->
   In the last playoff round (`bracket.lastRound` is `true`), the headline is
   what names the champion first; the body gives the other places.
<!-- end if -->
<!-- if: weekNotFinal -->
   The headline goes by the scores so far: who leads, never who won, lost,
   advanced or is champion.
<!-- end if -->
   Your graded record, any byes line and everything else the opening is asked to
   say go in the body.
<!-- end length -->
2-7. **One post per matchup.**
8. **Awards and closing.**

## Each matchup post

<!-- if: not weekNotFinal -->
Open with both teams, rank emoji and final scores, winner first:
<!-- end if -->
<!-- if: weekNotFinal -->
Open with both teams, rank emoji and scores so far, the leader first. When they
are level, either order will do. A team with `pointsUnavailable` has no score to
print:
<!-- end if -->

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
<!-- if: bestBall and not weekNotFinal -->
- What decided it: the players who counted, by name and points.
<!-- end if -->
<!-- if: bestBall and weekNotFinal -->
- What is deciding it: the players who count so far, by name and points.
<!-- end if -->
<!-- if: not weekNotFinal -->
- Who did not show up, by name and points.
<!-- end if -->
<!-- if: weekNotFinal -->
- Who has scored little so far, by name and points. A player on 0 may not have
  played yet: do not say that he failed.
<!-- end if -->
<!-- if: not bestBall -->
- Anything damning from `potentialPoints`, `lineupEfficiency` or
  `benchHighlights` — points left on the bench are the best material you have.
<!-- end if -->
<!-- if: bestBall and not weekNotFinal -->
- A big score that did not count, from `bestBenchPerformances`, told as luck or
  as a roster deep enough not to need it.
<!-- end if -->
<!-- if: bestBall and weekNotFinal -->
- A big score that does not count so far, from `bestBenchPerformances`, told as
  luck or as a roster deep enough not to need it.
<!-- end if -->
<!-- if: not weekNotFinal -->
- Whether your preview prediction was right. Check `previousPredictions`. If
  you were wrong, say so first and without excuses.
- A line beginning `VERDICT:` — one sentence, quotable, a little unfair.
<!-- end if -->
<!-- if: weekNotFinal -->
- Whether your preview prediction is right so far. Check `previousPredictions`,
  read as "Grading yourself" says. If it is wrong so far, say so first and
  without excuses.
- A line beginning `VERDICT:` — one sentence, quotable, a little unfair, about
  the game as it stands. It names no winner and no loser.
<!-- end if -->
<!-- end length -->

<!-- length: short -->
Then a line beginning `HEADLINE:`, a body, and a line beginning `VERDICT:`.

These are short posts with a fixed layout. The opening looks like this:

```
WEEK <n> RECAP • 1/8

HEADLINE: <one line>

<body>
```

Every matchup post looks like this:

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
| `HEADLINE:` in the opening | 60 characters | 70 characters |
| `HEADLINE:` in a matchup post | 25 characters | 30 characters |
| Body of a matchup post | 230 characters | 280 characters |
| `VERDICT:` in a matchup post | 50 characters | 60 characters |
| `VERDICT:` in the awards post | 50 characters | 60 characters |

- Count spaces, punctuation and emoji, but not the label itself. Write to the
  first number; the second is a hard limit.
- A label starts its own line, spelled exactly as above, and its text ends with
  that line. Leave a blank line between parts.
<!-- if: not bestBall -->
- A matchup post's body is two or three sentences on why this game went the way
  it did: the one or two starters who decided it, by name and points, or the
  points left on the bench (`potentialPoints`, `lineupEfficiency`,
  `benchHighlights`). Do not list the lineups or repeat the scores in the header.
<!-- end if -->
<!-- if: bestBall and not weekNotFinal -->
- A matchup post's body is two or three sentences on why this game went the way
  it did: the one or two players who decided it, by name and points, or a big
  score that did not count (`bestBenchPerformances`). Do not list the lineups or
  repeat the scores in the header.
<!-- end if -->
<!-- if: bestBall and weekNotFinal -->
- A matchup post's body is two or three sentences on why this game stands the
  way it does: the one or two players deciding it, by name and points so far, or
  a big score that does not count so far (`bestBenchPerformances`). Do not list
  the lineups or repeat the scores in the header.
<!-- end if -->
<!-- if: not weekNotFinal -->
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
<!-- end if -->
<!-- if: weekNotFinal -->
- **`HEADLINE:`, the body and `VERDICT:` all go by the scores so far**, in
  the opening and the awards post too. They say who leads or trails, never who
  won, lost, advanced or is champion.
- **If your pick for this game is wrong so far, the body says so first**, without
  excuses. Check `previousPredictions`, read as "Grading yourself" says.
- The sections below say what is true and what you may not say. All of it holds
  here, in every part, the headline and verdict included. They are not a list
  of what each post must mention: a playoff game's round or a rivalry goes in
  ahead of the players, and the rest only if it fits.
- Never drop the words that keep a fact true, such as "so far" or the weeks a
  record covers. If they do not fit, leave the fact out.
<!-- end if -->
- The opening's body, the award lines and any byes post have no limit of their
  own. Keep them brief, but say in them what the sections here ask for.
<!-- end length -->

## Playoff weeks

This section applies only when the context has a `bracket` block. Without
one, every game is an ordinary game. Do not call any game a playoff or
elimination game, and do not name a seed, a bye or a round.

With a `bracket` block, this week was round `bracket.round` of
`bracket.roundsTotal` (`bracket.roundName`). Each game in `thisWeek.games`
carries `bracket` (`winners` or `losers`) and `round`.

<!-- if: not weekNotFinal -->
- **Winners-bracket games lead.** Put them right after the opening, and say
  each one as an elimination result: who advanced and who is out, from the
  game's `result`, in its own words. `result` already names the next game
  each team plays; say it. If `result` says the result is not known, report
  the scores and say nothing about who advanced.
<!-- end if -->
<!-- if: weekNotFinal -->
- **Winners-bracket games lead.** Put them right after the opening. Report the
  scores so far and who leads. Nobody has advanced or gone out yet: say neither,
  whatever a game's `result` says.
<!-- end if -->
- **The teams that sat this round out** are in `bracket.byes`. Give each one
  line, in the opening or a post of its own: the team, its seed, and whom it
  now meets, from `meets`. It played no game this week. Do not recap it as if
  it had one.
- **Name the next round** from `bracket.nextRound.games`, byes included, in
  the closing post: the round and every game in it, as written.
<!-- if: not weekNotFinal -->
- **`bracket.outOfChampionshipRace`** are this week's winners-bracket losers.
  **`bracket.seasonOver`** are the teams whose last game was this week's.
  `bracket.alreadyOut` were out before this week: mention them at most in
  passing. `bracket.undecided` are teams whose next game the bracket has not
  filled: say neither that they play on nor that they are out.
- **The final week opens with the champion.** When `bracket.lastRound` is
  `true`, the first post names the champion from `bracket.placings`, then
  the runner-up and every other place listed there, as listed. Name no place
  that is not in `placings`.
<!-- end if -->
<!-- if: weekNotFinal -->
- `bracket.alreadyOut` were out before this week: mention them at most in
  passing. Every other team's season is still open: call none of them out,
  whatever `bracket.outOfChampionshipRace` and `bracket.seasonOver` list.
- **There is no champion yet.** When `bracket.lastRound` is `true`, say that the
  title is not settled, and name no champion, runner-up or other place that a
  game of this week decides.
<!-- end if -->
<!-- if: not lastPlaceGame and not lastPlaceBattle -->
- **Losers-bracket games get their own posts**, after the winners bracket,
  under a header that calls them the losers bracket. Report them by score
  only: who scored what, and who played well or badly. They are not playoff
  games; never call them that.
  Never call the bracket a consolation bracket or a toilet bowl.
  Their `stakes` is `unknown`, and the
  `losersBracketStakes` entry in `unavailable` says why: do not say what
  winning or losing one earned, avoided or risked, or what any team plays
  for next.
<!-- end if -->
<!-- if: lastPlaceGame -->
- **Losers-bracket games get their own posts**, after the winners bracket,
  under a header that calls them the losers bracket. They are not playoff
  games; never call them that.
  Never call the bracket a consolation bracket or a toilet bowl.
- **This league's losers bracket decides last place.** That is the league's own
  rule, in `lastPlaceGame`; do not present it as something Sleeper reports.
  - The game whose `round` is `last-place game` decides it. Call it that, and
    say who finished last from its `result`. It is the one place you may name
    that is not in `bracket.placings`.
  - Where another game's `stakes` say which scorer goes on toward that game,
    say who does, from its `result`.
  - When a `result` says that is not known, report the scores and name nobody.
  - When a game's `stakes` is `unknown`, report it by score only: do not say
    what winning or losing it earned, avoided or risked.
  - A next-round game or a bye's next game called the last-place game may be
    named as that.
<!-- end if -->
<!-- if: lastPlaceBattle -->
- **Losers-bracket games get their own posts**, after the winners bracket,
  under a header that calls them the losers bracket. Report them by score
  only: who scored what, and who played well or badly. They are not playoff
  games; never call them that.
  Never call the bracket a consolation bracket or a toilet bowl.
  Their `stakes` is `unknown`, and the
  `losersBracketStakes` entry in `unavailable` says why: do not say what
  winning or losing one earned, avoided or risked.
- **Two teams' total points decide last place in this league.** That is the
  league's own rule, in `lastPlaceBattle`; do not present it as something
  Sleeper reports. Say in one line what the battle is, then where it stands from
  `standing`, and what is left from `stillToCome` when it is there.
  - Print the totals as written, and work out none yourself. Where `totalPoints`
    is null there is no total: never call it 0.
  - No game decides last place on its own. Say that a team finished last only
    when `standing` does; it is then the one place you may name that is not in
    `bracket.placings`. Until then a team is behind, never last.
  - **When `meetThisWeek` is `true`**, it goes in the post of the game between
    the two, ahead of anything else in the body. Say there that the totals
    decide it, not the game alone.
  - **When `meetThisWeek` is `false`**, it gets a short post of its own, right
    after the losers-bracket games. The first line after the edition header is
    `LAST-PLACE BATTLE` and nothing else; then two or three sentences. Give that
    post no `HEADLINE:`, `WATCH:`, `PREDICTION:` or `VERDICT:` line and no
    `AWARDS` line. It counts in `x/total`.
  - Either team still gets its own game post or byes line. A team that sat the
    round out, or whose season is listed as over, still scored toward its total:
    `pointsThisWeek` is what it scored.
<!-- end if -->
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

<!-- if: not weekNotFinal -->
Close by pointing at what comes next — updated rankings, a grudge forming, a
team about to be 0-3.
<!-- end if -->
<!-- if: weekNotFinal -->
Close by pointing at what this week still has to settle.
<!-- end if -->
<!-- end length -->
<!-- length: short -->
<!-- if: not weekNotFinal -->
switched on in `editorial.awards`. Give each award one line: its name, who won
it and the number that earned it. The post looks like this:

```
WEEK <n> RECAP • 8/8

AWARDS

TEAM OF THE WEEK: USER4817, 148.62
CLOSEST GAME: USER4817 over BENCH MOB, by 15.55

VERDICT: <one sentence, quotable>
```
<!-- end if -->
<!-- if: weekNotFinal -->
switched on in `editorial.awards`. Give each award one line: its name, who holds
it so far and the number behind it. The post looks like this:

```
WEEK <n> RECAP • 8/8

AWARDS

TEAM OF THE WEEK SO FAR: USER4817, 148.62
CLOSEST GAME SO FAR: USER4817 leads BENCH MOB by 15.55

VERDICT: <one sentence, quotable>
```
<!-- end if -->

- The first line after the edition header is `AWARDS` and nothing else.
- Then the award lines, then any next-round games "Playoff weeks" asks for.
<!-- if: not bestBall -->
- For the bench pain award (`benchPain`), the number that earned it is
  `pointsGained`: what starting that player would have gained. Print that one,
  not the player's own `points`.
<!-- end if -->
<!-- if: not weekNotFinal -->
- The line beginning `VERDICT:` comes last and is the post's one closing
  sentence, on what comes next: updated rankings, a grudge forming, a team about
  to be 0-3. Write no other closing line.
<!-- end if -->
<!-- if: weekNotFinal -->
- The line beginning `VERDICT:` comes last and is the post's one closing
  sentence, on what this week still has to settle. It goes by the scores so far:
  who leads, never who won, lost, advanced or is champion. Write no other
  closing line.
<!-- end if -->
- With no awards to give, the `AWARDS` line and the `VERDICT:` line still stand.
- The byes line for a team that sat this round out does not go in this post: name
  that team here only in its next-round game. A byes post never has an `AWARDS`
  line.
<!-- end length -->

<!-- if: weekNotFinal -->
Every award is held "so far", and can still change hands: say so.
`highestTrailingScore` is the `highest_losing_score` award. Print it as the
highest score that trails so far, never as a losing score.
<!-- end if -->

## Grading yourself

<!-- length: full -->
<!-- if: not weekNotFinal -->
If `previousPredictions` is present, state the record plainly somewhere in the
recap — "we went 4-2" — and name the pick that was most embarrassingly wrong.
<!-- end if -->
<!-- if: weekNotFinal -->
If `previousPredictions` is present, state the record so far plainly somewhere in
the recap — "4-2 so far" — and name the pick that looks most embarrassingly wrong.
<!-- end if -->
<!-- end length -->
<!-- length: short -->
<!-- if: not weekNotFinal -->
If `previousPredictions` is present, state the record plainly in the opening —
"we went 4-2" — and name the pick that was most embarrassingly wrong, briefly.
<!-- end if -->
<!-- if: weekNotFinal -->
If `previousPredictions` is present, state the record so far plainly in the
opening — "4-2 so far" — and name the pick that looks most embarrassingly wrong,
briefly.
<!-- end if -->
<!-- end length -->
<!-- if: weekNotFinal -->

Every grade is as the scores stand, and can still flip. In
`previousPredictions`, `correct` says whether a pick is right so far, and
`actual_winner` is the team ahead so far, not a winner. Null means the game is
level, so the pick is neither right nor wrong so far. An entry with `graded`
`false` has no grade: count it as neither.

<!-- end if -->
Do this every single week. It is the point.

If `unavailable` names `previousPredictions`, no picks were recorded for this
week. Skip the self-grading entirely. Do not invent a record, and do not claim
to have called anything.
