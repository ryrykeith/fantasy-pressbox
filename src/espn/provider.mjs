/**
 * ESPN, behind the provider interface (docs/plans/espn-football.md §6).
 *
 * EXPERIMENTAL. Every response shape this reads is from docs/espn-data.md,
 * mostly "assumed", and none has been checked against a live league. Each
 * response passes its shape guard (src/espn/shape.mjs) before it is read.
 *
 * Built like src/sleeper/provider.mjs:
 *   - the descriptor (`espnProvider`): what ESPN is and can do, plus the pure
 *     `normalizeWeek` that reading saved history needs without a client;
 *   - an instance (`fromConfig`, `forClient`): the descriptor bound to a
 *     client for one league, which fetches.
 *
 * Two routes (ESPN_ROUTE, config.league.route):
 *   - import, the default: the operator saves ESPN's pages from their own
 *     browser and `import-espn` reads them (src/espn/import.mjs). The
 *     instance (`importInstance`) reads only what was saved under the league
 *     folder's data/ and NEVER contacts ESPN, for openLeague, fetchWeek and
 *     currentWeek alike. No cookie is read.
 *   - fetch, an opt-in: the client asks ESPN's servers (`instance`).
 *
 * The pipeline never imports this file: src/providers.mjs is the only door.
 */
import { createClient, EspnError } from './client.mjs';
import {
  EspnImportError,
  MAX_IMPORT_BYTES,
  importInstructions,
  importedPlayers,
  classifySaved,
  importedWeekBundle,
  latestScoringPeriod,
  leaguePageFreshness,
  parseSavedFile,
  leagueAsOf,
  readSavedFiles,
  savedEspnBundles as savedBundlesOf,
  savedPagesReport,
  savedPagesWeek,
  staleLeagueError,
  staleLeagueNotice,
} from './import.mjs';
import { normalizeLeague, normalizePlayers, normalizeTeams, normalizeWeek, withRosteredPlayers } from './normalize.mjs';
import { guardSeason } from './shape.mjs';
import { LEAGUE_VIEWS, TRANSACTION_VIEWS, WEEK_VIEWS, espnImportLinks } from './urls.mjs';

const NAME = 'espn';
const DISPLAY_NAME = 'ESPN';

/** ESPN_ROUTE when .env has none (src/config.mjs, DEFAULT_ESPN_ROUTE). */
const DEFAULT_ROUTE = 'import';

/** The season ESPN is asked about: LEAGUE_SEASON. The client refuses a missing one, naming the key. */
const seasonOf = (config) => config?.league?.season ?? config?.season ?? null;

/**
 * A season's league as its saved page and week pages show it, `{ league,
 * teams }`, or null when that league's page is not saved for the season.
 */
function readSavedLeague({ store, leagueId, season, declaredFormatType }) {
  const saved = store.loadImportedLeague(season);
  if (!saved?.body || String(saved.leagueId) !== leagueId) return null;
  const bundles = savedBundlesOf({ store, season });
  const latest = latestScoringPeriod({ league: saved.body, bundles, seen: saved.seenScoringPeriod ?? null });
  const body = leagueAsOf(saved.body, latest);
  return {
    league: normalizeLeague({ mSettings: body, mDraftDetail: body }, { leagueId, declaredFormatType }),
    teams: normalizeTeams({ mTeam: body, mRoster: body, mSettings: body }),
  };
}

/**
 * Binds the descriptor to a client. `league` is the League this client
 * covers, when the caller already has it; openLeague sets it otherwise.
 * An import source (createImportSource) gets the import instance instead.
 */
