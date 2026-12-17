import { projectPlayoffField } from './playoffField.mjs';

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
 * record that counts more games than the regular season had (playoff games
 * folded in), or a seed that puts a team in the other bracket than Sleeper
 * did.
 */
function seedsFor({ league, teams, brackets, unknowns }) {
  const regularSeasonWeeks = league.playoffWeekStart - 1;
  const overCounted = teams.some(
    (team) => (team.record?.wins ?? 0) + (team.record?.losses ?? 0) + (team.record?.ties ?? 0) > regularSeasonWeeks,
  );
  if (overCounted) {
    unknowns.push(
      `A team's record counts more than the ${regularSeasonWeeks} regular-season games, so the standings no ` +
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

function rosterIdsIn(games) {
  return (games ?? []).flatMap((game) => game.slots.map((slot) => slot.rosterId)).filter(Number.isInteger);
}

/**
 * @param {object} input
 * @param {{ winners: object[], losers: object[]|null }|null} input.brackets  WeekData's brackets
 * @param {object} input.league     needs playoffWeekStart, playoffRoundType, playoffTeams
 * @param {number} input.week
 * @param {object[]} input.teams    Teams with rosterId, name, record, seasonPointsFor
 * @param {object[]} input.rosters  this week's WeekData rosters (rosterId, pairingKey)
 *
 * @returns `{ unavailable }` naming why there is no bracket week (before the
 *   playoffs, a round of more than one week, no bracket saved, past the last
 *   round), else:
 *
 *   round, roundsTotal, roundName   the winners bracket's round this week
 *   games      every bracket game this week: { bracket, round, match,
 *              matchupId, teams: [{ rosterId, name, seed }], stakes }. A
 *              winners game's stakes are { label, decides: 'advance' |
 *              'place', place?, eliminates }; a losers game's are 'unknown'
 *   byes       teams with no game this week that a later row names directly:
 *              { rosterId, name, seed, bracket, round, match, opponent }
 *   waiting    per game, whom it sends where next: winners games as
 *              { winner, loser }, losers games as Sleeper's routes { w, l };
 *              each a { round, match, label?, opponent } or null
 *   eliminated teams in no game this week and no later row: their season is over
 *   unknowns   what could not be worked out or is not known, in words
 *
 * `opponent` is `{ rosterId, name, seed }` once a slot is filled, else
 * `{ from: 'winner' | 'loser', match, teams, text }` naming the game it is
 * filled from. A losers-bracket slot's text names only the two teams it can
 * be ("one of A or B"), because what decides which is not known.
 */
export function bracketWeek({ brackets, league, week, teams = [], rosters = [] }) {
  const why = whyNoBracketWeek({ brackets, league, week });
  if (why) return { unavailable: why };

  const unknowns = [];
  const roundsTotal = Math.max(...brackets.winners.map((game) => game.round));
  const round = roundOfWeek(league, week);
  if (!brackets.losers) unknowns.push(`No losers bracket was saved with week ${week}; only the winners bracket is reported.`);

  const byBracket = { winners: brackets.winners, losers: brackets.losers ?? [] };
  const teamsById = new Map(teams.map((team) => [team.rosterId, team]));
  const seeds = seedsFor({ league, teams, brackets: byBracket, unknowns });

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
    if (game.bracket === 'losers') return 'unknown';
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
          ...(bracket === 'winners' ? { label: labelOf(game) } : {}),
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

  const eliminated = teams
    .filter((team) => !playing.has(team.rosterId) && !waitingTeams.has(team.rosterId))
    .map((team) => teamOf(team.rosterId));

  if (games.some((game) => game.bracket === 'losers') || byes.some((bye) => bye.bracket === 'losers')) {
    unknowns.push(LOSERS_STAKES_UNKNOWN);
  }
  const losersByes = byes.filter((bye) => bye.bracket === 'losers');
  if (losersByes.length && seeds) {
    unknowns.push(describeLosersByes(losersByes, byBracket.losers, seeds));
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
    unknowns: [...new Set(unknowns)],
  };
}

/**
 * Which way the losers bracket's byes lean, stated without a conclusion:
 * the lowest seeds getting them fits a bracket where losing advances, and
 * the highest fits one where winning does, but Sleeper says neither.
 */
function describeLosersByes(losersByes, losers, seeds) {
  const byeSeeds = losersByes.map((bye) => bye.seed).sort((a, b) => a - b);
  const bracketSeeds = [...new Set(rosterIdsIn(losers).map((id) => seeds.get(id)))].sort((a, b) => a - b);
  const list = byeSeeds.join(' and ');
  const lowest = bracketSeeds.slice(-byeSeeds.length).join(',') === byeSeeds.join(',');
  const highest = bracketSeeds.slice(0, byeSeeds.length).join(',') === byeSeeds.join(',');
  const lean = lowest ? `the lowest ${byeSeeds.length} seeds in it` : highest ? `the highest ${byeSeeds.length} seeds in it` : null;
  return (
    `Sleeper gave the losers bracket's byes to seeds ${list}${lean ? `, ${lean}` : ''}. That does not settle ` +
    'whether its teams advance by winning or by losing, and nothing here assumes either.'
  );
}
