# Changelog

Every published version of `fantasy-pressbox`, newest first. Each release is
also tagged `v<version>` with a GitHub release.

## 0.8.0

- **Added**: `fantasy-pressbox season-summary` prints a finished season's facts
  and saves them in `data/season-summary/<season>/summary.json`: the champion and
  runner-up, playoff teams, final standings, highest score, biggest blowout and
  closest game, how your first ranking and your picks held up, and each declared
  rivalry's meetings. A guillotine league gets its chop order and last team
  standing instead of a champion and standings.
  - Nothing is guessed: what cannot be worked out is listed under "Not known"
    with the reason. No manager is named. A season still under way is refused.
  - An ESPN league gets no champion, runner-up or playoff teams, because its
    bracket is not saved.
  - `next-season` now builds the old season's summary too. If it cannot, it says
    why in one line and moves the league anyway.
- **Added**: `season-summary --season <year> --fetch` fills in an earlier season
  of a Sleeper league through the league ID it had that year. It saves the weeks
  you do not have, under that year only, and adds the ID to `config/seasons.yml`.
  Rivalry records then count that season's games. That season's rankings, picks
  and trade values, and team names since dropped, cannot be fetched.
- **Added**: with a summary on file for the season just before, rankings,
  previews and recaps, and their guillotine versions, may refer to last season,
  at most twice in an edition and only to what the summary says.
  - It is on by default. `refer_to_last_season: false` in `config/editorial.yml`
    turns it off. Without a summary it does nothing.
  - A renamed team goes by its name now, with last season's beside it. Where the
    manager's name is not the same, last season is credited to the team only.
  - Movement arrows never cross seasons.
- **Added**: `config/storylines.yml` holds your own words about a season, up to 8
  lines each. They go in that season's summary, and so into the prompts of the
  next season's editions.
- **Added**: `config/voice.md` declares how your publication sounds: a guide of up
  to 1,000 characters and up to 3 sample passages of up to 800 each. Every edition
  is written in that voice, in any season. Copy `config/voice.example.md` from the
  package to start.
  - It sets the style only. The AI is told to copy nothing from the samples and to
    take no fact from them, and the house rules still win. `roast_intensity` still
    decides how hard.
  - You choose the samples. Nothing is picked from your saved editions.
  - The guide and samples go to the AI with every prompt, so choose ones you are
    happy to send. The command prints how many characters they add.
  - `export-league`, `import-league` and `migrate` carry the file, and `doctor`
    says whether a voice is declared. No message repeats your text.
- **Added**: `record` saves the reply of every edition, not only rankings and
  previews: `record <file> --task recap`, for example. `--generate` saves every
  reply too. `doctor` lists the saved recaps, and `catch-up` counts one as done.
  - An empty file, a pasted prompt or another edition's reply is refused.
    Replacing a different reply says so, with the date of the old one.
- **Fixed**: the first ranking of a second season you cover no longer calls
  itself the first Fantasy Pressbox edition. It says there is no ranking yet this
  season.
- **For people building on `fantasy-pressbox/core`**: new exports
  `buildSeasonSummary`, which builds a season's summary from a store and fetches
  and saves nothing, and `SeasonSummaryError`, whose `code` says why it refused.
  Stores have two new methods, `saveSeasonSummary(season, summary)` and
  `loadSeasonSummary(season)`.
  - **League files have schema version 3**, which adds `summary` to each season
    and `settings.declared.storylines`. `parseLeagueFile` always returns version
    3. `serializeLeagueFile` writes it only for a file that holds a summary or
    storylines, and otherwise writes version 1 or 2 as before.
    A declared voice, `settings.voice`, is `{ guide, samples }`. It is left out when
    there is none, and also makes the file version 3.
  - `prepareEdition` puts `settings.voice` in every edition's prompt.
  - `recordEdition` takes every edition. It still returns `true` when it files a
    ranking or predictions, and returns `'saved'` for an edition that has only a
    reply to save. `inspectLeague` reports the saved recaps as `recaps`.
  - Prompt files can use three new conditions, `lastSeason`, `rankedBefore` and
    `voice`. Load prompts and code from the same version: older code refuses these
    files.
- **Changes for 0.7.0 users**
  - **0.7.0 and older cannot open a league file that holds a season summary,
    storylines or a voice,** and neither can the website until it moves to 0.8.0.
    `next-season` saves a summary, so a league moved with it exports such a file.
    Update every computer that opens it first. 0.7.0 can still open any other
    league file.
  - Four shipped prompt files changed: `system.md`, `weekly-power-rankings.md`,
    `survival-rankings.md` and `preseason-power-rankings.md`. A league folder with
    its own copy keeps working. Your own `system.md` still tells the AI that
    nothing from an earlier season is on file, and your own copy of either of the
    next two still calls a season's first ranking the first edition. With your own
    `system.md`, a declared voice comes with a short note, not its full rules. To
    change that, copy the shipped file again and redo your edits.
  - One config file changed: `editorial.yml` has the new `refer_to_last_season`
    line. Your own copy works without it, and leaves the references on.
  - Without a summary, an earlier season's ranking on file or a declared voice,
    prompts are the same as in 0.7.0.