function instance(client, { config = null, league = null } = {}) {
  if (client?.route === 'import') return importInstance(client, { config, league });
  let current = league;
  return {
    ...espnProvider,
    client,

    /**
     * → { league, teams, players, draftCapital }. draftCapital is null: ESPN
     * reports no traded future picks (plan §6; doc, "Draft picks").
     */
    async openLeague({ refreshPlayers = false } = {}) {
      const body = await client.league(LEAGUE_VIEWS);
      current = normalizeLeague(
        { mSettings: body, mDraftDetail: body },
        { leagueId: client.leagueId, declaredFormatType: config?.leagueFormat ?? null },
      );
      const teams = normalizeTeams({ mTeam: body, mRoster: body, mSettings: body });
      const players = withRosteredPlayers(normalizePlayers(await client.players({ refresh: refreshPlayers })), body);
      return { league: current, teams, players, draftCapital: null };
    },

    /**
     * One week as ESPN reports it, saved as is (the caller adds `provider`).
     * Two requests: the week's matchups with settings, and its transactions.
     * Nothing in either carries a cookie.
     */
    async fetchWeek(week) {
      const [matchups, transactions] = await Promise.all([
        client.league(WEEK_VIEWS, { week }),
        client.league(TRANSACTION_VIEWS, { week }),
      ]);
      return {
        fetchedAt: new Date().toISOString(),
        leagueId: current?.id ?? (client.leagueId === undefined ? null : String(client.leagueId)),
        week,
        matchups,
        transactions,
      };
    },

    /**
     * ESPN's current week: the League's (the league's scoring period, capped
     * at the final one), else the season endpoint's current scoring period.
     */
    async currentWeek({ league: known = current } = {}) {
      let week = known?.currentWeek ?? null;
      if (!week) week = guardSeason(await client.seasonInfo()).currentScoringPeriod.id;
      return { week, source: `${DISPLAY_NAME} (current week)` };
    },
  };
}

/**
 * Where an imported league is read from: the league folder's data/, through
 * the store. It stands where a client would (`instance.client`), so a caller
 * that wraps "the client" again (providerInstance) gets the import instance
 * back, never a fetching one. It has no fetch and no cookies.
 *
 * The store is the caller's: the CLI passes the file store, and anything
 * without a disk passes a memory store (src/storeCore.mjs).
 */
export function createImportSource({ leagueId, season, store }) {
  if (!leagueId) throw new EspnError('No ESPN league ID configured. Set ESPN_LEAGUE_ID in .env.');
  if (!/^\d{4}$/.test(String(season ?? ''))) {
    throw new EspnError('No ESPN season configured. Set LEAGUE_SEASON in .env (a four-digit year).');
  }
  return Object.freeze({
    route: 'import',
    leagueId: String(leagueId),
    seasonId: Number(season),
    season: String(season),
    store,
  });
}

/** Every saved ESPN week bundle for the season, oldest week first. */
function savedEspnBundles(source) {
  return savedBundlesOf({ store: source.store, season: source.season });
}

/** The refusal for anything not yet imported: what to save, and the command. */
function notImported(source, what, { week = null } = {}) {
  return new EspnImportError(
    `${what} has not been imported yet.\n\n${importInstructions({ leagueId: source.leagueId, season: source.season, week })}`,
  );
}

/**
 * The import route's instance. Reads only what `import-espn` saved:
 * import/<season>/league.json and the raw week bundles. Nothing here calls
 * fetch, and no cookie is read.
 */
