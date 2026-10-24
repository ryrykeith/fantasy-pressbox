/**
 * A moved player's role ahead, as facts: what the projector expects of him for
 * the rest of the regular season, and whether the starts he has made were
 * only a fill-in for the player above him on today's depth chart.
 *
 * A role change is often visible in the weekly projections before it shows in
 * points: a receiver projected about 8 a week through week 8 and about 4 from
 * week 9, consistent with a teammate returning. So the rest of the season is
 * reported as one per-game figure, split where the projection changes level
 * by more than a configured share (config/rankings.yml,
 * `trade.projection_split_share`). A projection is the projector's
 * expectation, never a fact, and nothing here says why one changes.
 *
 * A contingent backup is a player whose starts all came in weeks a player
 * listed above him on today's depth chart did not play: a third-string
 * quarterback who started while the starter was out, then went back to the
 * bench. "Did not play" is his team playing without that teammate: a teammate
 * on a bye, or on another NFL team that week, was not above him then. His
 * points from those weeks are a fill-in figure, not his role, and
 * the trade report's lineup solver ranks him on his projection alone
 * (src/analysis/starterValue.mjs).
 *
 * Pure, no `node:` imports: src/pipeline.mjs#readProjectedRoles reads the
 * numbers.
 */

const round1 = (value) => Math.round(value * 10) / 10;
const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** The default share a weekly projection must move by to split the rest of the season. */
export const DEFAULT_PROJECTION_SPLIT_SHARE = 0.3;

/**
 * The fewest projected weeks a level holds for before it counts as one: a
 * single week's matchup is not a role change.
 */
export const MIN_SEGMENT_WEEKS = 2;

/** How far `after` moved from `before`, as a share of `before` (a rise from nothing is a full share). */
function changeShare(before, after) {
  if (before === after) return 0;
  if (before === 0) return Infinity;
  return Math.abs(after - before) / before;
}

/**
 * The projected weeks cut where the level changes most, as long as that
 * change is more than `share`; each side is cut again the same way. A cut
 * leaves at least MIN_SEGMENT_WEEKS on each side, and the MIN_SEGMENT_WEEKS
 * weeks either side of it must each sit nearer their own side's level than
 * the other's: one bad matchup beside a steady run is not a level of its own.
 */
function levels(rows, share) {
  let best = null;
  const nearer = (row, own, other) => Math.abs(row.points - own) < Math.abs(row.points - other);
  for (let cut = MIN_SEGMENT_WEEKS; cut <= rows.length - MIN_SEGMENT_WEEKS; cut++) {
    const before = mean(rows.slice(0, cut).map((row) => row.points));
    const after = mean(rows.slice(cut).map((row) => row.points));
    const change = changeShare(before, after);
    const consistent =
      rows.slice(cut - MIN_SEGMENT_WEEKS, cut).every((row) => nearer(row, before, after)) &&
      rows.slice(cut, cut + MIN_SEGMENT_WEEKS).every((row) => nearer(row, after, before));
    if (change > share && consistent && (!best || change > best.change)) best = { cut, change };
  }
  if (!best) return [rows];
  return [...levels(rows.slice(0, best.cut), share), ...levels(rows.slice(best.cut), share)];
}

/**
 * The rest of the regular season's projection for one player.
 *
 * @param projections  normalizePlayerProjections' weeks (`{ week, gamesPlayed, points }`), oldest first
 * @param fromWeek     the first week reported (the week the trade lands in)
 * @param throughWeek  the regular season's last week
 * @param share        how much a level must change by to split (0.3: 30%)
 * @param byeWeek      his team's bye this season, or null when not known
 * @returns {{
 *   fromWeek: number,
 *   throughWeek: number,
 *   segments: { fromWeek: number, throughWeek: number, weeks: number, pointsPerGame: number }[],
 *   notProjectedWeeks: number[],
 *   byeWeek: number|null,
 * }}
 *
 * A week Sleeper does not project him to play (no row, no points, or 0 games)
 * is in `notProjectedWeeks`, never averaged in as a 0; his bye is `byeWeek`
 * instead. With no week projected at all, `segments` is empty.
 */
