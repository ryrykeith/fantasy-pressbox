import { byScore, lastPlaceGame, movedTheOtherWay } from './lastPlaceGame.mjs';
import { settlesByTotalPoints } from './lastPlaceBattle.mjs';
import { isRegularSeasonOver, projectPlayoffField } from './playoffField.mjs';

/**
 * One playoff week, read off the league's brackets: which games are played,
 * what each decides, who has a bye and whom they wait for, and who is done.
 *
 * Built from WeekData's `brackets` (normalizeBrackets, Sleeper only) and the
 * week's pairings. Pure: reads nothing, fetches nothing.
 *
 * What Sleeper does not say stays unsaid. A losers-bracket game's stakes are
 * 'unknown': the documentation does not say whether its w is the team that
 * scored more or the team that advanced (docs/sleeper-data.md, "Playoff
 * brackets"), so nothing here calls it a consolation bracket or a toilet bowl.
 * A place comes from a field Sleeper does not document (`p`), and says so.
 * The one exception is a league that declared its losers bracket decides last
 * place (`lastPlace`): src/analysis/lastPlaceGame.mjs finds that game.
 */

/** Round names counted back from the last round of the winners bracket. */
const ROUNDS_FROM_THE_END = ['final', 'semifinal', 'quarterfinal'];

/** What a game for a place decides, by Sleeper's undocumented p. */
const PLACE_NAMES = { 1: 'championship', 3: 'third place', 5: 'fifth place' };

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

const LOSERS_STAKES_UNKNOWN =
  "What a losers-bracket game decides is not known: Sleeper does not document whether a losers-bracket row's w " +
  'is the team that scored more or the team that advanced, so neither winning nor losing one can be said to ' +
  'move a team up, down or out.';

const LOSERS_STAKES_DECLARED =
  'What a losers-bracket game decides is known only where its stakes say so, from the rule the league declared for ' +
  'last place. Sleeper reports no such rule. What any other losers-bracket game decides is not known.';

const LOSERS_DO_NOT_DECIDE_LAST =
  "No losers-bracket game decides last place in this league: two teams' total points over the playoff weeks do.";

const PLACE_UNDOCUMENTED =
  'The place a game decides comes from a field Sleeper does not document (p). It has matched the bracket ' +
  "structure in the leagues observed so far, but Sleeper does not promise it.";

/** The winners bracket's name for a round: final, semifinal, quarterfinal, else "round N". */
export function roundName(round, roundsTotal) {
  return ROUNDS_FROM_THE_END[roundsTotal - round] ?? `round ${round}`;
}

/** "championship", "third place", or "seventh place" for an unnamed one. */
function placeName(place) {
  return PLACE_NAMES[place] ?? `${ORDINALS[place - 1] ?? `${place}th`} place`;
}

/** The playoff week a round is played in, one week per round. */
function roundOfWeek(league, week) {
  return week - league.playoffWeekStart + 1;
}

/**
 * Why `week` has no bracket week to report, or null when it has one. Checked
 * in the order an operator would want to hear about it.
 */
function whyNoBracketWeek({ brackets, league, week }) {
  if (league?.noPlayoffs) return 'This league has no playoffs, so it has no bracket.';
  const start = league?.playoffWeekStart;
  if (!Number.isInteger(start)) return 'The league does not report the week its playoffs start.';
  if (!Number.isInteger(week) || week < start) return `Week ${week} is before the playoffs, which start in week ${start}.`;
  if (league.playoffRoundType !== 0) {
    return league.playoffRoundType === null || league.playoffRoundType === undefined
      ? 'The league does not report how many weeks a playoff round lasts, so which round week ' +
          `${week} plays is not known.`
      : `The league's playoff rounds are not one week each (Sleeper's playoff_round_type is ` +
          `${league.playoffRoundType}), so which round week ${week} plays is not worked out.`;
  }
  if (!brackets?.winners?.length) return `No winners bracket was saved with week ${week}.`;
  const roundsTotal = Math.max(...brackets.winners.map((game) => game.round));
  const round = roundOfWeek(league, week);
  if (round > roundsTotal) return `Week ${week} is after the last playoff round (round ${roundsTotal}).`;
  return null;
}

