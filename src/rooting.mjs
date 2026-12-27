/**
 * The rooting report: across every league a person plays in, which players
 * to root for this week, which to root against, and which leave them
 * neutral. Arithmetic only: no AI provider is called and no prompt is built.
 *
 * The rule (operator decision 2026-12-23): each league has a weight, by
 * default from the order of importance (weightsFromOrder), or the person's
 * own numbers, 0 meaning ignore. A player scores plus the weight in each
 * league where the person starts him, minus the weight in each league where
 * their opponent starts him. Above 0 is root for, below 0 root against, and
 * exactly 0 (a start on each side) is neutral.
 *
 * In a best ball league nobody starts anyone, so everyone who could count for a
 * side is on it, at the league's full weight (operator decision 2026-12-26).
 * Whether his points count is not known in advance: the league and its entries
 * carry `bestBall: true` so a surface can say that. Other leagues have no such key.
 *
 * This module is pure and knows no platform. Fetching a Sleeper account's
 * leagues and turning them into buildRootingReport's input is
 * src/sleeper/rooting.mjs, reached through src/providers.mjs. No `node:`
 * imports: src/core/index.mjs exports it.
 */
import { unknownPlayer } from './league/players.mjs';

/**
 * Why a league is not counted, by code. Each is a plain sentence, written to
 * the person whose report it is.
 */
export const LEFT_OUT_REASONS = Object.freeze({
  'wrong-season': 'This league ID is for another season: use this season\'s league ID.',
  'not-started': 'The league has not finished its draft, so nobody has a lineup yet.',
  'no-opponent': 'There is no opponent this week: a bye, or a format with no head-to-head games.',
  'no-team': 'You have no team in this league.',
  'no-lineup': 'Your lineup for this week is empty.',
  'no-players': 'You have no active player who can fill a starting slot in this league.',
  ignored: 'You gave it a weight of 0, so it is ignored.',
  unreadable: 'The league could not be read from Sleeper; the other leagues still count.',
});

/** The sentence for a left-out code. An unknown code throws: every reason is written down here. */
export function leftOutReason(code) {
  const reason = LEFT_OUT_REASONS[code];
  if (!reason) throw new Error(`No rooting report reason called "${code}".`);
  return reason;
}

/**
 * The default weights: with n leagues in order of importance, the first gets
 * n, the next n - 1, and the last 1. A repeated or empty league ID throws.
 *
 * @param {string[]} leagueIds  most important first
 * @returns {Map<string, number>}
 */
export function weightsFromOrder(leagueIds) {
  if (!Array.isArray(leagueIds)) throw new TypeError('weightsFromOrder needs a list of league IDs.');
  const weights = new Map();
  leagueIds.forEach((leagueId, index) => {
    const id = String(leagueId ?? '').trim();
    if (!id) throw new TypeError(`League ${index + 1} in the order has no ID.`);
    if (weights.has(id)) throw new TypeError(`League ${id} is listed twice in the order.`);
    weights.set(id, leagueIds.length - index);
  });
  return weights;
}

/** Whether `weight` is one the report accepts: a finite number of 0 or more. */
export function isValidWeight(weight) {
  return typeof weight === 'number' && Number.isFinite(weight) && weight >= 0;
}

/** Sums of weights are rounded, so 0.1 + 0.2 against 0.3 is neutral, not a rounding error. */
const round = (value) => Math.round(value * 1e6) / 1e6 + 0;

/** Code-unit order, the same in every runtime (localeCompare is not). */
const compareText = (a, b) => {
  const x = String(a ?? '');
  const y = String(b ?? '');
  const lower = x.toLowerCase() < y.toLowerCase() ? -1 : x.toLowerCase() > y.toLowerCase() ? 1 : 0;
  return lower || (x < y ? -1 : x > y ? 1 : 0);
};

/** Leagues heaviest first, then by name, then by ID. */
const compareLeagues = (a, b) => b.weight - a.weight || compareText(a.name, b.name) || compareText(a.leagueId, b.leagueId);

/**
 * Starter IDs as a sorted set: empty slots (null) and repeats dropped. A
 * platform's own empty-slot marker (Sleeper's) is dropped by its reader,
 * src/sleeper/rooting.mjs, before it gets here.
 */
function starterSet(ids) {
  return [...new Set((Array.isArray(ids) ? ids : []).filter((id) => id !== null && id !== undefined).map(String))]
    .filter(Boolean)
    .sort(compareText);
}

/** `{ bestBall: true }` for a best ball league, and no key at all for any other. */
const bestBallMark = ({ bestBall }) => (bestBall === true ? { bestBall: true } : {});

/** Whether a row's player starts, for either side, in a league where lineups are set. */
const startsSomewhere = (row) => row.leagues.some((entry) => !entry.bestBall);

