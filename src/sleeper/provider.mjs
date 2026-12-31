/**
 * Sleeper, behind the provider interface (docs/plans/espn-football.md §6).
 *
 * The pipeline never imports this file: it asks src/providers.mjs, the
 * registry, for the league's provider and calls the methods below. Everything
 * here hands back the shared shapes (League, Team, Player, WeekData,
 * DraftCapital); Sleeper's field names stay in src/sleeper/.
 *
 * Two layers:
 *   - the descriptor (`sleeperProvider`): what Sleeper is and can do, plus the
 *     pure `normalizeWeek`, which reading saved history needs without a client;
 *   - an instance (`fromConfig`, `forClient`): the descriptor bound to a
 *     client for one league, which fetches.
 */
import { createClient, SleeperError } from './client.mjs';
import {
  normalizeBrackets,
  normalizeLeague,
  normalizePlayers,
  normalizeTeams,
  normalizeTradedPicks,
  normalizeWeek,
} from './normalize.mjs';
import {
  PROJECTIONS_VIEW,
  STATS_VIEW,
  SleeperShapeError,
  checkedPlayerWeeks,
  normalizePlayerProjections,
  normalizePlayerStats,
} from './playerStats.mjs';

const NAME = 'sleeper';
const DISPLAY_NAME = 'Sleeper';

/** How a league's age is credited when Sleeper's chain of seasons supplied it. */
const HISTORY_SOURCE = "Sleeper (each season's previous_league_id)";

/** A chain longer than this is not a league's history but a loop Sleeper failed to close. */
const MAX_SEASONS = 50;

/** Sleeper writes "0", or nothing, for a league that was not renewed from another. */
const hasPrevious = (id) => id !== null && id !== undefined && id !== '' && String(id) !== '0';

/**
 * The seasons a league has run, by walking previous_league_id back from
 * `league` (a normalized League) until a season names none.
 *
 * → `{ firstSeason, seasons: [{ season, leagueId }], source }`, newest first,
 *   or `{ unavailable }` with the reason when the chain cannot be read: a
 *   link Sleeper does not know, a season out of order, a loop, or no
 *   connection. A failure is reported, never guessed past: a shorter chain
 *   would understate the league's age.
 *
 * With `until`, a league ID, the walk stops at the season that names that
 * league as its previous one, and the answer is `{ seasons, reached: true }`:
 * whether one league follows another does not depend on what came before both.
 * With `untilSeason`, a year, it stops the same way at that season's league,
 * which is then the last of `seasons`.
 */
async function walkSeasons(fetchLeague, league, { until = null, untilSeason = null } = {}) {
  const season = Number.parseInt(league?.season, 10);
  if (!Number.isInteger(season)) return { unavailable: `${DISPLAY_NAME} did not report this league's season.` };
  const seasons = [{ season, leagueId: league.id ?? null }];
  const seen = new Set([String(league.id)]);
  let previous = league.previousLeagueId;
  try {
    while (hasPrevious(previous)) {
      const id = String(previous);
      if (id === until) return { seasons, reached: true };
      const later = seasons.at(-1).season;
      if (seen.has(id) || seasons.length >= MAX_SEASONS) {
        return { unavailable: `${DISPLAY_NAME}'s chain of earlier seasons loops back on itself at league ${id}.` };
      }
      seen.add(id);
      const raw = await fetchLeague(id);
      if (!raw) {
        return {
          unavailable:
            `The ${later} league names ${id} as its previous season, and ${DISPLAY_NAME} has no league ` +
            'with that ID, so the earlier seasons cannot be counted.',
        };
      }
      const earlier = Number.parseInt(raw.season, 10);
      if (!Number.isInteger(earlier) || earlier >= later) {
        return {
          unavailable:
            `The ${later} league names ${id} as its previous season, and ${DISPLAY_NAME} reports that ` +
            `league's season as ${JSON.stringify(raw.season ?? null)}, which is not an earlier year.`,
        };
      }
      seasons.push({ season: earlier, leagueId: id });
      if (earlier === untilSeason) return { seasons, reached: true };
      previous = raw.previous_league_id;
    }
  } catch (error) {
    if (!(error instanceof SleeperError)) throw error;
    return { unavailable: `The league's earlier seasons could not be read: ${error.message}` };
  }
  return { firstSeason: seasons.at(-1).season, seasons, source: HISTORY_SOURCE };
}