/**
 * Seeds by roster id: the playoff field (src/analysis/playoffField.mjs,
 * Sleeper's default wins-then-points-for order) for the winners bracket, and
 * the teams outside it continuing from playoffTeams + 1. Null, with the reason
 * in `unknowns`, when the standings cannot be trusted to give the seeds: a
 * record that counts more results than the regular season gave (playoff games
 * folded in; a league that plays the weekly median gives two a week), or a
 * seed that puts a team in the other bracket than Sleeper did.
 */
function seedsFor({ league, teams, brackets, unknowns }) {
  const regularSeasonWeeks = league.playoffWeekStart - 1;
  const mostResults = league.medianGame ? regularSeasonWeeks * 2 : regularSeasonWeeks;
  const overCounted = teams.some(
    (team) => (team.record?.wins ?? 0) + (team.record?.losses ?? 0) + (team.record?.ties ?? 0) > mostResults,
  );
  if (overCounted) {
    unknowns.push(
      `A team's record counts more than the ${mostResults} regular-season ` +
        `${league.medianGame ? 'results (two a week, one against the median)' : 'games'}, so the standings no ` +
        'longer give the playoff seeds and no seed is reported.',
    );
    return null;
  }
  let field;
  try {
    field = projectPlayoffField({ league, teams });
  } catch (error) {
    unknowns.push(`${error.message} No seed is reported.`);
    return null;
  }
  const seeds = new Map([...field.field, ...field.out].map((entry) => [entry.rosterId, entry.seed]));
  const misplaced = [
    ...rosterIdsIn(brackets.winners).filter((id) => seeds.get(id) > field.playoffTeams),
    ...rosterIdsIn(brackets.losers).filter((id) => seeds.get(id) <= field.playoffTeams),
  ];
  if (misplaced.length) {
    unknowns.push(
      "The standings' seeding puts a team in the other bracket than Sleeper's bracket does, so the seeds are " +
        'not the ones Sleeper used and no seed is reported.',
    );
    return null;
  }
  return seeds;
}

/**
 * The league's two lowest seeds, the better one first, for a league that
 * settles last place by their total points: `{ teams }`, or `{ unavailable }`
 * when the seeds cannot be trusted (`whyNoSeeds`) or are not final yet.
 */
function bottomTwoOf({ league, teams, seeds, whyNoSeeds }) {
  if (!seeds) return { unavailable: whyNoSeeds };
  if (!isRegularSeasonOver(league)) {
    return { unavailable: 'The last regular-season week is not scored yet, so the final seeds are not known.' };
  }
  const lowest = [...teams].sort((a, b) => seeds.get(a.rosterId) - seeds.get(b.rosterId)).slice(-2);
  return { teams: lowest.map(({ rosterId, name }) => ({ rosterId, name, seed: seeds.get(rosterId) })) };
}

function rosterIdsIn(games) {
  return (games ?? []).flatMap((game) => game.slots.map((slot) => slot.rosterId)).filter(Number.isInteger);
}

/**
 * @param {object} input
 * @param {{ winners: object[], losers: object[]|null }|null} input.brackets  WeekData's brackets
 * @param {object} input.league     needs playoffWeekStart, playoffRoundType, playoffTeams, medianGame
 * @param {number} input.week
 * @param {object[]} input.teams    Teams with rosterId, name, record, seasonPointsFor
 * @param {object[]} input.rosters  this week's WeekData rosters (rosterId, pairingKey)
 * @param {string|null} input.lastPlace  config.lastPlace: how the league declared last place is decided
 *
 * @returns `{ unavailable }` naming why there is no bracket week (before the
 *   playoffs, a round of more than one week, no bracket saved, past the last
 *   round), else:
 *
 *   round, roundsTotal, roundName   the winners bracket's round this week
 *   games      every bracket game this week: { bracket, round, match,
 *              matchupId, teams: [{ rosterId, name, seed }], stakes }. A
 *              winners game's stakes are { label, decides: 'advance' |
 *              'place', place?, eliminates }; a losers game's are 'unknown',
 *              except under a declared lastPlace: the deciding game's are
 *              { label: 'last place', decides: 'lastPlace', eliminates }, and an
 *              earlier one on the way to it { label: null, decides:
 *              'towardLastPlace', nextDecides, eliminates }, nextDecides when
 *              the game it leads to is the deciding one
 *   byes       teams with no game this week that a later row names directly:
 *              { rosterId, name, seed, bracket, round, match, label?, opponent }
 *   waiting    per game, whom it sends where next: winners games as
 *              { winner, loser }, losers games as Sleeper's routes { w, l };
 *              each a { round, match, label?, opponent } or null
 *   eliminated teams in no game this week, no later row, and no slot Sleeper
 *              has yet to fill: their season is over
 *   undecided  teams in no game this week that may still fill a slot Sleeper
 *              has not filled (slot.from set, no roster yet): neither waiting
 *              nor out, and said so in `unknowns`
 *   lastPlace  { advances: 'lower' | 'higher' }, only when the league declared a
 *              losers-bracket rule and the bracket shows which game decides it
 *   bottomTwo  { teams: [{ rosterId, name, seed }, ...] }, the two lowest seeds,
 *              or { unavailable }; only when the league declared that their
 *              total points decide last place (lastPlaceBattle.mjs)
 *   unknowns   what could not be worked out or is not known, in words
 *
 * `opponent` is `{ rosterId, name, seed }` once a slot is filled, else
 * `{ from: 'winner' | 'loser', match, teams, text }` naming the game it is
 * filled from. A losers-bracket slot's text names only the two teams it can
 * be ("one of A or B"), because what decides which is not known.
 */
