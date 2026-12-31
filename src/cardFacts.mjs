/**
 * The facts an image card needs that the prompt context does not carry
 * (docs/plans/image-cards.md): roster ids, points per game, ranks, structured
 * players, and picks matched across renames.
 *
 * prepareEdition returns this beside `context`. It never enters the prompt. It
 * is plain JSON, so it can be saved until the reply is pasted and read back.
 *
 * Anything not known is null: never guessed, and never 0. Pure: reads nothing,
 * fetches nothing, and imports nothing from `node:`.
 */
import { formatRecord } from './analysis/standings.mjs';
import { hasEliminations, hasFutureDraftCapital, hasMatchups } from './format.mjs';
import { pairOnKey } from './league/pairing.mjs';
import { NAME_UNAVAILABLE, emptySlotPlayer, unknownPlayer } from './league/players.mjs';
import { providerOf } from './providers.mjs';
import { awardsView, placeLabel } from './promptContext.mjs';
import { rankingGap } from './rankingGap.mjs';
import { startingLineupPoints } from './tradeDraftPosition.mjs';

/** The editions that have cards. Every other edition's `cardFacts` is null. */
export const CARD_TASKS = Object.freeze(['rankings', 'preview', 'recap', 'trade-report']);

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const round2 = (value) => Number(value.toFixed(2));

/** What every stand-in name for a player not on file starts with. */
const UNKNOWN_PLAYER_PREFIX = unknownPlayer('').name;

/** A player's name, or null for the words printed when there is none on file. */
const knownName = (name) =>
  !name || name === NAME_UNAVAILABLE || name.startsWith(UNKNOWN_PLAYER_PREFIX) ? null : name;

const isEmptySlot = (starter) => starter.name === emptySlotPlayer().name;

/**
 * A preview and a recap also carry what their cover and the recap's awards card
 * need (coverFacts, recapFacts). Those keys are always there, null or empty
 * when there is nothing to say, so `'roundName' in cardFacts` tells these facts
 * from ones saved before 0.7.0, which cannot say what is unknown.
 *
 * @param task                the edition; null is returned for one not in CARD_TASKS
 * @param teams               the teams the context shows: for a past week, as of that week
 * @param previousRankings    the ranking the edition measures from
 *                            (presentPreviousRankings, withQuotability), or null
 * @param upcomingAnalysis    a preview's week; `priorWeekAnalysis` is the one before
 * @param weekUnderway        not null when a preview's week has begun
 * @param likelyLineups       a best ball preview's likelyToCount result, or null
 * @param weekAnalysis        a recap's week
 * @param played              whether the edition's week has scores
 * @param bracket             previewBracket's or recapBracket's result, or null
 * @param lastPlaceBattle     the battle for last place the prompt reports
 *                            (src/analysis/lastPlaceBattle.mjs), `{ unavailable }`, or null
 * @param rivalries           resolved rivalries, `{ rosterIds, name }`
 * @param gradedPredictions   gradePredictions' result for a recap, or null
 * @param rosterIdOf          `(name) => rosterId | null`, for a pick recorded without roster ids
 * @param enrichedTransactions  a trade report's transactions
 * @param savedWeek           the edition's week as WeekData, or null
 * @param earlierWeeks        the settled weeks before it, `[{ week, rosters }]` (WeekData rosters)
 * @param asOf                readLeagueAsOf's result for a past week, or null
 */
export function buildCardFacts({
  task,
  config = {},
  league,
  teams,
  players = {},
  week,
  previousRankings = null,
  upcomingAnalysis = null,
  priorWeekAnalysis = null,
  weekUnderway = null,
  likelyLineups = null,
  weekAnalysis = null,
  played = true,
  bracket = null,
  lastPlaceBattle = null,
  rivalries = [],
  gradedPredictions = null,
  rosterIdOf = () => null,
  enrichedTransactions = null,
  savedWeek = null,
  earlierWeeks = [],
  asOf = null,
}) {
  if (!CARD_TASKS.includes(task)) return null;
  const headToHead = hasMatchups(league.format);
  const byRosterId = new Map(teams.map((team) => [team.rosterId, team]));
  const shared = {
    league,
    week,
    teams,
    players,
    byRosterId,
    recordOf: (rosterId) => (headToHead ? formatRecord(byRosterId.get(rosterId)?.record) : null),
    reported: savedWeek ? scoredWeek(savedWeek).scores : new Map(),
    history: new Map(earlierWeeks.map((entry) => [entry.week, scoredWeek(entry)])),
    asOf,
    bracket,
    lastPlaceBattle,
    rivalries,
  };

  return {
    task,
    leagueName: config.leagueDisplayName || league.name || null,
    week,
    teams: teams.map(({ rosterId, name }) => ({ rosterId, team: name, record: shared.recordOf(rosterId) })),
    ...rankingFacts(previousRankings, week),
    ...(task === 'preview'
      ? previewFacts({ ...shared, upcomingAnalysis, priorWeekAnalysis, weekUnderway, likelyLineups })
      : {}),
    ...(task === 'recap' ? recapFacts({ ...shared, config, weekAnalysis, played, gradedPredictions, rosterIdOf }) : {}),
    ...(task === 'trade-report' ? { trades: tradeFacts({ ...shared, enrichedTransactions }) } : {}),
  };
}

