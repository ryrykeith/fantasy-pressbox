/**
 * Who a best ball team's points are likeliest to come from in a week that is
 * not over (docs/best-ball.md).
 *
 * Nobody sets a lineup in a best ball league, and what Sleeper lists as one
 * before the week settles is a placeholder. So a preview names each team's best
 * legal lineup by points per game played this season instead. It says what the
 * players have averaged, never who will count.
 *
 * Pure: reads nothing, fetches nothing, and imports nothing from `node:`.
 */
import { playerFor } from '../league/players.mjs';
import { bestLineup } from './lineup.mjs';

/** The injury tags of a player who will not play. Doubtful and Questionable players still might. */
const RULED_OUT = new Set(['out', 'ir', 'pup', 'sus', 'na', 'dnr', 'cov']);

const isRuledOut = (player) => RULED_OUT.has(String(player.injuryStatus ?? '').toLowerCase());

/**
 * Each player's `{ total, games }` over the settled weeks, in the league's own
 * points and whoever rostered him. A week with 0 points is no game: the data
 * gives 0 both for a player who sat out and for one who played and scored none.
 */
export function seasonPoints(weeks) {
  const byPlayer = new Map();
  for (const { rosters = [] } of weeks) {
    for (const { playerPoints } of rosters) {
      for (const [id, points] of Object.entries(playerPoints ?? {})) {
        if (!Number.isFinite(points) || points === 0) continue;
        const entry = byPlayer.get(id) ?? { total: 0, games: 0 };
        byPlayer.set(id, { total: entry.total + points, games: entry.games + 1 });
      }
    }
  }
  return byPlayer;
}

/**
 * Left out: anyone in a reserve or taxi slot, ruled out, on bye, or with no
 * game this season. A player with points in the week itself was playing when it
 * began, so a tag he has picked up since changes nothing: the answer stays what
 * it was before kickoff.
 *
 * @param slots       the league's starting slots
 * @param rosters     the week's WeekData rosters
 * @param weeks       the settled weeks before it, `[{ week, rosters }]`
 * @param players     the player dictionary, keyed by id
 * @param teamsOnBye  the NFL teams with no game in the week
 * @returns `{ weeks: [week numbers], lineups: Map(rosterId → [{ slot, name,
 *          position, nflTeam, injuryStatus, pointsPerGame, games }]) }`: one
 *          entry per slot somebody can fill, in slot order, and an empty list
 *          for a team with nobody to go by
 */
export function likelyToCount({ slots, rosters, weeks, players, teamsOnBye = new Set() }) {
  const season = seasonPoints(weeks);
  const lineups = new Map();
  for (const roster of rosters) {
    const setAside = new Set([...(roster.reserveIds ?? []), ...(roster.taxiIds ?? [])]);
    const candidates = [];
    for (const id of roster.playerIds ?? []) {
      const scored = season.get(id);
      if (!scored || setAside.has(id)) continue;
      const player = playerFor(players, id);
      const hasPlayed = Boolean(roster.playerPoints?.[id]);
      if (!hasPlayed && (isRuledOut(player) || teamsOnBye.has(player.team))) continue;
      candidates.push({
        id,
        player: isRuledOut(player) ? { ...player, injuryStatus: null } : player,
        points: scored.total / scored.games,
        games: scored.games,
      });
    }
    lineups.set(
      roster.rosterId,
      bestLineup({ slots, candidates })
        .lineup.filter(({ entry }) => entry)
        .map(({ slot, entry: { player, points, games } }) => ({
          slot,
          name: player.name,
          position: player.position,
          nflTeam: player.team,
          injuryStatus: player.injuryStatus ?? null,
          pointsPerGame: Number(points.toFixed(1)),
          games,
        })),
    );
  }
  return { weeks: weeks.map(({ week }) => week), lineups };
}
