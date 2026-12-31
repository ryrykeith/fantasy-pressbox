/**
 * Which losers-bracket game decides last place, in a league that declared its
 * losers bracket does (LAST_PLACE, src/settings.mjs#parseLastPlace).
 *
 * Read from the bracket's shape (which slot is fed by which game, and
 * Sleeper's undocumented `p`) and the declared direction. A row's own `w` and
 * `l` are never read: what they mean in a losers bracket is not documented
 * (docs/sleeper-data.md, "Playoff brackets").
 *
 *   lower score advances   teams move on by losing, so it is the bracket's own
 *                          final: p 1, in the last round, fed only by the
 *                          teams that moved on
 *   higher score advances  teams move on by winning, so it is the game for the
 *                          lowest place, fed only by the teams that did not
 *
 * Either way the lower scorer of each game on the way is the one headed for it,
 * and the lower scorer of the game itself finishes last.
 *
 * Pure, no `node:` imports.
 */

const ADVANCES = {
  'losers-bracket-lower-score-advances': 'lower',
  'losers-bracket-higher-score-advances': 'higher',
};

/** Which scorer the league says moves on in its losers bracket: 'lower', 'higher', or null when it declared neither. */
export const losersBracketAdvances = (lastPlace) => ADVANCES[lastPlace] ?? null;

/** The row for the lowest place: its highest p, when that is the last pair of places the bracket's teams can take. */
function lowestPlaceRows(losers) {
  const places = losers.map((row) => row.place).filter(Number.isInteger);
  if (!places.length) return [];
  const lowest = Math.max(...places);
  // A team enters the bracket in a slot no earlier game feeds.
  const entered = new Set(losers.flatMap((row) => row.slots.filter((slot) => !slot.from).map((slot) => slot.rosterId)));
  return entered.size === lowest + 1 ? losers.filter((row) => row.place === lowest) : [];
}

/** The bracket's final: place 1, in its last round. */
function finalRows(losers) {
  const lastRound = Math.max(...losers.map((row) => row.round));
  const rows = losers.filter((row) => row.place === 1);
  return rows.every((row) => row.round === lastRound) ? rows : [];
}

/**
 * The last-place game and the games on the way to it, or null when the league
 * declared no direction, `p` is missing or the shape does not fit.
 *
 * @param {object[]|null} losers  the losers bracket's rows (normalizeBracketRow)
 * @param {string|null} lastPlace config.lastPlace
 * @returns `{ advances, match, leadsTo }`: `match` is the deciding game's, and
 *   `leadsTo` maps each earlier game on the way to the match it feeds
 */
export function lastPlaceGame(losers, lastPlace) {
  const advances = losersBracketAdvances(lastPlace);
  if (!advances || !losers?.length) return null;
  const rows = advances === 'lower' ? finalRows(losers) : lowestPlaceRows(losers);
  if (rows.length !== 1) return null;
  const [game] = rows;
  if (losers.some((row) => row.slots.some((slot) => slot.from && slot.match === game.match))) return null;

  // Every slot on the way holds a team that entered there or the lower scorer of an earlier game.
  const via = advances === 'lower' ? 'winner' : 'loser';
  const leadsTo = new Map();
  const fits = (row) =>
    row.slots.every((slot) => {
      if (!slot.from) return Number.isInteger(slot.rosterId);
      const source = losers.find((entry) => entry.match === slot.match);
      if (slot.from !== via || !source || source.round >= row.round || leadsTo.has(source.match)) return false;
      leadsTo.set(source.match, row.match);
      return fits(source);
    });
  return fits(game) ? { advances, match: game.match, leadsTo } : null;
}

/** A game's `{ lower, higher }` roster ids by its scores, or null for a tie or a score that is not known. */
export function byScore(row, scoreOf) {
  const [a, b] = row.slots.map((slot) => slot.rosterId);
  if (!Number.isInteger(a) || !Number.isInteger(b)) return null;
  const [pointsA, pointsB] = [scoreOf(a), scoreOf(b)];
  if (!Number.isFinite(pointsA) || !Number.isFinite(pointsB) || pointsA === pointsB) return null;
  return pointsA < pointsB ? { lower: a, higher: b } : { lower: b, higher: a };
}

/**
 * Whether Sleeper has filled a later game from `row` with the other scorer
 * than the declared direction says. Reads the filled slots, not `w` or `l`.
 */
export function movedTheOtherWay({ losers, row, advances, scoreOf }) {
  const scored = byScore(row, scoreOf);
  if (!scored) return false;
  const expected = {
    winner: advances === 'lower' ? scored.lower : scored.higher,
    loser: advances === 'lower' ? scored.higher : scored.lower,
  };
  const played = [scored.lower, scored.higher];
  return losers.some((later) =>
    later.slots.some(
      (slot) => slot.from && slot.match === row.match && played.includes(slot.rosterId) && slot.rosterId !== expected[slot.from],
    ),
  );
}