/**
 * The last published ranking, and what this edition's arrows measure from.
 *
 * They are the same ranking, kept apart because one written after the fact
 * sets the arrows but may not be quoted: its `lastRanking` ranks are null and
 * its `movementBasis` ranks are not. Both are null for a first edition. `week`
 * is null for the preseason ranking, which `label` names.
 */
function rankingFacts(previous, week) {
  if (!previous) return { lastRanking: null, movementBasis: null };
  const entries = previous.rankings ?? [];
  const source = { week: previous.week ?? null, label: previous.label ?? null };
  const quotable = !previous.notQuotable;
  return {
    lastRanking: {
      ...source,
      quotable,
      order: entries.map((entry) => ({
        rosterId: entry.rosterId ?? null,
        team: entry.team,
        rank: quotable ? (entry.rank ?? null) : null,
      })),
    },
    movementBasis: {
      ...source,
      weeksSpanned: rankingGap(previous, week)?.weeksSpanned ?? null,
      ranks: entries.map((entry) => ({ rosterId: entry.rosterId ?? null, rank: entry.rank ?? null })),
    },
  };
}

/* ------------------------------------------------------------ weeks scored */

/** One saved week: whether it was played, each roster's score (null when none was reported), and who had an opponent. */
function scoredWeek({ rosters }) {
  const scores = new Map(rosters.map(({ rosterId, points }) => [rosterId, isNumber(points) ? points : null]));
  const paired = new Set(pairOnKey(rosters).games.flatMap((game) => game.sides.map((side) => side.rosterId)));
  return { played: [...scores.values()].some((points) => points > 0), scores, paired };
}

const resultsIn = (record) => (record ? record.wins + record.losses + record.ties : null);

/** How many results one regular-season week adds to a record. */
const resultsPerWeek = (league) => (league.medianGame ? 2 : 1);

/** The last regular-season week, or null where the league does not say. */
const lastRegularWeek = (league) => (Number.isInteger(league.playoffWeekStart) ? league.playoffWeekStart - 1 : null);

/**
 * A team's points per regular-season week before `week`, or null.
 *
 * Divides by weeks scored, never by wins plus losses: a league that plays the
 * median gets two results a week. The season total is used only when the
 * record holds exactly the results those weeks give, so the total and the
 * count are of the same weeks. Otherwise (a week with no opponent, a game
 * already added) it is worked out from the saved weeks, and only when every
 * one of them is on file.
 */
function pointsPerGame({ league, week, team, history }) {
  const through = Math.min(week - 1, ...[league.lastScoredWeek, lastRegularWeek(league)].filter(Number.isInteger));
  if (!team || through < 1) return null;
  if (resultsIn(team.record) === through * resultsPerWeek(league) && isNumber(team.seasonPointsFor)) {
    return round2(team.seasonPointsFor / through);
  }
  let total = 0;
  let weeks = 0;
  for (let earlier = 1; earlier <= through; earlier += 1) {
    const entry = history.get(earlier);
    if (!entry) return null;
    if (!entry.played) continue;
    const points = entry.scores.get(team.rosterId) ?? null;
    if (points === null) return null;
    total += points;
    weeks += 1;
  }
  return weeks ? round2(total / weeks) : null;
}

/**
 * Whether a team's record already counts its result in `week`: true, false, or
 * null when it cannot be told.
 *
 * A playoff game is not in a regular-season record. A past week's record was
 * counted from saved weeks, so what it left out is known. The current week's is
 * the provider's own, so its results are checked against the ones the team had
 * before this game.
 */