/**
 * One player's season from the stats or projections endpoint, shape-checked:
 * `{ weeks }` (the saved subset, src/sleeper/playerStats.mjs), or
 * `{ unavailable }` with the reason when Sleeper could not be reached or
 * answered in a shape nobody has observed. Never zeros in place of an answer.
 */
async function playerWeeks(fetchWeeks, view, playerId, season) {
  try {
    return { weeks: checkedPlayerWeeks(view, await fetchWeeks(playerId, season)) };
  } catch (error) {
    if (!(error instanceof SleeperError) && !(error instanceof SleeperShapeError)) throw error;
    return { unavailable: error.message };
  }
}

/** Is `week` at or after the league's first playoff week? Not when either is unknown. */
function isPlayoffWeek(league, week) {
  const start = league?.playoffWeekStart;
  return Number.isInteger(start) && Number.isInteger(week) && week >= start;
}

/** A normalized League, tagged with the provider it came from. */
function leagueFrom(rawLeague, { declaredFormatType = null } = {}) {
  return { ...normalizeLeague(rawLeague, { declaredFormatType }), provider: NAME };
}

/**
 * Binds the descriptor to a client.
 *
 * `league` is the League this client covers, when it is already known (a
 * caller that opened it earlier); openLeague sets it otherwise. fetchWeek
 * stamps its id into the saved bundle, as every bundle has always carried.
 */
function instance(client, { config = null, league = null } = {}) {
  let current = league;
  return {
    ...sleeperProvider,
    client,

    /** → { league, teams, players, draftCapital } */
    async openLeague({ refreshPlayers = false } = {}) {
      const [rawLeague, users, rosters, tradedPicks] = await Promise.all([
        client.league(),
        client.users(),
        client.rosters(),
        client.tradedPicks(),
      ]);
      // Normalized once per run (src/league/players.mjs): the file is around
      // 12,000 players, and nothing past src/sleeper/ reads Sleeper's field names.
      const players = normalizePlayers(await client.players({ refresh: refreshPlayers }));
      current = leagueFrom(rawLeague, { declaredFormatType: config?.leagueFormat ?? null });
      return {
        league: current,
        teams: normalizeTeams({ rosters, users }),
        players,
        draftCapital: { tradedPicks: normalizeTradedPicks(tradedPicks) },
      };
    },

    /**
     * One week as Sleeper reports it, saved as is. The caller adds `provider`.
     *
     * A playoff week also keeps both brackets as they stood when it was
     * fetched: they fill in as games are played, so each week holds its own
     * state of them. A week before the playoffs asks for neither.
     */
    async fetchWeek(week) {
      const playoffs = isPlayoffWeek(current, week);
      const [matchups, transactions, winnersBracket, losersBracket] = await Promise.all([
        client.matchups(week),
        client.transactions(week),
        playoffs ? client.winnersBracket() : null,
        playoffs ? client.losersBracket() : null,
      ]);
      return {
        fetchedAt: new Date().toISOString(),
        leagueId: current?.id ?? client.leagueId ?? null,
        week,
        matchups,
        transactions,
        ...(playoffs ? { winnersBracket, losersBracket } : {}),
      };
    },

    /**
     * The seasons this league has run (walkSeasons): one request per earlier
     * season, none for a league that was not renewed. The caller caches it
     * (src/pipeline.mjs#readLeagueHistory).
     */
    leagueHistory({ league: known = current } = {}) {
      return walkSeasons((id) => client.leagueById(id), known);
    },

    /**
     * One player's regular-season stats (or projections) for `season`, as the
     * store keeps them: `{ weeks }` or `{ unavailable }` (playerWeeks). The
     * caller caches it (src/pipeline.mjs#readPlayerStats, readPlayerProjections).
     */
    fetchPlayerStats(playerId, season) {
      return playerWeeks(client.playerStats, STATS_VIEW, playerId, season);
    },
    fetchPlayerProjections(playerId, season) {
      return playerWeeks(client.playerProjections, PROJECTIONS_VIEW, playerId, season);
    },

    /**
     * Sleeper's own idea of the current week: the league's, else the NFL
     * state's. Null when neither says.
     */
    async currentWeek({ league: known = current } = {}) {
      let week = known?.currentWeek ?? null;
      if (!week) {
        const state = await client.state();
        week = state?.week ?? null;
      }
      return { week, source: `${DISPLAY_NAME} (current week)` };
    },
  };
}