export function bracketWeek({ brackets, league, week, teams = [], rosters = [], lastPlace = null }) {
  const why = whyNoBracketWeek({ brackets, league, week });
  if (why) return { unavailable: why };

  const unknowns = [];
  const roundsTotal = Math.max(...brackets.winners.map((game) => game.round));
  const round = roundOfWeek(league, week);
  if (!brackets.losers) unknowns.push(`No losers bracket was saved with week ${week}; only the winners bracket is reported.`);

  const byBracket = { winners: brackets.winners, losers: brackets.losers ?? [] };
  const deciding = lastPlaceGame(brackets.losers, lastPlace);
  const teamsById = new Map(teams.map((team) => [team.rosterId, team]));
  const seedUnknowns = [];
  const seeds = seedsFor({ league, teams, brackets: byBracket, unknowns: seedUnknowns });
  unknowns.push(...seedUnknowns);
  const bottomTwo = settlesByTotalPoints(lastPlace)
    ? bottomTwoOf({ league, teams, seeds, whyNoSeeds: seedUnknowns[0] })
    : null;

  const teamOf = (rosterId) => {
    if (!teamsById.has(rosterId)) unknowns.push(`The bracket names roster ${rosterId}, which is not a team in the league.`);
    return { rosterId, name: teamsById.get(rosterId)?.name ?? null, seed: seeds?.get(rosterId) ?? null };
  };
  const gameAt = (bracket, match) => byBracket[bracket].find((game) => game.match === match) ?? null;

  /** A slot as the team in it, or the game it is filled from. */
  const describeSlot = (slot, bracket) => {
    if (Number.isInteger(slot.rosterId)) return teamOf(slot.rosterId);
    if (!slot.from) return null;
    const source = gameAt(bracket, slot.match);
    const names = (source?.slots ?? []).map((inner) =>
      Number.isInteger(inner.rosterId) ? (teamsById.get(inner.rosterId)?.name ?? `roster ${inner.rosterId}`) : null,
    );
    const known = names.length === 2 && names.every(Boolean);
    const pair = known ? ` (${names[0]} vs ${names[1]})` : '';
    const text =
      bracket === 'winners'
        ? `the ${slot.from} of match ${slot.match}${pair}`
        : known
          ? `one of ${names[0]} or ${names[1]} (from losers match ${slot.match})`
          : `a team from losers match ${slot.match}`;
    return { from: slot.from, match: slot.match, teams: known ? names : [], text };
  };

  const stakesOf = (game) => {
    if (game.bracket === 'losers') {
      if (game.match === deciding?.match) return { label: 'last place', decides: 'lastPlace', eliminates: false };
      const leadsTo = deciding?.leadsTo.get(game.match);
      if (leadsTo === undefined) return 'unknown';
      return { label: null, decides: 'towardLastPlace', nextDecides: leadsTo === deciding.match, eliminates: false };
    }
    if (game.place !== null) {
      return { label: placeName(game.place), decides: 'place', place: game.place, eliminates: false };
    }
    // Every winners game off the place rows is on the road to the final: its
    // loser can no longer win the championship.
    return { label: roundName(game.round, roundsTotal), decides: 'advance', eliminates: true };
  };

  /** The label a later winners row goes by: its place's name or its round's. */
  const labelOf = (game) => (game.place !== null ? placeName(game.place) : roundName(game.round, roundsTotal));

  /** Where the team a game sends on by `via` ('winner' or 'loser') plays next, or null. */
  const nextFor = (game, via) => {
    const next = byBracket[game.bracket].find(
      (later) => later.round > game.round && later.slots.some((slot) => slot.from === via && slot.match === game.match),
    );
    if (!next) return null;
    const other = next.slots.find((slot) => !(slot.from === via && slot.match === game.match));
    return {
      round: next.round,
      match: next.match,
      ...(game.bracket === 'winners' ? { label: labelOf(next) } : {}),
      opponent: other ? describeSlot(other, game.bracket) : null,
    };
  };

  // Matchup ids by roster, to tie each bracket game to the week's pairing.
  const pairingOf = new Map(rosters.map((roster) => [roster.rosterId, roster.pairingKey ?? null]));
  const playing = new Set();
  const games = [];
  const waiting = [];
  for (const bracket of ['winners', 'losers']) {
    for (const game of byBracket[bracket].filter((row) => row.round === round)) {
      const ids = game.slots.map((slot) => slot.rosterId);
      const where = `${bracket === 'winners' ? 'Winners' : 'Losers'}-bracket match ${game.match}`;
      let matchupId = null;
      if (!ids.every(Number.isInteger)) {
        unknowns.push(`${where}'s teams are not decided in the saved bracket.`);
        // A team already named in a half-filled game is still in it.
        ids.filter(Number.isInteger).forEach((id) => playing.add(id));
      } else {
        ids.forEach((id) => playing.add(id));
        const [a, b] = ids.map((id) => pairingOf.get(id));
        if (a !== null && a !== undefined && a === b) matchupId = a;
        else unknowns.push(`${where} has no matching game in week ${week}'s matchups.`);
      }
      games.push({
        bracket,
        round: game.round,
        match: game.match,
        matchupId,
        teams: game.slots.map((slot) => describeSlot(slot, bracket)),
        stakes: stakesOf(game),
      });
      waiting.push(
        bracket === 'winners'
          ? { bracket, match: game.match, winner: nextFor(game, 'winner'), loser: nextFor(game, 'loser') }
          : { bracket, match: game.match, w: nextFor(game, 'winner'), l: nextFor(game, 'loser') },
      );
    }
  }

  // A bye: a team in no game this week whom a later row names outright.
  const byes = [];
  const waitingTeams = new Set();
  for (const bracket of ['winners', 'losers']) {
    const later = byBracket[bracket].filter((row) => row.round > round).sort((a, b) => a.round - b.round);
    for (const game of later) {
      game.slots.forEach((slot, index) => {
        const id = slot.rosterId;
        if (!Number.isInteger(id) || slot.from || playing.has(id) || waitingTeams.has(id)) return;
        waitingTeams.add(id);
        const other = game.slots[1 - index];
        byes.push({
          ...teamOf(id),
          bracket,
          round: game.round,
          match: game.match,
          ...(bracket === 'winners' ? { label: labelOf(game) } : game.match === deciding?.match ? { label: 'last place' } : {}),
          opponent: other ? describeSlot(other, bracket) : null,
        });
      });
    }
  }

  // Paired this week but in neither bracket: reported, never guessed at.
  const bracketMatchups = new Set(games.map((game) => game.matchupId).filter((id) => id !== null));
  const strays = new Map();
  for (const roster of rosters) {
    const key = roster.pairingKey;
    if (key === null || key === undefined || bracketMatchups.has(key)) continue;
    strays.set(key, [...(strays.get(key) ?? []), roster.rosterId]);
  }
  for (const [key, ids] of strays) {
    const names = ids.map((id) => teamsById.get(id)?.name ?? `roster ${id}`).join(' vs ');
    unknowns.push(`Matchup ${key} (${names}) is in neither bracket, so what it decides is not known.`);
  }

  // A team that may still fill a slot Sleeper has not filled (this round's or
  // a later one's) is not out: which slot it takes is simply not known yet.
  const candidates = new Set();
  for (const bracket of ['winners', 'losers']) {
    for (const game of byBracket[bracket].filter((row) => row.round >= round)) {
      for (const slot of game.slots) {
        if (slot.from && !Number.isInteger(slot.rosterId)) {
          slotCandidates(byBracket[bracket], slot, new Set()).forEach((id) => candidates.add(id));
        }
      }
    }
  }
  const out = (team) => !playing.has(team.rosterId) && !waitingTeams.has(team.rosterId);
  const undecided = teams.filter((team) => out(team) && candidates.has(team.rosterId)).map((team) => teamOf(team.rosterId));
  const eliminated = teams
    .filter((team) => out(team) && !candidates.has(team.rosterId))
    .map((team) => teamOf(team.rosterId));
  if (undecided.length) {
    const names = undecided.map((team) => team.name ?? `roster ${team.rosterId}`).join(', ');
    unknowns.push(
      `The saved bracket has not filled the next game for ${names}, so which game ${undecided.length === 1 ? 'it plays' : 'they play'} ` +
        'next, if any, is not known: reported as undecided, neither waiting nor out.',
    );
  }

  if (games.some((game) => game.bracket === 'losers') || byes.some((bye) => bye.bracket === 'losers')) {
    unknowns.push(deciding ? LOSERS_STAKES_DECLARED : LOSERS_STAKES_UNKNOWN);
    if (bottomTwo?.teams) unknowns.push(LOSERS_DO_NOT_DECIDE_LAST);
  }
  const losersByes = byes.filter((bye) => bye.bracket === 'losers');
  if (losersByes.length && seeds) {
    unknowns.push(describeLosersByes(losersByes, byBracket.losers, seeds, deciding?.advances));
  }
  if (byBracket.winners.some((game) => game.place !== null && game.round >= round)) unknowns.push(PLACE_UNDOCUMENTED);

  return {
    round,
    roundsTotal,
    roundName: roundName(round, roundsTotal),
    games,
    byes,
    waiting,
    eliminated,
    undecided,
    ...(deciding ? { lastPlace: { advances: deciding.advances } } : {}),
    ...(bottomTwo ? { bottomTwo } : {}),
    unknowns: [...new Set(unknowns)],
  };
}