export function restOfSeasonProjection(projections, { fromWeek, throughWeek, share = DEFAULT_PROJECTION_SPLIT_SHARE, byeWeek = null }) {
  const byWeek = new Map(projections.map((row) => [row.week, row]));
  const projected = [];
  const notProjectedWeeks = [];
  for (let week = fromWeek; week <= throughWeek; week++) {
    if (week === byeWeek) continue;
    const row = byWeek.get(week);
    if (!row || row.points === null || row.gamesPlayed === 0) notProjectedWeeks.push(week);
    else projected.push({ week, points: row.points });
  }
  const segments = projected.length
    ? levels(projected, share).map((rows) => ({
        fromWeek: rows[0].week,
        throughWeek: rows[rows.length - 1].week,
        weeks: rows.length,
        pointsPerGame: round1(mean(rows.map((row) => row.points))),
      }))
    : [];
  return {
    fromWeek,
    throughWeek,
    segments,
    notProjectedWeeks,
    byeWeek: byeWeek !== null && byeWeek >= fromWeek && byeWeek <= throughWeek ? byeWeek : null,
  };
}

/**
 * The players listed above `id` on today's depth chart: same NFL team, same
 * chart position, a lower order. Empty when he has no slot, is at the top, or
 * has no team.
 *
 * @param players  the player dictionary (src/league/players.mjs)
 */
export function depthChartAbove(players, id) {
  const player = players?.[id];
  const slot = player?.depthChart;
  if (!player?.team || !slot?.position || !Number.isInteger(slot.order) || slot.order <= 1) return [];
  return Object.entries(players)
    .filter(
      ([other, entry]) =>
        other !== String(id) &&
        entry?.team === player.team &&
        entry.depthChart?.position === slot.position &&
        Number.isInteger(entry.depthChart.order) &&
        entry.depthChart.order < slot.order,
    )
    .sort(([, a], [, b]) => a.depthChart.order - b.depthChart.order)
    .map(([other]) => other);
}

/**
 * Whether a player's starts this season were all fill-ins.
 *
 * @param weeks        his season's weeks (normalizePlayerStats), oldest first
 * @param above        depthChartAbove's ids
 * @param aboveWeeks   `{ [id]: weeks }` for the players above, as normalizePlayerStats gives them;
 *                     an id with no entry could not be read
 * @returns {{
 *   startWeeks: number[],
 *   contingent: boolean,
 *   fillIns: { week: number, outAbove: string[] }[],
 *   fillInPointsPerGame: number|null,
 *   unknown: string|null,
 * }}
 *
 * `contingent` is true only when he started at least once, every start's
 * week is known, someone is listed above him, and in every week he started at
 * least one of them did not play. A start with an unread teammate above him
 * leaves it `unknown`, with the reason, and false. `fillInPointsPerGame` is
 * his average over those starts: a fill-in figure, never his expected weekly
 * output.
 */
export function contingentRole({ weeks, above, aboveWeeks }) {
  const played = weeks.filter((week) => week.status === 'played');
  const startWeeks = played.filter((week) => week.gamesStarted > 0).map((week) => week.week);
  const base = { startWeeks, contingent: false, fillIns: [], fillInPointsPerGame: null, unknown: null };
  if (!startWeeks.length || !above.length) return base;
  if (played.some((week) => week.gamesStarted === null)) {
    return { ...base, unknown: 'Starts were not reported for every game he played.' };
  }
  const unread = above.filter((id) => !aboveWeeks[id]);
  const teamIn = new Map(played.map((week) => [week.week, week.team]));
  // Out that week: his team played without him. A teammate on a bye, or on
  // another NFL team then, was not above him that week.
  const outIn = (id, week) => {
    const row = aboveWeeks[id].find((entry) => entry.week === week);
    if (!row) return false;
    if (row.status === 'played' || row.status === 'bye') return false;
    return !row.team || !teamIn.get(week) || row.team === teamIn.get(week);
  };
  const fillIns = [];
  let undecided = false;
  for (const week of startWeeks) {
    const outAbove = above.filter((id) => aboveWeeks[id] && outIn(id, week));
    if (outAbove.length) fillIns.push({ week, outAbove });
    // A start beside every listed teammate on the field is a start in his own right.
    else if (!unread.length) return base;
    else undecided = true;
  }
  if (undecided) return { ...base, unknown: "The stats of a player above him on today's depth chart could not be read." };
  const scored = played.filter((week) => startWeeks.includes(week.week) && week.points !== null);
  return {
    ...base,
    contingent: true,
    fillIns,
    fillInPointsPerGame: scored.length ? round1(mean(scored.map((week) => week.points))) : null,
  };
}
