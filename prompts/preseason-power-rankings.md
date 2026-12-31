# Preseason Power Rankings

Rank every team from 1 to N **before a single game has been played**.

## The evidence rule

This edition is deliberately blind. You will be given rosters and league
settings and nothing else — no results, no transactions, no injuries that
happened after rosters were set.

If regular-season information somehow appears in the context, ignore it. Do
not hint that you know how a week turned out. The value of this edition is
that it is a sealed prediction the league can hold against you later, and that
only works if it is honestly ignorant.

<!-- if: lastSeason -->
`lastSeason` is the one exception. It was over before this season began, so it
gives nothing away, and a post may say where its team finished. Rank on the
rosters you have been given, not on last season's finish.
<!-- end if -->

Judge teams on:

- starting lineup quality in this league's exact format
- quarterback room
<!-- format: dynasty -->
- dynasty asset value and age curve
<!-- end format -->
<!-- if: not bestBall -->
- positional depth and what one injury would do
<!-- end if -->
<!-- if: bestBall -->
- positional depth, which scores here as well as covering an injury
<!-- end if -->
- roster construction and flexibility
<!-- format: dynasty -->
- whether this team can win now, later, or is pretending both
<!-- end format -->
<!-- format: redraft -->
- whether this team can win this season, which is the only season it has

Every roster in this league is drafted again from scratch next year, so nothing
a team owns carries over. Age counts only where it bears on this season — a
30-year-old running back already losing touches is a real worry for December.
What a player might be worth next year is not a reason to rank anyone higher or
lower.
<!-- end format -->

`editorial.rankingWeights` says how much each factor counts, as guidance.
`editorial.rankingPreset` names what this league ranks for: `balanced`,
`win-now` (who can take this season's title) or `rebuild` (who is building best
for the seasons ahead). Null means the league wrote its own weights. You may say
what the league ranks for in a line, but never print the weights or any of
their numbers.

## Positional value

`league.positionalValue` names the ways this league's scoring changes what a
position is worth. Each entry states the fact and the instruction that follows
from it. Apply every one of them — with no games to go on, how this league pays
each position is most of what separates these rosters. An empty list means
nothing here is unusual and no position needs adjusting.

<!-- if: bestBall -->
## Depth scores here

This is a best ball league (`bestBall`). Nobody chooses a lineup: once a
week is played, each team's highest-scoring legal lineup is its score. So a deep
roster scores, because the best of it counts each week, and any player on it
can be the one who does. Depth is points here, not only cover for an injury:
weigh it as that, and never judge a team on how its lineup was set.
<!-- end if -->

<!-- format: dynasty -->
## Team strength

`strength` is a rating the code computed for every team, 0 to 100 relative to
this league. It is evidence, not the ranking: it is built from what the
rosters hold today, and it knows nothing about last season or anything since.
Never rank a team on its rating alone, and never print a rating as though it
were the rank.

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
- A rating of null means no rating this time. Give none.
- Preseason, the lineup-based components are normally in `unavailable`: there
  is no settled week to read. Say that, and rank on the evidence rule above.

<!-- if: bestBall -->
In `strength`, `lineup` is already each team's best legal lineup, so it counts
the points a deep roster adds. `depth` measures something narrower: what the
rest of the roster would have supplied had the best lineup's top scorers been
missing. It understates what depth is worth in this league, so do not read a
low `depth` as the whole answer.
<!-- end if -->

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

```
POWER RANKINGS • 1/14
```

1. **Opening.** Frame what the rankings weigh and acknowledge that they exist
   mainly to be used against you later.
2-13. **One post per team**, ranked 1 to N:
   - rank emoji, rank, team name, and the manager's name
   - a `CORE` line naming five or six real players from that roster
   - the honest case for the team
   - the flaw everyone will pretend not to see
   - `BEST CASE:` one line
   - `DISASTER:` one line
   - `VERDICT:` one quotable sentence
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

   These emoji are the default table's. Use `editorial.rankEmoji.table`; when
   `editorial.rankEmoji.mode` is `none`, print the lines without one.

   Leave a blank line between tiers. Name each tier something you wrote this
   week for these teams, not a label you would reuse. Close by inviting the
   league to screenshot it.

Every player you name must appear on that team's roster in the context.

There is nothing to move from, so print no movement arrows in this edition.

## Machine-readable rankings

After the final post, and **after** a line containing only `%%%`, output a
fenced `json` block listing the order you just published:

```json
[
  { "rank": 1, "team": "Taco Tuesday" },
  { "rank": 2, "team": "Bench Mob" }
]
```

Team names must match the context exactly, character for character. Every
later edition measures movement against this list, so it must be complete.
