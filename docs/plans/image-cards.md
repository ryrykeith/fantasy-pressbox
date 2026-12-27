# Short replies as image cards: final contract

The contract between core and the website. Status: built and released in 0.5.0. The website accepted it on 2026-12-26, and any change to a field name or shape goes to it before release. All names and players here are invented.

**Changed since the website accepted it: no field name and no shape.** [Clarified while building](#clarified-while-building) says when a field is null and what order things come in. The `rankings-cover` sample has new values, because the accepted one showed only two of its teams. Every sample is now compared with what `replyCards` returns, in the `tests/reply-cards*.test.mjs` files.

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
| Preview | Each game | body 170, `WATCH:`, `PREDICTION:` as now |
| Recap | Each game | `HEADLINE:` 30, body 280, `VERDICT:` 60 |
| Trade | Deal, first | `TRADE 1` line, one `<TEAM> GET:` line per side, `HEADLINE:` 30, `DECIDED BY:` 100, body 130, `WOULD CHANGE:` 90 |
| | Each side | `TRADE 1` line, team line, `GRADE:`, `REASON:` 150, body 200, `VERDICT:` 60 |

- Rankings have no tiers post in short.
- Opening, awards and picks posts stay, shorter. The recap keeps the prediction record.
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
- `status`: `ready` (at least one card), `none` (no card could be made), `unsupported` (another edition, a full-length or iMessage edition, or no `cardFacts` for this edition).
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

No field name or shape has changed. These say when a field is null, and what order things come in:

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

### Notes

Each is `{ code, post, field, reason }`. `post` is null when the note is about the whole reply, its JSON block, or a team, game or trade that no post was matched to. `field` is the card's field name, or `team`, `rank` or `trade` for what could not be matched or used. It is null for `missing_block` and `collapsed`.

| Code | Meaning | Card? |
|---|---|---|
| `missing_label` | A labelled part or the body is not there, or `WATCH` leaves out a team | Yes, that field is null. No cover when the whole opening is missing |
| `over_length` | A part is over its limit; the text is never cut | Yes, full text |
| `invalid_value` | A grade, rank or predicted score cannot be used | Yes, that field is null |
| `unknown_player` | A WATCH name is not one of the players listed for that team | Yes, that team's `watch` is null |
| `unknown_team` | No team, game or trade matches, or an earlier post already has that card | No. If it is about an entry in the JSON block, the cards stay |
| `ambiguous_team` | Two teams share the name | No. If it is about an entry in the JSON block, the other cards stay |
| `unsupported_trade` | Three or more teams, or contents unknown | No |
| `missing_block` | The JSON block is absent or unreadable | Rankings: none. Previews: yes, `prediction` is null |
| `collapsed` | The reply lost its blank lines | Yes |

## 4. Tests

In `tests/reply-cards*.test.mjs`, `tests/card-facts.test.mjs` and `tests/edition-length.test.mjs`. The proposal's list, plus: a team in two trades, a rename between pick and result, a median league, a team named only with a number or emoji, one name inside another, a losers-bracket game, a preview already underway, a catch-up edition, a custom prompt file, and full prompts compared byte for byte with the ones from before (`tests/fixtures/full-prompts/`).

## 5. What had to land first

All three have landed.

1. The lineup fixes (#28). `WATCH` needs the starting lineups they added.
2. Past-week records in median leagues, which left out the median result (#29).
3. Ties, which previews, recaps and standings dropped from a record (#29).

## 6. One sample per card kind

These are what `replyCards` returns for the invented leagues in `tests/reply-cards*.test.mjs`.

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
