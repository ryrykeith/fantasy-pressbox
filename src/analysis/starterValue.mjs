/**
 * What the trade report's lineup solver ranks a player on.
 *
 * Whether a moved player would start (src/analysis/transactions.mjs'
 * startsAfter and startedBefore) is decided by a solver over one number per
 * player. That number is not the literal Sleeper lineup, which managers often
 * set only on game day, and not points per rostered week, which counts a
 * game he missed as a 0. It is a blend of two things:
 *
 *   per game    his points per game PLAYED this season, before the trade's
 *               week (a missed game is not a week of 0);
 *   projection  Sleeper's projection for the week the trade lands in.
 *
 * `blend` sets how much each counts (config/rankings.yml, `trade`). A player
 * on a bye that week, or projected not to play it, has no projection to blend
 * and is ranked on his per-game average alone, and says so. A player with no
 * game played yet is ranked on his projection alone.
 *
 * Pure: the numbers are read by src/pipeline.mjs#readStarterValues.
 */

const round1 = (value) => Math.round(value * 10) / 10;
const round3 = (value) => Math.round(value * 1000) / 1000;

/** What a starter line says about a projection that was not blended in. */
export const PROJECTION_NOTES = Object.freeze({
  bye: 'bye',
  noProjection: 'no projection',
  unread: 'projection unread',
});

/**
 * @param week         the week the trade lands in (the next unplayed week
 *                     when it is being reported on the day)
 * @param blend        `{ perGameWeight, projectionWeight }`
 * @param perGame      `{ [id]: { pointsPerGame, gamesPlayed } }`; an id with no
 *                     entry has no game on record
 * @param perGameThrough  the last week `perGame` covers (0: none played)
 * @param unreadable   ids whose stats could not be read: unscored, never 0
 * @param projections  `{ [id]: [{ week, gamesPlayed, points }] }` or null when
 *                     no projections were read at all
 * @param projectionsUnavailable  why `projections` is null, for the basis
 * @param onBye        ids whose NFL team is on a bye in `week`
 * @returns {{
 *   valueOf: (id: string) => { value: number|null, pointsPerGame: number|null, projection?: number|null, projectionNote?: string|null },
 *   basis: string,
 *   usesProjections: boolean,
 * }}
 *
 * `valueOf`'s `projection` and `projectionNote` are present only when
 * projections were read: with none, a line has nothing to say about them and
 * the basis says why.
 */
export function starterValueSource({
  week,
  blend,
  perGame,
  perGameThrough,
  unreadable = [],
  projections = null,
  projectionsUnavailable = null,
  onBye = [],
}) {
  const unread = new Set(unreadable.map(String));
  const bye = new Set(onBye.map(String));

  const projectionFor = (id) => {
    if (bye.has(id)) return { projection: null, note: PROJECTION_NOTES.bye };
    const weeks = projections[id];
    if (!weeks) return { projection: null, note: PROJECTION_NOTES.unread };
    const entry = weeks.find((row) => row.week === week);
    // Sleeper leaves out a week it does not expect a player to play; a row
    // with no points or a projected 0 games says the same thing.
    if (!entry || entry.points === null || entry.gamesPlayed === 0) {
      return { projection: null, note: PROJECTION_NOTES.noProjection };
    }
    return { projection: round1(entry.points), note: null };
  };

  const valueOf = (rawId) => {
    const id = String(rawId);
    const average = unread.has(id) ? null : (perGame[id]?.pointsPerGame ?? null);
    if (!projections) return { value: average, pointsPerGame: average };
    const { projection, note } = projectionFor(id);
    let value = average;
    if (average !== null && projection !== null) {
      const { perGameWeight, projectionWeight } = blend;
      value = round3((perGameWeight * average + projectionWeight * projection) / (perGameWeight + projectionWeight));
    } else if (average === null) {
      value = projection;
    }
    return { value, pointsPerGame: average, projection, projectionNote: note };
  };

  const covers = perGameThrough > 0 ? `weeks 1–${perGameThrough}` : 'no week played yet';
  const perGameText = `points per game played, ${covers} (a game he missed is not a 0)`;
  const unreadText = unread.size
    ? `; ${unread.size} player(s) whose stats could not be read are unscored`
    : '';
  const basis = projections
    ? `blend of ${perGameText} (weight ${blend.perGameWeight}) and Sleeper's week ${week} projection ` +
      `(weight ${blend.projectionWeight}); a player on a bye or projected not to play that week is ranked on his per-game average alone${unreadText}`
    : `${perGameText}; projections are not used (${projectionsUnavailable ?? 'none were read'}), so a player is ranked on his per-game average alone${unreadText}`;

  return { valueOf, basis, usesProjections: Boolean(projections) };
}
