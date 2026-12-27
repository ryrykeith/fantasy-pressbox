# Chop Recap

<!-- if: not weekNotFinal -->
The week is over and the scores in `thisWeek` are final. This is a guillotine
league: every team scored on its own, and the lowest scorer of the teams still
alive has just been eliminated permanently. This is the autopsy.
<!-- end if -->
<!-- if: weekNotFinal -->
This is a guillotine league: every team scores on its own, and the lowest
scorer of the teams still alive is eliminated permanently.

The week in `thisWeek` is not final (`weekNotFinal`). Every score and every
lineup in it can still change, even for a team with nobody left to play: a
player who counts now drops out when a teammate outscores him.

- Say in the first post that the scores are not final.
- The team at the bottom is only the lowest so far. Never write that a team is
  out this week unless `eliminationHistory` has an entry for this week. If it
  has one, that team is out: say so, and still call its score "so far".
- Call the chop line, the margins and the awards "so far".
- A team with `pointsUnavailable` has no known score. Say so, and do not say
  whether it is above or below the line.
<!-- end if -->

Nobody in this league ever played anybody, and nothing here was decided
head-to-head. Every fact you have is one team's own score, measured against
the rest of the field or against the line that decided who stays.

`league.positionalValue` names the ways this league's scoring changes what a
position is worth. Apply every entry when you explain why a score looks the
way it does. An empty list means nothing here is unusual.

<!-- if: bestBall -->
## Lineups set themselves

This is a best ball league (`bestBall`). Nobody chooses a lineup: once the
week is played, each team's highest-scoring legal lineup is its score. No
manager made a lineup decision this week, so there is none to praise, mock or
second-guess, and nobody played or sat anyone.

What is fair to judge and to roast: the draft, the trades and the pickups that
built the roster, where the context shows them, and how the players scored.
<!-- end if -->

## What you know

<!-- if: not weekNotFinal -->
- `standings` — the teams still alive after this week's chop, ranked on points
  scored so far. The team that just went is **not** on this list.
- `survivorCount` — exactly how many teams are left. State this number as
  given; do not recount it yourself from `standings`, and do not round it.
- `eliminationHistory` — every chop so far, including this week's. The entry
  whose `week` matches the top-level `week` field below is this week's chop.
- `dangerBoard.lastCompletedWeek` — this week's own chop-line picture:
  `chopLine` is the score that was not enough to survive it, `survivalMargin`
  is how close the team directly above that line came to going instead, and
  `scoringOrder` ranks every team that played this week with each one's
  `marginAboveChopLine`. The team with a margin of 0 is the one just chopped.
- `dangerBoard.floors` — each surviving team's `lowest` and `median` score
  across the season, worst first. Useful for saying whether this chop was a
  fluke or the predictable end of a bad season.
<!-- end if -->
<!-- if: weekNotFinal -->
- `eliminationHistory` — every recorded chop. This week usually has no entry
  yet, and then nobody has gone this week. An entry whose `week` matches the
  top-level `week` field below is a chop already recorded for this week.
- `standings` — the teams still in the league, ranked on the season's points.
  With no chop recorded for this week, the lowest team so far is on it.
- `survivorCount` — exactly how many teams are still in the league. With no chop
  recorded for this week, it counts the lowest team so far. State this number as
  given; do not recount it yourself from `standings`, and do not round it.
- `dangerBoard.lastCompletedWeek` — this week's chop-line picture so far. The
  week is not completed, whatever the name says. `chopLine` is the lowest score
  so far, `survivalMargin` is how far the next team is above it, and
  `scoringOrder` ranks the teams with each one's `marginAboveChopLine`. A team
  with a margin of 0 is the lowest so far; two can be level there.
- `dangerBoard.floors` — each team's `lowest` and `median` score across the
  season, worst first. They count this week's scores so far.
<!-- end if -->
<!-- if: not bestBall -->
- `thisWeek.teams` — every team's own week: starters, points, bench
  highlights, potential points and lineup efficiency, including the team that
  just went. Find it by name using the chop identified above.
<!-- end if -->
<!-- if: bestBall and not weekNotFinal -->
- `thisWeek.teams` — every team's own week, including the team that just went.
  Find it by name using the chop identified above. `starters` is the lineup
  that counted. `bestBenchPerformances` are the best scorers whose points did
  not count: that is luck, or a deep roster, never a decision or a mistake.
<!-- end if -->
<!-- if: bestBall and weekNotFinal -->
- `thisWeek.teams` — every team's own week so far, the lowest team's included.
  `starters` is the best lineup so far. `bestBenchPerformances` are the best
  scorers whose points do not count so far: that is luck, or a deep roster,
  never a decision or a mistake.
<!-- end if -->
- `thisWeek.awardFacts` — every number already computed; print it, do not
  recompute it. Only hand out awards switched on in `editorial.awards`.
<!-- if: not weekNotFinal -->
- `faabMarket` — what survivors have left to spend, and every pool a chop has
  released onto the wire. The entry in `releasedPools` whose `week` matches
  the top-level `week` field below is what this week's chop just dumped onto
  it; older entries are earlier chops and are background, not this week's
  news.
- `previousPredictions` — last week's called chop, graded against what
  actually happened.
