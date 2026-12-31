# Prompt Design

## Assembly

Every prompt file is built by `buildPrompt` in `src/promptContext.mjs` in this
order:

```
READ THIS FIRST          a short preamble: this is an assignment, not a document to review
SYSTEM INSTRUCTIONS      prompts/system.md
TASK INSTRUCTIONS        prompts/<edition>.md
LEAGUE CONTEXT           an instruction to read the `unavailable` list first, then a JSON block
```

With `--generate` the call is split instead (`src/cli.mjs`): `system.md` goes as
the system message, and the task instructions plus the `# LEAGUE CONTEXT`
heading and the JSON block go as the user message. That path has neither the
preamble nor the `unavailable` instruction.

The JSON block carries, depending on the edition:

```
league settings
current team state / standings
this week's data
previous week's data
previous rankings
previous predictions, graded
transactions
editorial configuration
the declared voice (`voice`), for style only
the ranking preset and its weights
the team strength rating
declared rivalries, with their head-to-head record
market values, with the FantasyCalc credit line
the five-year plan's facts (`fiveYearPlan`)
writtenAfterTheFact: a past week's edition, the moment it is written as of
unavailable: what the edition does not know, each with an instruction
```

## Structured facts, not prose facts

Facts are given as JSON, not as a written summary, because a JSON block is
checkable. When the output contains a number, it is possible to search the
context for it and know whether the model was quoting or inventing.

The model is told, in `system.md`:

> **Never invent a league fact.**
>
> The JSON context you are given is the complete record of this league. Players,
> scores, records, rosters, starters, benches, transactions, draft picks,
> rankings and predictions all come from there and nowhere else.
>
> - If a claim is not supported by the context, do not make it.
> - If you want a number you were not given, leave the sentence out.

## Compactness matters

A 12-team dynasty league is around 400 players. Spelled out as
pretty-printed JSON objects, a rankings prompt reached 200 KB — too large to
paste into a chat window and expensive to send to an API.

Players are therefore written as single lines:

```
Josh Allen (QB, BUF, age 30)
QB Josh Allen (BUF) 35.66
```

This cut the same prompt to under 60 KB with no loss of meaning. When adding
context, prefer a readable line over a nested object.

A preview's `upcomingMatchups` gives each team its `starters` the same way, in
slot order and, before the week begins, with no points:

```
QB Sam Example (BUF) [Questionable]
RB Al Example (NYJ) on bye
FLEX empty
```

They are the only players the preview may name. A team with no lineup set has
no `starters`, and `startingLineups` in `unavailable` names it. A past week's
preview shows that week's saved lineup without injury tags: the tags on file
are from after its games.

Once the current week has points, a starter who has some carries them, always
as "so far" (see "The week has begun" below):

```
RB Sam Example (BUF) 18.4 so far
```

A best ball league has no `starters` at all: see "Lineups set themselves" below.

## Separate prompts for separate evidence rules

Preseason and weekly power rankings are different files, because their
evidence rules are materially different:

- `preseason-power-rankings.md` must **ignore** regular-season evidence
- `weekly-power-rankings.md` explicitly **incorporates** it
- `postseason-power-rankings.md` uses full hindsight and audits its own
  earlier editions

Collapsing these into one prompt with conditionals invites the preseason
edition to leak knowledge it should not have.

## Format-conditional sections

League format is the opposite case. A redraft ranking and a dynasty ranking
follow the same evidence rules, structure and house style; they differ only in
a few passages: dynasty asset value, age curves and future draft capital.
Those passages are wrapped in delimited blocks inside the shared prompt file:

```
<!-- format: dynasty -->
## Draft capital
...
<!-- end format -->
```

A block may name several formats (`<!-- format: dynasty, redraft -->`). Text
outside any block applies to every format.

**Decision: conditional blocks in one file, not one file per format.** Per-format
copies would duplicate the house style (structure, tiers, the JSON tail) across
files that would drift apart the first time someone edited one and not the
other. Blocks keep one file per edition, and the HTML-comment markers keep the
exceptions visibly fenced off.

The blocks are resolved by `src/promptTemplate.mjs` when the prompt is built,
from `context.league.format.type`, so the model never sees a block that is not
for its league. It is not asked to skip the dynasty passage; it never reads it.
Malformed markup is refused rather than guessed at: an unknown format name, an
unclosed, nested or stray marker, or a file with blocks rendered without a
format. `tests/prompt-format-blocks.test.mjs` renders every prompt file for
every format, and checks that the redraft ranking instructions contain no
dynasty-only vocabulary.

In a redraft league, age is still a fair factor where it bears on this season
(an ageing running back losing touches), but never as an argument about what
a player is worth later.

## Length blocks