function recordIncludesGame({ league, week, teams, team, history, asOf }) {
  const results = resultsIn(team?.record);
  if (results === null) return null;
  const perWeek = resultsPerWeek(league);
  const last = lastRegularWeek(league);
  if (last !== null && week > last) return asOf || results <= last * perWeek ? false : null;
  if (asOf) return !asOf.missingWeeks.includes(week);

  const before = resultsBefore({ league, week, teams, team, history });
  if (before === null) return null;
  if (results === before + perWeek) return true;
  return results === before ? false : null;
}

/** How many results a team had before `week`, or null when the saved weeks cannot say. */
function resultsBefore({ league, week, teams, team, history }) {
  let before = 0;
  for (let earlier = 1; earlier < week; earlier += 1) {
    const entry = history.get(earlier);
    // Without every week on file, only an even league is known to give every team a game a week.
    if (!entry) return teams.length % 2 === 0 ? (week - 1) * resultsPerWeek(league) : null;
    if (entry.played) before += (entry.paired.has(team.rosterId) ? 1 : 0) + (league.medianGame ? 1 : 0);
  }
  return before;
}

/* ------------------------------------------------------- previews and recaps */

/** The bracket game a matchup is, or null: outside the playoffs, or when the bracket is not known. */
function bracketGame(bracket, matchupId) {
  if (!bracket || bracket.unavailable || matchupId === null || matchupId === undefined) return null;
  return bracket.games.find((game) => game.matchupId === matchupId) ?? null;
}

/** What a bracket game decides, in the bracket's words; null when that is not known. */
const stakesLabel = (game) => game.stakes?.label ?? null;

/** A bracket slot's team; every field is null for one not decided yet. */
const seededTeam = (slot, byRosterId) => ({
  rosterId: slot?.rosterId ?? null,
  team: byRosterId.get(slot?.rosterId)?.name ?? null,
  seed: slot?.seed ?? null,
});

/**
 * What the bracket says about the week, for a cover. `lastRound` is null
 * whenever `roundName` is: outside the playoffs, and when the bracket could not
 * be read. `gameLabels` is what each winners-bracket game decides, by matchup
 * id. A losers-bracket game has one only when it is the last-place game of a
 * league that declared its losers bracket decides that.
 */
function coverFacts(bracket, byRosterId) {
  if (!bracket || bracket.unavailable) return { roundName: null, lastRound: null, gameLabels: [], byes: [] };
  return {
    roundName: bracket.roundName,
    lastRound: bracket.round === bracket.roundsTotal,
    gameLabels: bracket.games
      .filter((game) => game.matchupId !== null && stakesLabel(game) !== null)
      .map((game) => ({ matchupId: game.matchupId, label: stakesLabel(game) })),
    byes: bracket.byes.map((bye) => ({ ...seededTeam(bye, byRosterId), bracket: bye.bracket })),
  };
}

/**
 * The total-points battle for last place, for a cover: the prompt's own totals,
 * by roster id. Null when there is none, or it cannot be followed. `notFinal`
 * is a recap's; unless it is false, nobody has finished last.
 */
function battleFacts(battle, { notFinal = null } = {}) {
  if (!battle || battle.unavailable) return null;
  const { fromWeek, toWeek, throughWeek, decided, behindRosterId, margin, teams } = battle;
  return {
    fromWeek,
    toWeek,
    throughWeek,
    decided: decided && notFinal === false,
    behindRosterId,
    margin,
    teams: teams.map(({ rosterId, name, seed, points }) => ({ rosterId, team: name, seed, points })),
  };
}

/** The name of the declared rivalry between two teams; null when there is none, or it has no name. */
function rivalryName(rivalries, sides) {
  const ids = sides.map((side) => side.rosterId);
  return rivalries.find((rivalry) => rivalry.rosterIds.every((rosterId) => ids.includes(rosterId)))?.name ?? null;
}

/** Teams with no opponent this week: a playoff bye, a season already over, or an odd team count. */
const withoutGame = (analysis, byRosterId) =>
  (analysis?.unpairedRosterIds ?? []).map((rosterId) => ({ rosterId, team: byRosterId.get(rosterId)?.name ?? null }));