/**
 * One scored playoff week's results, read off the league's brackets and the
 * week's scores: who won each winners-bracket game, the next round with every
 * slot filled that can be, whom each team that sat this round out now meets,
 * who is out of the championship race, whose season ended, and in the last
 * round the places the bracket decides. Pure: reads nothing, fetches nothing.
 *
 * A winners-bracket game is decided by Sleeper's w when it is set (it settles
 * a tie, and it is what the bracket advances), else by the scores once the
 * week is final (`league.lastScoredWeek` reaches it). When the
 * two disagree, Sleeper's w is used and the disagreement is put in
 * `unknowns`; a tie with no w, or a game without both scores and no w, has no
 * result. A losers-bracket game is reported by its scores only: its w is not
 * read as a result (see LOSERS_STAKES_UNKNOWN), and its next pairing is named
 * only once Sleeper fills it. Under a declared `lastPlace` a game that decides
 * last place, or leads there, also gets an `outcome` by its scores.
 *
 * @param {object} input   as bracketWeek's, plus
 * @param {Map<number, number>|object} input.points  this week's points by roster id
 * @param {Set<number>} input.unreported  rosters whose score the provider did not
 *        report, which `points` may hold as 0; read only for an `outcome`
 *
 * @returns `{ unavailable }` as bracketWeek, else:
 *
 *   round, roundsTotal, roundName, last   this week's round; last is the final round
 *   games      bracketWeek's games with each side's `points`, and for a
 *              winners game `result: { winner, loser, decidedBy: 'sleeper' |
 *              'scores' | null, byScores? }` (byScores: the side the scores
 *              had ahead, when Sleeper's w disagrees). Losers games get no result;
 *              one with known stakes gets `outcome: { lower, higher }`, or
 *              `{ unknown: 'notFinal' | 'missing' | 'tie' | 'disagrees' }`,
 *              'disagrees' when Sleeper sent the other scorer on
 *   waiting    bracketWeek's, over the filled bracket
 *   byes       bracketWeek's, over the filled bracket: each opponent is a team
 *              once this week has decided it
 *   next       null in the last round, else bracketWeek's { round, roundName,
 *              games, byes, undecided } for the next round, games without a
 *              matchupId (next week's matchups are not published yet)
 *   outOfTitleRace  losers of this week's elimination games
 *   seasonOver      teams whose last game was this week's
 *   alreadyOut      teams that played no game this week and had no game left
 *   undecided       teams whose next game the bracket has not filled: bracketWeek's
 *                   for this week and for the next
 *   placings   in the last round, `{ place, rosterId, name, round }` for each
 *              place a winners-bracket place game decides, this week's from
 *              its result and earlier rounds' from Sleeper's recorded w and l
 *   unknowns   what could not be worked out or is not known, in words
 */
