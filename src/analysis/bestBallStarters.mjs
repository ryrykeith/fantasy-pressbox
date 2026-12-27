/**
 * Who a best ball team's starters are, for a report that looks past one week
 * (docs/best-ball.md).
 *
 * Nobody sets a lineup in a best ball league, and the one Sleeper lists for
 * today (`team.starterIds`) is a placeholder. So the starters here are the best
 * legal lineup by points scored in the settled weeks a report reads, and are
 * named as that. With no such week they are not known, and the reason says so.
 *
 * Pure: reads nothing, fetches nothing, and imports nothing from `node:`.
 */
import { playerFor } from '../league/players.mjs';
import { describeWeeks } from '../rankingGap.mjs';
import { seasonPoints } from './likelyToCount.mjs';
import { bestLineup } from './lineup.mjs';

const NO_SCORED_WEEK = 'nobody sets a lineup in this league, and no scored week of this season is on file';

/**
 * What a best ball report's starters are, naming the weeks they were worked out
 * from; `{ unavailable }` when there are none.
 */
export function bestBallStartersBasis(weeks) {
  if (!weeks.length) return { unavailable: NO_SCORED_WEEK };
  return (
    "Nobody sets a lineup in this league. A team's starters here are its best legal lineup by points scored in " +
    `${describeWeeks(weeks)}, whichever team had the player then. Nobody chose them, and anyone else on the ` +
    'roster can count in any week.'
  );
}

/**
 * Each team's best legal lineup by total points over `weeks`, from today's
 * roster less anyone in a reserve or taxi slot. A player with no points in those
 * weeks fills no slot.
 *
 * @param teams   normalized teams (playerIds, reserveIds, taxiIds)
 * @param slots   the league's starting slots
 * @param weeks   settled weeks, `[{ week, rosters }]` of WeekData rosters
 * @param players the player dictionary, keyed by id
 * @returns `{ weeks: [week numbers], teams: Map(rosterId → { starterIds } | { unavailable }) }`
 */
export function bestBallStarters({ teams, slots, weeks, players }) {
  const season = seasonPoints(weeks);
  const startersOf = (team) => {
    if (!weeks.length) return { unavailable: NO_SCORED_WEEK };
    const setAside = new Set([...(team.reserveIds ?? []), ...(team.taxiIds ?? [])]);
    const candidates = (team.playerIds ?? [])
      .filter((id) => season.has(id) && !setAside.has(id))
      .map((id) => ({ id, player: playerFor(players, id), points: season.get(id).total }));
    const starterIds = bestLineup({ slots, candidates }).lineup.flatMap(({ entry }) => (entry ? [entry.id] : []));
    return starterIds.length
      ? { starterIds }
      : { unavailable: 'nobody sets a lineup in this league, and no player on this roster has scored in the weeks on file' };
  };
  return {
    weeks: weeks.map(({ week }) => week).sort((a, b) => a - b),
    teams: new Map(teams.map((team) => [team.rosterId, startersOf(team)])),
  };
}

/**
 * A team's starters for a report: `{ starterIds }`, or `{ unavailable }`.
 * `bestBall` is bestBallStarters' result, or null in a league where managers set
 * a lineup, whose starters are today's (a null id is an empty slot).
 */
export function startersFor(team, bestBall) {
  if (bestBall) return bestBall.teams.get(team.rosterId);
  return { starterIds: (team.starterIds ?? []).filter(Boolean) };
}