function previewFacts({
  league,
  week,
  byRosterId,
  recordOf,
  reported,
  history,
  asOf,
  bracket,
  lastPlaceBattle,
  rivalries,
  upcomingAnalysis,
  priorWeekAnalysis,
  weekUnderway,
  likelyLineups,
}) {
  // The players the prompt may name. Nobody starts anyone in a best ball
  // league, so there they are the ones it lists as likely to count.
  const listed = (side) => (league.bestBall ? { starters: likelyLineups?.lineups.get(side.rosterId) } : side);
  const underway = !asOf && weekUnderway !== null;
  const priorSides = priorWeekAnalysis?.teamWeeks ?? [];
  const priorPlayed = priorSides.some((side) => side.points > 0);
  // The analysis reads a score the provider did not report as 0; the saved week still says null.
  const lastWeekOf = (rosterId) => {
    const side = priorPlayed ? priorSides.find((entry) => entry.rosterId === rosterId) : null;
    return !side || history.get(week - 1)?.scores.get(rosterId) === null ? null : side.points;
  };
  return {
    underway,
    games: (upcomingAnalysis?.games ?? []).map((game) => {
      const inBracket = bracketGame(bracket, game.matchupId);
      return {
        matchupId: game.matchupId ?? null,
        bracket: inBracket?.bracket ?? null,
        rivalry: rivalryName(rivalries, game.teams),
        teams: game.teams.map((side) => ({
          rosterId: side.rosterId,
          team: side.team,
          record: recordOf(side.rosterId),
          seed: inBracket?.teams.find((entry) => entry?.rosterId === side.rosterId)?.seed ?? null,
          pointsPerGame: pointsPerGame({ league, week, team: byRosterId.get(side.rosterId), history }),
          lastWeek: lastWeekOf(side.rosterId),
          pointsSoFar: underway && reported.get(side.rosterId) !== null ? side.points : null,
          starters: starterFacts(listed(side)),
        })),
      };
    }),
    withoutGame: withoutGame(upcomingAnalysis, byRosterId),
    ...coverFacts(bracket, byRosterId),
    lastPlaceBattle: battleFacts(lastPlaceBattle),
  };
}

/** The players listed for a side in slot order, empty slots left out; null when there are none. */
function starterFacts(side) {
  const set = (side.starters ?? []).filter((starter) => !isEmptySlot(starter));
  if (!set.length) return null;
  return set.map(({ slot, name, position, nflTeam }) => ({
    slot,
    name: knownName(name),
    position: position ?? null,
    nflTeam: nflTeam ?? null,
  }));
}

function recapFacts({
  config,
  league,
  week,
  teams,
  byRosterId,
  recordOf,
  reported,
  history,
  asOf,
  bracket,
  lastPlaceBattle,
  rivalries,
  weekAnalysis,
  played,
  gradedPredictions,
  rosterIdOf,
}) {
  const pickFor = pickFinder(gradedPredictions, rosterIdOf);
  // A week with no scores yet has no result: not a 0-0 tie. Nor has a game
  // with a score the provider did not report, which the analysis reads as 0.
  const scoreOf = (side) => (!played || reported.get(side.rosterId) === null ? null : side.points);
  const games = (weekAnalysis?.games ?? []).map((game) => {
    const [a, b] = game.teams;
    const scored = scoreOf(a) !== null && scoreOf(b) !== null;
    const tie = scored ? a.points === b.points : null;
    const winnerRosterId = !scored || tie ? null : a.points > b.points ? a.rosterId : b.rosterId;
    return {
      matchupId: game.matchupId ?? null,
      bracket: bracketGame(bracket, game.matchupId)?.bracket ?? null,
      rivalry: rivalryName(rivalries, game.teams),
      tie,
      winnerRosterId,
      margin: scored ? game.margin : null,
      teams: game.teams.map((side) => ({
        rosterId: side.rosterId,
        team: side.team,
        record: recordOf(side.rosterId),
        score: scoreOf(side),
        recordIncludesGame:
          played && recordIncludesGame({ league, week, teams, team: byRosterId.get(side.rosterId), history, asOf }),
      })),
      // With one side's lineup not known (best ball), the other's top scorer is not the game's.
      topScorers: played && game.teams.every((side) => side.points !== null) ? topScorers(game) : [],
      pick: pickFor(game.teams, winnerRosterId),
    };
  });
  const notFinal = isNotFinal({ league, week, weekAnalysis });
  // Each award compares every team, so one score nobody reported could turn any of them.
  const everyScoreKnown = (weekAnalysis?.teamWeeks ?? []).every((side) => scoreOf(side) !== null);
  return {
    games,
    withoutGame: withoutGame(weekAnalysis, byRosterId),
    ...coverFacts(bracket, byRosterId),
    notFinal,
    picks: pickCounts(games),
    placings: placingFacts({ bracket, notFinal, byRosterId }),
    awards: everyScoreKnown ? awardFacts({ config, league, weekAnalysis, notFinal, byRosterId }) : [],
    nextRound: nextRoundFacts({ bracket, notFinal, week, byRosterId }),
    lastPlaceBattle: battleFacts(lastPlaceBattle, { notFinal }),
  };
}