## 0.7.0

- **Added**: `fantasy-pressbox next-season <league ID>` moves a league folder to
  its next season and keeps its history. It checks that the new league is this
  one, renewed, shows what will change, then asks.
  - The new league ID goes in `.env`, and `config/seasons.yml` records the ID the
    old season came from. A season or week set in `.env` is cleared, and declared
    eliminations are set aside as `config/guillotine.<old season>.yml`.
    Everything in `data/` and `output/` stays as it is.
  - `--recreated` is for a league that was made again instead of renewed, and
    `--yes` skips the question.
  - An ESPN league keeps its ID, so leave the ID out. Its season in `.env` moves
    to the new one.
- **Added**: `doctor` lists the seasons on file, with the league ID each one came
  from.
- **Added**: `LAST_PLACE` in `.env` says how your league decides who finishes
  last, which Sleeper does not report. It is off unless you set it, and `doctor`
  says what is declared.
  - `losers-bracket-lower-score-advances` and
    `losers-bracket-higher-score-advances`: the losers bracket decides it, and the
    team that scores less, or more, moves on there. Playoff previews, recaps and
    image cards call the deciding game the last-place game, and a recap says who
    finished last. The games on the way to it say that the lower scorer is headed
    there. If Sleeper's bracket shows the other team moved on, the edition warns
    you and still goes by the setting.
  - `bottom-two-total-points`: the two lowest regular-season teams add up their
    points over every playoff week, and the lower total finishes last. Playoff
    previews and recaps say where the two totals stand, bye weeks counted, who is
    behind and, once the last week is scored, who finished last. With a week or a
    score missing they give no totals, and warn you which week it is.
  - Setup, `next-season`, `export-league` and `import-league` all keep it.
- **Changed**: a league file can say which league ID each earlier season came
  from, and how last place is decided.
- **Changed**: short recaps and previews have new labelled lines. Both open with
  a `HEADLINE:`. A recap's awards post starts with an `AWARDS` line and closes
  with a `VERDICT:`, and its bench pain award gives the points the swap would
  have gained. In a best ball week that is not final, a recap's new lines go by
  the scores so far. Full-length and iMessage prompts are the same as before,
  unless you set `LAST_PLACE`.
- **For people building on `fantasy-pressbox/core`**: new exports
  `planNextSeason`, which reads the new league and changes nothing,
  `applyNextSeason`, which returns the league file moved to it, and
  `NextSeasonError`, whose `code` says why a move is refused.
  - **League files have schema version 2**, which adds `league.seasonIds`
    (`{ "<season>": "<league ID>" }`). `parseLeagueFile` always returns version 2.
    `serializeLeagueFile` writes version 1 when `seasonIds` is empty and there is
    no `settings.lastPlace`, so 0.6.1 can open the file.
  - **`settings.lastPlace`** in a league file is `LAST_PLACE`: one of its three
    values. The key is left out when the setting is off, and `parseLeagueFile`
    drops a null. The config an edition is built from calls it `lastPlace` and
    has null when it is off: pass `settings.lastPlace ?? null`.
  - `inspectLeague` takes `seasonIds`, and its report has `seasons`: each season
    on file with its league ID.
- **For people building on `fantasy-pressbox/core`**: `replyCards` makes three new
  kinds of card. No existing kind, field or note code changed. The contract, with
  a sample of each, is `docs/plans/image-cards.md`.
  - **`recap-cover`** and **`preview-cover`** come first in `cards`. They have the
    opening's headline and every game of the week, also one the reply skipped,
    with the playoff round and byes. A recap's also has how the picks did and the
    final placings.
  - **`recap-awards`** comes last: the awards post's verdict, every award with its
    team, value and unit, and in the playoffs the next round's games.
  - **A losers-bracket game's `label` can be `last place`**, in a league that
    declared it with `LAST_PLACE`. It is null for every other losers-bracket game.
  - **Both covers end with `lastPlaceBattle`**, for a league with
    `LAST_PLACE=bottom-two-total-points`: the two teams, their totals so far, who
    is behind and by how much, and whether it is decided. It is null in every
    other league, and when the battle cannot be followed.
  - **Ignore a card kind you do not know.** Later versions can add more.
  - All three need at least one post matched to one of the week's games. Without
    one, `status` is `none`.
  - **`cardFacts` has new keys.** For a preview or recap: `roundName`,
    `lastRound`, `gameLabels`, `byes` and `lastPlaceBattle`. For a recap also:
    `notFinal`, `picks`, `placings`, `awards` and `nextRound`. `cardFacts` saved
    by an earlier version gives the cards it gave before, and none of the new ones.
  - **A reply written with an earlier version's prompt now gets `missing_label`
    notes** for the lines it never had. Its cover has a null `headline`, and its
    awards card a null `verdict`. With no `AWARDS` line there is no awards card.
  - Load prompts and code from the same version.
