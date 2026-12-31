# Short replies as image cards: final contract

The contract between core and the website. Status: built and released in 0.5.0. The website accepted it on 2026-12-26, and any change to a field name or shape goes to it before release. All names and players here are invented.

**Changed since the website accepted it: no field name and no shape.** [Clarified while building](#clarified-while-building) says when a field is null and what order things come in. The `rankings-cover` sample has new values, because the accepted one showed only two of its teams. Every sample is now compared with what `replyCards` returns, in the `tests/reply-cards*.test.mjs` files and `tests/last-place-battle.test.mjs`.

**Added in 0.7.0: three card kinds, `recap-cover`, `recap-awards` and `preview-cover`.** They are built, and the website has accepted them, except for the one field below. [Cover and awards cards](#cover-and-awards-cards) describes them, section 2 has their posts, and section 6 has a sample of each. No existing kind, field or note code changes. Four things differ from the website's request:

- A cover or awards card needs at least one post matched to one of the week's games.
- The opening and awards posts are found by stricter rules than "an unmatched post with a `HEADLINE:`".
- `nextRound` is also null in an unfinished week.
- `notFinal` is true for any week the provider has not scored, in every league, not only best ball.

**Added after the website accepted the rest: one field, `lastPlaceBattle`, last on both `recap-cover` and `preview-cover`.** The website has to accept it before 0.7.0. It is null in every league that does not settle last place by its bottom two teams' total points. [What it means](#the-battle-for-last-place) is in section 3, and section 6 has a sample with one. No other card, field, limit or note changes.

## What changed from the proposal

1. **A new `cardFacts` object.** The prompt context lacks several facts the cards need: points per game, power rank in trade reports, ties in records, structured trade items and picks matched across renames. `prepareEdition` returns them beside `context`. They never enter the prompt, so full prompts stay unchanged.
2. **VERDICT is up to 60, not 45.** Of 372 real ranking verdicts written with no such limit, 330 ran over 45. The median was 58. The short prompt asks for about 50.
3. **Trade posts list what each side got.** The proposed layout never said it, so the text version would grade a trade without naming the players.
4. **Trade posts carry a trade number.** A team can make two trades in one week, and its name alone cannot tell them apart.
5. **The cover carries the full order.** The scoreboard then survives one bad team post.
6. **The catch-up label comes back with the cards.** A shared image would otherwise lose the line saying the edition is late.
7. **More note codes**, listed below.

## 1. Option

- `length`: `short` | `full`, default `short`, flag `--length`. Listed in `OPTIONS`.
- Editions: `rankings`, `preview`, `recap`, `trade-report`. These are the `task` values; `weekly-power-rankings` and the like are prompt file names. `catch-up` accepts it too.
- `full` builds the prompt from before there was a short layout, byte for byte. `context.length` is `"short"` on a short edition and absent on a full one.
- No effect with `format: imessage`, which is always built as full.
- Per run only. The league file schema does not change.
- A league folder's own copy of a prompt file, made before this, has no short layout, so it builds full and says so. A copy that has `<!-- length: short -->` blocks builds short. This affects the CLI only.
- The default changes what existing users get, so it ships as a minor release.

## 2. Short layout

Limits count characters the way `checkPosts` does: an emoji made of several code points counts as several. A label starts its line and its value ends with that line. Each part is separated by a blank line. The edition header, team lines, `%%%`, the JSON blocks and the league's own post limit stay as they are.

| Edition | Post | Parts |
|---|---|---|
| Rankings | Opening | `HEADLINE:` 70, then body |
| | Each team | body 200, `VERDICT:` 60 |
| Preview | Opening | `HEADLINE:` 70, then body |
| | Each game | body 170, `WATCH:`, `PREDICTION:` as now |
| Recap | Opening | `HEADLINE:` 70, then body |
| | Each game | `HEADLINE:` 30, body 280, `VERDICT:` 60 |
| | Awards | `AWARDS` line, the award lines, `VERDICT:` 60 |
| Trade | Deal, first | `TRADE 1` line, one `<TEAM> GET:` line per side, `HEADLINE:` 30, `DECIDED BY:` 100, body 130, `WOULD CHANGE:` 90 |
| | Each side | `TRADE 1` line, team line, `GRADE:`, `REASON:` 150, body 200, `VERDICT:` 60 |

- Rankings have no tiers post in short.
- Opening, awards and picks posts stay, shorter. The recap keeps the prediction record.
- `AWARDS` stands alone on the first line after the edition header. The awards post's `VERDICT:` is its one closing sentence, not an extra one.
- In a preview or recap, the opening's body, the award lines, and any picks or byes post have no limit here. They are not on a card and stay as text.
- The labelled lines in a preview's or recap's opening, and in the awards post, are new in 0.7.0.
- `WATCH: Sam Example / Al Placeholder` names one starter from each team, in the order the header lists them. A team with no lineup set is left out.
- `KEY QUESTION:` is dropped from short previews.
- The prompt asks for less than each limit, and replaces the longer list of what each post must cover.
- The model decides both trade grades before writing the deal post, since that post now comes first.

## 3. Export

```js
replyCards(reply, { task, context, cardFacts })
// → { status, label, cards, notes }
```

- Pure and browser-safe. Keep `context` and `cardFacts` from `prepareEdition` until the reply is pasted.
- `status`: `ready` (at least one card), `none` (no card could be made, as when no post of a preview or recap matched one of the week's games), `unsupported` (another edition, a full-length or iMessage edition, or no `cardFacts` for this edition).
- `label`: the catch-up line to show on or above the images, or null.
- Every card has `kind` and `post`, its 1-based post number. Posts with no card stay as text.
- A post is matched by team name: whole name, ignoring case and curly or straight quotes. Side posts also use the trade number.
- Every number comes from `cardFacts`, `context` or the JSON block. The trade grade is the only value read from the prose.
- An unknown fact is null. A first edition has `movement: null`.
- `rank` in previews and trades is from the last published ranking, with its week in `rankedWeek`. It is null when that ranking was a catch-up one, which the league never read.
- `pointsPerGame` divides by weeks scored, never by wins plus losses. Leagues that play the median get two results a week.
- `recordIncludesGame` is false when the provider had not yet added the result. Do not call that record updated.
- `bracket` is `winners`, `losers` or null. Never label a `losers` game as a playoff game.
- `underway` is true for a preview built after its week began. Show `pointsSoFar` as "so far".
- `climbs` and `falls` are lists, since teams can tie. They are empty when nobody moved that way.
- `result.size` comes from the grade gap: 0 or 1 step is `even` (no winner), 2 is `narrow`, 3 or more is `clear`. It is null unless both grades were read.
- `creditLine` is set when that card's post quotes a market value, whether or not the writer printed the line. A printed one is taken out of the card's text. The image must print it.
- Names and reply text are plain text from strangers. Draw them as text, never as HTML.

### Clarified while building

No field name or shape has changed. These say when a field is null, and what order things come in. The last six are about the [cover and awards cards](#cover-and-awards-cards):

- `lastWeek` is null for a team that had no game the week before, such as one coming off a playoff bye.
- `recordIncludesGame` can be null when the data does not say either way. Treat it like false.
- `rankedWeek` is null when the ranks are, and also for a preseason ranking, which has no week.
- `prediction` is null when the block leaves the game out or has it twice. Inside it, `scores` is null when either score cannot be used, and the winner is null when the one named is not in the game.
- `teams` in a preview or recap is in the order the post names them. The prompt asks a recap for the winner first, but read `winnerRosterId`, never the position.
- `order` on the cover has every team. One the JSON block leaves out, repeats or gives an unusable rank comes last, with `rank` and `movement` null.
- `movement` is also null for a team the last ranking left out. `weeksSpanned` is null in a first edition.
- `prediction.margin` is null when the named winner does not have the higher score.
- A tied game has `tie: true`, `winnerRosterId: null`, `margin: 0`, and a `pick.correct` of null. When a score is not known, all four are null.
- `topScorers` lists every starter level on the most points. It is empty when none is known, and when one team's best ball score is not known.
- `projectedLineup` is null when either lineup starts a player with no projection. `record` is null in a guillotine league.
- Each `watch` stands alone: a name that cannot be used leaves the other team's in place.
- A rankings reply with no opening post has team cards and no cover.
- In a best ball league, `starters` in `cardFacts` holds the players the prompt listed as likely to count, in the same shape, and is null when it listed none. Nobody sets a lineup there, so do not call a `watch` player a starter.
- `awards` is empty when any team's score that week is not known, since that score could turn any of them.
- An award's `player` is null when his name is not on file, and its `position` when that is not.
- `picks` on a recap cover counts by the scores so far when `notFinal` is true, like `winnerRosterId`.
- `placings` leaves out both places of a game whose result is not known, so it can have gaps, or be empty in the last round.
- When `notFinal` is null, `placings` is empty and `nextRound` is null, as in an unfinished week.
- When a reply has more than one awards post, the last makes the card. None of them is matched to a game or gets an `unknown_team` note.

### Notes

Each is `{ code, post, field, reason }`. `post` is null when the note is about the whole reply, its JSON block, or a team, game or trade that no post was matched to. `field` is the card's field name, or `team`, `rank` or `trade` for what could not be matched or used. It is null for `missing_block` and `collapsed`.

| Code | Meaning | Card? |
|---|---|---|
| `missing_label` | A labelled part or the body is not there, or `WATCH` leaves out a team. With `post` null, the whole opening (`headline`) or awards post (`verdict`) is missing | Yes, that field is null. No cover when the whole opening is missing, and no awards card when the whole awards post is |
| `over_length` | A part is over its limit; the text is never cut | Yes, full text |
| `invalid_value` | A grade, rank or predicted score cannot be used | Yes, that field is null |
| `unknown_player` | A WATCH name is not one of the players listed for that team | Yes, that team's `watch` is null |
| `unknown_team` | No team, game or trade matches, or an earlier post already has that card | No. If it is about an entry in the JSON block, the cards stay |
| `ambiguous_team` | Two teams share the name | No. If it is about an entry in the JSON block, the other cards stay |
| `unsupported_trade` | Three or more teams, or contents unknown | No |
| `missing_block` | The JSON block is absent or unreadable | Rankings: none. Previews: yes, `prediction` is null |
| `collapsed` | The reply lost its blank lines | Yes |

### Cover and awards cards

**The site must ignore a card kind it does not know.** That lets a later version add kinds without breaking it.

In `cards`, a cover comes first and the awards card comes last. All the rules above hold for these kinds too: every number and team comes from `cardFacts`, never from prose, and only `headline` and `verdict` come from the reply.

```
recap-cover: { kind, post, week, leagueName, roundName, lastRound, notFinal, headline,
  games: [{ matchupId, bracket, tie, winnerRosterId, margin, teams: [{ rosterId, team, score }] }],
  byes: [{ rosterId, team, seed, bracket }],
  picks: { right, wrong, ungraded } | null,
  placings: [{ place, label, rosterId, team }],
  lastPlaceBattle }

recap-awards: { kind, post, week, notFinal, verdict,
  awards: [{ key, rosterId, team, otherRosterId, otherTeam, player, position, value, unit }],
  nextRound: { week, roundName, games: [{ bracket, label, teams: [{ rosterId, team, seed }] }] } | null }

preview-cover: { kind, post, week, leagueName, roundName, underway, headline,
  games: [{ matchupId, bracket, label, rivalry, teams: [{ rosterId, team, record, seed }] }],
  byes: [{ rosterId, team, seed, bracket }],
  lastPlaceBattle }

lastPlaceBattle: { fromWeek, toWeek, throughWeek, decided, behindRosterId, margin,
  teams: [{ rosterId, team, seed, points }] } | null
```

#### What each field means

- `games` on a cover is every game that week from league data, also one the reply skipped or misnamed. Winners-bracket games come first (the championship before games for other places), then losers-bracket games, then games with no bracket. Otherwise they keep the order of `cardFacts.games`.
- `teams` on a cover is in league-data order. Read `winnerRosterId`, never the position. In an unfinished week `winnerRosterId` is the leader so far, as on a `recap` card.
- `tie`, `winnerRosterId`, `margin` and `score` are null when they are on a `recap` card. `record`, `seed`, `bracket`, `rivalry` and `underway` mean what they do on a `preview` card.
- `roundName` is core's name for the round: `final`, `semifinal`, `quarterfinal`, or `round 1` and so on before those. It is null outside the playoffs and when the bracket could not be read. `lastRound` is true or false, and null whenever `roundName` is.
- `notFinal` is true until the provider has scored the week, in any league, and null when the provider does not say. A best ball week whose prompt says "so far" is always true, even then. In a league that is not best ball the writer's words may still read as final, because only best ball prompts say "so far".
- `byes` lists the teams the bracket has waiting, in either bracket. It is empty outside the playoffs and when the bracket could not be read. A team whose season is over, or one left over by an odd team count, is not a bye. `seed` is null when it is not known.
- `picks` counts `pick.correct` over the games that have a recorded pick: true is `right`, false is `wrong`, and null (a tie, or no score) is `ungraded`. A game with no pick is not counted. `picks` is null when no game has one.
- `placings` is filled only in the last round, once `notFinal` is false. Otherwise it is empty. `label` is `champion`, `runner-up`, `3rd place` and so on. Placings come from the bracket, so they can name a champion when the final was level, or when the bracket and the scores disagree. Lead with `placings`, not with the final's `winnerRosterId`.
- `label` on a game is core's name for its stakes, such as `championship`, `third place` or `semifinal`, or null. For a losers-bracket game it is `last place` when the league declared that its losers bracket decides last place (`LAST_PLACE`) and this is the deciding game, on `preview-cover`, `recap-cover` and in `nextRound`. It is null for every other losers-bracket game, and when `bracket` is null.
- `nextRound` is null outside the playoffs, in the last round, in an unfinished week (nobody has advanced yet), and when the bracket could not be read. A winners-bracket game in it always has two teams; one not decided yet has `rosterId`, `team` and `seed` null. A losers-bracket game is listed only once Sleeper has filled both sides.
- Two teams can share a name. Their games, awards and placings still carry the right `rosterId`, so tell them apart by that.

#### The battle for last place

Some leagues settle last place by total points: the two lowest regular-season teams add up their points over every playoff week, and the lower total finishes last (`LAST_PLACE=bottom-two-total-points`). `lastPlaceBattle` is where that stands, on both covers. The totals are the ones in the edition's prompt.

- The key is always there. It is null when there is no battle: the league did not declare that rule, the week is outside the playoffs, or the bracket or the seeds could not be read.
- `fromWeek` and `toWeek` are the first and last week that count.
- `throughWeek` is the last week in the totals: the week before on a preview, the recap's own week on a recap. It is null in a preview of the first week.
- `teams` has exactly two, the better seed first. `points` is the team's total through `throughWeek`, a week on a bye counted. It is null for both when there is no total yet, or when a week or a score is missing, as in a recap built before its week has any scores. It is never 0 for a score that is not known. In a recap with `notFinal` true it is the total so far.
- `behindRosterId` is the team with the lower total, and `margin` is the gap. When the totals are level, `behindRosterId` is null and `margin` is 0. With no totals, both are null.
- `decided` is true only on a recap of `toWeek`, with `notFinal` false and both totals known. Then `behindRosterId` finished last. When it is null there, the totals ended level and last place is not known. Never say that anyone finished last while `decided` is false.
- `label` stays null on every losers-bracket game of such a league, on `preview-cover` and in `nextRound`, also when the two teams meet. The totals decide last place, not that game: a team can win it and still finish last.
- `cardFacts` saved without the key gives null.

#### Awards

`awards` has only the awards that are switched on in `editorial.awards` and that the week supports, in this order. It can be empty.

| `key` | `value` | `unit` | Who |
|---|---|---|---|
| `teamOfTheWeek` | The team's score | `points` | `rosterId` |
| `managerOfTheWeek` | Lineup efficiency | `efficiency` | `rosterId` |
| `playerOfTheWeek` | The player's points | `points` | `player`, on `rosterId` |
| `biggestBlowout` | The margin | `margin` | `rosterId` beat `otherRosterId` |
| `closestGame` | The margin | `margin` | `rosterId` beat `otherRosterId` |
| `highestLosingScore` | The team's score | `points` | `rosterId` |
| `lowestScore` | The team's score | `points` | `rosterId` |
| `lineupMalpractice` | Lineup efficiency | `efficiency` | `rosterId` |
| `benchPain` | The points the swap would have gained | `points` | `player`, benched by `rosterId` |

- When `notFinal` is true, `highestTrailingScore` takes the place of `highestLosingScore`, and in a `margin` award `rosterId` is the leader so far, not the winner.
- In a tie, a `margin` award has `value: 0`. Both teams are given and neither won.
- `efficiency` is a percentage to one decimal: 97.2, not 0.972.
- `otherRosterId` and `otherTeam` are null for every award that is not a `margin` one. `player` and `position` are null for every award but `playerOfTheWeek` and `benchPain`.
- `rosterId` or `otherRosterId` is null when it cannot be told, as in a week saved by an earlier version where two teams share the name.
- Award roster ids are in `cardFacts` only. They never enter the context or the prompt, so full prompts stay unchanged.

#### Finding the posts

A cover or awards card is made only when **at least one post in the reply was matched to one of the week's games**. A recap has no JSON block to vouch for it, so last week's reply pasted by mistake would otherwise put its headline over this week's scores.

1. **The awards post is found first, and taken out before posts are matched to games.** Its `VERDICT:` would otherwise make it look like a game's post. It is the last post whose first line of words after the edition header is only `AWARDS` and does not name a team. Case, emoji and punctuation do not count, and `AWARDS SO FAR` counts too. A byes post has no such line.
2. **Posts are matched to games**, as now.
3. **The opening is looked for only above the first post matched to a game.** It is the first post there with a `HEADLINE:` that does not carry every label of a game's post (`HEADLINE:` and `VERDICT:` in a recap, `WATCH:` and `PREDICTION:` in a preview). A recap's game posts have a `HEADLINE:` too, so one with a misspelled team must not be taken for the opening. Without such a post, it is the first post of the reply, when no game matches that post and it has none of a game's labels.

What is missing:

| Case | Card | Note |
|---|---|---|
| The opening has no `HEADLINE:` | Yes, `headline` is null | `missing_label`, with the post's number and field `headline` |
| The awards post has no `VERDICT:` | Yes, `verdict` is null | `missing_label`, with the post's number and field `verdict` |
| There is no opening | No cover | `missing_label`, with `post` null and field `headline` |
| There is no awards post | No awards card | `missing_label`, with `post` null and field `verdict`. No note when there were no awards to give |
| A part is over its limit | Yes, full text | `over_length`, as for other parts |
| No post was matched to a game | None of these cards | None for these cards. The existing notes say which games were not matched |

- `status` keeps its meaning: `ready` when there is at least one card. A cover or awards card cannot stand alone, so a reply that matches none of the week's games is `none`.
- A reply written before 0.7.0 gets its cover with `headline: null`, and its awards card with `verdict: null` if it has the `AWARDS` line, with the `missing_label` notes above.
- `cardFacts` saved by an earlier version gives the cards and notes it gave before, and none of the new ones. It cannot say what is unknown.

## 4. Tests

In `tests/reply-cards*.test.mjs`, `tests/card-facts.test.mjs` and `tests/edition-length.test.mjs`. The proposal's list, plus: a team in two trades, a rename between pick and result, a median league, a team named only with a number or emoji, one name inside another, a losers-bracket game, a preview already underway, a catch-up edition, a custom prompt file, and full prompts compared byte for byte with the ones from before (`tests/fixtures/full-prompts/`). For the cover and awards cards: another week's reply, a first game post with a misspelled team, an awards post that names two opponents, a reply and `cardFacts` from before 0.7.0, two teams with one name, and an unfinished week. The battle for last place is in `tests/last-place-battle.test.mjs`.

## 5. What had to land first

All three have landed.

1. The lineup fixes (#28). `WATCH` needs the starting lineups they added.
2. Past-week records in median leagues, which left out the median result (#29).
3. Ties, which previews, recaps and standings dropped from a record (#29).

## 6. One sample per card kind

These are what `replyCards` returns for the invented leagues in `tests/reply-cards*.test.mjs` and `tests/last-place-battle.test.mjs`.

A full result wraps the cards. `cards` is left empty here to save space; this reply has five:

```json
{ "status": "ready", "label": null, "cards": [], "notes": [
  { "code": "over_length", "post": 5, "field": "verdict", "reason": "VERDICT is 68 characters; the limit is 60." }
] }
```

### rankings-cover

`order` lists every team; this league has four.

```json
{
  "kind": "rankings-cover",
  "post": 1,
  "week": 6,
  "leagueName": "The Example League",
  "headline": "Two unbeaten teams walked in and neither walked out",
  "firstEdition": false,
  "weeksSpanned": 1,
  "climbs": [
    { "rosterId": 4, "team": "Bench Mob", "movement": 3 }
  ],
  "falls": [
    { "rosterId": 1, "team": "Kickoff Kings", "movement": -2 }
  ],
  "order": [
    { "rank": 1, "rosterId": 4, "team": "Bench Mob", "record": "5-1", "movement": 3 },
    { "rank": 2, "rosterId": 2, "team": "Taco Tuesday", "record": "4-2", "movement": 0 },
    { "rank": 3, "rosterId": 1, "team": "Kickoff Kings", "record": "3-3", "movement": -2 },
    { "rank": 4, "rosterId": 7, "team": "Bye Week Blues", "record": "1-5", "movement": -1 }
  ]
}
```

### rankings-team

```json
{
  "kind": "rankings-team",
  "post": 2,
  "rank": 1,
  "rosterId": 4,
  "team": "Bench Mob",
  "record": "5-1",
  "movement": 3,
  "body": "Up three on 151.32 points, the most in the league, with a backup quarterback starting. The case against is a bench that scored 9.4.",
  "verdict": "Best team here, one injury from a committee meeting."
}
```

### preview

```json
{
  "kind": "preview",
  "post": 3,
  "week": 7,
  "bracket": null,
  "rivalry": null,
  "underway": false,
  "rankedWeek": 6,
  "teams": [
    {
      "rosterId": 4,
      "team": "Bench Mob",
      "record": "5-1",
      "rank": 1,
      "seed": null,
      "pointsPerGame": 128.4,
      "lastWeek": 151.32,
      "pointsSoFar": null,
      "watch": "Sam Example"
    },
    {
      "rosterId": 9,
      "team": "Sunday Scaries",
      "record": "3-3",
      "rank": 5,
      "seed": null,
      "pointsPerGame": 117.05,
      "lastWeek": 98.6,
      "pointsSoFar": null,
      "watch": "Al Placeholder"
    }
  ],
  "body": "Bench Mob have outscored everyone for two weeks. Sunday Scaries need Placeholder to win this alone, which he has been asked to do since September.",
  "prediction": {
    "winnerRosterId": 4,
    "winner": "Bench Mob",
    "scores": [
      134,
      121
    ],
    "margin": 13
  }
}
```

### recap

```json
{
  "kind": "recap",
  "post": 4,
  "week": 7,
  "bracket": null,
  "rivalry": null,
  "tie": false,
  "winnerRosterId": 9,
  "margin": 4.12,
  "teams": [
    { "rosterId": 9, "team": "Sunday Scaries", "record": "4-3", "score": 126.5, "recordIncludesGame": true },
    { "rosterId": 4, "team": "Bench Mob", "record": "5-2", "score": 122.38, "recordIncludesGame": true }
  ],
  "headline": "Placeholder did it alone",
  "body": "He scored 38.2 and nobody else on the team passed 16. Bench Mob left 21.4 on the bench and lost by 4.12, so the committee meeting has been brought forward.",
  "verdict": "The favorite had the points and hid them.",
  "topScorers": [
    { "rosterId": 9, "player": "Al Placeholder", "position": "WR", "points": 38.2 }
  ],
  "pick": { "winnerRosterId": 4, "winner": "Bench Mob", "correct": false }
}
```

### trade-deal

```json
{
  "kind": "trade-deal",
  "post": 1,
  "trade": 1,
  "week": 7,
  "sides": [
    {
      "rosterId": 2,
      "team": "Taco Tuesday",
      "gets": [
        { "type": "player", "name": "Jo Specimen", "position": "RB", "nflTeam": "NYJ" }
      ]
    },
    {
      "rosterId": 7,
      "team": "Bye Week Blues",
      "gets": [
        { "type": "player", "name": "Lee Sample", "position": "WR", "nflTeam": "BUF" },
        { "type": "pick", "season": "2028", "round": 1, "originalTeam": "Taco Tuesday" },
        { "type": "faab", "amount": 25 }
      ]
    }
  ],
  "headline": "A starter for a future",
  "decidedBy": "Specimen starts right away and adds 6.3 points to the projected lineup.",
  "body": "Taco Tuesday are 4-2 and bought this season. Bye Week Blues are 1-5 and sold it.",
  "wouldChange": "If the 2028 1st lands in the top three, this flips.",
  "result": { "winnerRosterId": 2, "winner": "Taco Tuesday", "size": "narrow", "gapSteps": 2 },
  "creditLine": null
}
```

### trade-side

```json
{
  "kind": "trade-side",
  "post": 2,
  "trade": 1,
  "rosterId": 2,
  "team": "Taco Tuesday",
  "record": "4-2",
  "rank": 2,
  "rankedWeek": 6,
  "grade": "A-",
  "reason": "Specimen replaces an empty flex, and nobody they gave up was starting.",
  "body": "The lineup goes from 118.2 to 124.5 projected points a week. The cost is a 1st they expect to be late.",
  "verdict": "Paid in 2028 money, which is not real yet.",
  "projectedLineup": { "before": 118.2, "after": 124.5, "change": 6.3 },
  "creditLine": null
}
```

The next four follow one invented 12-team league, the one in `tests/fixtures/playoff-league.mjs`, through its playoffs.

### recap-cover

The last round. The tied losers-bracket game had a recorded pick, so it is the one `ungraded`.

```json
{
  "kind": "recap-cover",
  "post": 1,
  "week": 17,
  "leagueName": "The Example League",
  "roundName": "final",
  "lastRound": true,
  "notFinal": false,
  "headline": "Bench Mob came in third and left with the trophy",
  "games": [
    {
      "matchupId": 2,
      "bracket": "winners",
      "tie": false,
      "winnerRosterId": 9,
      "margin": 6.56,
      "teams": [
        { "rosterId": 7, "team": "Rebuild Szn", "score": 121.9 },
        { "rosterId": 9, "team": "Bench Mob", "score": 128.46 }
      ]
    },
    {
      "matchupId": 4,
      "bracket": "winners",
      "tie": false,
      "winnerRosterId": 2,
      "margin": 13.64,
      "teams": [
        { "rosterId": 2, "team": "Punt Intended", "score": 117.84 },
        { "rosterId": 4, "team": "Sunday Scaries", "score": 104.2 }
      ]
    },
    {
      "matchupId": 1,
      "bracket": "losers",
      "tie": false,
      "winnerRosterId": 12,
      "margin": 10.38,
      "teams": [
        { "rosterId": 5, "team": "Pick Six Appeal", "score": 99.72 },
        { "rosterId": 12, "team": "Sack Lunch", "score": 110.1 }
      ]
    },
    {
      "matchupId": 3,
      "bracket": "losers",
      "tie": true,
      "winnerRosterId": null,
      "margin": 0,
      "teams": [
        { "rosterId": 6, "team": "Kickoff Kings", "score": 84.3 },
        { "rosterId": 10, "team": "Hail Mary Heroes", "score": 84.3 }
      ]
    }
  ],
  "byes": [],
  "picks": { "right": 2, "wrong": 1, "ungraded": 1 },
  "placings": [
    { "place": 1, "label": "champion", "rosterId": 9, "team": "Bench Mob" },
    { "place": 2, "label": "runner-up", "rosterId": 7, "team": "Rebuild Szn" },
    { "place": 3, "label": "3rd place", "rosterId": 2, "team": "Punt Intended" },
    { "place": 4, "label": "4th place", "rosterId": 4, "team": "Sunday Scaries" },
    { "place": 5, "label": "5th place", "rosterId": 11, "team": "Taco Tuesday" },
    { "place": 6, "label": "6th place", "rosterId": 1, "team": "Bye Week Blues" }
  ],
  "lastPlaceBattle": null
}
```

### recap-awards

The first playoff week, with every award switched on.

```json
{
  "kind": "recap-awards",
  "post": 6,
  "week": 15,
  "notFinal": false,
  "verdict": "The byes had the best week of anyone.",
  "awards": [
    { "key": "teamOfTheWeek", "rosterId": 9, "team": "Bench Mob", "otherRosterId": null, "otherTeam": null, "player": null, "position": null, "value": 131.4, "unit": "points" },
    { "key": "managerOfTheWeek", "rosterId": 4, "team": "Sunday Scaries", "otherRosterId": null, "otherTeam": null, "player": null, "position": null, "value": 97.2, "unit": "efficiency" },
    { "key": "playerOfTheWeek", "rosterId": 4, "team": "Sunday Scaries", "otherRosterId": null, "otherTeam": null, "player": "Al Placeholder", "position": "WR", "value": 38.2, "unit": "points" },
    { "key": "biggestBlowout", "rosterId": 12, "team": "Sack Lunch", "otherRosterId": 3, "otherTeam": "Lowered Expectations", "player": null, "position": null, "value": 31.5, "unit": "margin" },
    { "key": "closestGame", "rosterId": 5, "team": "Pick Six Appeal", "otherRosterId": 8, "otherTeam": "The Waiver Wire", "player": null, "position": null, "value": 21.5, "unit": "margin" },
    { "key": "highestLosingScore", "rosterId": 1, "team": "Bye Week Blues", "otherRosterId": null, "otherTeam": null, "player": null, "position": null, "value": 102.2, "unit": "points" },
    { "key": "lowestScore", "rosterId": 3, "team": "Lowered Expectations", "otherRosterId": null, "otherTeam": null, "player": null, "position": null, "value": 88.8, "unit": "points" },
    { "key": "lineupMalpractice", "rosterId": 11, "team": "Taco Tuesday", "otherRosterId": null, "otherTeam": null, "player": null, "position": null, "value": 78.4, "unit": "efficiency" },
    { "key": "benchPain", "rosterId": 11, "team": "Taco Tuesday", "otherRosterId": null, "otherTeam": null, "player": "Lee Sample", "position": "RB", "value": 17.3, "unit": "points" }
  ],
  "nextRound": {
    "week": 16,
    "roundName": "semifinal",
    "games": [
      {
        "bracket": "winners",
        "label": "semifinal",
        "teams": [
          { "rosterId": 7, "team": "Rebuild Szn", "seed": 1 },
          { "rosterId": 4, "team": "Sunday Scaries", "seed": 4 }
        ]
      },
      {
        "bracket": "winners",
        "label": "semifinal",
        "teams": [
          { "rosterId": 2, "team": "Punt Intended", "seed": 2 },
          { "rosterId": 9, "team": "Bench Mob", "seed": 3 }
        ]
      },
      {
        "bracket": "winners",
        "label": "fifth place",
        "teams": [
          { "rosterId": 1, "team": "Bye Week Blues", "seed": 6 },
          { "rosterId": 11, "team": "Taco Tuesday", "seed": 5 }
        ]
      },
      {
        "bracket": "losers",
        "label": null,
        "teams": [
          { "rosterId": 10, "team": "Hail Mary Heroes", "seed": 12 },
          { "rosterId": 5, "team": "Pick Six Appeal", "seed": 7 }
        ]
      }
    ]
  }
}
```

Sleeper had filled one losers-bracket game when this was built, so the other two are left out.

### preview-cover

```json
{
  "kind": "preview-cover",
  "post": 1,
  "week": 15,
  "leagueName": "The Example League",
  "roundName": "quarterfinal",
  "underway": false,
  "headline": "Four teams play for a date with someone well rested",
  "games": [
    {
      "matchupId": 1,
      "bracket": "winners",
      "label": "quarterfinal",
      "rivalry": "The Leftovers Bowl",
      "teams": [
        { "rosterId": 4, "team": "Sunday Scaries", "record": "9-5", "seed": 4 },
        { "rosterId": 11, "team": "Taco Tuesday", "record": "8-6", "seed": 5 }
      ]
    },
    {
      "matchupId": 3,
      "bracket": "winners",
      "label": "quarterfinal",
      "rivalry": null,
      "teams": [
        { "rosterId": 1, "team": "Bye Week Blues", "record": "8-6", "seed": 6 },
        { "rosterId": 9, "team": "Bench Mob", "record": "9-5", "seed": 3 }
      ]
    },
    {
      "matchupId": 2,
      "bracket": "losers",
      "label": null,
      "rivalry": null,
      "teams": [
        { "rosterId": 3, "team": "Lowered Expectations", "record": "5-9", "seed": 9 },
        { "rosterId": 12, "team": "Sack Lunch", "record": "6-8", "seed": 8 }
      ]
    },
    {
      "matchupId": 4,
      "bracket": "losers",
      "label": null,
      "rivalry": null,
      "teams": [
        { "rosterId": 5, "team": "Pick Six Appeal", "record": "7-7", "seed": 7 },
        { "rosterId": 8, "team": "The Waiver Wire", "record": "5-9", "seed": 10 }
      ]
    }
  ],
  "byes": [
    { "rosterId": 7, "team": "Rebuild Szn", "seed": 1, "bracket": "winners" },
    { "rosterId": 2, "team": "Punt Intended", "seed": 2, "bracket": "winners" },
    { "rosterId": 10, "team": "Hail Mary Heroes", "seed": 12, "bracket": "losers" },
    { "rosterId": 6, "team": "Kickoff Kings", "seed": 11, "bracket": "losers" }
  ],
  "lastPlaceBattle": null
}
```

### preview-cover with a last-place battle

The last playoff week, in the same league with `LAST_PLACE=bottom-two-total-points`. The two teams meet, and their game still has no `label`.

```json
{
  "kind": "preview-cover",
  "post": 1,
  "week": 17,
  "leagueName": "Made-Up Playoff League",
  "roundName": "final",
  "underway": false,
  "headline": "One trophy, and two teams adding up their points",
  "games": [
    {
      "matchupId": 6,
      "bracket": "winners",
      "label": "championship",
      "rivalry": null,
      "teams": [
        { "rosterId": 2, "team": "Punt Intended", "record": "10-4", "seed": 2 },
        { "rosterId": 7, "team": "Rebuild Szn", "record": "11-3", "seed": 1 }
      ]
    },
    {
      "matchupId": 7,
      "bracket": "winners",
      "label": "third place",
      "rivalry": null,
      "teams": [
        { "rosterId": 4, "team": "Sunday Scaries", "record": "9-5", "seed": 4 },
        { "rosterId": 9, "team": "Bench Mob", "record": "9-5", "seed": 3 }
      ]
    },
    {
      "matchupId": 16,
      "bracket": "losers",
      "label": null,
      "rivalry": null,
      "teams": [
        { "rosterId": 6, "team": "Kickoff Kings", "record": "4-10", "seed": 11 },
        { "rosterId": 10, "team": "Hail Mary Heroes", "record": "2-12", "seed": 12 }
      ]
    },
    {
      "matchupId": 17,
      "bracket": "losers",
      "label": null,
      "rivalry": null,
      "teams": [
        { "rosterId": 5, "team": "Pick Six Appeal", "record": "7-7", "seed": 7 },
        { "rosterId": 12, "team": "Sack Lunch", "record": "6-8", "seed": 8 }
      ]
    }
  ],
  "byes": [],
  "lastPlaceBattle": {
    "fromWeek": 15,
    "toWeek": 17,
    "throughWeek": 16,
    "decided": false,
    "behindRosterId": 6,
    "margin": 5.95,
    "teams": [
      { "rosterId": 6, "team": "Kickoff Kings", "seed": 11, "points": 155.65 },
      { "rosterId": 10, "team": "Hail Mary Heroes", "seed": 12, "points": 161.6 }
    ]
  }
}
```