/**
 * Whether the provider has yet to score the week, in any league; null when it
 * does not say. A best ball week the analysis calls unsettled is not final even
 * then, as before a season's first week is scored: its prompt says "so far".
 */
function isNotFinal({ league, week, weekAnalysis }) {
  if (weekAnalysis?.notFinal === true) return true;
  return Number.isInteger(league.lastScoredWeek) ? league.lastScoredWeek < week : null;
}

/** How our recorded picks did, over the games that have one; null when none has. */
function pickCounts(games) {
  const calls = games.filter((game) => game.pick).map((game) => game.pick.correct);
  if (!calls.length) return null;
  const count = (value) => calls.filter((correct) => correct === value).length;
  return { right: count(true), wrong: count(false), ungraded: count(null) };
}

/** The places the bracket decided, in its last round once the week is final; else none. */
function placingFacts({ bracket, notFinal, byRosterId }) {
  if (!bracket || bracket.unavailable || !bracket.last || notFinal !== false) return [];
  return bracket.placings.map(({ place, rosterId }) => ({
    place,
    label: placeLabel(place),
    rosterId,
    team: byRosterId.get(rosterId)?.name ?? null,
  }));
}

/**
 * The next round's games, or null: outside the playoffs, in the last round,
 * with no bracket to read, and until the week is final, since nobody has
 * advanced. A losers-bracket game is listed only once both its teams are in
 * the bracket. A round is one week: a bracket with longer ones is unavailable.
 */
function nextRoundFacts({ bracket, notFinal, week, byRosterId }) {
  if (!bracket || bracket.unavailable || !bracket.next || notFinal !== false) return null;
  return {
    week: week + 1,
    roundName: bracket.next.roundName,
    games: bracket.next.games
      .filter((game) => game.bracket === 'winners' || game.teams.every((slot) => Number.isInteger(slot?.rosterId)))
      .map((game) => ({
        bracket: game.bracket,
        label: stakesLabel(game),
        teams: game.teams.map((slot) => seededTeam(slot, byRosterId)),
      })),
  };
}

/**
 * Every award in the order a card lists them: its key in the week's award
 * facts, its switch in editorial.awards, its unit, and which of the fact's
 * numbers is its value.
 */
const AWARDS = [
  { key: 'teamOfTheWeek', setting: 'team_of_week', unit: 'points', value: 'points' },
  { key: 'managerOfTheWeek', setting: 'manager_of_week', unit: 'efficiency', value: 'lineupEfficiency' },
  { key: 'playerOfTheWeek', setting: 'player_of_week', unit: 'points', value: 'points' },
  { key: 'biggestBlowout', setting: 'biggest_blowout', unit: 'margin', value: 'margin' },
  { key: 'closestGame', setting: 'closest_game', unit: 'margin', value: 'margin' },
  { key: 'highestLosingScore', setting: 'highest_losing_score', unit: 'points', value: 'points' },
  { key: 'lowestScore', setting: 'lowest_score', unit: 'points', value: 'points' },
  { key: 'lineupMalpractice', setting: 'lineup_malpractice', unit: 'efficiency', value: 'lineupEfficiency' },
  { key: 'benchPain', setting: 'bench_pain', unit: 'points', value: 'pointsGained' },
];

/**
 * The awards that are switched on and that the week supports. Each team is
 * named from its roster id, so two that share a name keep their own; one whose
 * id cannot be told keeps the name the week was saved with.
 */
function awardFacts({ config, league, weekAnalysis, notFinal, byRosterId }) {
  const switches = awardsView(config.editorial?.awards ?? {}, {
    headToHead: hasMatchups(league.format),
    bestBall: league.bestBall === true,
  });
  const nameOf = (rosterId, saved) => byRosterId.get(rosterId)?.name ?? saved ?? null;
  const given = AWARDS.filter(({ key, setting }) => switches[setting] === true && weekAnalysis?.awards?.[key]);
  return given.map(({ key, unit, value }) => {
    const fact = weekAnalysis.awards[key];
    const [rosterId = null, otherRosterId = null] = [weekAnalysis.awardRosterIds?.[key]].flat();
    const ofGame = unit === 'margin';
    return {
      // Nobody has lost yet in a week that is not final.
      key: key === 'highestLosingScore' && notFinal ? 'highestTrailingScore' : key,
      rosterId,
      team: nameOf(rosterId, ofGame ? fact.winner : fact.team),
      otherRosterId,
      otherTeam: ofGame ? nameOf(otherRosterId, fact.loser) : null,
      // Only a player's award has a name in its fact.
      player: knownName(fact.name),
      position: fact.position ?? null,
      value: fact[value] ?? null,
      unit,
    };
  });
}