- **For people building on `fantasy-pressbox/core`**: new `keepSettledWeeks({
  from, into, league })` copies the finished weeks a build fetched from its store
  into the league's own. The command line already saves them; this is for a
  builder that works from a throwaway store.
  - It copies the raw bundle and snapshot of each settled week the league does
    not have, and trade values for any week it has none for. It never replaces a
    settled week or trade values already there. It returns the week numbers kept,
    by kind.
  - A league file that only gains weeks can still be opened by 0.6.1, but it
    grows: an invented 12-team, 17-week season went from about 0.3 MB to 2.6 MB.
  - Stores have two new methods, `snapshotWeeks(season)` and
    `marketWeeks(season)`, which `keepSettledWeeks` calls on `from`.
- **Changes for 0.6.1 users**
  - **0.6.1 and older cannot open a league file that names an earlier season's
    league ID or has `LAST_PLACE`.** Update every computer that opens it first.
    They can still open any other league file.
  - Two shipped prompt files changed, and no config file did: `weekly-preview.md`
    and `weekly-recap.md`. A league folder with its own copy of either keeps
    working, without the new labelled lines or anything about last place. To get
    them, copy the shipped file again and redo your edits.

## 0.6.1

- **Fixed**: a best ball week that Sleeper has not settled is "so far" in every
  edition. Its scores can still change, but the prompts also asked for results.
  - **Recaps** open with the leader, not the winner, and call picks, awards and
    your record "so far". Playoff recaps name nobody as advancing, out or
    champion until the week settles.
  - **Chop recaps** name the lowest team so far. They say a team is out only when
    its chop is recorded.
  - **Rankings**, survival rankings and final rankings say once that the week is
    not final, and do not move a team on a result that can still flip.
  - **Previews** built before last week is settled say so, and say who led, not
    who won.
  - Settled weeks and leagues that are not best ball get the same prompts as
    before.
- **Fixed**: when every counted league is best ball, the rooting report and its
  saved page end by saying rosters, not lineups, can change until kickoff.
  Nobody sets a lineup there.
- **For people building on `fantasy-pressbox/core`**: in the prompt's context,
  for an unsettled best ball week only, `leader` and `trailer` replace `winner`
  and `loser`, `highestTrailingScore` replaces `highestLosingScore`, and a
  preview can carry `previousWeekNotFinal`. No export, `cardFacts`, `replyCards`
  or rooting report field changed. Load prompts and code from the same version:
  0.6.0 refuses the new `weekly-preview.md`.
- **Changes for 0.6.0 users**: six shipped prompt files changed and no config
  file did: `chop-recap.md`, `postseason-power-rankings.md`,
  `survival-rankings.md`, `weekly-power-rankings.md`, `weekly-preview.md` and
  `weekly-recap.md`. A league folder with its own copy of one keeps working, but
  misses the fix until you copy the shipped file again and redo your edits. It
  only matters in a best ball league.

## 0.6.0

- **Best ball leagues on Sleeper are now covered.** In a best ball league nobody
  sets a lineup, and each team's highest-scoring legal lineup is counted after
  the games. It is detected from Sleeper, with nothing to set.
  - **Rooting report**: these leagues are counted, not left out. Every player on
    your roster who can fill a starting slot counts for you, and your
    opponent's count against you, each at the league's full weight. Players on
    injured reserve or a taxi squad do not count, and a league where you have
    nobody to count is left out. The report marks the league "best ball", notes
    once that a player's points count only if he makes the best lineup, and the
    page says "on your roster" and "on your opponent's roster", not that he
    starts. At equal scores, players who start in an ordinary league are listed
    first. Without a best ball league, your report is the same as before.
  - **Previews**: instead of Sleeper's placeholder lineup, they name the players
    likeliest to count, by points per game this season, leaving out anyone out
    or on bye. These are averages, not predictions, and nobody was benched. Once
    the week has begun, they list each team's best lineup so far, which can
    still change. In week 1, and for a week already over, they name no players.
    `WATCH:` on the image cards is checked against the same players. Previews
    and survival previews first save any earlier weeks missing from your league
    folder.
  - **Recaps and chop recaps**: no joke about a lineup is asked for or allowed.
    The draft, trades, pickups and how players scored are fair game, and a big
    score that did not count is luck or depth.
  - **Rankings**: they know lineups set themselves, and every ranking counts
    depth as points. Best ball does not change the strength rating.
  - **Trades and pickups**: a trade for depth is no longer called a move that
    improves nothing, because the players it brings can count in any week. Trade
    cards are unchanged.
  - **Long-range reports**: future stock, the five-year plan and bye exposure
    use each team's best lineup by points scored so far, not Sleeper's
    placeholder, and say so. With no scored week, they say the starters are not
    known. Tank watch no longer suggests that a team can lose by benching
    players.
  - **Awards and efficiency**: "manager of the week", "lineup malpractice",
    "bench pain", lineup efficiency and potential points are left out of a best
    ball week, even if your `editorial.yml` switches the awards on. Those awards
    went to whichever team sorted first. Weeks already saved are corrected as
    they are read; their files are not changed.
  - **Weeks not settled**: while a week is being played, each team's points are
    its best lineup so far, not Sleeper's placeholder total, which can be far
    too low. A recap built before Sleeper settles the week says that scores and
    lineups can still change. If a player has no position on file, his team's
    score so far is given as not known, with the reason, and a recap's image
    cards then have no top scorers.
  - **`init` and `doctor`** say when your league is best ball. `doctor` shows it
    beside the format, as in "Redraft, best ball (detected from Sleeper)", and
    `init` asks nothing new. The README has a section on what changes and what
    is not known.