function importInstance(source, { config = null, league = null } = {}) {
  let current = league;
  return {
    ...espnProvider,
    client: source,
    route: 'import',

    /**
     * → { league, teams, players, draftCapital } from the saved league page.
     * The League's current week and last scored week come from the latest
     * scoring period any saved page shows (latestScoringPeriod). Players come
     * from the saved rosters and lineups (importedPlayers). `refreshPlayers`
     * means nothing here: there is no player list to download.
     *
     * A league page saved at an earlier period than the latest saved page is
     * refused (EspnStaleLeagueError): its standings and rosters would sit
     * beside newer weeks' scores. Only `allowStaleLeague` (doctor, and
     * import-espn's own report) opens it anyway, to say so.
     */
    async openLeague({ allowStaleLeague = false } = {}) {
      const saved = source.store.loadImportedLeague(source.season);
      if (!saved?.body) throw notImported(source, `The ESPN league (${source.leagueId}, ${source.season})`);
      const bundles = savedEspnBundles(source);
      const seen = saved.seenScoringPeriod ?? null;
      const freshness = leaguePageFreshness({ league: saved.body, bundles, seen });
      if (freshness.stale && !allowStaleLeague) {
        throw staleLeagueError({ leagueId: source.leagueId, season: source.season, freshness });
      }
      const latest = latestScoringPeriod({ league: saved.body, bundles, seen });
      const body = leagueAsOf(saved.body, latest);
      current = normalizeLeague(
        { mSettings: body, mDraftDetail: body },
        { leagueId: source.leagueId, declaredFormatType: config?.leagueFormat ?? null },
      );
      const teams = normalizeTeams({ mTeam: body, mRoster: body, mSettings: body });
      const players = importedPlayers({ league: saved.body, bundles });
      return { league: current, teams, players, draftCapital: null };
    },

    /**
     * The imported week, as fetchWeek on the fetch route returns it. A week
     * not imported is refused, naming the addresses to save.
     */
    async fetchWeek(week) {
      const bundle = source.store.loadRaw(source.season, week);
      if (bundle?.provider !== NAME || !bundle.matchups) throw notImported(source, `Week ${week}`, { week });
      const { provider, ...rest } = bundle;
      return rest;
    },

    /**
     * The scoring period each saved page is from, for doctor:
     * → { league: { period, importedAt } | null, weeks: [{ week, matchupsPeriod,
     *   transactionsPeriod }], latestPeriod, stale, latestFrom }.
     * `transactionsPeriod` is null when that week's transactions page was not imported.
     */
    savedPages() {
      return savedPagesReport({ store: source.store, season: source.season });
    },

    /**
     * When the saved league page is behind (leaguePageFreshness), what
     * import-espn prints: both periods, then every address for `week`'s
     * routine with the import command. Null when the league page is current.
     */
    staleLeagueNotice({ week = null } = {}) {
      const saved = source.store.loadImportedLeague(source.season);
      if (!saved?.body) return null;
      const bundles = savedEspnBundles(source);
      const freshness = leaguePageFreshness({ league: saved.body, bundles, seen: saved.seenScoringPeriod ?? null });
      if (!freshness.stale) return null;
      const routineWeek = week ?? (bundles.length ? Math.max(...bundles.map((b) => b.week)) : null);
      return staleLeagueNotice({ leagueId: source.leagueId, season: source.season, freshness, week: routineWeek });
    },

    /** The League's current week, else the latest scoring period any saved page shows. */
    async currentWeek({ league: known = current } = {}) {
      let week = known?.currentWeek ?? null;
      if (!week) week = savedPagesWeek({ store: source.store, season: source.season });
      if (!week) throw notImported(source, `The ESPN league (${source.leagueId}, ${source.season})`);
      return { week, source: `${DISPLAY_NAME} (the latest saved page)` };
    },

    /**
     * Reads saved files (`[{ file, text }]`), checks every one, then saves
     * them under the league folder's data/: the league page as the imported
     * league, a week's pages as that week's raw bundle tagged `espn`.
     * Nothing is saved unless every file passes.
     *
     * A week imported without its transactions file keeps the transactions
     * an earlier import of that week saved; with none, they are unavailable
     * (`transactions: null`). A transactions file alone needs the week's
     * matchups saved already.
     *
     * → { leaguePath, rawPath, week, transactionsUnavailable, files }
     */
    importFiles({ files, week = null, importedAt = new Date().toISOString() }) {
      const read = readSavedFiles(files, {
        leagueId: source.leagueId,
        season: source.season,
        week,
        declaredFormatType: config?.leagueFormat ?? null,
      });
      if (!read.league && !read.matchups && !read.transactions) {
        throw new EspnImportError(`No saved files were given.\n\n${importInstructions({ ...source, week })}`);
      }

      let bundle = null;
      if ((read.matchups || read.transactions) && !read.league && !source.store.loadImportedLeague(source.season)?.body) {
        throw new EspnImportError(
          `The league page has not been imported, and a week cannot be read without it (its teams and settings). ` +
            `Import it with the week's files.\n\n${importInstructions({ ...source, week })}`,
        );
      }
      if (read.matchups || read.transactions) {
        const earlier = source.store.loadRaw(source.season, week);
        const earlierEspn = earlier?.provider === NAME ? earlier : null;
        const matchups = read.matchups ?? earlierEspn?.matchups ?? null;
        if (!matchups) {
          throw new EspnImportError(
            `${read.files.transactions} is week ${week}'s transactions, but week ${week}'s matchups have not been ` +
              `imported. Import them together.\n\n${importInstructions({ ...source, week })}`,
            { file: read.files.transactions },
          );
        }
        bundle = {
          provider: NAME,
          ...importedWeekBundle({
            leagueId: source.leagueId,
            week,
            matchups,
            transactions: read.transactions ?? earlierEspn?.transactions ?? null,
            importedAt,
          }),
        };
      }

      // The furthest period any league page has shown is kept, so replacing
      // the page with an older save never moves the season backwards.
      const previous = read.league ? source.store.loadImportedLeague(source.season) : null;
      const leaguePath = read.league
        ? source.store.saveImportedLeague(source.season, {
            provider: NAME,
            importedAt,
            leagueId: source.leagueId,
            seenScoringPeriod: latestScoringPeriod({
              league: read.league,
              seen: previous?.seenScoringPeriod ?? previous?.body?.scoringPeriodId ?? null,
            }),
            body: read.league,
          })
        : null;
      const rawPath = bundle ? source.store.saveRaw(source.season, week, bundle) : null;
      return {
        leaguePath,
        rawPath,
        week: bundle ? week : null,
        transactionsUnavailable: bundle ? bundle.transactions === null : false,
        files: read.files,
      };
    },
  };
}