export function bracketResults({
  brackets,
  league,
  week,
  teams = [],
  rosters = [],
  points = {},
  unreported = new Set(),
  lastPlace = null,
}) {
  const why = whyNoBracketWeek({ brackets, league, week });
  if (why) return { unavailable: why };

  const scoreOf = (rosterId) => {
    const value = points instanceof Map ? points.get(rosterId) : points?.[rosterId];
    return Number.isFinite(value) ? value : null;
  };
  const nameOf = (rosterId) => teams.find((team) => team.rosterId === rosterId)?.name ?? `roster ${rosterId}`;
  const roundsTotal = Math.max(...brackets.winners.map((game) => game.round));
  const round = roundOfWeek(league, week);
  const last = round === roundsTotal;
  const unknowns = [];
  // Scores decide a game only once Sleeper has scored the week: before that
  // they are partial, or 0-0.
  const final = Number.isInteger(league.lastScoredWeek) && league.lastScoredWeek >= week;

  // Who won each of this round's winners-bracket games.
  const outcomes = new Map();
  for (const row of brackets.winners.filter((game) => game.round === round)) {
    const ids = row.slots.map((slot) => slot.rosterId);
    if (!ids.every(Number.isInteger)) continue; // bracketWeek says the teams are not decided
    const [a, b] = ids;
    const [pointsA, pointsB] = ids.map(scoreOf);
    const scored = pointsA !== null && pointsB !== null;
    const byScores = scored && pointsA !== pointsB ? (pointsA > pointsB ? a : b) : null;
    const where = `Winners-bracket match ${row.match} (${nameOf(a)} vs ${nameOf(b)})`;
    let winner = null;
    let decidedBy = null;
    let disagrees = false;
    if (Number.isInteger(row.winner) && ids.includes(row.winner)) {
      winner = row.winner;
      decidedBy = 'sleeper';
      if (final && byScores !== null && byScores !== row.winner) {
        disagrees = true;
        unknowns.push(
          `${where}: Sleeper's bracket records ${nameOf(row.winner)} as the winner, but the scores have ` +
            `${nameOf(byScores)} ahead (${scoreOf(byScores)} to ${scoreOf(row.winner)}). The bracket's result is ` +
            'used, because it is what the bracket advances; why the two differ is not known.',
        );
      }
    } else {
      if (Number.isInteger(row.winner)) {
        unknowns.push(`${where}: Sleeper's bracket records roster ${row.winner}, a team not in the game, as its winner, so that is not used.`);
      }
      if (!final) {
        unknowns.push(
          `${where}: the week is not final yet and Sleeper's bracket has no result for it, so its result is not known.`,
        );
      } else if (byScores !== null) {
        winner = byScores;
        decidedBy = 'scores';
      } else if (scored) {
        unknowns.push(
          `${where} ended tied at ${pointsA}, and Sleeper's bracket has not recorded who advances, so its result is not known.`,
        );
      } else {
        unknowns.push(`${where} has neither both final scores nor a result in Sleeper's bracket, so its result is not known.`);
      }
    }
    outcomes.set(
      row.match,
      winner === null
        ? { winner: null, loser: null, decidedBy: null }
        : { winner, loser: winner === a ? b : a, decidedBy, ...(disagrees ? { byScores } : {}) },
    );
  }

  // Later winners-bracket slots fed by this round's games, filled from their
  // results where Sleeper has not filled them itself. The losers bracket is
  // left as Sleeper saved it.
  const fill = (row) =>
    row.round <= round
      ? row
      : {
          ...row,
          slots: row.slots.map((slot) => {
            if (Number.isInteger(slot.rosterId) || !slot.from) return slot;
            const id = outcomes.get(slot.match)?.[slot.from === 'winner' ? 'winner' : 'loser'];
            return Number.isInteger(id) ? { ...slot, rosterId: id } : slot;
          }),
        };
  const filled = { winners: brackets.winners.map(fill), losers: brackets.losers };

  const current = bracketWeek({ brackets: filled, league, week, teams, rosters, lastPlace });

  /** How a game that has to do with last place came out, by its scores and never by Sleeper's w or l. */
  const outcomeOf = (game) => {
    if (!final) return { unknown: 'notFinal' };
    const reportedScoreOf = (rosterId) => (unreported.has(rosterId) ? null : scoreOf(rosterId));
    const row = brackets.losers.find((entry) => entry.match === game.match);
    const scored = byScore(row, reportedScoreOf);
    if (!scored) {
      const known = row.slots.every((slot) => Number.isInteger(slot.rosterId) && reportedScoreOf(slot.rosterId) !== null);
      return { unknown: known ? 'tie' : 'missing' };
    }
    if (movedTheOtherWay({ losers: brackets.losers, row, advances: current.lastPlace.advances, scoreOf: reportedScoreOf })) {
      return { unknown: 'disagrees' };
    }
    const sideOf = (rosterId) => game.teams.find((side) => side?.rosterId === rosterId);
    return { lower: sideOf(scored.lower), higher: sideOf(scored.higher) };
  };
  const withPoints = (side) => (Number.isInteger(side?.rosterId) ? { ...side, points: scoreOf(side.rosterId) } : side);
  const games = current.games.map((game) => {
    const sides = game.teams.map(withPoints);
    if (game.bracket === 'losers') {
      return { ...game, teams: sides, ...(game.stakes === 'unknown' ? {} : { outcome: outcomeOf(game) }) };
    }
    const outcome = outcomes.get(game.match) ?? { winner: null, loser: null, decidedBy: null };
    const sideOf = (rosterId) => sides.find((side) => side?.rosterId === rosterId) ?? null;
    return {
      ...game,
      teams: sides,
      result: {
        winner: sideOf(outcome.winner),
        loser: sideOf(outcome.loser),
        decidedBy: outcome.decidedBy,
        ...(outcome.byScores ? { byScores: sideOf(outcome.byScores) } : {}),
      },
    };
  });

  // The next round, over the filled bracket. Next week's matchups are not
  // published yet, so each row whose teams are known stands in for its game.
  let next = null;
  const nextUnknowns = [];
  if (!last) {
    const standIn = ['winners', 'losers'].flatMap((bracket) =>
      (filled[bracket] ?? [])
        .filter((row) => row.round === round + 1 && row.slots.every((slot) => Number.isInteger(slot.rosterId)))
        .flatMap((row) => row.slots.map((slot) => ({ rosterId: slot.rosterId, pairingKey: `${bracket} ${row.match}` }))),
    );
    const ahead = bracketWeek({ brackets: filled, league, week: week + 1, teams, rosters: standIn, lastPlace });
    next = {
      round: ahead.round,
      roundName: ahead.roundName,
      games: ahead.games.map(({ matchupId, ...game }) => game),
      byes: ahead.byes,
      undecided: ahead.undecided,
    };
    nextUnknowns.push(...ahead.unknowns);
  }

  const outOfTitleRace = [];
  const seasonOver = [];
  for (const game of games) {
    const routes = current.waiting.find((entry) => entry.bracket === game.bracket && entry.match === game.match);
    const named = game.teams.filter((side) => Number.isInteger(side?.rosterId));
    if (game.bracket === 'losers') {
      if (!routes.w && !routes.l) seasonOver.push(...named);
      continue;
    }
    const { winner, loser } = game.result;
    if (!winner) {
      if (!routes.winner && !routes.loser) seasonOver.push(...named);
      continue;
    }
    if (game.stakes.eliminates) outOfTitleRace.push(loser);
    if (!routes.winner) seasonOver.push(winner);
    if (!routes.loser) seasonOver.push(loser);
  }

  const placings = [];
  if (last) {
    for (const row of filled.winners.filter((game) => game.place !== null && game.round <= round)) {
      const ids = row.slots.map((slot) => slot.rosterId);
      const outcome = row.round === round ? outcomes.get(row.match) : { winner: row.winner, loser: row.loser };
      const settled =
        Number.isInteger(outcome?.winner) &&
        Number.isInteger(outcome?.loser) &&
        ids.includes(outcome.winner) &&
        ids.includes(outcome.loser);
      if (!settled) {
        unknowns.push(
          `The ${placeName(row.place)} game (winners match ${row.match}, round ${row.round}) has no ` +
            `${row.round === round ? 'result' : 'result recorded in the bracket'}, so ${ORDINALS[row.place - 1] ?? row.place} ` +
            `and ${ORDINALS[row.place] ?? row.place + 1} place are not reported.`,
        );
        continue;
      }
      placings.push(
        { place: row.place, rosterId: outcome.winner, name: nameOf(outcome.winner), round: row.round },
        { place: row.place + 1, rosterId: outcome.loser, name: nameOf(outcome.loser), round: row.round },
      );
    }
    placings.sort((a, b) => a.place - b.place);
  }

  return {
    round,
    roundsTotal,
    roundName: current.roundName,
    last,
    games,
    waiting: current.waiting,
    byes: current.byes,
    next,
    outOfTitleRace,
    seasonOver,
    alreadyOut: current.eliminated,
    // Teams whose next game the bracket has not filled, whether or not they played this week.
    undecided: [...current.undecided, ...(next?.undecided ?? [])].filter(
      (team, index, all) => all.findIndex((other) => other.rosterId === team.rosterId) === index,
    ),
    placings,
    ...(current.lastPlace ? { lastPlace: current.lastPlace } : {}),
    ...(current.bottomTwo ? { bottomTwo: current.bottomTwo } : {}),
    unknowns: [...new Set([...current.unknowns, ...unknowns, ...nextUnknowns])],
  };
}

