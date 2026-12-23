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

/**
 * One GET, retried. The error it finally throws keeps its wording and carries
 * what the website needs to tell failures apart: `status` is the HTTP status
 * of the last error answer Sleeper gave (429, 503, ...), and `code` is
 * 'rate-limited' when that answer was a 429, or 'unreachable' when no answer
 * came at all. Any other HTTP error has a status and no code.
 */
async function getJson(url, { retries = 2 } = {}) {
  let lastError;
  let answered = false;
  let lastStatus = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      let response;
      try {
        response = await fetch(url, { headers: { accept: 'application/json' } });
      } catch (error) {
        lastError = error;
        if (attempt < retries) await sleep(500 * (attempt + 1));
        continue;
      }
      answered = true;
      lastStatus = response.ok ? null : response.status;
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
  const error = new SleeperError(
    `Could not reach Sleeper (${url}). Check your internet connection. ${lastError?.message ?? ''}`.trim(),
  );
  if (!answered) error.code = 'unreachable';
  else if (lastStatus !== null) {
    error.status = lastStatus;
    if (lastStatus === 429) error.code = 'rate-limited';
  }
  throw error;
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

/**
 * The calls the rooting report needs (src/sleeper/rooting.mjs), which start
 * from a person rather than a league, so they cannot go through createClient.
 * Every league call takes its league ID. The same getJson as above: its
 * retries, its 429 handling, and null for a 404.
 *
 * `user` answers null for a name Sleeper does not know: Sleeper says HTTP 200
 * with a null body for it (observed 2026-12-23), and 404 is read as null too.
 * The user object also carries private fields (email, phone, real_name,
 * token); callers read user_id and display_name only.
 *
 * `players` fetches the whole player file every time: the caller puts it
 * behind a playerCache.
 */
export function createAccountClient() {
  const id = (value) => encodeURIComponent(String(value));
  return {
    state: () => getJson(`${BASE}/state/nfl`),
    user: (username) => getJson(`${BASE}/user/${id(username)}`),
    userLeagues: (userId, season) => getJson(`${BASE}/user/${id(userId)}/leagues/nfl/${id(season)}`),
    league: (leagueId) => getJson(`${BASE}/league/${id(leagueId)}`),
    users: (leagueId) => getJson(`${BASE}/league/${id(leagueId)}/users`),
    rosters: (leagueId) => getJson(`${BASE}/league/${id(leagueId)}/rosters`),
    matchups: (leagueId, week) => getJson(`${BASE}/league/${id(leagueId)}/matchups/${id(week)}`),
    winnersBracket: (leagueId) => getJson(`${BASE}/league/${id(leagueId)}/winners_bracket`),
    losersBracket: (leagueId) => getJson(`${BASE}/league/${id(leagueId)}/losers_bracket`),
    players: () => getJson(PLAYERS_URL),
  };
}

export { SleeperError };