- **Fixed**: a league with trades or pickups switched off on Sleeper is no longer
  told to make one.
  - No edition suggests a trade or a pickup the league does not allow. One
    already made is still reported.
  - When a week has nothing to grade, the message says that trades or pickups
    are off.
  - With pickups off, guillotine editions leave out the waiver budgets.
- **Fixed**: a Sleeper league with no playoffs is read as having none. Its
  playoffs were taken to start before week 1, so an edition built for a past
  week had no records.
  - Records count every week, no bracket is looked up, and editions are told not
    to write about seeds or a playoff race.
  - The tank watch and the rookie draft order say the league has no playoffs. A
    draft order that puts every team in one group still works. One that splits
    teams on the playoffs cannot be projected.
  - The tank watch needs a declared start week (`start_week` in
    `config/rookie-draft.yml`) in such a league.
- **Fixed**: a player can fill every slot Sleeper lets him fill. Only his main
  position was read, so a cornerback who also counts as a receiver could not
  start at WR, and a fullback could not start at RB.
  - A team with one could read as more than 100% efficient. Potential points,
    bench pain, the strength rating and a trade's projected lineups now count
    him.
  - The best possible lineup is also found when several starters have to change
    slots to fit one more in.
  - Weeks already saved as final keep their numbers.
- **For people building on `fantasy-pressbox/core`**:
  - `league.bestBall` in the `inspectLeague` report is true, false, or null when
    not known. A league file says it too. Older league files still import, and
    read as not known until a new week is saved.
  - `ROOTING_BEST_BALL_NOTE` is exported, for a page that draws its own rooting
    report.
  - The left-out code `best-ball` is gone, and `findManagerLeagues` says such a
    league can be counted. `no-players` is new, for a best ball league where you
    have nobody to count.
  - A counted best ball league has `bestBall: true`, and so does each of its
    entries in a player's `leagues`. Other leagues do not have the field.
  - No image card field is added, removed or renamed. In a best ball preview,
    `starters` holds the players listed as likely to count, or null when none
    was listed. In a recap, `topScorers` is empty when one team's score is not
    known.
  - `docs/best-ball.md` lists every change to what core returns, under "What the
    website sees".

**Changes for 0.5.0 users**

- Every shipped prompt file changed, and no config file did.
- If your league folder has its own copy of a prompt, copy the shipped file
  again and redo your edits. Until you do, that edition misses what is above
  about best ball and about trades or pickups being off. `weekly-preview.md`
  matters most in a best ball league: an old copy still asks for `starters`,
  which a best ball preview no longer has. In any other league with trades and
  pickups on, your copy works as before.
- The strength rating can move in a league with a player listed at two
  positions.
- In a league with no playoffs, a tank watch needs `start_week` in
  `config/rookie-draft.yml`.
- Saved week files are not rewritten.

## 0.5.0

- **Short editions by default**: power rankings, previews, recaps and trade
  reports are now short. Add `--length full` for the longer posts, which are
  unchanged.
  - `--length` is for that run only, and `catch-up` reads it too. An `imessage`
    edition is always full.
  - If your league folder has its own copy of an edition's prompt file, it still
    builds full, and the command says so.
  - Rankings: a `HEADLINE:` in the opening, then one short paragraph and a
    `VERDICT:` per team. There is no tiers post.
  - Previews: a short paragraph per game, a `WATCH:` line naming one starter from
    each team, and the `PREDICTION:`. `KEY QUESTION:` is gone.
  - Recaps: a `HEADLINE:`, a short paragraph and a `VERDICT:` per game. A game we
    picked wrong still says so, and the awards and our prediction record stay.
  - Trade reports: a two-team trade is three posts, not four. The deal and who
    won come first, in one post, then one post per side with its `GRADE:`. Every
    post says which trade it is about (`TRADE 1`), and the deal post lists what
    each side got.
  - The playoff, rivalry, week-already-begun and grading rules are the same in
    both lengths.