/**
 * The report from leagues already read. Pure: the same input gives the same
 * output, whatever order the leagues or their starters arrive in.
 *
 * @param {object} input
 * @param {string|number|null} input.season
 * @param {number} input.week
 * @param {string} input.builtAt   when the facts were read; passed in, never taken from a clock
 * @param {object[]} input.leagues each `{ leagueId, name, weight, leftOut }` for a league not
 *   counted (leftOut a LEFT_OUT_REASONS code), else `{ leagueId, name, weight, team, opponent,
 *   titleRace, starters: { mine: [playerId], opponent: [playerId] } }`. A weight of 0 is
 *   'ignored' whatever else is said. `bestBall: true` marks a best ball league, whose
 *   `starters` are every player who could count for each side.
 * @param {object} [input.players]  `{ [playerId]: { name, position, team } }`; a missing one is
 *   named as an unknown player, never guessed
 *
 * @returns `{ season, week, builtAt, leagues, leftOut, players: { for, against, neutral } }`:
 *   leagues  counted: `{ leagueId, name, weight, team, opponent, titleRace }`
 *   leftOut  `{ leagueId, name, reason, code }`
 *   rows     `{ playerId, name, position, team, score, leagues: [{ leagueId, name, side, weight }] }`,
 *            side 'mine' or 'opponent', largest absolute score first, then anyone who starts in
 *            an ordinary league before those only on best ball rosters, then most leagues, then
 *            name, then playerId
 *   A best ball league, and each entry for one, also has `bestBall: true`.
 */
export function buildRootingReport(input) {
  const { season = null, week, builtAt, leagues = [], players = {} } = input ?? {};
  if (!Number.isInteger(week) || week < 1) throw new TypeError(`The rooting report needs a week of 1 or more, not ${week}.`);
  if (typeof builtAt !== 'string' || !builtAt) throw new TypeError('The rooting report needs builtAt, the time its facts were read.');
  if (!Array.isArray(leagues)) throw new TypeError('The rooting report needs a list of leagues.');

  const seen = new Set();
  const counted = [];
  const leftOut = [];
  for (const league of leagues) {
    const leagueId = String(league?.leagueId ?? '');
    if (!leagueId) throw new TypeError('A league in the rooting report has no ID.');
    if (seen.has(leagueId)) throw new TypeError(`League ${leagueId} is in the rooting report twice.`);
    seen.add(leagueId);
    if (!isValidWeight(league.weight)) {
      throw new TypeError(`League ${leagueId}'s weight must be a number of 0 or more, not ${league.weight}.`);
    }
    const name = league.name ?? null;
    const code = league.weight === 0 ? 'ignored' : (league.leftOut ?? null);
    if (code) {
      leftOut.push({ leagueId, name, weight: league.weight, reason: leftOutReason(code), code });
      continue;
    }
    counted.push({
      leagueId,
      name,
      weight: league.weight,
      team: league.team ?? null,
      opponent: league.opponent ?? null,
      titleRace: typeof league.titleRace === 'boolean' ? league.titleRace : null,
      ...bestBallMark(league),
      mine: starterSet(league.starters?.mine),
      theirs: starterSet(league.starters?.opponent),
    });
  }
  counted.sort(compareLeagues);
  leftOut.sort(compareLeagues);

  // Leagues are walked heaviest first, so every player's league list and sum come out in one order.
  const byPlayer = new Map();
  const add = (playerId, league, side) => {
    if (!byPlayer.has(playerId)) byPlayer.set(playerId, []);
    byPlayer.get(playerId).push({ leagueId: league.leagueId, name: league.name, side, weight: league.weight, ...bestBallMark(league) });
  };
  for (const league of counted) {
    league.mine.forEach((playerId) => add(playerId, league, 'mine'));
    league.theirs.forEach((playerId) => add(playerId, league, 'opponent'));
  }

  const rows = [...byPlayer].map(([playerId, entries]) => {
    const player = players?.[playerId] ?? unknownPlayer(playerId);
    const score = round(entries.reduce((sum, entry) => sum + (entry.side === 'mine' ? entry.weight : -entry.weight), 0));
    return {
      playerId,
      name: player.name ?? unknownPlayer(playerId).name,
      position: player.position ?? null,
      team: player.team ?? null,
      score,
      leagues: entries,
    };
  });
  rows.sort(
    (a, b) =>
      Math.abs(b.score) - Math.abs(a.score) ||
      Number(startsSomewhere(b)) - Number(startsSomewhere(a)) ||
      b.leagues.length - a.leagues.length ||
      compareText(a.name, b.name) ||
      compareText(a.playerId, b.playerId),
  );

  return {
    season,
    week,
    builtAt,
    leagues: counted.map(({ leagueId, name, weight, team, opponent, titleRace, bestBall }) => ({
      leagueId,
      name,
      weight,
      team,
      opponent,
      titleRace,
      ...bestBallMark({ bestBall }),
    })),
    leftOut: leftOut.map(({ leagueId, name, reason, code }) => ({ leagueId, name, reason, code })),
    players: {
      for: rows.filter((row) => row.score > 0),
      against: rows.filter((row) => row.score < 0),
      neutral: rows.filter((row) => row.score === 0),
    },
  };
}