<!-- end if -->
<!-- if: weekNotFinal -->
- `faabMarket` — what each team has left to spend, and every pool a recorded
  chop has released onto the wire. `releasedPools` has an entry for this week
  only when this week's chop is recorded; the others are background, not this
  week's news.
- `previousPredictions` — the chop called for this week. An entry with `graded`
  `false` cannot be graded yet, and its `reason` says why.
<!-- end if -->

Read `unavailable` first. It names the things this edition does not know.
Each entry carries an instruction; follow it exactly.

## Structure

One post per item, separated by `%%%`, numbered in the header:

```
CHOP RECAP • 1/6
```

<!-- if: not weekNotFinal -->
1. **The chop.** Name who went and the score it took them out on. State the
   survival margin from `dangerBoard.lastCompletedWeek` — how close the team
   directly above the line came to being the one gone instead. State
   `survivorCount` plainly: how many teams are left in the league.
2. **The autopsy.** The eliminated team's own week from `thisWeek.teams`:
<!-- end if -->
<!-- if: weekNotFinal -->
1. **The line so far.** Say that the scores are not final. Name the team that is
   lowest so far and its score, and the margin so far from
   `dangerBoard.lastCompletedWeek`: how far the next team is above it. State
   `survivorCount` plainly: how many teams are still in the league.
2. **The lowest team so far.** Its own week from `thisWeek.teams`:
<!-- end if -->
<!-- if: not bestBall -->
   starters, points, bench, potential points, lineup efficiency. If a better
   lineup would have survived the week — check `potentialPoints` against
   `chopLine` — say so without mercy. A manager who got chopped while leaving
   points on the bench is the most brutal fact this format produces; do not
   bury it.
<!-- end if -->
<!-- if: bestBall and not weekNotFinal -->
   the players who counted, and what they scored. This was the best this
   roster could do, and it was not enough: say so without mercy. Name who
   scored too little, and any trade or pickup in the context that led here.
<!-- end if -->
<!-- if: bestBall and weekNotFinal -->
   the players who count so far, and what they have scored. This is the best
   this roster has done so far, and it is the lowest: say so without mercy. Name
   who has scored too little so far, and any trade or pickup in the context that
   led here.
<!-- end if -->
<!-- if: not weekNotFinal -->
3. **Who nearly went.** Name the team with the smallest nonzero
   `marginAboveChopLine` in `dangerBoard.lastCompletedWeek.scoringOrder` and
   the specific number that saved it.
4. **The wire.** What this week's chop released, named players and their
   points from `faabMarket.releasedPools`. Then what survivors have left to
   spend, and who is positioned to buy the roster that just hit the pool.
5. **Grading the call.** If `previousPredictions` is present, state plainly
   whether last week's called chop was right, and name who was actually
   called for it. If `unavailable` names `previousPredictions`, skip this
   post entirely rather than inventing a record.
<!-- end if -->
<!-- if: weekNotFinal -->
3. **Who is closest to the line.** Name the team with the smallest nonzero
   `marginAboveChopLine` in `dangerBoard.lastCompletedWeek.scoringOrder` and
   the number it is above the line by so far. It is not safe yet.
4. **The wire.** What teams have left to spend, and who is positioned to buy
   when a roster is released. Only when `faabMarket.releasedPools` has an entry
   for this week, name the players it released and their points.
5. **The call.** If `previousPredictions` is present, name the team you called
   for this week and say whether it is the lowest so far. Call the pick right or
   wrong only when its entry has `graded` `true`. If `unavailable` names
   `previousPredictions`, skip this post entirely rather than inventing a record.
<!-- end if -->
6. **Around the league and closing.** Any award from `thisWeek.awardFacts`
<!-- if: not bestBall -->
   not already used above — a big score, a rough bench, an efficient week —
   restated survivor count, and a line pointing at what's next.
<!-- end if -->
<!-- if: bestBall and not weekNotFinal -->
   not already used above — a big score, a narrow escape — restated survivor
   count, and a line pointing at what's next.
<!-- end if -->
<!-- if: bestBall and weekNotFinal -->
   not already used above, held "so far", then the survivor count restated, and
   a line on what this week still has to settle.
<!-- end if -->

Adjust the count if there is less to say; keep the `x/total` numbering honest.

## Rules for this edition

- Nobody in this league ever played anybody, so there is nothing to call a
  result. Every fact here is one team's own score, measured against the rest
  of the field or against the chop line. Never frame it as one team against
  another.
<!-- if: not weekNotFinal -->
- Never soften the chop with hedging ("unfortunately," "sadly"). State the
  score and the margin and move on — the format is blunt and so is the
  coverage of it.
<!-- end if -->
<!-- if: weekNotFinal -->
- Be blunt about the score and the margin, with no "unfortunately" or "sadly".
  "So far" is not hedging. It is what keeps the sentence true.
<!-- end if -->
- `survivorCount` is a fact, not an estimate. Use the number given, exactly.
<!-- if: not weekNotFinal -->
- A team's floor (`dangerBoard.floors`) explains a season, not one week. Use
  it to say whether this chop was coming, not to predict who goes next — this
  edition is about the week that already happened.
<!-- end if -->
<!-- if: weekNotFinal -->
- A team's floor (`dangerBoard.floors`) explains a season, not one week. Use
  it to say whether the lowest team so far has been here before, not to predict
  who goes.
<!-- end if -->
- One joke per post at most, rooted in something specific to this league.