- **Leagues Sleeper runs as Chopped are covered as guillotine**, with no
  `LEAGUE_FORMAT` to set. They were read as redraft.
  - Each chop comes from Sleeper, not from the lowest score and an emptied
    roster. Ties and corrected scores are settled the way Sleeper settled them,
    and a week Sleeper has not posted yet stays open.
  - A week in `config/guillotine.yml` still wins. If Sleeper names a different
    team, a warning names both. So does a chop that was not the lowest score.
  - `LEAGUE_FORMAT` still wins too. If it says redraft or dynasty, each edition
    prints a warning that names both and is written as you set it.
  - `doctor` says when Sleeper runs the league as Chopped, and `init` offers
    guillotine as the default for one. If your `.env` already sets another
    `LEAGUE_FORMAT`, that stays the default and setup says the two differ.
  - A guillotine league your commissioner runs by hand still needs
    `LEAGUE_FORMAT=guillotine`, and works as before. So does a Chopped league
    with eliminations turned off, which `doctor` and `init` point out.
  - With no `LEAGUE_FORMAT` set, asking for a guillotine edition in a league that
    is not guillotine now reads the league before refusing. Nothing is saved.
  - Sleeper's Playoff Chopped leagues have not been checked.
- **Fixed**: a preview now carries each team's starting lineup, with injury
  tags, byes and empty slots marked. The prompt asked for the players who decide
  each game but never listed any, so the writer had to supply names itself.
  - It names players only from those lineups, which are the ones set when you
    build the preview. Build it again if lineups change before kickoff.
  - A team that has not set a lineup is named as such, and none of its players
    are mentioned.
- **Fixed**: a preview built after the week's first game no longer says that no
  game has been played. It tells readers the week has started and gives each
  team's points so far.
  - A starter with points has them on his line. One at 0 has no number, because
    the data does not say whether he has played.
  - It names no winner, and its predicted scores are final scores that count
    the points so far.
  - The command says the week has begun. For a clean preview, run it before the
    first kickoff.
- **Fixed**: the bench pain award names only a swap the league's starting slots
  allow. A one-QB league could be told a benched QB should have replaced a
  running back.
  - The award now goes to the swap that would have gained the most points, not
    to the highest-scoring bench player, and says how many (`pointsGained`).
  - An empty starting slot is called an empty slot, not "Unknown player 0".
  - Weeks already saved are corrected as they are read. Their files are not
    changed.