/** Every starter in the game level on the most points. One whose points are not known is not one. */
function topScorers(game) {
  const starters = game.teams.flatMap((side) =>
    (side.starters ?? [])
      .filter((starter) => !isEmptySlot(starter) && isNumber(starter.points))
      .map((starter) => ({
        rosterId: side.rosterId,
        player: knownName(starter.name),
        position: starter.position ?? null,
        points: starter.points,
      })),
  );
  const most = Math.max(...starters.map((starter) => starter.points));
  return starters.filter((starter) => starter.points === most);
}

/**
 * Finds our recorded pick for a game, by roster id, so a rename since does not
 * lose it. `correct` is null when the game has no winner: a tie was not called
 * right or wrong.
 */
function pickFinder(graded, rosterIdOf) {
  const picks = (graded?.results ?? []).map((prediction) => ({
    rosterIds: [
      prediction.roster_a ?? rosterIdOf(prediction.team_a),
      prediction.roster_b ?? rosterIdOf(prediction.team_b),
    ],
    called: prediction.predicted_winner_roster ?? rosterIdOf(prediction.predicted_winner),
  }));
  return (sides, winnerRosterId) => {
    const pick = picks.find(({ rosterIds }) => sides.every((side) => rosterIds.includes(side.rosterId)));
    const winner = sides.find((side) => side.rosterId === pick?.called);
    if (!winner) return null;
    return {
      winnerRosterId: winner.rosterId,
      winner: winner.team,
      correct: winnerRosterId === null ? null : winner.rosterId === winnerRosterId,
    };
  };
}

/* ----------------------------------------------------------------- trades */

/**
 * Each trade by its number, which is its place in `context.trades`. One whose
 * contents the provider did not send has no `sides`, only the teams in it.
 */
function tradeFacts({ league, byRosterId, recordOf, players, enrichedTransactions }) {
  const { capabilities } = providerOf(league);
  // The context's own rule: picks count only where they are an asset.
  const withPicks = hasFutureDraftCapital(league.format, capabilities) && !hasEliminations(league.format, capabilities);
  const nameOf = (rosterId) => byRosterId.get(rosterId)?.name ?? null;

  const itemsReceived = ({ received }) => [
    ...received.players.map((player) => ({
      type: 'player',
      name: knownName(players[player.id]?.name ?? player.name),
      position: players[player.id]?.position ?? player.position ?? null,
      nflTeam: players[player.id]?.team ?? player.nflTeam ?? null,
    })),
    ...(withPicks ? received.picks : []).map((pick) => ({
      type: 'pick',
      season: String(pick.season),
      round: pick.round,
      originalTeam: nameOf(pick.originalRosterId),
    })),
    ...(received.faab ? [{ type: 'faab', amount: received.faab }] : []),
  ];

  return (enrichedTransactions ?? [])
    .filter((transaction) => transaction.type === 'trade')
    .map((trade, index) => {
      const contentsUnknown = Boolean(trade.contentsUnknown);
      const rosterIds = contentsUnknown ? (trade.rosterIds ?? []) : trade.sides.map((side) => side.rosterId);
      return {
        trade: index + 1,
        contentsUnknown,
        teams: rosterIds.map((rosterId) => ({ rosterId, team: nameOf(rosterId) })),
        sides: contentsUnknown
          ? null
          : trade.sides.map((side) => ({
              rosterId: side.rosterId,
              team: nameOf(side.rosterId),
              record: recordOf(side.rosterId),
              gets: itemsReceived(side),
              projectedLineup: projectedLineup(side.roster),
            })),
      };
    });
}

/**
 * A side's projected weekly lineup points before and after the trade. Null
 * when either lineup starts a player with no projection or average: he adds
 * nothing to the total, so it is short by an unknown amount.
 */
function projectedLineup(roster) {
  const points = startingLineupPoints(roster);
  if (!points || roster.before.unscoredStarters || roster.after.unscoredStarters) return null;
  const { before, after, change } = points;
  return { before, after, change };
}