Rankings, previews, recaps and trade reports have two layouts, `short` (the
default) and `full` (`--length full`). Both live in the edition's one prompt
file, for the same reason formats do: the rules they share cannot drift apart.

```
<!-- length: short -->
...
<!-- end length -->
```

`renderLengthBlocks` in `src/promptTemplate.mjs` keeps the blocks for
`context.length`, which is `"short"` on a short edition and absent on every
other, so no length means full. A length block may sit beside, inside or around
the format and `if` blocks, and malformed markup is refused. Only the layout
belongs in one. The rules about what is true, and what may not be said, stay
outside, so both lengths follow them.

A prompt with no `short` block for the league's format builds full. That is how
a league folder's own copy of a prompt, written before there was a short
layout, keeps working; the command says so. An `imessage` edition is always
full.

**Ask for less than the limit.** Each short layout has a table with two numbers
per part, "Aim for" and "Never more than". A model does not count characters
reliably, so it is given a target with room to miss. Of 372 real ranking
verdicts written with no such limit, the median was 58 characters. So a
`VERDICT:` is asked for at 50 and checked at 60: a small overrun still fits an
image card. The second number is the one `replyCards` checks (`LIMITS` in
`src/replyCards.mjs`), so change the two together. Text over it gets a note and
is never cut.

**Some lines are there to be read back.** `replyCards` makes a cover card from
the opening of a short recap or preview, and an awards card from a short recap's
awards post, so those posts have labelled lines too. The opening starts with a
`HEADLINE:` (asked for at 60, checked at 70). The awards post's first line after
the edition header is `AWARDS` and nothing else, which is how the post is found,
and its one closing sentence is a `VERDICT:` (50 and 60). The opening's body and
the award lines have no limit, because no card shows them. The award lines still
have to agree with the card, so the prompt says which number to print for bench
pain: `pointsGained`, not the player's own `points`.

**Full must stay unchanged.** `--length full` is the way back for a league that
liked the longer posts, so it has to give the prompt they had.
`tests/edition-length.test.mjs` compares its instructions byte for byte with
`tests/fixtures/full-prompts/`. New wording for short editions goes in a `short`
block. Text outside a length block is in both, so changing it changes full too:
do that only on purpose, and update the fixtures in the same commit.

## Context-conditional sections

A few instructions apply only when the context carries a particular field.
They are fenced the same way, naming the field:

```
<!-- if: writtenAfterTheFact -->
## Written after the fact
...
<!-- end if -->
```

`renderContextBlocks` in `src/promptTemplate.mjs` keeps such a block only when
the edition's context has the field (present and not null), after the format
blocks are resolved. Both `buildPrompt` and the `--generate` path
(`systemPromptOnly` / `taskPromptOnly` with `context`) resolve them; with no
context a block is left out. `not` turns a condition around, and `and` joins
several that must all hold (`<!-- if: weekUnderway and not bestBall -->`), since
blocks cannot be nested. The fields a block may name are listed in
`CONTEXT_BLOCK_FIELDS`, so a misspelt one is refused rather than never
matching. Unclosed, nested and stray markers are refused too.

**Written after the fact.** An edition for a week before the current one
(`src/asOfWeek.mjs`: rankings, postseason, preview, recap) carries
`writtenAfterTheFact: { week, builtAfterWeek, writeAsOf }`, where `writeAsOf`
is "the end of week N", or for a preview "before week N's games". The section
of that name in `system.md` tells the model to write as of that moment: nothing
later has happened, no foreshadowing, no later trade, injury, rename or result
(even from real NFL news it knows), and each team under the name the context
gives it. A current-week edition carries neither the field nor the section.

**The week has begun.** A current-week `preview` built once its week has points
carries `weekUnderway: { scoresReadAt, note }`, a `pointsSoFar` for each team in
`upcomingMatchups`, and points on the starters who have some. The section in
`weekly-preview.md` tells the model to say the week has started, to quote points
only as "so far", and to predict a final score no lower than them. The context
gives no result, margin, leader or award. A starter at 0 gets no number:
Sleeper reports 0 both for a player yet to play and for one who scored nothing,
and ESPN's missing points are not known either. A preview built before kickoff
and a past week's preview have none of this. `survival-preview` never does: its
chop line must not see a week in progress.

**Lineups set themselves.** A `preview` of a best ball league
([`best-ball.md`](best-ball.md)) carries `bestBall`, which says so once and
explains its lists of players. No team has `starters`: before the week settles
Sleeper's list is a placeholder, and after it the list is the week's answer.
Every line of `weekly-preview.md` that names `starters` is in a `not bestBall`
block, so a best ball prompt never mentions that field, and no other league's
prompt changes.

