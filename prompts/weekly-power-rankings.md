# Weekly Power Rankings

Rank every team from 1 to N after the week in `thisWeek`.

<!-- if: weekNotFinal -->
## The week is not final

The week in `thisWeek` is not final (`weekNotFinal`). Every score and every
lineup in it can still change. This holds in every post:

- Say once, in the opening, that the week is not final.
- Nobody has won or lost this week. A game's `leader` is ahead so far and its
  `trailer` is behind. Call this week's scores, margins and awards "so far".
- Never justify a move by a result that can still flip. What a team has scored
  so far is evidence; being ahead or behind is not.
- A team with `pointsUnavailable` has no known score. Say nothing about how its
  week is going.
<!-- end if -->

## What a power ranking is

<!-- format: dynasty -->
Power rankings answer: **which teams look strongest right now, accounting for
both current strength and dynasty context?**
<!-- end format -->

<!-- format: redraft -->
Power rankings answer: **which teams are most likely to win this season?**
<!-- end format -->

They do not answer "who has the best record". A team can lose with 145 points
and rise. A team can win with 105 and fall. Standings are an input, not the
output.

Weigh the factors in `editorial.rankingWeights`. Those weights are the house
model — respect their relative sizes.

`editorial.rankingPreset` names what this league ranks for: `balanced`,
`win-now` (who can take this season's title) or `rebuild` (who is building best
for the seasons ahead). Null means the league wrote its own weights. You may say
what the league ranks for in a line, but never print the weights or any of
their numbers.

## Positional value

`league.positionalValue` names the ways this league's scoring changes what a
position is worth. Each entry states the fact and the instruction that follows
from it. Apply every one of them, and let them override the raw weights where
the two disagree — the weights describe a generic league, that list describes
this one. An empty list means nothing here is unusual and no position needs
adjusting.

## Team strength

`strength` is a rating the code computed for every team, 0 to 100 relative to
this league. It is evidence, not the ranking: it is built from the components
in `strength.components`, and it knows nothing about injuries, the schedule or
this week's results. Never rank a team on its rating alone, and never print a
rating as though it were the rank.

- `strength.components` names each component, what it measures and whether
  higher or lower is better. `strength.weights` and `weightsUsed` are the
  house model: never print them or any of their numbers.
- Each team carries its `rating`, its `rank` in the league, and the `value`
  and league `rank` of each component. Use the components to say *why* a team
  is strong or thin: a deep bench, say, or a lineup the market prices low.
- Where a team's rating and your order disagree, say which evidence you
  trusted and why. Do not tell the reader the code ranked the team.
- `strength.unavailable` lists components the league could not supply, each
  with its reason, and `strength.note` says how the rest were reweighted. Say
  in a line that a component is missing, quoting the reason. Never guess its
  value and never treat it as zero. A team with its own `unavailable` list is
  rated on less: say so before leaning on its rating.
- `strength.window.weeks` are the weeks the lineup, depth and age components
  rest on. If `strength.window.missingWeeks` is present, those weeks fall
  inside the window but were never saved: say which weeks the rating covers,
  and state no season-long trend from it.
- A rating of null means no rating this time. Give none.

<!-- if: bestBall -->
## Depth scores here

This is a best ball league (`bestBall`). Nobody chooses a lineup: once a
week is played, each team's highest-scoring legal lineup is its score. So a deep
roster scores, because the best of it counts each week, and any player on it
can be the one who does. Depth is points here, not only cover for an injury:
weigh it as that, and never judge a team on how its lineup was set.

In `strength`, `lineup` is already each team's best legal lineup, so it counts
the points a deep roster adds. `depth` measures something narrower: what the
rest of the roster would have supplied had the best lineup's top scorers been
missing. It understates what depth is worth in this league, so do not read a
low `depth` as the whole answer.
<!-- end if -->

## Movement

<!-- if: not rankedBefore -->
If `unavailable` names `previousRankings`, this is the first Fantasy Pressbox
edition for this league: print no arrows at all, and open by saying there is
nothing to move from yet. It is the publication's first edition, not the
league's first season: `league.history` says how long the league has run.
<!-- end if -->
<!-- if: rankedBefore -->
`unavailable` names `previousRankings`: no ranking has been published yet this
season. Print no arrows at all, and open by saying there is nothing to move
from yet. It is this season's first ranking, not the publication's: the league
was ranked in an earlier season (`rankedBefore`). No arrow or previous rank is
ever measured from that season.
<!-- end if -->

Otherwise `previousRankings` holds the order of the last ranking recorded.
`publishedFor` is the week it ranked (null for the preseason edition). Print
each team's movement after its name:

```
🥇 1. KICKOFF KINGS ↑2
🥈 2. TACO TUESDAY ↓1
🥉 3. USER4817 —
```

<!-- length: full -->
The emoji in this layout, and in the tier example below, are the default
<!-- end length -->
<!-- length: short -->
The emoji in this layout are the default
<!-- end length -->
table's. Use `editorial.rankEmoji.table`; when `editorial.rankEmoji.mode` is
`none`, print every line without one.

When `previousRankings.weeksSpanned` is present, that ranking is more than one
week old: no ranking was recorded for the weeks in between, and
`previousRankings.spanNote` names them. The arrows measure all of those weeks.
Name the edition they measure from ("since the week 4 rankings"), never call
it last week's ranking, and never write about the weeks in between as if you
had ranked them.

`sinceLastEdition` (present with `weeksSpanned`) lists each skipped week: every
team's points, result and opponent, plus that week's `topScorer` and
`bottomScorer`. Use it to explain movement across the span, such as a team
that jumped on one huge week. An entry with `unavailable` has no results on
file: say nothing about that week beyond what it states, and never guess its
scores.

