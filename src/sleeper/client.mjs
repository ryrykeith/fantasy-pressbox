/**
 * Thin wrapper around the public Sleeper API.
 *
 * This module only knows how to *retrieve* data. It performs no analysis and
 * holds no editorial opinions. Everything it returns is raw Sleeper shape;
 * turning that into league concepts is normalize.mjs's job.
 *
 * The Sleeper API is public and read-only — there is no API key and no login.
 */
import { cachedPlayers } from '../playerCache.mjs';

const BASE = 'https://api.sleeper.app/v1';
const PLAYERS_URL = `${BASE}/players/nfl`;

/**
 * The per-player stats and projections endpoints sit outside /v1 and outside
 * Sleeper's documented API (docs/sleeper-data.md, "Observed, not documented").
 * Their responses are shape-checked by src/sleeper/playerStats.mjs.
 */
const UNVERSIONED = 'https://api.sleeper.app';

/** One player's regular season, week by week, from the stats or projections endpoint. */
export function playerWeeksUrl(kind, playerId, season) {
  const search = new URLSearchParams({ season_type: 'regular', season: String(season), grouping: 'week' });
  return `${UNVERSIONED}/${kind}/nfl/player/${encodeURIComponent(playerId)}?${search}`;
}

class SleeperError extends Error {}

async function getJson(url, { retries = 2 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { headers: { accept: 'application/json' } });
      if (response.status === 404) return null;
      if (response.status === 429) {
        await sleep(1000 * (attempt + 1));
        lastError = new SleeperError('Sleeper rate-limited this request (HTTP 429).');
        continue;
      }
      if (!response.ok) {
        throw new SleeperError(`Sleeper returned HTTP ${response.status} for ${url}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(500 * (attempt + 1));
    }
  }
  throw new SleeperError(
    `Could not reach Sleeper (${url}). Check your internet connection. ${lastError?.message ?? ''}`.trim(),
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * @param {object} options
 * @param {string} options.leagueId
 * @param {{get: Function, set: Function}|null} [options.playerCache]  see src/playerCache.mjs;
 *   without one the player list is fetched every time
 */
export function createClient({ leagueId, playerCache = null }) {
  if (!leagueId) throw new SleeperError('No Sleeper league ID configured.');

  return {
    leagueId,

    async league() {
      const league = await getJson(`${BASE}/league/${leagueId}`);
      if (!league) {
        throw new SleeperError(
          `Sleeper has no league with ID "${leagueId}". Open your league in a browser and ` +
            'copy the long number out of the address bar.',
        );
      }
      return league;
    },

    /**
     * Any league by its ID, or null when Sleeper has none: how a league's
     * earlier seasons are reached, through each season's previous_league_id.
     */
    leagueById: (id) => getJson(`${BASE}/league/${id}`),

    users: () => getJson(`${BASE}/league/${leagueId}/users`),
    rosters: () => getJson(`${BASE}/league/${leagueId}/rosters`),
    matchups: (week) => getJson(`${BASE}/league/${leagueId}/matchups/${week}`),
    transactions: (week) => getJson(`${BASE}/league/${leagueId}/transactions/${week}`),
    tradedPicks: () => getJson(`${BASE}/league/${leagueId}/traded_picks`),
    drafts: () => getJson(`${BASE}/league/${leagueId}/drafts`),
    draftPicks: (draftId) => getJson(`${BASE}/draft/${draftId}/picks`),

    /**
     * The playoff brackets, as rows of games (docs/sleeper-data.md, "Playoff
     * brackets"). Both change as games are played: what comes back is the
     * bracket as of now.
     */
    winnersBracket: () => getJson(`${BASE}/league/${leagueId}/winners_bracket`),
    losersBracket: () => getJson(`${BASE}/league/${leagueId}/losers_bracket`),

    /**
     * One player's regular-season stats, keyed by week, or null when Sleeper
     * answers 404. Observed, not documented: shape-check before reading.
     */
    playerStats: (playerId, season) => getJson(playerWeeksUrl('stats', playerId, season)),

    /** One player's regular-season projections, keyed by week. Observed, not documented. */
    playerProjections: (playerId, season) => getJson(playerWeeksUrl('projections', playerId, season)),

    /** Sleeper's own idea of the current NFL week — used when nothing else says. */
    state: () => getJson(`${BASE}/state/nfl`),

    /**
     * The full NFL player dictionary (~15 MB). Cached through `playerCache`
     * because it changes slowly and re-downloading it every run would be rude
     * and slow. A cached list older than a day is fetched again.
     */
    players: ({ refresh = false } = {}) =>
      cachedPlayers({
        cache: playerCache,
        key: 'players-nfl',
        refresh,
        fetchFresh: () => getJson(PLAYERS_URL),
      }),
  };
}

export { SleeperError };