/**
 * Every roster that may end up in an unfilled slot: the w or l Sleeper has
 * already recorded for its winners-bracket source game, else the teams named
 * in that game, and, for a slot of it that is itself unfilled, the teams
 * that may fill that one. A losers-bracket w or l is not read as a result.
 */
function slotCandidates(rows, slot, seen) {
  if (seen.has(slot.match)) return [];
  seen.add(slot.match);
  const source = rows.find((row) => row.match === slot.match);
  if (!source) return [];
  if (source.bracket === 'winners') {
    const recorded = slot.from === 'winner' ? source.winner : source.loser;
    if (Number.isInteger(recorded)) return [recorded];
  }
  return source.slots.flatMap((inner) =>
    Number.isInteger(inner.rosterId) ? [inner.rosterId] : inner.from ? slotCandidates(rows, inner, seen) : [],
  );
}

/**
 * Which way the losers bracket's byes lean, stated without a conclusion:
 * the lowest seeds getting them fits a bracket where losing advances, and
 * the highest fits one where winning does, but Sleeper says neither. Where
 * the league declared which it is (`advances`), that is said instead.
 */
function describeLosersByes(losersByes, losers, seeds, advances = null) {
  const byeSeeds = losersByes.map((bye) => bye.seed).sort((a, b) => a - b);
  const bracketSeeds = [...new Set(rosterIdsIn(losers).map((id) => seeds.get(id)))].sort((a, b) => a - b);
  const list = byeSeeds.join(' and ');
  const lowest = bracketSeeds.slice(-byeSeeds.length).join(',') === byeSeeds.join(',');
  const highest = bracketSeeds.slice(0, byeSeeds.length).join(',') === byeSeeds.join(',');
  const lean = lowest ? `the lowest ${byeSeeds.length} seeds in it` : highest ? `the highest ${byeSeeds.length} seeds in it` : null;
  if (advances) {
    return (
      `Sleeper gave the losers bracket's byes to seeds ${list}${lean ? `, ${lean}` : ''}. It does not say how teams ` +
      `move on there: the league declared that the team that scores ${advances === 'lower' ? 'less' : 'more'} does.`
    );
  }
  return (
    `Sleeper gave the losers bracket's byes to seeds ${list}${lean ? `, ${lean}` : ''}. That does not settle ` +
    'whether its teams advance by winning or by losing, and nothing here assumes either.'
  );
}
