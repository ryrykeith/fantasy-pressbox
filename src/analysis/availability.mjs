/**
 * Availability: how much of a season a player was on the field for, as facts.
 *
 * Built from one season's weeks as a provider's normalizePlayerStats reports
 * them (src/sleeper/playerStats.mjs): each week `played`, `bye`, `missed` (no
 * game, his team was not on a bye), `active, did not play` (on the active
 * list, no snap; counted as `missed`) or `unaccounted` (no game, and whether it
 * was his bye cannot be told).
 *
 * Points per rostered game (src/analysis/transactions.mjs) counts a week he
 * sat out as a 0-point week, and cannot tell a player who missed a game from
 * one who played and scored nothing. This counts games instead:
 *
 *   - A game is played when the provider credits one (Sleeper's `gp`), a
 *     game with 0 points included. Points per game played averages those
 *     games and no others.
 *   - A bye is not a game his team played, so it is never a missed game.
 *   - A week without a game is "missed" only for his team's regular starter:
 *     a player who started most of the games he played that season, or (for
 *     the current season only, because the chart is today's) the top of his
 *     position's depth chart. Anyone else simply did not play: a third-string
 *     quarterback who sat is in his role, not injured.
 *   - Snap share is averaged over the games he played, and only for a
 *     regular starter: a backup's share measures his role, not his
 *     availability.
 *
 * Numbers only, never a diagnosis: nothing here says why a game was missed.
 * Calling a player injury-prone is the writer's read (prompts/trade-report.md).
 */

const round1 = (value) => Math.round(value * 10) / 10;

/**
 * Every player who moved in `trades` (src/analysis/transactions.mjs'
 * enriched trades), once each. A trade sent without its contents moved no one
 * this can name.
 */
export function movedPlayerIds(trades) {
  const ids = new Set();
  for (const trade of trades) {
    for (const side of trade.sides ?? []) {
      for (const player of [...(side.received?.players ?? []), ...(side.gaveUp?.players ?? [])]) ids.add(String(player.id));
    }
  }
  return [...ids];
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * One season's availability for one player.
 *
 * @param weeks       normalizePlayerStats' weeks, oldest first
 * @param current     true for the league's own season: only then does
 *                    today's depth chart say anything about his role
 * @param depthChart  the player's `{ position, order }` today (src/sleeper/normalize.mjs), or null
 * @param fillInStarts  true when this season's starts were all fill-ins
 *                    (a contingent backup): they do not make him a regular
 *                    starter, and `fillInStarts` is set on the result
 * @returns {{
 *   throughWeek: number,
 *   onRecord: boolean,
 *   role: 'starter'|'backup'|'unknown',
 *   roleFrom: string[],
 *   gamesPlayed: number,
 *   gamesStarted: number|null,
 *   startsUnknown: number,
 *   teamGames: number|null,
 *   missedWeeks: number[],
 *   didNotPlayWeeks: number[],
 *   unaccountedWeeks: number[],
 *   byeWeeks: number[],
 *   snapShare: number|null,
 *   snapShareGames: number,
 *   pointsPerGamePlayed: number|null,
 *   pointsGames: number,
 * }}
 *
 * `onRecord` is false when the provider has no stats row for him in any week
 * of the season (not in the league that year, or never on a field), so a
 * season of nothing is not read as a season of missed games.
 * `teamGames` is the games his team played (byes excluded), null when a week
 * without a game cannot be told apart as a bye (`unaccountedWeeks`).
 * `snapShare` is a share from 0 to 1, null for anyone but a regular starter
 * or when no game played carries both snap counts.
 */
export function seasonAvailability(weeks, { current = false, depthChart = null, fillInStarts = false } = {}) {
  const played = weeks.filter((week) => week.status === 'played');
  const weeksOf = (status) => weeks.filter((week) => week.status === status).map((week) => week.week);
  const onRecord = weeks.some((week) => week.gamesPlayed !== null);

  const startsKnown = played.filter((week) => week.gamesStarted !== null);
  const gamesStarted = startsKnown.length ? startsKnown.filter((week) => week.gamesStarted > 0).length : null;
  // A contingent backup's starts were fill-ins (src/analysis/projectedRole.mjs):
  // they do not make him a regular starter, so a week he sat is not a missed game.
  const fillIns = current && fillInStarts;
  const startedMost = !fillIns && gamesStarted !== null && played.length > 0 && gamesStarted * 2 > played.length;
  const chartKnown = current && Number.isInteger(depthChart?.order);
  const topOfChart = chartKnown && depthChart.order === 1;

  const roleFrom = [];
  if (startedMost) roleFrom.push('starts');
  if (topOfChart) roleFrom.push('depthChart');
  let role = 'unknown';
  if (roleFrom.length) role = 'starter';
  else if ((gamesStarted !== null && played.length > 0) || chartKnown) role = 'backup';

  // A week his team played without him: a missed game for a regular starter,
  // a week he did not play for anyone else (a backup, or a role not known).
  // 'active, did not play' and 'inactive, did not play' are Sleeper stat rows
  // with no game played: his team played without him.
  const noGame = weeks
    .filter(
      (week) =>
        week.status === 'missed' ||
        week.status === 'active, did not play' ||
        week.status === 'inactive, did not play',
    )
    .map((week) => week.week);
  const unaccountedWeeks = weeksOf('unaccounted');

  const snapGames =
    role === 'starter'
      ? played.filter((week) => Number.isFinite(week.offensiveSnaps) && week.teamOffensiveSnaps > 0)
      : [];
  const scored = played.filter((week) => week.points !== null);

  return {
    throughWeek: weeks.length ? weeks[weeks.length - 1].week : 0,
    onRecord,
    role,
    roleFrom,
    ...(fillIns ? { fillInStarts: true } : {}),
    gamesPlayed: played.length,
    gamesStarted,
    startsUnknown: played.length - startsKnown.length,
    teamGames: unaccountedWeeks.length ? null : played.length + noGame.length,
    missedWeeks: role === 'starter' ? noGame : [],
    didNotPlayWeeks: role === 'starter' ? [] : noGame,
    unaccountedWeeks,
    byeWeeks: weeksOf('bye'),
    snapShare: snapGames.length
      ? Math.round(mean(snapGames.map((week) => week.offensiveSnaps / week.teamOffensiveSnaps)) * 1000) / 1000
      : null,
    snapShareGames: snapGames.length,
    pointsPerGamePlayed: scored.length ? round1(mean(scored.map((week) => week.points))) : null,
    pointsGames: scored.length,
  };
}
