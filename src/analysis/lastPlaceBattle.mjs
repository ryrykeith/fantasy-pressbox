/**
 * The battle for last place in a league that settles it by total points
 * (LAST_PLACE=bottom-two-total-points, src/settings.mjs#parseLastPlace): the
 * two lowest regular-season teams add up their points over every playoff week,
 * and the lower total finishes last.
 *
 * Sleeper knows nothing of the rule. It may give either team a bye or another
 * opponent, and it scores a team on a bye all the same, so the points come from
 * a week's rosters (WeekData) and never from its games.
 *
 * Pure, no `node:` imports.
 */

/** Does the league settle last place by its bottom two teams' total points? */
export const settlesByTotalPoints = (lastPlace) => lastPlace === 'bottom-two-total-points';

const round2 = (value) => Math.round(value * 100) / 100;
const sum = (values) => round2(values.reduce((total, value) => total + value, 0));

/**
 * Where the two totals stand after `throughWeek`.
 *
 * @param {object} input
 * @param {object} input.league       needs playoffWeekStart
 * @param {object} input.bracket      bracketWeek or bracketResults for the week, with `bottomTwo.teams`
 * @param {number} input.throughWeek  the last week to count: a recap's own, or the one before a preview's
 * @param {{ week: number, rosters: object[] }[]} input.weeks  the weeks whose scores may be read
 * @param {boolean} input.final       whether the provider has scored `throughWeek`
 *
 * @returns
 *   fromWeek, toWeek  the first and last week that count
 *   throughWeek       the last week in the totals; null before the first one is played
 *   final             as given
 *   teams             the better seed first: { rosterId, name, seed, points, latest },
 *                     `points` the total and `latest` throughWeek's own score. Both
 *                     are null for both teams when there is no total, never 0
 *   behindRosterId    the team with the lower total; null when level or not known
 *   margin            the gap: 0 when level, null when not known
 *   decided           every week is scored and both totals are known. With
 *                     behindRosterId null they ended level, and nobody is last
 *   gaps              what keeps the totals from being known: { week, rosterIds },
 *                     the teams with no reported score, or none when the whole
 *                     week is missing from `weeks`
 */
export function lastPlaceBattle({ league, bracket, throughWeek, weeks, final }) {
  const fromWeek = league.playoffWeekStart;
  const toWeek = fromWeek + bracket.roundsTotal - 1;
  const { teams } = bracket.bottomTwo;
  const begun = throughWeek >= fromWeek;

  const scores = new Map(teams.map((team) => [team.rosterId, []]));
  const gaps = [];
  for (let week = fromWeek; week <= throughWeek; week += 1) {
    const saved = weeks.find((entry) => entry.week === week);
    if (!saved) {
      gaps.push({ week, rosterIds: [] });
      continue;
    }
    const unscored = [];
    for (const { rosterId } of teams) {
      const points = saved.rosters.find((roster) => roster.rosterId === rosterId)?.points;
      if (Number.isFinite(points)) scores.get(rosterId).push(points);
      else unscored.push(rosterId);
    }
    if (unscored.length) gaps.push({ week, rosterIds: unscored });
  }

  const known = begun && gaps.length === 0;
  const [a, b] = teams.map(({ rosterId }) => (known ? sum(scores.get(rosterId)) : null));
  return {
    fromWeek,
    toWeek,
    throughWeek: begun ? throughWeek : null,
    final,
    teams: teams.map((team, index) => ({
      ...team,
      points: index === 0 ? a : b,
      latest: known ? round2(scores.get(team.rosterId).at(-1)) : null,
    })),
    behindRosterId: !known || a === b ? null : teams[a < b ? 0 : 1].rosterId,
    margin: known ? round2(Math.abs(a - b)) : null,
    decided: known && final && throughWeek === toWeek,
    gaps,
  };
}