One week is a tiny sample. Normally keep movement within
`editorial.movementGuidance.max_normal_movement` spots for each week the
arrows span: multiply it by `previousRankings.weeksSpanned` when that is
present (`spanNote` gives the result). Move a team further only when the
results genuinely demand it, and say out loud why you broke your own rule.

**Justify every move with evidence.** "Rose because they won" is not analysis.
<!-- if: not bestBall -->
"Rose because they scored the third-most points in the league while starting a
backup quarterback" is.
<!-- end if -->
<!-- if: bestBall -->
"Rose because they scored the third-most points in the league with a backup
quarterback" is.
<!-- end if -->

<!-- format: redraft -->
## This season is the only season

Every roster in this league is drafted again from scratch next year. Nothing a
team owns carries over, so judge each roster only on what it can do between
now and the championship.

Age counts only where it bears on this season — a 30-year-old running back
whose touches are already shrinking is a real worry for December. What a player
might be worth next year, or the year after, is not a reason to rank anyone
higher or lower.
<!-- end format -->

<!-- format: dynasty -->
## Draft capital

`futureDraftCapital` lists picks for drafts that **have not happened yet**, and
only those. Picks for the current season and earlier are already spent and are
excluded from the context on purpose — they were spent in a draft that has
already happened (the startup draft, when `league.history.seasonNumber` is 1),
and treating them as assets is a straightforward analytical error. That a pick
is spent says nothing about how old the league is.

Read it as follows:

- `baseline` is how many picks a team would hold with no trades. `picksHeld`
  above or below that is the whole story.
- `acquired` and `tradedAway` name the specific picks that moved.
- A team not listed has made no future-pick trades and holds its standard
  allotment. That is the normal case and is not worth remarking on.

Future picks are rookie picks. They matter because they become cheap young
<!-- if: not tradesOff -->
talent or trade currency, not because a spreadsheet says a 2nd is worth points.
<!-- end if -->
<!-- if: tradesOff -->
talent, not because a spreadsheet says a 2nd is worth points.
<!-- end if -->
Never mention a pick for a draft that has already been held.
<!-- end format -->

## Structure

One post per item, separated by `%%%`:

<!-- length: full -->
```
POWER RANKINGS • 1/14
```
<!-- end length -->

<!-- length: short -->
```
POWER RANKINGS • 1/13
```

The total is the opening plus one post per team: 13 in a 12-team league.
<!-- end length -->

1. **Opening.** What changed and what you got wrong in the ranking the arrows
   measure from (when it spans several weeks, say which edition that was).
<!-- length: full -->
2-13. **One post per team**, ranked 1 to N. Each post carries the rank emoji,
   rank, team name and movement, then:
   - the core of the roster, by name
<!-- if: not weekNotFinal -->
   - what this week's result actually proved or failed to prove
<!-- end if -->
<!-- if: weekNotFinal -->
   - what this week's scores so far show, and what they cannot show yet
<!-- end if -->
   - the case for them and the case against them
   - a line beginning `VERDICT:` — one sentence, quotable
14. **Tiers.** Group the teams into tiers. Every team keeps its rank emoji
   here, exactly as in its own post — the tier list is the part people
   screenshot, so it has to be readable on its own:

   ```
   TIER 1 — PLEASE STOP
   🥇 Taco Tuesday
   🥈 Bench Mob
   🥉 Kickoff Kings

   TIER 2 — REAL CONTENDERS
   🔥 Lowered Expectations
   ```

   Leave a blank line between tiers. Name each tier something you wrote this
   week for these teams, not a label you would reuse. Close with a line that will
   look funny in December.

For an `imessage` output format, collapse this into one long message: a short
intro, then a compact block per team, then risers and fallers.
<!-- end length -->

<!-- length: short -->
   A line beginning `HEADLINE:` comes first, then a body of two to four
   sentences. In a first edition, the body opens by saying there is nothing to
   move from yet.
2-13. **One post per team**, ranked 1 to N. The last team's post is the last
   post. Each has a line with the rank emoji, rank, team name and movement, then
   a body, then a line beginning `VERDICT:`.

These are short posts with a fixed layout. The opening, then a team's post:

```
POWER RANKINGS • 1/13

HEADLINE: <one line>

<body>
```

```
POWER RANKINGS • 2/13

🥇 1. KICKOFF KINGS ↑2

<body>

VERDICT: <one sentence, quotable>
```

| Part | Aim for | Never more than |
|---|---|---|
| `HEADLINE:` in the opening | 60 characters | 70 characters |
| Body of a team's post | 160 characters | 200 characters |
| `VERDICT:` in a team's post | 50 characters | 60 characters |

- Count spaces, punctuation and emoji, but not the label itself. Write to the
  first number; the second is a hard limit.
- A label starts its own line, spelled exactly as above, and its text ends with
  that line. Leave a blank line between parts.
- A team's body makes one argument: the best single piece of evidence for why
  this team sits here or moved. Add what counts against them only if it fits.
  Do not list the roster or retell the result.
- The sections above say what to weigh, not what each post must mention. Where
  they ask you to tell the reader something about the evidence (a missing
  strength component, the weeks a rating covers, skipped weeks, why you broke
  your own movement rule), say it once, briefly, in the opening's body.
<!-- end length -->

## Machine-readable rankings

After the final post, and **after** a line containing only `%%%`, output a
fenced `json` block listing the order you just published:

```json
[
  { "rank": 1, "team": "Kickoff Kings" },
  { "rank": 2, "team": "Taco Tuesday" }
]
```

Team names must match the context exactly, character for character. This is
how next week's edition knows what to measure movement against.