export const espnProvider = Object.freeze({
  name: NAME,
  displayName: DISPLAY_NAME,
  // Unchecked against a live league (docs/espn-data.md).
  experimental: true,
  capabilities: Object.freeze({
    futurePicks: false,
    taxi: false,
    guillotine: false,
    // ESPN reports no last scored week. The League's lastScoredWeek follows
    // plan risk R6 instead: a week is settled once the league's current
    // scoring period is past it (src/espn/normalize.mjs; doc, "Working out
    // the week"), so a week still being played is never settled.
    lastScoredWeek: true,
    // No season potential points figure appears in either client (open question 23).
    seasonPotentialPoints: false,
    // No source shows ESPN supplying an age or a birth date (open question 10).
    playerAge: false,
    // members[].displayName is read by neither client (open question 27).
    managerNames: false,
    // No ESPN defaults table, so no setting can be called ordinary or unusual (open question 5).
    scoringDefaults: false,
    // Per-player NFL stats and projections are read from Sleeper only; no
    // ESPN source for them is read in this version.
    playerStats: false,
    playerProjections: false,
    // No ESPN source for a playoff bracket is read in this version, so an ESPN
    // league gets no bracket at all rather than an empty one.
    brackets: false,
  }),
  // A league has one ID for every season; the season is asked for beside it.
  keepsLeagueId: true,
  // FantasyCalc's espnId (task 6.1 keys market values by it).
  playerIdSpace: 'espn',

  /** The largest saved file the import reads, in bytes: the CLI checks it before reading one. */
  importMaxBytes: MAX_IMPORT_BYTES,

  /**
   * The addresses to save for the import route: exactly the requests the
   * fetch route makes (src/espn/urls.mjs, espnImportLinks).
   */
  importLinks({ leagueId, season, weeks = [] }) {
    return espnImportLinks({ leagueId, season, weeks });
  },

  /** The import route's instructions as text: the addresses and the command. */
  importInstructions({ leagueId, season, week = null }) {
    return importInstructions({ leagueId, season, week });
  },

  /**
   * An instance for the league in `config.league`: `{ id, season, route,
   * secrets }`. The route decides which: import (the default, also when
   * absent) reads only saved files, through `store`, which it requires; fetch
   * asks ESPN with the cookies.
   */
  fromConfig(config, { store = null } = {}) {
    const id = config?.league?.id ?? '';
    if (!id) {
      throw new EspnError("No ESPN league ID configured. Set ESPN_LEAGUE_ID in the league folder's .env, or run init.");
    }
    if ((config.league.route ?? DEFAULT_ROUTE) === 'import') {
      // Never reads config.league.secrets: the import route needs no cookies.
      if (!store) throw new EspnError('The ESPN import route reads saved pages through a store, and none was given.');
      return importInstance(createImportSource({ leagueId: id, season: seasonOf(config), store }), { config });
    }
    return instance(
      createClient({
        leagueId: id,
        season: seasonOf(config),
        playerCache: config.playerCache ?? null,
        secrets: config.league.secrets ?? {},
      }),
      { config },
    );
  },

  /**
   * An instance around a client that already exists: a test's stand-in, or an
   * earlier openLeague's. An import source gives the import instance.
   */
  forClient(client, { config = null, league = null } = {}) {
    return instance(client, { config, league });
  },

  /**
   * The League with this ID, for setup's confirmation. A private league needs
   * its cookies (`secrets`: ESPN_S2 and ESPN_SWID), and ESPN needs the season.
   * Nothing is written: the player list, the one thing the client caches, is
   * not fetched.
   */
  async lookupLeague({ id, season = null, secrets = {}, declaredFormatType = null } = {}) {
    const client = createClient({ leagueId: id, season, secrets });
    const body = await client.league(['mSettings', 'mDraftDetail']);
    return normalizeLeague({ mSettings: body, mDraftDetail: body }, { leagueId: id, declaredFormatType });
  },

  /**
   * The League a saved league page shows, for setup to show back. Reads the
   * text it is given and nothing else: no request, no cookie, nothing saved.
   * The page must be the league address's, for this league and season.
   */
  readImportedLeague({ file, text, leagueId, season, declaredFormatType = null }) {
    const body = parseSavedFile(text, { file });
    if (classifySaved(body, { file }) !== 'league') {
      throw new EspnImportError(
        `${file} is not the league page. Save the league address (the first one listed) and give that file.`,
        { file },
      );
    }
    readSavedFiles([{ file, text }], { leagueId, season, declaredFormatType });
    return normalizeLeague({ mSettings: body, mDraftDetail: body }, { leagueId, declaredFormatType });
  },

  /**
   * The scoring period each saved page is from, and whether the league page is
   * stale, read from a store alone (no instance, no request). The import
   * route's status report (src/inspect.mjs) reads it.
   */
  readSavedPages({ store, season }) {
    return savedPagesReport({ store, season });
  },

  /**
   * What moving a league from `season` to `nextSeason` has to know
   * (src/nextSeason.mjs), in the shape sleeperProvider answers in. Read from
   * saved pages alone, on either route: ESPN is never asked. `current` and
   * `next` are null when that season's league page is not saved. The same ID
   * is the same league; no source shows ESPN linking two.
   */
  async lookupNextSeason({ store, leagueId, season, nextLeagueId, nextSeason, declaredFormatType = null }) {
    const read = (id, year) => readSavedLeague({ store, leagueId: id, season: year, declaredFormatType });
    const link =
      nextLeagueId === leagueId
        ? { status: 'linked', reason: null, skipped: [] }
        : {
            status: 'not-linked',
            reason: `${DISPLAY_NAME} keeps a league's ID from season to season, and ${nextLeagueId} is not league ${leagueId}.`,
            skipped: [],
          };
    return { current: read(leagueId, season), next: read(nextLeagueId, nextSeason), link, firstSeason: null };
  },

  /**
   * One season's League for its summary (src/seasonSummary.mjs), in the shape
   * sleeperProvider answers in, or null when that season's league page is not
   * saved. Read from saved pages alone, so it serves an ended season as well.
   * No documented view reports ESPN's bracket, so there is none.
   */
  async lookupSeason({ store, leagueId, season, declaredFormatType = null }) {
    const saved = readSavedLeague({ store, leagueId, season, declaredFormatType });
    return saved && { league: saved.league, brackets: null };
  },

  /**
   * Whether a League's season is over. ESPN reports no such status, so it is
   * over once its final week is scored: until then the current week is one
   * past the last scored one (normalizeLeague caps both at the final week).
   */
  seasonIsOver(league) {
    return Number.isInteger(league?.lastScoredWeek) && league.lastScoredWeek === league.currentWeek;
  },

  /** The week the saved pages put the league in, or null when nothing is imported. */
  readSavedPagesWeek({ store, season }) {
    return savedPagesWeek({ store, season });
  },

  /** A saved bundle as WeekData. Reads nothing but the bye table, and that only when a player has no points. */
  normalizeWeek(rawBundle, context = {}) {
    return normalizeWeek(rawBundle, context);
  },
});