export const sleeperProvider = Object.freeze({
  name: NAME,
  displayName: DISPLAY_NAME,
  experimental: false,
  capabilities: Object.freeze({
    futurePicks: true,
    taxi: true,
    guillotine: true,
    lastScoredWeek: true,
    seasonPotentialPoints: true,
    playerAge: true,
    managerNames: true,
    scoringDefaults: true,
    // Per-player NFL stats and projections, from endpoints Sleeper does not
    // document (docs/sleeper-data.md, "Observed, not documented").
    playerStats: true,
    playerProjections: true,
    // The winners and losers brackets (docs/sleeper-data.md, "Playoff brackets").
    brackets: true,
  }),
  // Each season of a renewed league is a new league with its own ID.
  keepsLeagueId: false,
  // FantasyCalc keys its players by Sleeper ID.
  playerIdSpace: 'sleeper',

  /** An instance for the league in `config.league`; refuses a missing ID, naming the fix. */
  fromConfig(config) {
    const id = config?.league?.id ?? config?.leagueId ?? '';
    if (!id) {
      throw new SleeperError(
        'No Sleeper league ID configured. Set SLEEPER_LEAGUE_ID in the league folder\'s .env, or run init.',
      );
    }
    return instance(createClient({ leagueId: id, playerCache: config.playerCache ?? null }), { config });
  },

  /**
   * An instance around a client that already exists: a test's stand-in, or
   * a caller that holds the client from an earlier openLeague.
   */
  forClient(client, { config = null, league = null } = {}) {
    return instance(client, { config, league });
  },

  /** The League with this ID, for setup's confirmation. Sleeper needs no secrets. */
  async lookupLeague({ id, declaredFormatType = null } = {}) {
    const raw = await createClient({ leagueId: id }).league();
    return leagueFrom(raw, { declaredFormatType });
  },

  /** The seasons the League `league` has run (walkSeasons), for setup to show. */
  lookupLeagueHistory({ league }) {
    const client = createClient({ leagueId: league.id });
    return walkSeasons((id) => client.leagueById(id), league);
  },

  /**
   * What moving from league `leagueId` to league `nextLeagueId` has to know
   * (src/nextSeason.mjs), read from Sleeper and saved nowhere:
   *
   * → `{ current, next, link, firstSeason }`. `current` and `next` are each
   *   `{ league, teams }`, or null when Sleeper has no such league. `link` is
   *   `{ status, reason, skipped }`: 'linked' when the new league's chain of
   *   earlier seasons reaches the current one (`skipped` lists the seasons
   *   between them), 'not-linked' when the whole chain was read and does not,
   *   'unknown' when it could not be read. `firstSeason` is the current
   *   league's oldest season, asked for only when the two are not linked, and
   *   null when it was not asked for or could not be read.
   *
   * `clientFor(leagueId)` makes the client for a league: a test's stand-in.
   */
  async lookupNextSeason({
    leagueId,
    nextLeagueId,
    declaredFormatType = null,
    clientFor = (id) => createClient({ leagueId: id }),
  }) {
    const read = async (id) => {
      const client = clientFor(id);
      const raw = await client.leagueById(id);
      if (!raw) return null;
      const [users, rosters] = await Promise.all([client.users(), client.rosters()]);
      return { league: leagueFrom(raw, { declaredFormatType }), teams: normalizeTeams({ rosters, users }) };
    };
    const [current, next] = await Promise.all([read(leagueId), read(nextLeagueId)]);
    if (!next) return { current, next, link: { status: 'unknown', reason: null, skipped: [] }, firstSeason: null };

    const byId = (id) => clientFor(id).leagueById(id);
    const walked = await walkSeasons(byId, next.league, { until: leagueId });
    if (walked.reached) {
      return { current, next, link: { status: 'linked', reason: null, skipped: walked.seasons.slice(1) }, firstSeason: null };
    }
    const history = current ? await walkSeasons(byId, current.league) : null;
    const link = walked.unavailable
      ? { status: 'unknown', reason: walked.unavailable, skipped: [] }
      : {
          status: 'not-linked',
          reason: `${DISPLAY_NAME} does not list league ${leagueId} among the earlier seasons of league ${nextLeagueId}.`,
          skipped: [],
        };
    return { current, next, link, firstSeason: history?.firstSeason ?? null };
  },

  /**
   * The League `leagueId` and, once its season is over, its winners bracket,
   * for its season summary (src/seasonSummary.mjs): `{ league, brackets }`, or
   * null when Sleeper has no such league. Saved nowhere. `brackets` is null
   * while the season is under way and in a league with no playoffs.
   *
   * `clientFor(leagueId)` makes the client: a test's stand-in.
   */
  async lookupSeason({ leagueId, declaredFormatType = null, clientFor = (id) => createClient({ leagueId: id }) }) {
    const client = clientFor(leagueId);
    const raw = await client.leagueById(leagueId);
    if (!raw) return null;
    const league = leagueFrom(raw, { declaredFormatType });
    const ask = sleeperProvider.seasonIsOver(league) && !league.noPlayoffs;
    return { league, brackets: ask ? normalizeBrackets({ winnersBracket: await client.winnersBracket() }) : null };
  },

  /**
   * Which league an earlier season of league `leagueId` was, read from Sleeper
   * and saved nowhere: `{ current, leagueId, seasons, unavailable }`.
   *
   * `current` is the League `leagueId`, or null when Sleeper has none.
   * `leagueId` is `season`'s league ID: `knownId` when the caller has it on
   * file, else the one the chain of previous_league_id reaches, or null.
   * `seasons` is the years the chain gave, newest first, and `unavailable` the
   * reason it could not be read to its end. The chain is walked only for a
   * season before the current one, and no further back than that season.
   */
  async lookupEarlierSeason({ leagueId, season, knownId = null, clientFor = (id) => createClient({ leagueId: id }) }) {
    const byId = (id) => clientFor(id).leagueById(id);
    const raw = await byId(leagueId);
    if (!raw) return { current: null, leagueId: null, seasons: [], unavailable: null };
    const current = leagueFrom(raw);
    const found = (id, seasons, unavailable = null) => ({ current, leagueId: id, seasons, unavailable });
    if (knownId || Number(season) >= Number(current.season)) return found(knownId, [Number(current.season)]);
    const walked = await walkSeasons(byId, current, { untilSeason: Number(season) });
    const seasons = (walked.seasons ?? []).map((entry) => entry.season);
    return found(walked.reached ? walked.seasons.at(-1).leagueId : null, seasons, walked.unavailable ?? null);
  },

  /** Whether a League's season is over, by Sleeper's own status. Null when it gives none. */
  seasonIsOver(league) {
    return league?.status ? league.status === 'complete' : null;
  },

  /** A saved bundle as WeekData. Pure: reads nothing, fetches nothing. */
  normalizeWeek(rawBundle, context = {}) {
    return normalizeWeek(rawBundle, context);
  },

  /** A saved stats record as week-by-week player facts (src/sleeper/playerStats.mjs). Pure. */
  normalizePlayerStats(saved, options) {
    return normalizePlayerStats(saved, options);
  },

  /** A saved projections record as week-by-week projections. Pure. */
  normalizePlayerProjections(saved, options) {
    return normalizePlayerProjections(saved, options);
  },
});