- **Fixed**: leagues that also play the weekly median (Sleeper's extra result
  each week against the league's median score).
  - A past week's edition counts both results, so its records match the ones
    Sleeper showed after that week.
  - Playoff previews and recaps carry seeds. They were left out because two
    results a week read as playoff games counted into the record.
  - The prompt says that a record counts two results a week. Other leagues'
    prompts are unchanged.
- **Fixed**: a team with a tie now shows it in every record. Standings, recap
  games and preview matchups printed wins and losses only, so a 5-1-1 team read
  5-1. Standings also count a tie as half a win when ordering teams, as playoff
  seeds already did.
- **Fixed**: checking or recording a reply no longer slows to a crawl on one with
  thousands of blank lines, spaces or unclosed code fences.
- **Fixed**: the rooting report prints when it was built and the reminder about
  lineups on separate lines. As one line it could pass 100 columns.
- **For people building on `fantasy-pressbox/core`**: a short reply can be
  drawn as image cards. `prepareEdition` also returns `cardFacts`, and the new
  `replyCards(reply, { task, context, cardFacts })` gives one card per team,
  game or side of a two-team trade, plus a cover for rankings and a deal card
  for trades. The words are the reply's own, never cut. Scores and records come
  from league data, and new ranks and predictions from the reply's JSON block.
  Anything missing, too long or not matched comes back as a note. The shapes
  are in `docs/plans/image-cards.md`.

**Changes for 0.4.0 users**

- Power rankings, previews, recaps and trade reports are shorter unless you add
  `--length full`.
- All four of their shipped prompt files changed (`trade-report.md`,
  `weekly-power-rankings.md`, `weekly-preview.md` and `weekly-recap.md`).
- If your league folder has its own copy of one, that edition keeps building
  full and does not get the new text. Copy the shipped file again and redo your
  edits. `weekly-preview.md` matters most: an old copy still asks for player
  names "from the rosters", which the preview does not have.
- A league Sleeper runs as Chopped, with no `LEAGUE_FORMAT` set, now gets the
  survival editions, and `preview`, `recap`, `rankings` and `preseason-rankings`
  are refused. To keep the old editions, set `LEAGUE_FORMAT=redraft`.
- The only shipped config file that changed is `config/guillotine.yml`, and only
  its comments. A copy already in your league folder works the same.
- Saved data is read as it is. Weeks of a Chopped league saved as redraft are
  read as guillotine weeks from their raw data, and the files are not changed.

## 0.4.0

- **The rooting report** (Sleeper): `fantasy-pressbox rooting --username
  <name>` says which players to root for, root against or feel neutral about
  this week, across all your Sleeper leagues. It needs no league folder, no
  AI and no prompt.
  - Put your leagues in order of importance, or give your own weights with
    `--leagues <id>:<weight>`. A player gains a league's weight where you
    start them and loses it where your opponent does.
  - Leagues get letters. Players who sit on both sides come first, and the
    rest are grouped Most, Some and A little.
  - `--html` saves the report as a web page (`rooting-week-<n>.html`, or
    `--out`) that opens offline and prints. It shows your username, league
    names and team names.
  - Leagues that cannot be counted (best ball, guillotine, byes, not drafted
    yet, or a league ID from last season) are listed with the reason.
  - Only the user ID and display name are read from a Sleeper account.
- **Fixed**: Ctrl-C or Ctrl-D at a `catch-up` question stops the command
  instead of asking again forever.
- **For people building on `fantasy-pressbox/core`**: it now exports
  `findManagerLeagues`, `leagueTeams`, `weightsFromOrder`,
  `loadRootingReport`, `buildRootingReport`, `rootingView`,
  `renderRootingHtml` and `rootingBuiltAtText`. Their errors carry a `code`
  (`unknown-username`, `unknown-league`, `rate-limited`, `unreachable`), or
  an HTTP `status`, so a caller can tell failures apart.

**Changes for 0.3.1 users**

- Nothing to change. No shipped prompt or config file changed, and saved data
  is read as it is.

## 0.3.1

- **Playoff recaps** (Sleeper): in a playoff week the recap reads the
  league's winners bracket.
  - Each result says who advances and whom they meet, and who is out of the
    championship race and where they play next.
  - Each team on a bye gets a line naming its next opponent.
  - The next round's games are named as the winner or loser of match N until
    Sleeper fills them in.
  - In the final round the recap names the champion and every place.
  - A game is decided by Sleeper's own result, else by the scores, but only
    once Sleeper reports the week as scored. A recap run before then says the
    result is not known yet.
  - Losers-bracket games stay scores only.
  - The preview now marks a team whose next game Sleeper has not filled in as
    undecided, not eliminated.
- **`catch-up` builds missed editions**: after saving missing weeks, it lists
  the completed weeks with no ranking, preview or recap and builds the ones
  you choose, oldest first. In a terminal it asks, with rankings selected by
  default; `--editions` and `--weeks` answer without asking. Rankings chain:
  without `--generate` only the oldest is built, and with `--generate` each
  is written, recorded and followed by the next.
  - Each past week's edition is built as of that week: its records, rosters,
    starters and team names then. It uses no later injuries, market values,
    pick trades or results, a preview is as of before its games, and the
    model is told not to foreshadow.
  - Each edition carries a label line to post above it ("Week 9 power
    rankings (catch-up edition)"), which `--generate` adds.
  - A backfilled ranking sets the next week's arrows but is never quoted as
    published, unless its week's preview was recorded too.
  - A weekly edition that finds missed rankings names `catch-up` and, in a
    terminal, offers to run it.
  - `record` decides from the edition's saved prompt whether a reply was
    written after the fact, so a late paste of a current week's reply is not
    marked backfilled.
  - `--week` builds for a past week now use that week's facts too.

**Changes for 0.3.0 users**

- If your league folder overrides `system.md`, `weekly-recap.md` or
  `weekly-preview.md`, compare it with the shipped one. An overridden recap
  prompt gets no playoff section. An overridden `system.md` gives past-week
  editions no instructions against hindsight unless you copy in the "Written
  after the fact" section with its `<!-- if: writtenAfterTheFact -->` and
  `<!-- end if -->` markers.
- Data saved by 0.3.0 is read as it is; nothing needs migrating.

## 0.3.0

- **Playoff previews** (Sleeper): in a playoff week the preview reads the
  league's winners and losers brackets. Winners-bracket games come first, as
  elimination games with each team's seed and whom the winner and loser play
  next. Each team on a bye gets a line naming the game its opponent comes
  from. Losers-bracket games get a section of their own and are never called
  playoff games. Sleeper doesn't document whether a team moves on in the
  losers bracket by winning or by losing, so the preview never says what
  those games decide. Every game in both brackets still gets a pick, and the
  recap grades them as usual. Leagues whose playoff rounds last more than one
  week, and ESPN leagues, get no bracket.
- **Trade report grades more than the market**: for each player moved, it
  now shows games played, games started and missed weeks over two seasons,
  plus snap share (Sleeper). It also shows each player's projected role for
  the rest of the season (Sleeper). Starts made only because the player above
  him on the depth chart was out are flagged as fill-ins. Each side also gets:
  - its change in projected starting lineup;
  - in dynasty, each player's stage on his position's age curve;
  - where a rookie draft rule is declared, the side's next 1st-round pick,
    its projected slot, and a possible-tank flag with the evidence;
  - its best single asset received and given up, beside the totals.

  The prompt treats FantasyCalc's value as one input to the grade, not the
  grade. Starters are ranked on points per game played blended with this
  week's projection, tuned by `trade.per_game_weight`,
  `trade.projection_weight` and `trade.projection_split_share` in
  `config/rankings.yml`.
- **`catch-up`**: a new command that saves every completed week not yet on
  disk, oldest first, for a league that starts coverage mid-season or skipped
  a week. `--through N` stops at week N. Every edition about a finished week
  now fills earlier gaps the same way before it builds.
- **Rankings across a skipped week**: when the last recorded ranking is more
  than a week old, the CLI names the weeks with no ranking. The prompt names
  the edition the arrows measure from and scales the normal movement by the
  weeks spanned. `doctor` lists the weeks missing a ranking.
- **Mid-season debuts**: a first ranking after week 1 says it is the first
  edition, N weeks into the season, with no arrows. A strength rating built
  from fewer weeks than usual says how many it used.
- **The league's age**: every edition knows which season of the league this
  is, from Sleeper's chain of earlier seasons. `LEAGUE_FIRST_SEASON` in `.env`
  overrides it for a league that was recreated rather than renewed, and
  `init` offers it. The model calls a season the league's first only when it
  is.
- **Coverage labels**: a rivalry's head-to-head record and the strength
  rating's window name any weeks inside their range that were never saved.
- **Recording replies**: `record` now accepts a JSON block fenced with bare
  backticks and no `json` tag. It also accepts Windows line endings, and a
  block with a trailing `%%%` line after it. A block that is there but cannot
  be parsed now says so, instead of reporting it missing.

**Changes for 0.2.0 users**

- In the preview's context, `unpairedTeams` lists team names instead of roster
  ids. In a playoff week each is marked `bye` or `out`.
- If your league folder overrides a prompt file, compare it with the shipped
  one. An overridden `weekly-preview.md` gets no playoff section. An
  overridden `trade-report.md` doesn't weigh the new trade facts. An
  overridden ranking prompt doesn't handle skipped weeks, debuts or the
  league's age.
- `init` asks one more question: the league's first season. Leave it blank to
  use what Sleeper reports.
- New caches under `data/`: `league-history/`, `player-stats/` and
  `player-projections/`. All are safe to delete, and are fetched again when
  needed.
- Data saved by 0.2.0 is read as it is; nothing needs migrating.

## 0.2.0

- **ESPN football leagues (experimental)**: set `LEAGUE_PROVIDER=espn` and
  `ESPN_LEAGUE_ID`, and `init` sets the league up. By default you save the
  league's pages from ESPN in your own browser and `import-espn` reads them,
  so nothing is requested from ESPN for you. `ESPN_ROUTE=fetch` is opt-in
  automated access, with `ESPN_S2` and `ESPN_SWID` for a private league. ESPN
  leagues get the preview, recap, weekly, preseason and postseason rankings,
  the trade report, `record`, `grade` and `check`. Tank watch, future stock,
  the five-year plan, guillotine and matchup periods longer than one week are
  refused, saying why. ESPN's API is unofficial, and this support is built
  from public descriptions of it and has not yet been checked against a live
  league. `doctor` explains an ESPN league's route, masked cookies and errors.
- **Ranking presets**: one line in your league's `config/rankings.yml`,
  `preset: win-now`, `balanced` or `rebuild`, changes what the rankings
  reward. Dynasty has all three, redraft has `balanced` and `win-now`, and
  guillotine `balanced` only. Leaving it out is `balanced`, which is the
  0.1.0 weights exactly. `doctor` names the preset in use.
- **Team strength rating**: a 0-100 number the code works out for every team
  from the league's own data: best possible lineup, bench depth, market
  value and, in dynasty, age and future picks. The weekly, preseason and
  postseason rankings, the future stock and the five-year plan cite it as
  evidence. Anything the league cannot supply is left out and named, never
  counted as zero.
- **Rivalries**: declare rival pairs in `config/rivalries.yml`, with an
  optional name and one line of backstory. The preview and the recap write a
  rivals' matchup one step hotter than `roast_intensity` and quote the pair's
  head-to-head record from the weeks you saved; the trade report marks a
  trade between rivals. `doctor` checks every rivalry still finds its teams.
  The package ships none.
- **Five-year plan**: `five-year-plan --team <name or roster id>` writes an
  outlook for one dynasty team: its contention window, who to sell before
  the age cliff, and which picks to spend or keep. Each point is tied to a
  fact, with no projected points, records or titles. The age curves it uses
  are in `config/rankings.yml`, where you can change them.
- **League files**: `export-league` saves a league's history and settings as
  one JSON file, and `import-league` turns one back into a league folder.
  API keys and ESPN cookies are never written into it, and a file over 20 MB
  is refused.
- **Rank emoji**: one setting with three modes, `default`, `custom` (your own
  `ranking_emoji` table) or `none`, shown by `doctor`. `--emoji none` (or
  `default`) changes it for a single run without touching your settings.
- **Copying replies**: `record` and `check` warn when a reply has lost its
  blank lines, which usually means it was highlighted and copied rather than
  taken with the chat's copy button. `record` also keeps the whole reply
  under `data/editions/`.
- **FantasyCalc credit**: a post that quotes a trade value now ends with
  `Values: FantasyCalc (fantasycalc.com)`, as FantasyCalc's terms ask, and the
  line counts toward the post limit. `check` reports a post that quotes a
  value without it.
- **For developers**: `fantasy-pressbox/core` is a browser-safe entry (no
  `node:` imports, no AI call) for league files, settings, edition
  preparation, prompt building and reply checks.

**Changes for 0.1.0 users**

- `LEAGUE_SEASON` and `POST_MAX_LENGTH` replace `SLEEPER_SEASON` and
  `SLEEPER_POST_MAX_LENGTH` in `.env`. The old names still work.
- A misspelt `LEAGUE_PROVIDER` is refused, and so is a `.env` with both a
  Sleeper and an ESPN league ID but no `LEAGUE_PROVIDER`.
- A custom `ranking_emoji` entry that is not exactly one emoji is refused,
  naming the rank. `include_emoji: false` (or `INCLUDE_EMOJI=false`) now
  tells the writer plainly to print no rank emoji anywhere.
- `preview` refuses a week with no matchups instead of writing a prompt.
- Config and league files are read with size and nesting limits, and a key
  named `__proto__`, `constructor` or `prototype` is refused, naming the file.
- If your league folder overrides a prompt file, compare it with the shipped
  one. The rank emoji now arrive as `editorial.rankEmoji` (they were
  `editorial.rankingEmoji` and `includeEmoji`), and an overridden prompt
  gets none of the new instructions for presets, the strength rating or
  rivalries.
- `package.json` now has an `exports` field: only `fantasy-pressbox/core` can
  be imported, and importing `fantasy-pressbox/src/...` fails with
  `ERR_PACKAGE_PATH_NOT_EXPORTED`. The `fantasy-pressbox` command is
  unaffected.
- `DEBUG=true` in `.env` never printed error details; put it in front of the
  command instead (`DEBUG=true fantasy-pressbox recap`).
- Data saved by 0.1.0 is read as it is; nothing needs migrating.

## 0.1.0

The first public release.

- **Editions**: preseason and weekly power rankings, weekly matchup previews,
  weekly recaps with awards, and a trade report grading each completed trade
  against the trade market's values.
- **League formats**: dynasty and redraft, detected from Sleeper, and
  guillotine, declared in `.env` because Sleeper's data cannot show it.
  Guillotine leagues get their own survival preview, chop recap and survival
  rankings in place of the head-to-head editions, which refuse to run there.
- **Dynasty extras**: tank watch (the race for next season's top rookie picks
  and who owns them) and future stock (every team ranked on the next three
  seasons), both built on a declared rookie-draft order rule and an optional
  prospect board.
- **League folders**: `fantasy-pressbox init` sets up a folder per league
  holding its `.env`, config, data and output, anywhere on disk. A folder can
  override the house style, ranking weights and individual prompts without
  copying the package. `migrate` moves an existing league into a new folder.
- **Two ways to write**: by default each command writes a prompt file to paste
  into a chat and `record` files the answer; with an Anthropic or OpenAI API
  key, `--generate` writes the finished posts directly.
- **Receipts**: predictions and rankings are recorded so later editions can
  show movement and `grade` can report how last week's calls did. A week's
  snapshot is never rewritten once Sleeper has scored it.
- **Checks**: `doctor` reports the settings, league format and connection in
  use; `check` holds a file of posts to Sleeper's length limit.
- Requires Node.js 22 or newer. No other dependencies.