- `likelyToCount` is each team's best legal lineup by points per game this
  season (`src/analysis/likelyToCount.mjs`), from every settled week before this
  one: "RB Sam Example (BUF) averages 14.2 over 5 games". A week at 0 points is
  not a game, because the data cannot tell a player who sat out from one who
  scored nothing. Anyone ruled out, on bye, or in a reserve or taxi slot is left
  out. It is an average, never a prediction, and does not move once the week is
  under way.
- Once the week has begun, `pointsSoFar` is the best lineup so far and
  `countingNow` lists the players with points in it. Neither is final.
- With nobody to list (week 1, or everyone out), the field is absent and
  `likelyToCount` in `unavailable` says why. A past week's preview lists nobody.
- `WATCH:` names players from `likelyToCount`, and `cardFacts` checks it against
  the same list.

Every other edition of a best ball league carries `bestBall` with the note
alone. Its sections in `system.md`, the recaps and the ranking prompts hang on it
([`editorial-model.md`](editorial-model.md#best-ball)). A recap goes by the rule
its week was played under, a current ranking by the league's rule now. In a trade
or waiver report `bestBall.depth` says that players outside the projected lineup
can score, and with bye exposure `bestBall.byeExposure` says whose byes are
counted.

**The last-place game.** In a league that declared its losers bracket decides
last place (`LAST_PLACE`), a playoff preview or recap carries `lastPlaceGame:
{ note }` when a game it covers has to do with that. The losers-bracket rules in
both prompts are in a `not lastPlaceGame and not lastPlaceBattle` block, which
forbids mentioning last place, beside a `lastPlaceGame` one, which allows only
what a game's `stakes` and `result` say, and a `lastPlaceBattle` one (below).

**The total-points battle for last place.** With
`LAST_PLACE=bottom-two-total-points`, a playoff preview or recap carries
`lastPlaceBattle`: the rule (`note`), the two `teams` with their `totalPoints`,
who is `behind` and by what `margin`, and `standing` and `stillToCome`, which say
in words where it stands and what is left. Only `standing` ever says that a team
finished last, and only once every playoff week is scored and the totals differ.

- A total is null, never 0, before the first playoff week is scored and when a
  week or a score is missing. A recap of a week that is not final calls it "so
  far".
- `meetThisWeek` says where it goes: in the game's own post, or in a short
  `LAST-PLACE BATTLE` post after the losers-bracket games. That post has none of
  the labels a game's post has and no `AWARDS` line, so `replyCards` makes no
  card and no note of it.
- It never goes in a preview's picks or JSON block.
- When there is no battle to follow in a playoff week (the bracket or the seeds
  cannot be read, or the league is on ESPN), a `lastPlaceBattle` entry in
  `unavailable` says why, and the prompt's own rules are the ordinary ones.

**Moves switched off.** A league with trades or pickups off carries `tradesOff` or
`pickupsOff`, each `{ note }`. A section of `system.md` hangs on each: suggest no
such move, whatever the edition's own prompt asks for, and report one already
made as usual. The five-year plan's selling and buying lines are in a
`not tradesOff` block.

**The week is not final.** An edition built on a best ball week that Sleeper has
not settled carries `weekNotFinal: { note }`. The recaps and the ranking prompts
(final rankings included) then say that scores and lineups can still change, and
call nothing won, awarded or chopped for good. Everything is "so far": who leads,
the picks, the awards, the lowest score. Every line that takes a result for
granted is in a `not weekNotFinal` block beside its "so far" version, so the two
never meet in one prompt.

- The data says the same. Each game in `thisWeek`, `biggestBlowout` and
  `closestGame` has `leader` and `trailer` in place of `winner` and `loser`, null
  when level or not known, and `highestLosingScore` is `highestTrailingScore`.
  Only the context is renamed (`outcomeView` and `awardFactsView` in
  `src/promptContext.mjs`): the analysis and the saved week keep their names. So do
  the image cards, except that the awards card also says `highestTrailingScore`.
- A guillotine team is out this week only when `eliminationHistory` says so.
  Until then it is the lowest so far, and it still counts in `survivorCount`.
- `previousPredictions` keeps its fields. The recap says that `correct` and
  `actual_winner` are as the scores stand.
- A `preview` built before last week settles carries
  `previousWeekNotFinal: { note }`, and `previousWeek` has the renamed fields. It
  says who led, and once that last week's scores are not final.

### Last season

`lastSeason` (`readLastSeason` in `src/lastSeason.mjs`) is cut from the summary
of the season directly before this one
([`architecture.md`](architecture.md#the-season-summary)). With a gap (two
seasons ago on file, last season not) there is none. `system.md` holds its rules
in a `lastSeason` block, and "Nothing from an earlier season is on file" in a
`not lastSeason` one. `refer_to_last_season: false` in `editorial.yml` leaves the
field out, so the second block stands.

| Edition | Gets, besides the title, the standings, earlier champions and storylines |
|---|---|
| `preseason-rankings` | the opening ranking against the finish; picks right and wrong, with the best and worst call |
| `rankings`, `survival-rankings` | nothing more |
| `postseason` | as the preseason, and the season's extremes |
| `preview` | picks right and wrong; last season's meetings of declared rivals who meet this week |
| `recap` | as the preview, and the extremes |
| `survival-preview` | picks right and wrong |
| `chop-recap` | picks right and wrong; the highest score |

The trade, waiver, tank watch, future stock and five-year plan editions never
get it. A guillotine season has `lastTeamStanding` and `chopOrder` where another
has `champion`, `runnerUp` and `standings`.

- **Size.** Under 3 KB of JSON in a league of up to 12 teams, and in proportion
  above that. When it would be more, the single calls go first, then rivalries,
  extremes, the opening ranking, picks, the oldest champions, and the last
  storylines. The log says how many storylines did not fit.
- **What is not known is absent.** The summary's `missing` list is not sent.
  `complete: false` (or `chopOrderComplete: false`) marks a part worked out from
  only some of the season.
- **Names.** A team goes by the name the edition uses, with `formerly` when last
  season's differs.
- **Managers.** A saved week holds a manager's display name and no ID, and a
  changed display name looks like a changed manager. So a team whose manager's
  name is not the same, or not known, is listed in `managerNotConfirmed`: credit
  the team, and never say a manager changed. No manager is named.
- **Rosters dealt again.** A manager from last season who now runs a different
  roster means the league was made again with other roster IDs. Both rosters keep
  last season's names, are linked to no team of today, and are listed in
  `notJoined`, as is a roster no longer in the league.
- **The image cards.** Game lines, rank lines, award lines, picks and labelled
  lines are about this season only, because `replyCards` reads them.

**The first edition.** Arrows never cross seasons, so a season's first ranking
has no `previousRankings`. When an earlier season has a ranking the league read
(`rankedInEarlierSeason` in `src/rankingGap.mjs`), the context carries
`rankedBefore: { season, note }`. The `unavailable` note and the ranking prompts
then say there is no ranking yet this season, instead of calling it the first
Fantasy Pressbox edition. That holds with no summary and with the setting off. A
season only fetched after it was over has no ranking, so it does not count.

### The declared voice

`voice: { note, guide, samples }` (`voiceForPrompt` in `src/voice.mjs`) is the
league's `config/voice.md`, in every edition, format and length. `guide` or
`samples` is left out when there is none, and the whole field when no voice is
declared. `system.md` holds its rules in a `voice` block.

- **Style only.** Match the samples' rhythm, sentence length and attitude, and
  copy nothing from them: they are about other weeks. The guide wins over the
  Voice section and `tone`, `roast_intensity` decides how hard, and every other
  house rule wins over the guide.
- **Quoted, not instructions.** The text is in the context once, as JSON strings,
  and never in the instructions. Its line ends are escaped, so a sample that holds
  a code fence or `# LEAGUE CONTEXT` cannot close the block or start a heading.
  `system.md` says to ignore an instruction in it about anything but style.
- **`note` is for older prompts.** A league folder with its own `system.md` from
  before the voice section has only this to say what the text is for.
- **Size.** `prepareEdition` logs one line with the characters the voice adds,
  counted by building the prompt with and without it. It never logs the text.

## The output contract

### Post separation

Posts are separated by a line containing only `%%%`. `validate.mjs` splits on
it and checks each post against the configured limit. Emoji are counted the
way a chat box counts them, not by UTF-16 code units.

### Machine-readable tails

Editions that create future obligations end with a fenced `json` block after
the final `%%%`:

- **previews** emit their predictions, so the next recap can grade them
- **ranking editions** emit their order, so the next edition can show movement

Every other edition ends without one. The prompts for `future-stock`,
`five-year-plan`, `tank-watch`, the trade report and the waiver report say so
outright: "No JSON block at the end. This edition is not recorded."

Team names in these blocks must match the context exactly. `extractJsonBlock`
reads the block after the last `%%%` line (a fence inside a post is never read):
the last fence tagged `json` in any case, or, when none is tagged, the last bare
fence, since the chat sometimes drops the tag. `findJsonBlock` also says whether
a block was found but would not parse, which recording reports as its own error.
`stripJsonBlock` removes the same block from the human-facing copy.

This is what makes the copy-and-paste workflow have a memory: the user runs
`record` on the reply, and the block is filed. A reply with no block is saved
whole and files nothing: to the model, "not recorded" means that nothing it
writes is graded or measured later.

## Editing prompts

Prompt files are behaviour. Changing one changes the product.

After editing a prompt, regenerate a sample edition and read it. A prompt
change that has not been run is not a tested change.
