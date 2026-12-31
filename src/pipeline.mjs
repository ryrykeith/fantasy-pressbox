/**
 * The run order every command shares:
 *
 *   fetch → normalize → snapshot → analyze → build prompt → (generate) → validate → render
 *
 * Each step is a separate module. This file is only the sequence.
 */
import { futurePickOwnership, isFuturePick } from './league/draftCapital.mjs';
import { DEFAULT_PROVIDER, openProvider, providerDisplayName, providerInstance, providerOf } from './providers.mjs';
import { projectDraftOrder, projectedDraftSeason } from './analysis/draftOrder.mjs';
import { isProjectableDraftOrder, noPlayoffsDraftOrderReason } from './rookieDraft.mjs';
import { analyzeWeek, wasBestBall, withLegalBenchPain, withoutLineupJudgements } from './analysis/week.mjs';
import { buildEliminationLedger } from './analysis/elimination.mjs';
import { buildDangerBoard } from './analysis/danger.mjs';
import { buildFaabMarket, weekBids } from './analysis/faab.mjs';
import { enrichTransactions, sideRosterIds } from './analysis/transactions.mjs';
import { buildRosterWindow } from './analysis/rosterWindow.mjs';
import { buildPickCapital, pickCapitalSeasons } from './analysis/pickCapital.mjs';
import { bestBallStarters } from './analysis/bestBallStarters.mjs';
import { byeWeekTableSource, upcomingByeExposure } from './analysis/byeExposure.mjs';
import { buildStrength } from './analysis/strength.mjs';
import { seasonAvailability } from './analysis/availability.mjs';
import { contingentRole, depthChartAbove, restOfSeasonProjection } from './analysis/projectedRole.mjs';
import { LEAGUE_FIRST_SEASON_KEY, resolveStrengthChoice } from './settings.mjs';
import {
  MARKET_ID_SPACES,
  MarketValuesError,
  fetchMarketValues,
  marketValueQuery,
  normalizeMarketValues,
  snapshotIdSpace,
} from './fantasycalc/client.mjs';
import { capabilityGap, hasEliminations, hasFutureDraftCapital, hasMatchups } from './format.mjs';
import {
  marketSavedDuring,
  namesAsOfWeek,
  nflTeamsInWeek,
  otherNamesThrough,
  playersAsOfWeek,
  recordsThrough,
  teamsAsOfWeek,
  undoPickTrades,
  withoutInjuryTags,
} from './asOfWeek.mjs';
import { nearestReceptionRate, receptionRateLabel } from './receptionScoring.mjs';

/**
 * The season's bye-week table from the loaded assets. A step reads it only
 * when it needs it, so a caller that never reaches one (a Sleeper week) may
 * leave `assets` out; one that does is told what to pass.
 */
function byeTable(assets, season) {
  if (!assets) throw new Error('This step needs the shipped bye-week table: pass assets, loadAssets(readText) (src/assets.mjs).');
  return assets.byeWeekTable(season);
}

/** Are teams knocked out of this league, by its format and its provider's capabilities? */
const eliminates = (league) => hasEliminations(league.format, providerOf(league).capabilities);

/** Does this league hold future draft capital, by its format and its provider's capabilities? */
const holdsFutureDraftCapital = (league) => hasFutureDraftCapital(league.format, providerOf(league).capabilities);

/**
 * The league, opened through its provider. A provider with an import route
 * refuses a saved league page older than its saved week pages (ESPN under
 * ESPN_ROUTE=import), so no edition is built from stale standings and rosters.
 * `allowStaleLeague` opens it anyway, for the commands that only report on it
 * (doctor, import-espn); no edition passes it.
 *
 * `store` is where this league's history lives (src/storeCore.mjs). The caller
 * makes it: the CLI passes the file store, the browser a memory store.
 *
 * `assets` is the package's shipped text (src/assets.mjs, loadAssets): the
 * prompts and the season's bye-week table. It travels with the league in the
 * returned context, so each step below that needs a table reads it from there.
 */
export async function openLeague(config, { store, assets, refreshPlayers = false, allowStaleLeague = false } = {}) {
  if (!store) throw new Error('openLeague needs a store: pass the file store or a memory store (src/storeCore.mjs).');
  // The league's provider (src/providers.mjs), bound to this league. Nothing
  // past it reads a provider's own field names.
  const provider = openProvider(config, { store });
  const { league, teams, players, draftCapital } = await provider.openLeague({ refreshPlayers, allowStaleLeague });

  return {
    provider,
    // The provider's client, for the callers that have not moved to the
    // provider yet.
    client: provider.client,
    store,
    assets,
    league,
    teams,
    players,
    // The settings the league was opened with travel with it. Every step below
    // is called as `step({ ...ctx, ... })`, and some of them — the elimination
    // ledger's declared source, for one — need a setting rather than a fact
    // about the league.
    config,
    draftCapital,
  };
}

/** How a league's age is credited when the operator declared it. */
export const DECLARED_HISTORY_SOURCE = `${LEAGUE_FIRST_SEASON_KEY} in the league's .env`;

/**
 * How long the league itself has existed, apart from this publication:
 * `{ firstSeason, seasonNumber, source }`, or `{ unavailable }` with the
 * reason it is not known. `seasonNumber` is 1 in the league's first season.
 *
 * LEAGUE_FIRST_SEASON (`config.leagueFirstSeason`) wins, for a league that was
 * recreated rather than renewed or a provider that reports no earlier seasons.
 * Otherwise the provider's `leagueHistory` walks the league's earlier seasons
 * once, and the answer is cached in the store (league-history/<season>/) for
 * every later edition of the season; a cached walk for another league ID is
 * walked again. A walk that fails is not cached, so the next edition tries
 * again. A provider without `leagueHistory` (ESPN) is unavailable.
 *
 * `provider` is openLeague's; a caller holding only a `client` gets the
 * league's provider wrapped around it.
 */
export async function readLeagueHistory({ provider = null, client = null, store, league, config = null }) {
  const season = Number.parseInt(league.season, 10);
  if (!Number.isInteger(season)) {
    return { unavailable: "The league's season is not known, so neither is how many seasons it has run." };
  }
  const view =(firstSeason, source) => ({ firstSeason, seasonNumber: season - firstSeason + 1, source });

  const declared = config?.leagueFirstSeason ?? null;
  if (declared !== null) {
    if (declared > season) {
      throw new Error(
        `${LEAGUE_FIRST_SEASON_KEY} in .env is ${declared}, after this league's ${league.season} season. ` +
          "Set it to the year of the league's first season, or remove the line.",
      );
    }
    return view(declared, DECLARED_HISTORY_SOURCE);
  }

  const saved = store.loadLeagueHistory(league.season);
  if (saved && saved.leagueId === (league.id ?? null)) return view(saved.firstSeason, saved.source);

  const instance = providerInstance({ provider, client, league, config });
  if (typeof instance.leagueHistory !== 'function') {
    return {
      unavailable:
        `${instance.displayName} does not report a league's earlier seasons, so how long this league has run ` +
        `is not known. ${LEAGUE_FIRST_SEASON_KEY} in the league's .env can say.`,
    };
  }
  const walked = await instance.leagueHistory({ league });
  if (walked.unavailable) return { unavailable: walked.unavailable };

  const history = view(walked.firstSeason, walked.source);
  store.saveLeagueHistory(league.season, {
    leagueId: league.id ?? null,
    season,
    ...history,
    seasons: walked.seasons,
    walkedAt: new Date().toISOString(),
  });
  return history;
}

/**
 * Saves pages the operator downloaded from the platform themselves, for a
 * provider with a manual import route (ESPN under ESPN_ROUTE=import):
 * `files` is `[{ file, text }]`, already read from disk by the caller. The
 * provider checks every file before it saves any, under the league folder's
 * data/. Nothing is fetched.
 *
 * → the provider's summary: `{ leaguePath, rawPath, week, transactionsUnavailable, files }`
 */
export function importSavedFiles(config, { store, files, week = null }) {
  const provider = openProvider(config, { store });
  if (typeof provider.importFiles !== 'function') {
    throw new Error(`${provider.displayName} has no import route: its league data is fetched.`);
  }
  return provider.importFiles({ files, week });
}

/**
 * Which week are we talking about?
 *
 * Explicit flag wins, then .env, then the provider's own idea of the current
 * week. `offset` is how far back a command naturally looks: a recap is about
 * the week that just finished, a preview is about the one starting.
 *
 * `provider` is openLeague's; a caller holding only a `client` gets the
 * league's provider wrapped around it.
 */
export async function resolveWeek({ provider = null, client = null, league, config, requested, offset = 0 }) {
  if (Number.isInteger(requested) && requested > 0) return { week: requested, source: '--week' };
  if (Number.isInteger(config.week) && config.week > 0) {
    return { week: config.week, source: 'FANTASY_WEEK in .env' };
  }

  const source = providerInstance({ provider, client, league, config });

  // Recaps and rankings look backwards. A provider that tracks the last week
  // it finished scoring names exactly the week they are about — and unlike
  // "current week minus one" it keeps up once a week finishes.
  if (
    offset < 0 &&
    source.capabilities.lastScoredWeek &&
    Number.isInteger(league.lastScoredWeek) &&
    league.lastScoredWeek > 0
  ) {
    return { week: league.lastScoredWeek, source: `${source.displayName} (last completed week)` };
  }

  const current = await source.currentWeek({ league });
  if (!current.week) throw new Error('Could not determine the current week. Pass --week explicitly.');
  return { week: Math.max(1, current.week + offset), source: current.source };
}

/**
 * A saved raw bundle as WeekData, through the league's provider.
 *
 * A bundle with no `provider` was saved before bundles were tagged, when
 * every league was Sleeper, so it is read as Sleeper and an existing league
 * folder needs no migration. A bundle tagged with another provider than the
 * league's is refused, naming both: reading one platform's week as another's
 * would invent a season.
 */
function readBundle(bundle, { store, assets, league, teams = [], players = {}, describePlayer }) {
  const provider = providerOf(league);
  const tag = bundle?.provider ?? DEFAULT_PROVIDER;
  if (tag !== provider.name) {
    const path = store.rawPath(league.season, bundle.week);
    throw new Error(
      `${path} was saved from ${providerDisplayName(tag)}, but this league is on ${provider.displayName}. ` +
        'A league folder holds one league.\n\n' +
        `If this folder is the ${providerDisplayName(tag)} league, set LEAGUE_PROVIDER=${tag} in its .env. ` +
        `Otherwise move ${path} out of this folder.`,
    );
  }
  // The bye table is handed over unread: a provider reads it only when it
  // needs it (ESPN, for a player with no points that week), so a Sleeper week
  // never touches it.
  const byeWeeks = () => byeTable(assets, league.season);
  return provider.normalizeWeek(bundle, { league, teams, players, byeWeeks, ...(describePlayer ? { describePlayer } : {}) });
}

/**
 * Every raw bundle on disk through `throughWeek`, oldest first, read as
 * WeekData. The bundles stay exactly as they were saved; normalizing happens
 * here, on read, so a league folder written before WeekData existed needs no
 * migration.
 */
export function savedWeeks({ store, assets, league, teams = [], players = {}, describePlayer, throughWeek }) {
  return store
    .loadRawThrough(league.season, throughWeek)
    .map((bundle) => readBundle(bundle, { store, assets, league, teams, players, describePlayer }));
}

/**
 * One saved week's raw bundle read as WeekData, or null when it is not on
 * disk. Nothing is fetched. `teams` and `players` decide the names its
 * transaction lines are written with.
 */
export function readSavedWeek({ store, assets, league, teams = [], players = {}, describePlayer, week }) {
  const bundle = store.loadRaw(league.season, week);
  return bundle ? readBundle(bundle, { store, assets, league, teams, players, describePlayer }) : null;
}

/**
 * The league as it stood in a past `week` (src/asOfWeek.mjs): today's teams
 * with that week's names, records and rosters, the player dictionary without
 * today's injury tags, and the week's transactions written with those names.
 * Reads only what is on disk; the edition has already captured the week.
 *
 * A preview is about the week before its games, so its records run through
 * the week before; its rosters and names are still its own week's.
 *
 * → `{ week, recordsThrough, teams, players, transactions (null when the
 *   week's raw bundle is not on disk), otherNames, missingWeeks,
 *   unscoredWeeks (the missing weeks that lack only a team's score),
 *   liveSnapshot (whether the week's own snapshot was captured at the time) }`
 */
export function readLeagueAsOf({ store, assets, league, teams, players, week, forwardLooking = false }) {
  const recordsThroughWeek = forwardLooking ? week - 1 : week;
  const snapshot = store.loadSnapshot(league.season, week);
  // A format with no matchups has no records to add a median result to.
  const medianGame = Boolean(league.medianGame) && hasMatchups(league.format);
  const records = recordsThrough({
    snapshots: store.loadSnapshotsThrough(league.season, recordsThroughWeek),
    throughWeek: recordsThroughWeek,
    playoffWeekStart: league.playoffWeekStart,
    bestBall: league.bestBall,
    medianGame,
    weekScores: medianGame
      ? new Map(
          savedWeeks({ store, assets, league, throughWeek: recordsThroughWeek }).map(({ week: saved, rosters }) => [
            saved,
            rosters.map(({ rosterId, points }) => ({ rosterId, points })),
          ]),
        )
      : null,
  });
  // Ages on the week's kickoff and, where the week's live snapshot recorded
  // them, the NFL teams players were on then; no injury tag of today's.
  const playersThen = playersAsOfWeek(withoutInjuryTags(players), {
    season: league.season,
    week,
    nflTeams: nflTeamsInWeek(snapshot),
  });
  const history = typeof store.loadTeamNameHistory === 'function' ? store.loadTeamNameHistory(league.season) : [];
  const names = namesAsOfWeek({ snapshot, history, week });
  const asOf = (rosters) => teamsAsOfWeek({ teams, week, names, records: records.byRosterId, rosters });
  // The names first: the week's transaction lines are written with them.
  const weekData = readSavedWeek({ store, assets, league, teams: asOf([]), players: playersThen, week });
  const teamsThen = asOf(weekData?.rosters ?? []);
  return {
    week,
    recordsThrough: recordsThroughWeek,
    teams: teamsThen,
    players: playersThen,
    transactions: weekData ? weekData.transactions : null,
    otherNames: otherNamesThrough({ history, week, teams: teamsThen }),
    missingWeeks: records.missingWeeks,
    unscoredWeeks: records.unscoredWeeks,
    liveSnapshot: Boolean(snapshot) && !snapshot.backfilled,
  };
}

/**
 * The market a past `week`'s edition may price with: the one saved for the
 * week, when it was fetched during the week or just after it
 * (asOfWeek.mjs#marketSavedDuring). Never fetches and never saves: today's
 * values saved as week N are exactly what this refuses. Anything else is
 * `{ unavailable, asOfWeek }`, which the strength rating and pick capital
 * report as left out, never as zero.
 */
export function readMarketValuesAsOf({ store, league, week }) {
  const provider = providerOf(league);
  const idSpace = provider.playerIdSpace;
  if (!MARKET_ID_SPACES.includes(idSpace)) {
    return { unavailable: `FantasyCalc values are not matched to ${provider.displayName} player IDs in this version` };
  }
  const saved = store.loadMarketValues(league.season, week);
  if (!saved || snapshotIdSpace(saved) !== idSpace) {
    return {
      unavailable: `no FantasyCalc values were saved during week ${week}, and today's would price what happened after it`,
      asOfWeek: week,
    };
  }
  const placed = marketSavedDuring({ fetchedAt: saved.fetchedAt, season: league.season, week });
  return placed.ok ? saved : { unavailable: placed.reason, asOfWeek: week };
}

/**
 * Today's traded future picks as they stood at the end of `week`: every pick
 * trade recorded in a later week, through the current one, undone
 * (asOfWeek.mjs#undoPickTrades). A later week's transactions are read from
 * its saved raw bundle, or fetched (and not saved) when it has none.
 *
 * → `{ tradedPicks }`, or `{ unavailable }` when a later week's trades cannot
 *   be read or a pick they moved cannot be traced back.
 */
export async function readTradedPicksAsOf({ provider = null, client = null, store, assets, league, teams, players, config = null, tradedPicks = [], week }) {
  const last = Math.max(
    Number.isInteger(league.currentWeek) ? league.currentWeek : 0,
    Number.isInteger(league.lastScoredWeek) ? league.lastScoredWeek : 0,
  );
  const laterTrades = [];
  let source = null;
  for (let later = week + 1; later <= last; later += 1) {
    let bundle = store.loadRaw(league.season, later);
    if (!bundle) {
      try {
        source ??= providerInstance({ provider, client, league, config });
        bundle = { provider: source.name, ...(await source.fetchWeek(later)) };
      } catch (error) {
        return { unavailable: `week ${later}'s trades could not be read (${error.message}), so later pick trades cannot be undone` };
      }
    }
    const weekData = readBundle(bundle, { store, assets, league, teams, players });
    if (weekData.transactionsUnavailable) {
      return { unavailable: `week ${later}'s transactions are not on file, so later pick trades cannot be undone` };
    }
    for (const transaction of weekData.transactions ?? []) {
      if (transaction.type === 'trade') laterTrades.push({ ...transaction, week: transaction.week ?? later });
    }
  }
  return undoPickTrades({ tradedPicks, laterTrades });
}

/**
 * One week's scores as the ledger reads them. A best ball team whose lineup so
 * far is not known has none, and the ledger names it as left out.
 */
function weekScoresOf(analysis) {
  return (analysis?.teamWeeks ?? [])
    .filter((entry) => entry.points !== null)
    .map((entry) => ({ rosterId: entry.rosterId, points: entry.points }));
}

/**
 * A saved week as the league's resolved format reads it.
 *
 * A guillotine league covered as redraft or dynasty before (Sleeper's Chopped
 * leagues were, until they were detected) has weeks saved with matchup results,
 * or with no scores at all: each team in a Chopped league has a matchup id of
 * its own, so nobody was paired. Such a snapshot has no elimination ledger. Its
 * analysis is worked out again from the week's raw bundle, under the names and
 * the best ball setting the snapshot saved and without today's injury tags.
 * Nothing is written: the snapshot on disk stays as it was. Any other snapshot,
 * and one whose raw bundle is gone, is returned as it is.
 */
export function snapshotInFormat({ store, assets, league, teams, players = {}, snapshot, bundle = null }) {
  if (!snapshot || !eliminates(league) || snapshot.elimination || snapshot.multiWeekMatchup) return snapshot;
  const raw = bundle ?? store.loadRaw(league.season, snapshot.week);
  if (!raw) return snapshot;
  const analysis = analyzeWeek({
    league: { ...league, bestBall: wasBestBall(snapshot, league.bestBall) },
    teams: snapshot.teams?.length ? snapshot.teams : teams,
    rosters: readBundle(raw, { store, assets, league, teams, players }).rosters,
    players: withoutInjuryTags(players),
    week: snapshot.week,
    // Best ball only: a bundle saved before the week settled holds a placeholder lineup.
    settled: snapshot.settled === true,
  });
  return { ...snapshot, analysis, played: analysis.teamWeeks.some((entry) => entry.points > 0) };
}

/** Every week already written down, reduced to the scores the ledger reads. */
function storedWeekScores({ store, assets, league, teams }, throughWeek) {
  return store.loadSnapshotsThrough(league.season, throughWeek).map((saved) => {
    const snapshot = snapshotInFormat({ store, assets, league, teams, snapshot: saved });
    return {
      week: snapshot.week,
      played: snapshot.played,
      scores: weekScoresOf(snapshot.analysis),
    };
  });
}

/**
 * The elimination ledger as far as the weeks already on disk can tell it.
 *
 * Fetches nothing. Doctor uses this to show a commissioner what the tool
 * currently believes about who is still alive, and a check that downloads a
 * season of matchups first is a check nobody runs. Null for a format where
 * nobody is ever eliminated.
 */
export function readEliminationLedger({ store, assets, league, teams, config = null, throughWeek }) {
  if (!eliminates(league)) return null;
  return buildEliminationLedger({
    teams,
    startingSlots: league.startingSlots,
    declared: config?.guillotine?.eliminations ?? [],
    providerChops: league.providerChops,
    weeks: storedWeekScores({ store, assets, league, teams }, throughWeek),
    throughWeek,
  });
}

/**
 * The chop-line and floor picture (src/analysis/danger.mjs) as far as the
 * weeks already on disk can tell it. Fetches nothing, and reads its own
 * elimination ledger from the same stored weeks rather than trusting a
 * caller's to still match `throughWeek`. Null for a format where nobody is
 * ever eliminated — there is no chop line to report.
 */
export function readDangerBoard({ store, assets, league, teams, config = null, throughWeek }) {
  if (!eliminates(league)) return null;
  const weeks = storedWeekScores({ store, assets, league, teams }, throughWeek);
  const ledger = buildEliminationLedger({
    teams,
    startingSlots: league.startingSlots,
    declared: config?.guillotine?.eliminations ?? [],
    providerChops: league.providerChops,
    weeks,
    throughWeek,
  });
  return buildDangerBoard({ teams, weeks, ledger });
}

/**
 * The FAAB market (src/analysis/faab.mjs) as far as the weeks already on
 * disk can tell it: balances for every current survivor, plus each
 * elimination's released pool and any winning bids on it. Fetches nothing.
 * Null for a format where nobody is ever eliminated — there is no chop pool
 * to report.
 */
export function readFaabMarket({ store, assets, league, teams, config = null, throughWeek }) {
  if (!eliminates(league)) return null;
  const weeks = storedWeekScores({ store, assets, league, teams }, throughWeek);
  const ledger = buildEliminationLedger({
    teams,
    startingSlots: league.startingSlots,
    declared: config?.guillotine?.eliminations ?? [],
    providerChops: league.providerChops,
    weeks,
    throughWeek,
  });
  return buildFaabMarket({
    teams,
    waiverBudget: league.waiverBudget,
    ledger,
    weeks: savedWeeks({ store, assets, league, teams, throughWeek }),
    teamsByRosterId: new Map(teams.map((team) => [team.rosterId, team])),
  });
}

/**
 * One week's completed transactions with the context a grade needs
 * (src/analysis/transactions.mjs): each side's roster before and after, the
 * cost of a claim against what the claimant had left, and each moved player's
 * points week by week, for the weeks already settled (isSettledSnapshot) —
 * a week not played yet has no score and no lineup worth reporting. Fetches nothing — every week it reads is a raw bundle
 * captureWeek already saved, through `throughWeek` (which defaults to `week`;
 * pass a later week to follow the players past the move).
 *
 * `describePlayer` is the same formatter prepareEdition hands normalizeTransactions,
 * so the readable `moves` match the ones every edition already prints.
 *
 * `starterValues` (readStarterValues) sets what each side's lineup solver
 * ranks on; omitted, it ranks on points per rostered game.
 */
export function readTransactions({
  store,
  assets,
  league,
  teams,
  players,
  describePlayer,
  week,
  throughWeek = week,
  starterValues = null,
}) {
  const weeks = savedWeeks({ store, assets, league, teams, players, describePlayer, throughWeek });
  const teamsByRosterId = new Map(teams.map((team) => [team.rosterId, team]));

  // The FAAB a claimant had left is only known from every claim before it.
  const seasonTransactions = weeks.filter((weekData) => weekData.week <= week).flatMap((w) => w.transactions);
  // The week's losing bids are only in its bids, and a chop pool only in a
  // format with eliminations.
  const thisWeek = weeks.find((weekData) => weekData.week === week);
  const faab = readFaabMarket({ store, assets, league, teams, throughWeek: week });
  return enrichTransactions({
    market: {
      bids: weekBids({ bids: thisWeek?.bids ?? [], week, players, teamsByRosterId }),
      releasedPools: faab?.releasedPools ?? [],
    },
    transactions: seasonTransactions.filter((transaction) => transaction.week === week),
    seasonTransactions,
    starterValues,
    league,
    teams,
    players,
    weeks: weeks.map((weekData) => ({ week: weekData.week, rosters: weekData.rosters })),
    settledWeeks: weeks
      .map((weekData) => weekData.week)
      .filter((weekNumber) => isSettledSnapshot(store.loadSnapshot(league.season, weekNumber), league)),
  });
}

/**
 * The trade-value market for a week (src/fantasycalc/client.mjs), fetched
 * once and then read back from disk.
 *
 * The first fetch for a week is saved and every later run reuses it, so
 * re-running a trade report grades against the same numbers rather than
 * whatever the market says that afternoon. `refresh` fetches again anyway.
 *
 * A failed fetch never fails the edition: it returns `{ unavailable }` with the
 * reason, and src/promptContext.mjs turns that into an `unavailable` entry
 * telling the model not to quote any value.
 *
 * Players are keyed by the league provider's ID space (`playerIdSpace`), and the
 * snapshot records it as `idSpace`. A saved snapshot with no `idSpace` predates
 * the field and was keyed by Sleeper ID. One whose `idSpace` is not the
 * league's is fetched again, never read: an ID looked up in another space could
 * name a different player's value.
 */
export async function readMarketValues({ store, league, teams, week, refresh = false, fetchImpl = fetch }) {
  const provider = providerOf(league);
  const idSpace = provider.playerIdSpace;
  if (!MARKET_ID_SPACES.includes(idSpace)) {
    return { unavailable: `FantasyCalc values are not matched to ${provider.displayName} player IDs in this version` };
  }
  if (!refresh) {
    const saved = store.loadMarketValues(league.season, week);
    if (saved && snapshotIdSpace(saved) === idSpace) return saved;
  }
  const query = marketValueQuery({ format: league.format, teamCount: teams.length });
  try {
    const { players, picks } = normalizeMarketValues(await fetchMarketValues(query, { fetchImpl }), idSpace);
    const snapshot = {
      source: 'FantasyCalc',
      idSpace,
      label: query.label,
      fetchedAt: new Date().toISOString(),
      week,
      params: query.params,
      caveats: query.caveats,
      players,
      picks,
    };
    store.saveMarketValues(league.season, week, snapshot);
    return snapshot;
  } catch (error) {
    // Only a market that could not be read degrades; a bug still throws.
    if (!(error instanceof MarketValuesError)) throw error;
    return { unavailable: error.message };
  }
}

/** The NFL regular season's length: 18 weeks since 2021, 17 before. */
export function regularSeasonWeeks(season) {
  return Number(season) >= 2021 ? 18 : 17;
}

/**
 * Which published points (standard, half-PPR or full PPR) stand in for the
 * league's reception scoring in player stats and projections, and a caveat for
 * every way the league's scoring differs from them. The caveats are
 * fact-and-instruction pairs, like the market's (src/fantasycalc/client.mjs).
 */
export function playerPointsScoring(format, providerName) {
  const scoring = format?.scoring ?? null;
  const { rate, reception, known } = nearestReceptionRate(scoring);
  const label = receptionRateLabel(rate);
  const caveats = [];
  if (!known) {
    caveats.push({
      factor: 'receptionScoring',
      why:
        "This league's provider did not report a per-reception rate, so it is unknown. " +
        `These player points assume ${rate} per reception (${label}), which is a default, not a fact about the league.`,
      instruction: "Treat pass catchers' points as approximate, and do not state the league's per-catch value.",
    });
  } else if (rate !== reception) {
    caveats.push({
      factor: 'receptionScoring',
      why:
        `This league pays ${reception} per reception; ${providerName} reports player points for standard, ` +
        `half-PPR and full PPR only, so these are ${label} points.`,
      instruction:
        "Treat pass catchers' points as approximate, and lean on the league's own weekly scores where the two disagree.",
    });
  }
  if ((scoring?.reception?.premiumPositions ?? []).includes('TE')) {
    caveats.push({
      factor: 'tightEndPremium',
      why: `This league pays a tight end more per catch than other positions; ${providerName}'s player points do not.`,
      instruction: "Tight end points here understate what a tight end scores in this league. Do not quote them as his league score.",
    });
  }
  return { receptionRate: rate, label, caveats };
}

/**
 * The season's bye-week table when the package ships one, else null: an
 * earlier season's table is optional (a missing one leaves a week without a
 * game unaccounted, never counted as missed), unlike the current season's,
 * which byeTable refuses without.
 */
function optionalByeTable(assets, season) {
  if (!assets || assets.text(`config/bye-weeks.${season}.yml`) === null) return null;
  return assets.byeWeekTable(season);
}

/**
 * The NFL teams with no game in `week`, under every code the table knows them
 * by. Empty when the package ships no bye-week table for the season.
 */
export function nflTeamsOnBye({ assets, season, week }) {
  const byes = optionalByeTable(assets, season);
  return new Set([...(byes ?? [])].filter(([, byeWeek]) => byeWeek === week).map(([nflTeam]) => nflTeam));
}

/**
 * Week-by-week NFL facts for each player in `playerIds` over one regular
 * season (the provider's normalizePlayerStats): games played and started,
 * offensive snaps and his team's, and points in the league's reception
 * scoring (playerPointsScoring), with each week marked played, bye, missed or
 * unaccounted.
 *
 * Only settled weeks are read: through `settledThrough` (default: the
 * league's last scored week) for the league's own season, every week for an
 * earlier one. A settled week is fixed, so each player's season is fetched
 * once and read from disk after (data/player-stats/), and fetched again only
 * when a later week has settled since; the weeks already saved are kept as
 * they were. `refresh` fetches again anyway, and replaces them.
 *
 * Byes come from the season's bye-week table (config/bye-weeks.<season>.yml,
 * from the same nflverse schedule scripts/fetch-bye-weeks.mjs reads), so a bye
 * is never counted as a missed game. With no table for the season, a week
 * without a game is 'unaccounted' and `byeWeeksUnavailable` says why.
 *
 * A provider without the playerStats capability returns `{ unavailable }` and
 * contacts nothing. A player whose stats cannot be read (no connection, a
 * response that fails the shape check) is listed in `unavailable` with the
 * reason, field named, and nothing is saved for him: never zeros.
 *
 * `provider` is openLeague's instance; a caller holding only a `client` gets
 * the league's provider wrapped around it. Neither is touched when every
 * player is already on disk.
 */
export async function readPlayerStats({
  store,
  assets = null,
  league,
  provider = null,
  client = null,
  config = null,
  players = null,
  playerIds,
  season = league.season,
  settledThrough = null,
  refresh = false,
}) {
  const source = providerOf(league);
  if (!source.capabilities.playerStats) {
    return { unavailable: `${capabilityGap('playerStats', { capabilities: source.capabilities, provider: source.displayName })}.` };
  }
  const seasonNumber = Number(season);
  const leagueSeason = Number(league.season);
  if (!Number.isInteger(seasonNumber) || seasonNumber > leagueSeason) {
    throw new Error(`Player stats are read for the league's season (${league.season}) or an earlier one, not ${season}.`);
  }
  const current = seasonNumber === leagueSeason;
  const settled = current ? (settledThrough ?? league.lastScoredWeek) : regularSeasonWeeks(seasonNumber);
  if (!Number.isInteger(settled) || settled < 0) {
    throw new Error('Player stats need the last settled week: pass settledThrough when the league reports none.');
  }

  const { receptionRate, label, caveats } = playerPointsScoring(league.format, source.displayName);
  const byeWeeks = optionalByeTable(assets, seasonNumber);
  let fetcher = null;
  const result = {
    source: source.displayName,
    season: String(seasonNumber),
    settledThrough: settled,
    receptionRate,
    points: label,
    caveats,
    byeWeeks: byeWeeks ? byeWeekTableSource(seasonNumber) : null,
    ...(byeWeeks
      ? {}
      : {
          byeWeeksUnavailable:
            `No bye-week table for ${seasonNumber} (${byeWeekTableSource(seasonNumber)}), so a week without a game ` +
            `cannot be told apart as a bye or a missed game. Generate it with: node scripts/fetch-bye-weeks.mjs ${seasonNumber}`,
        }),
    players: {},
    unavailable: {},
  };

  for (const id of [...new Set(playerIds.map(String))]) {
    let record = store.loadPlayerStats(seasonNumber, id);
    if (record && record.provider !== source.name) record = null;
    const fresh = record && !refresh && record.settledThrough >= settled;
    if (!fresh && settled > 0) {
      fetcher ??= providerInstance({ provider, client, league, config });
      const fetched = await fetcher.fetchPlayerStats(id, seasonNumber);
      if (fetched.unavailable) {
        result.unavailable[id] = fetched.unavailable;
        continue;
      }
      const weeks = Object.fromEntries(Object.entries(fetched.weeks).filter(([week]) => Number(week) <= settled));
      record = {
        provider: source.name,
        playerId: id,
        season: String(seasonNumber),
        fetchedAt: new Date().toISOString(),
        settledThrough: settled,
        // A week saved earlier was settled when it was saved: it stays as it was, unless refreshed.
        weeks: refresh || !record ? weeks : { ...weeks, ...record.weeks },
      };
      store.savePlayerStats(seasonNumber, id, record);
    }
    result.players[id] = source.normalizePlayerStats(record ?? { weeks: {} }, {
      receptionRate,
      throughWeek: settled,
      byeWeeks,
      currentTeam: current ? (players?.[id]?.team ?? null) : null,
    });
  }
  return result;
}

/**
 * Each player's availability (src/analysis/availability.mjs) for this season
 * through `week` and for all of last season, the two reported separately,
 * this season first: games played and started out of his team's games,
 * missed weeks (a regular starter's only), snap share and points per game
 * played.
 *
 * Read through readPlayerStats, so each season is fetched once per player and
 * read from disk after, and every unavailable rule is its own: a provider
 * without player stats returns `{ unavailable }` and contacts nothing; a
 * player whose stats cannot be read is in that season's `unavailable`, with
 * the reason.
 *
 * `week` is capped at the league's last scored week: an unsettled week has
 * no availability yet. `contingent` lists the contingent backups
 * (readProjectedRoles): their starts this season were fill-ins, so they do not
 * make him a regular starter.
 */
export async function readAvailability({
  store,
  assets = null,
  league,
  provider = null,
  client = null,
  config = null,
  players = {},
  playerIds,
  week,
  contingent = [],
  refresh = false,
}) {
  const source = providerOf(league);
  if (!source.capabilities.playerStats) {
    return { unavailable: `${capabilityGap('playerStats', { capabilities: source.capabilities, provider: source.displayName })}.` };
  }
  const fillIns = new Set(contingent.map(String));
  const leagueSeason = Number(league.season);
  const settled = Number.isInteger(league.lastScoredWeek) ? Math.min(week, league.lastScoredWeek) : week;
  const ids = [...new Set(playerIds.map(String))];
  const shared = { store, assets, league, provider, client, config, players, playerIds: ids, refresh };
  const seasons = [];
  for (const season of [leagueSeason, leagueSeason - 1]) {
    const current = season === leagueSeason;
    const stats = await readPlayerStats({ ...shared, season, ...(current ? { settledThrough: settled } : {}) });
    seasons.push({
      season: stats.season,
      current,
      throughWeek: stats.settledThrough,
      byeWeeks: stats.byeWeeks,
      ...(stats.byeWeeksUnavailable ? { byeWeeksUnavailable: stats.byeWeeksUnavailable } : {}),
      players: Object.fromEntries(
        Object.entries(stats.players).map(([id, weeks]) => [
          id,
          seasonAvailability(weeks, { current, depthChart: players?.[id]?.depthChart ?? null, fillInStarts: fillIns.has(id) }),
        ]),
      ),
      unavailable: stats.unavailable,
      points: stats.points,
      caveats: stats.caveats,
    });
  }
  return {
    source: source.displayName,
    points: seasons[0].points,
    caveats: seasons[0].caveats,
    seasons: seasons.map(({ points, caveats, ...season }) => season),
  };
}

/**
 * Each player's projections for week `week` and every regular-season week
 * after it (the provider's normalizePlayerProjections): projected games played
 * and points in the league's reception scoring.
 *
 * Projections are as of their fetch. Like the market, the first fetch for a
 * week is saved (data/player-projections/<season>/week-<n>.json) and a re-run
 * reads it back, so a report is built from the same numbers; a player not
 * saved yet is fetched and added. `refresh` fetches every player again.
 *
 * The capability gate and the unavailable rules are readPlayerStats'.
 */
export async function readPlayerProjections({
  store,
  league,
  provider = null,
  client = null,
  config = null,
  playerIds,
  week,
  refresh = false,
}) {
  const source = providerOf(league);
  if (!source.capabilities.playerProjections) {
    return {
      unavailable: `${capabilityGap('playerProjections', { capabilities: source.capabilities, provider: source.displayName })}.`,
    };
  }
  if (!Number.isInteger(week) || week < 1) throw new Error(`Player projections need a week, not ${week}.`);
  const season = league.season;
  const { receptionRate, label, caveats } = playerPointsScoring(league.format, source.displayName);

  const saved = store.loadPlayerProjections(season, week);
  const snapshot =
    saved && saved.provider === source.name ? saved : { provider: source.name, season: String(season), week, players: {} };
  let fetcher = null;
  let changed = false;
  const result = { source: source.displayName, season: String(season), week, receptionRate, points: label, caveats, players: {}, fetchedAt: {}, unavailable: {} };

  for (const id of [...new Set(playerIds.map(String))]) {
    if (refresh || !snapshot.players[id]) {
      fetcher ??= providerInstance({ provider, client, league, config });
      const fetched = await fetcher.fetchPlayerProjections(id, season);
      if (fetched.unavailable) {
        result.unavailable[id] = fetched.unavailable;
        continue;
      }
      snapshot.players[id] = {
        fetchedAt: new Date().toISOString(),
        weeks: Object.fromEntries(Object.entries(fetched.weeks).filter(([key]) => Number(key) >= week)),
      };
      changed = true;
    }
    result.players[id] = source.normalizePlayerProjections(snapshot.players[id], { receptionRate, fromWeek: week });
    result.fetchedAt[id] = snapshot.players[id].fetchedAt;
  }
  if (changed) store.savePlayerProjections(season, week, snapshot);
  return result;
}

/**
 * What the trade report's lineup solver ranks every rostered player on
 * (src/analysis/starterValue.mjs): points per game played this season before
 * `week`, and Sleeper's projection for `week`, the week the trades land in.
 *
 * Covers every player on a side of a trade that week, before or after it, not
 * only the ones who moved: the question is whether a moved player would start,
 * and that depends on who he would start over. Reads through readPlayerStats
 * and readPlayerProjections, so each player is fetched once and read from disk
 * after, and nothing is fetched for a week with no trade.
 *
 * Per-game averages never use the literal Sleeper lineup, which a manager may
 * not set until game day, and a week a player sat out is no game and no 0
 * (seasonAvailability's pointsPerGamePlayed).
 *
 * A provider without player stats returns `{ unavailable }` and contacts
 * nothing; the caller then lets the solver fall back to points per rostered
 * game. A provider or fetch without projections still returns the averages,
 * with `projections: null` and the reason, so the basis says it fell back.
 */
export async function readStarterValues({
  store,
  assets = null,
  league,
  teams,
  players,
  describePlayer,
  provider = null,
  client = null,
  config = null,
  blend,
  week,
  contingent = [],
  refresh = false,
}) {
  const source = providerOf(league);
  if (!source.capabilities.playerStats) {
    return { unavailable: `${capabilityGap('playerStats', { capabilities: source.capabilities, provider: source.displayName })}.` };
  }
  const weeks = savedWeeks({ store, assets, league, teams, players, describePlayer, throughWeek: week });
  const rosterWeeks = weeks.map(({ week: number, rosters }) => ({ week: number, rosters }));
  const trades = (weeks.find((entry) => entry.week === week)?.transactions ?? []).filter((t) => t.type === 'trade');
  const playerIds = [
    ...new Set(trades.flatMap((trade) => trade.sides.flatMap((side) => sideRosterIds({ side, week, weeks: rosterWeeks })))),
  ];

  // Games before the trade's week, and no later than the last week that is final.
  const through = Number.isInteger(league.lastScoredWeek) ? Math.min(week - 1, league.lastScoredWeek) : week - 1;
  const shared = { store, league, provider, client, config, playerIds };
  const stats = await readPlayerStats({ ...shared, assets, players, season: league.season, settledThrough: through, refresh });
  const perGame = Object.fromEntries(
    Object.entries(stats.players).map(([id, playerWeeks]) => {
      const { pointsPerGamePlayed, pointsGames } = seasonAvailability(playerWeeks, { current: true });
      return [id, { pointsPerGame: pointsPerGamePlayed, gamesPlayed: pointsGames }];
    }),
  );

  // A string `unavailable` is the provider having no projections at all; the
  // object form lists the players whose projection could not be read.
  const projected = await readPlayerProjections({ ...shared, week, refresh });
  // When not one player's could be read the fetch failed as a whole, and the
  // solver falls back instead of marking every player.
  const noProjections =
    typeof projected.unavailable === 'string'
      ? projected.unavailable
      : playerIds.length > 0 && Object.keys(projected.players).length === 0
        ? `none could be read: ${Object.values(projected.unavailable)[0]}`
        : null;
  const byes = optionalByeTable(assets, league.season);
  const unreadable = Object.keys(stats.unavailable);
  return {
    blend,
    perGame,
    perGameThrough: stats.settledThrough,
    unreadable,
    // Each unread player's line, so an unscored player can be traced.
    unreadableNames: unreadable.map((id) => describePlayer(id, players?.[id])),
    projections: noProjections ? null : projected.players,
    projectionsUnavailable: noProjections,
    onBye: byes ? playerIds.filter((id) => byes.has(players?.[id]?.team) && byes.get(players[id].team) === week) : [],
    contingent: contingent.map(String),
  };
}

/**
 * Each moved player's role ahead (src/analysis/projectedRole.mjs): his
 * projected points per game for the rest of the regular season from `week`,
 * split where the weekly projection changes level by more than `share`, and
 * whether his starts this season were all fill-ins for a player above him on
 * today's depth chart (a contingent backup).
 *
 * Projections come through readPlayerProjections (saved per week, so a re-run
 * reads the same numbers); stats through readPlayerStats, for the moved
 * players and for each player listed above one of them on today's chart,
 * through the last settled week no later than `week`.
 *
 * A provider without projections returns `{ unavailable }` and contacts
 * nothing. One without player stats (or a chart) leaves the contingent check
 * out, and `contingentUnavailable` says why. A player whose numbers cannot be
 * read is in `unavailable`, with the reason: never zeros.
 */
export async function readProjectedRoles({
  store,
  assets = null,
  league,
  provider = null,
  client = null,
  config = null,
  players = {},
  playerIds,
  week,
  share,
  refresh = false,
}) {
  const source = providerOf(league);
  if (!source.capabilities.playerProjections) {
    return {
      unavailable: `${capabilityGap('playerProjections', { capabilities: source.capabilities, provider: source.displayName })}.`,
    };
  }
  const ids = [...new Set(playerIds.map(String))];
  const shared = { store, league, provider, client, config, refresh };
  const throughWeek = regularSeasonWeeks(league.season);
  const result = {
    source: source.displayName,
    season: String(league.season),
    fromWeek: week,
    throughWeek,
    share,
    players: {},
    unavailable: {},
  };
  if (week > throughWeek) return { ...result, restOfSeasonOver: true };

  const projected = await readPlayerProjections({ ...shared, playerIds: ids, week });
  result.points = projected.points;
  result.caveats = projected.caveats;
  const byes = optionalByeTable(assets, league.season);
  // A projection that cannot be read leaves his rest of season unavailable,
  // never 0, and his fill-in check still runs: it reads stats, not projections.
  for (const id of ids) {
    const team = players?.[id]?.team ?? null;
    if (projected.unavailable[id]) result.unavailable[id] = projected.unavailable[id];
    result.players[id] = {
      depthChart: players?.[id]?.depthChart ?? null,
      restOfSeason: projected.unavailable[id]
        ? null
        : restOfSeasonProjection(projected.players[id], {
            fromWeek: week,
            throughWeek,
            share,
            byeWeek: byes && team && byes.has(team) ? byes.get(team) : null,
          }),
    };
  }

  if (!source.capabilities.playerStats) {
    result.contingentUnavailable = `${capabilityGap('playerStats', { capabilities: source.capabilities, provider: source.displayName })}.`;
    return result;
  }
  const settled = Number.isInteger(league.lastScoredWeek) ? Math.min(week, league.lastScoredWeek) : week;
  const above = Object.fromEntries(ids.map((id) => [id, depthChartAbove(players, id)]));
  const stats = await readPlayerStats({
    ...shared,
    assets,
    players,
    playerIds: [...new Set([...ids, ...Object.values(above).flat()])],
    season: league.season,
    settledThrough: settled,
  });
  for (const id of ids) {
    if (!stats.players[id]) {
      result.players[id].contingentUnknown = stats.unavailable[id] ?? 'His stats could not be read.';
      continue;
    }
    const aboveWeeks = Object.fromEntries(above[id].filter((other) => stats.players[other]).map((other) => [other, stats.players[other]]));
    result.players[id].role = { above: above[id], ...contingentRole({ weeks: stats.players[id], above: above[id], aboveWeeks }) };
  }
  return result;
}

/** The moved players readProjectedRoles found to be contingent backups. */
export function contingentBackups(roles) {
  if (!roles || typeof roles.unavailable === 'string') return [];
  return Object.entries(roles.players ?? {})
    .filter(([, entry]) => entry.role?.contingent)
    .map(([id]) => id);
}

/**
 * How many rostered starters each survivor is about to lose to a bye
 * (src/analysis/byeExposure.mjs), for the next few weeks. Fetches nothing —
 * `league.players` is already fetched once per run by `openLeague`, and the
 * bye-week table is a committed config file, not something this reads over the
 * network. Null for a format where nobody is ever eliminated, the same rule
 * `readDangerBoard`/`readFaabMarket` follow.
 *
 * `throughWeek` and `fromWeek` are separate questions and only look like the
 * same one. `throughWeek` is how far the elimination ledger knows — which
 * teams are still alive to be exposed at all. `fromWeek` is the first week to
 * report exposure for, and for a backward-looking edition it is the week
 * *after* the last one played: that week's byes already happened, and counting
 * them would both report history as risk and push a genuinely upcoming week
 * off the end of the report. It defaults to `throughWeek`, which is right for
 * a forward-looking caller asking about the week it is previewing.
 */
export function readByeExposure({
  store,
  assets,
  league,
  teams,
  players,
  config = null,
  throughWeek,
  fromWeek = throughWeek,
  weekCount,
}) {
  if (!eliminates(league)) return null;
  const weeks = storedWeekScores({ store, assets, league, teams }, throughWeek);
  const ledger = buildEliminationLedger({
    teams,
    startingSlots: league.startingSlots,
    declared: config?.guillotine?.eliminations ?? [],
    providerChops: league.providerChops,
    weeks,
    throughWeek,
  });
  return upcomingByeExposure({
    teams,
    players,
    byeWeeks: byeTable(assets, league.season),
    fromWeek,
    weekCount,
    ledger,
    source: byeWeekTableSource(league.season),
    bestBall: byeExposureStarters({ store, assets, league, teams, players, fromWeek }),
  });
}

/**
 * The starters a best ball league's bye exposure counts, from the settled weeks
 * before `fromWeek`; null in a league where managers set a lineup. The first week
 * reported is never read, so a week already played cannot tell on itself.
 */
function byeExposureStarters({ store, assets, league, teams, players, fromWeek }) {
  if (!league.bestBall) return null;
  const weeks = settledWeeks({ store, assets, league, teams, players, throughWeek: fromWeek - 1 });
  return bestBallStarters({ teams, slots: league.startingSlots, weeks, players });
}

/**
 * The projected rookie draft order (src/analysis/draftOrder.mjs) for the draft
 * this season's standings decide, or null when there is none to project: a
 * format without future picks, no projectable rule declared in
 * config/rookie-draft.yml, a league that does not report its playoff field, or
 * a rule that splits teams on playoffs the league does not play.
 * Null rather than a refusal, because every week's snapshot calls this and an
 * undeclared rule must not stop a recap; an edition that needs the order
 * calls requireDraftOrderRule itself and refuses there.
 */
export function readDraftOrder({ league, teams, config = null, tradedPicks = [] }) {
  const rule = config?.rookieDraft?.order ?? null;
  if (!holdsFutureDraftCapital(league)) return null;
  if (!isProjectableDraftOrder(rule)) return null;
  if (noPlayoffsDraftOrderReason(rule, league)) return null;
  if (!league.noPlayoffs && (!Number.isInteger(league.playoffTeams) || league.playoffTeams < 1)) return null;
  const picks = futurePickOwnership({
    tradedPicks,
    rosterIds: teams.map((team) => team.rosterId),
    roundsPerDraft: league.draftRounds,
    season: projectedDraftSeason(league),
  });
  return projectDraftOrder({ league, teams, rule, picks, roundOrder: config?.rookieDraft?.rounds ?? null });
}

/**
 * Each team's future draft capital across the tradeable drafts, priced
 * (src/analysis/pickCapital.mjs). Fetches nothing: `market` is the week's
 * readMarketValues result (or null), so a caller without a market still gets
 * every team's picks, unpriced.
 *
 * The horizon is the seasons Sleeper reports a future pick moving in plus the
 * seasons the market prices, never a fixed count. Ownership is
 * futurePickOwnership per season, so a team absent from Sleeper's traded picks
 * holds its full complement. Null for a format with no future draft capital,
 * for the reason src/edition.mjs gives at normalizeFutureDraftCapital.
 */
export function readPickCapital({ league, teams, tradedPicks = [], market = null, config = null }) {
  if (!holdsFutureDraftCapital(league)) return null;
  const future = tradedPicks.filter((pick) => isFuturePick(pick, league));
  const priced = Object.values(market?.picks ?? {}).filter((pick) => isFuturePick(pick, league));
  const seasons = pickCapitalSeasons({
    tradedSeasons: future.map((pick) => String(pick.season)),
    pricedSeasons: priced.map((pick) => String(pick.season)),
    nextDraft: projectedDraftSeason(league),
  });
  const rosterIds = teams.map((team) => team.rosterId);
  const picks = seasons.flatMap((season) =>
    futurePickOwnership({ tradedPicks: future, rosterIds, roundsPerDraft: league.draftRounds, season }),
  );
  const draftOrder = readDraftOrder({ league, teams, config, tradedPicks: future });
  return buildPickCapital({ teams, seasons, picks, market, draftOrder });
}

/**
 * Each team's age structure and production by age band
 * (src/analysis/rosterWindow.mjs), from the weeks already on disk. Fetches
 * nothing. Null for a format with no future draft capital: a redraft roster
 * has no window to look through.
 *
 * A best ball league reads its settled weeks only: until then a week's starters
 * are a placeholder, as today's are.
 */
export function readRosterWindow({ store, assets, league, teams, players, throughWeek, ageBandEdges }) {
  if (!holdsFutureDraftCapital(league)) return null;
  const read = { store, assets, league, teams, players, throughWeek };
  const weeks = league.bestBall
    ? settledWeeks(read)
    : savedWeeks(read).map((weekData) => ({ week: weekData.week, rosters: weekData.rosters }));
  return buildRosterWindow({
    teams,
    players,
    weeks,
    ageBandEdges,
    bestBall: league.bestBall ? bestBallStarters({ teams, slots: league.startingSlots, weeks, players }) : null,
  });
}

/**
 * Every settled week on file through `throughWeek`, as `{ week, rosters }`
 * (WeekData rosters): a week whose stored snapshot is its settled record
 * (isSettledSnapshot) and holds an analysis (a multi-week matchup's does not).
 * A week still being played is never read as a result. Fetches nothing.
 */
export function settledWeeks({ store, assets, league, teams, players, throughWeek }) {
  return savedWeeks({ store, assets, league, teams, players, throughWeek })
    .filter((weekData) => {
      const snapshot = store.loadSnapshot(league.season, weekData.week);
      return isSettledSnapshot(snapshot, league) && Boolean(snapshot.analysis);
    })
    .map((weekData) => ({ week: weekData.week, rosters: weekData.rosters }));
}

/**
 * The team strength rating (src/analysis/strength.mjs) from what is on file:
 * the settled weeks through `throughWeek`, the week's market (readMarketValues'
 * result, or null) and the league's future pick capital. Fetches nothing. Null
 * for a format with no strength rating (guillotine).
 *
 * - `preseason`: a preseason ranking reads none of this season's results, so
 *   lineup, depth and age window are unavailable, saying so.
 * - `pickCapital`: readPickCapital's result when the caller already has it;
 *   left undefined, it is read here from `tradedPicks` and `market`.
 * - `pickOwnershipUnavailable`: why a past week's pick ownership could not be
 *   rebuilt (readTradedPicksAsOf); draft_capital is then left out with it.
 */
export function readStrength({
  store,
  assets,
  league,
  teams,
  players,
  config,
  throughWeek,
  market = null,
  tradedPicks = [],
  pickCapital = undefined,
  pickOwnershipUnavailable = null,
  preseason = false,
}) {
  const choice = resolveStrengthChoice(config.rankings, league.format?.type);
  if (!choice) return null;
  const weeks = preseason
    ? { settled: [], unavailable: "a preseason ranking reads none of this season's results" }
    : { settled: settledWeeks({ store, assets, league, teams, players, throughWeek }), unavailable: null, throughWeek };
  // A past week whose pick ownership cannot be rebuilt has no capital to rate.
  const capital = pickOwnershipUnavailable
    ? null
    : pickCapital === undefined
      ? readPickCapital({ league, teams, tradedPicks, market, config })
      : pickCapital;
  const provider = providerOf(league);
  const draftCapitalUnavailable = capital
    ? null
    : (pickOwnershipUnavailable ??
      capabilityGap('futurePicks', { capabilities: provider.capabilities, provider: provider.displayName }) ??
      `a ${league.format.type} league holds no future draft picks`);
  return buildStrength({
    formatType: league.format.type,
    preset: choice.preset,
    weights: choice.weights,
    inputs: choice.inputs,
    teams,
    players,
    slots: league.startingSlots,
    weeks,
    market,
    pickCapital: capital,
    draftCapitalUnavailable,
  });
}

/**
 * Whether a stored snapshot is the settled record of its week, which nothing
 * may rewrite.
 *
 * A week is captured more than once in the ordinary course of things: its own
 * preview captures it before kickoff, a run on Sunday captures it half played,
 * and only a capture after Sleeper has scored it (`league.lastScoredWeek`)
 * holds its final result. That last capture is the record. Capturing the week
 * again later would stamp today's team names, injuries and projected draft
 * order onto it — and a renamed team's old name is exactly what
 * src/teamIdentity.mjs reads out of these snapshots to recognise it.
 *
 * Snapshots written before this rule carry no `settled` flag. One counts as
 * settled when it has scores for a week Sleeper has since scored: every such
 * snapshot on record was captured after its week ended, and the rule errs
 * toward keeping history, never toward rewriting it. A legacy snapshot of an
 * elimination format without its ledger is the exception — every edition of
 * that format reads the ledger, so it is captured again.
 */
export function isSettledSnapshot(snapshot, league) {
  if (!snapshot) return false;
  if (typeof snapshot.settled === 'boolean') return snapshot.settled;
  if (eliminates(league) && !snapshot.elimination) return false;
  return Boolean(snapshot.played) && Number.isInteger(league.lastScoredWeek) && snapshot.week <= league.lastScoredWeek;
}

/**
 * A settled week, read back from disk in the shape captureWeek returns. Its
 * transactions come from the raw bundle saved beside it, read as WeekData. The
 * projected draft order may be computed now: a snapshot written before the
 * order was recorded has none, and computing it from today's standings is what
 * every edition did before this rule. The same goes for an order saved with a
 * playoff line for a league that has no playoffs. A bench pain award saved before it
 * checked positions is worked out again from the week's own records
 * (week.mjs#withLegalBenchPain), and a best ball week saved with fields that
 * judge a lineup is read without them (week.mjs#withoutLineupJudgements). A week
 * of a guillotine league saved as another format is read in this one
 * (snapshotInFormat), and what is built from its ledger is worked out from the
 * weeks on disk. Nothing is written, and `kept` says so.
 */
async function readSettledWeek({ provider, store, assets, league, teams, players, week, config, tradedPicks, snapshot: saved }) {
  const raw = store.loadRaw(league.season, week);
  // A settled week whose raw bundle is gone is fetched again for its
  // transactions; nothing is saved, so the settled record stays as it is.
  const bundle = raw ?? { ...(await provider.fetchWeek(week)), provider: provider.name };
  const { transactions, transactionsUnavailable = false, brackets = null } = readBundle(bundle, {
    store,
    assets,
    league,
    teams,
    players,
  });
  let snapshot = snapshotInFormat({ store, assets, league, teams, players, snapshot: saved, bundle });
  if (snapshot !== saved) {
    const onDisk = { store, assets, league, teams, players, config, throughWeek: week };
    snapshot = {
      ...snapshot,
      elimination: readEliminationLedger(onDisk),
      danger: readDangerBoard(onDisk),
      faab: readFaabMarket(onDisk),
      byeExposure: readByeExposure(onDisk),
    };
  }
  // A best ball week saved before its starters were worked out counted the byes
  // of a placeholder lineup. Read again; the file stays as it was.
  if (snapshot.byeExposure?.some((entry) => !entry.scoredWeeks && !entry.startersUnavailable) && wasBestBall(snapshot, league.bestBall)) {
    const bestBallLeague = { ...league, bestBall: true };
    snapshot = {
      ...snapshot,
      byeExposure: readByeExposure({ store, assets, league: bestBallLeague, teams, players, config, throughWeek: week }),
    };
  }
  const savedOrder = league.noPlayoffs && !snapshot.draftOrder?.noPlayoffs ? null : snapshot.draftOrder;
  const draftOrder = savedOrder ?? readDraftOrder({ league, teams, config, tradedPicks });
  return {
    // A multi-week week's snapshot has no analysis, only the marker.
    analysis:
      (wasBestBall(snapshot, league.bestBall)
        ? withoutLineupJudgements(snapshot.analysis)
        : withLegalBenchPain(snapshot.analysis, league.startingSlots)) ?? null,
    ...(snapshot.multiWeekMatchup ? { multiWeekMatchup: snapshot.multiWeekMatchup } : {}),
    transactions,
    ...(transactionsUnavailable ? { transactionsUnavailable } : {}),
    played: snapshot.played,
    ...(snapshot.elimination ? { elimination: snapshot.elimination } : {}),
    ...(snapshot.danger ? { danger: snapshot.danger } : {}),
    ...(snapshot.faab ? { faab: snapshot.faab } : {}),
    ...(snapshot.byeExposure ? { byeExposure: snapshot.byeExposure } : {}),
    ...(draftOrder ? { draftOrder } : {}),
    ...(brackets ? { brackets } : {}),
    rawPath: raw ? store.rawPath(league.season, week) : null,
    snapshotPath: store.snapshotPath(league.season, week),
    kept: true,
  };
}

/**
 * Fetch one week, save the raw bundle and the analyzed snapshot.
 *
 * `provider` is openLeague's; a caller holding only a `client` gets the
 * league's provider wrapped around it. `backfilled` flags the snapshot as
 * written to fill a gap (see catchUpWeeks); a week before
 * `league.lastScoredWeek` is flagged whatever the caller passes.
 * `afterSeason` says the league is an earlier season's, opened by its own ID
 * once a later season had begun: the snapshot is flagged `fetchedAfterSeason`,
 * which is how the season's summary knows nobody covered the week at the time,
 * and no upcoming byes are worked out for a season with none left.
 */
export async function captureWeek({
  provider = null,
  client = null,
  store,
  assets,
  league,
  teams,
  players,
  week,
  config = null,
  draftCapital = null,
  backfilled: callerBackfilled = false,
  afterSeason = false,
}) {
  const source = providerInstance({ provider, client, league, config });
  const tradedPicks = draftCapital?.tradedPicks ?? [];
  const stored = store.loadSnapshot(league.season, week);
  if (isSettledSnapshot(stored, league)) {
    return readSettledWeek({ provider: source, store, assets, league, teams, players, week, config, tradedPicks, snapshot: stored });
  }

  // A week fetched after the league has scored a later week carries today's
  // names and lists, whoever asked for it, so it is saved backfilled. The week
  // just scored and the current week stay live; a league that reports no last
  // scored week keeps the caller's flag.
  const backfilled =
    callerBackfilled || (Number.isInteger(league.lastScoredWeek) && week < league.lastScoredWeek);

  // Saved exactly as fetched, tagged with the provider it came from; analysis
  // reads it as WeekData.
  const bundle = { provider: source.name, ...(await source.fetchWeek(week)) };
  // A week captured live saves who sat on each taxi squad and injured reserve
  // as that week had it (Sleeper's matchup list holds every rostered player).
  // A backfilled capture's lists are today's, so it saves none.
  if (!backfilled && source.name === 'sleeper') {
    bundle.slotLists = teams.map((team) => ({
      rosterId: team.rosterId,
      taxiIds: [...(team.taxiIds || [])],
      reserveIds: [...(team.reserveIds || [])],
    }));
  }
  const rawPath = store.saveRaw(league.season, week, bundle);
  const weekData = readBundle(bundle, { store, assets, league, teams, players });

  // A week inside a matchup period that covers more than one NFL week (ESPN
  // only; Sleeper never sets the marker) has no single week's score: every
  // roster's points are null. analyzeWeek would read each null as 0, so the
  // week is not analyzed at all. The snapshot keeps the marker instead, and
  // every edition that reads the week's analysis refuses it
  // (docs/plans/espn-football.md, decision 12).
  const multiWeekMatchup = weekData.multiWeekMatchup ?? null;
  // Settled once Sleeper has scored the week: from then on this capture is the
  // week's record (isSettledSnapshot).
  const settled = Number.isInteger(league.lastScoredWeek) && week <= league.lastScoredWeek;
  const analysis = multiWeekMatchup
    ? null
    : analyzeWeek({ league, teams, rosters: weekData.rosters, players, week, settled });
  // A best ball team whose lineup so far is not known has no points to go by,
  // but its players' points still say the week has begun.
  const unknownScores = new Set(
    (analysis?.teamWeeks ?? []).filter((entry) => entry.points === null).map((entry) => entry.rosterId),
  );
  const played = analysis
    ? analysis.teamWeeks.some((entry) => entry.points > 0) ||
      weekData.rosters.some(
        (roster) =>
          unknownScores.has(roster.rosterId) && Object.values(roster.playerPoints ?? {}).some((points) => points > 0),
      )
    : false;

  // Who is still in the league, and how close each survivor is to joining
  // them, for the formats where that changes. Built from the weeks already
  // written down plus this one — shared between the elimination ledger and
  // the danger board so both read the identical weekly scores — and written
  // into the snapshot beside them: the field a week was judged against is as
  // much a part of that week's record as the scores are, and history is not
  // rewritten here.
  // A multi-week week has no scores to judge a chop by. Guillotine is refused
  // on ESPN, so the two never meet; if they did, no ledger is built from nulls.
  const weeksThroughNow = eliminates(league) && analysis
    ? [
        ...storedWeekScores({ store, assets, league, teams }, week - 1),
        {
          week,
          played,
          scores: weekScoresOf(analysis),
        },
      ]
    : null;

  const elimination = weeksThroughNow
    ? buildEliminationLedger({
        teams,
        startingSlots: league.startingSlots,
        declared: config?.guillotine?.eliminations ?? [],
        providerChops: league.providerChops,
        weeks: weeksThroughNow,
        throughWeek: week,
      })
    : null;

  // The chop line, this week's survival margin, and every team's rolling
  // floor (src/analysis/danger.mjs) — computed against the elimination
  // ledger just built above, so a roster already chopped this week never
  // sets or clears the chop line for the teams still alive.
  const danger = weeksThroughNow ? buildDangerBoard({ teams, weeks: weeksThroughNow, ledger: elimination }) : null;

  // The waiver market (src/analysis/faab.mjs): what every survivor has left
  // to spend, and what each chop in the ledger just built above released.
  // The raw bundle for this week was already saved above, so savedWeeks
  // picks it straight back up alongside every earlier week already on disk —
  // no second fetch, no separate "this week" case to special-case in.
  const faab = elimination
    ? buildFaabMarket({
        teams,
        waiverBudget: league.waiverBudget,
        ledger: elimination,
        weeks: savedWeeks({ store, assets, league, teams, throughWeek: week }),
        teamsByRosterId: new Map(teams.map((team) => [team.rosterId, team])),
      })
    : null;

  // How many rostered starters each survivor is about to lose to an NFL bye,
  // for the next few weeks starting at this one (src/analysis/byeExposure.mjs).
  // Reads the season's committed config/bye-weeks.<season>.yml table rather
  // than anything fetched above; the elimination ledger just built restricts
  // this to teams still alive, the same convention `danger` and `faab` follow.
  const byeExposure = elimination && !afterSeason
    ? upcomingByeExposure({
        teams,
        players,
        byeWeeks: byeTable(assets, league.season),
        fromWeek: week,
        ledger: elimination,
        source: byeWeekTableSource(league.season),
        bestBall: byeExposureStarters({ store, assets, league, teams, players, fromWeek: week }),
      })
    : null;

  // Where every rookie pick would land if the season ended now, and who holds
  // it. Saved with the week so next week's movement is measured against what
  // was projected then, not recomputed from later standings.
  const draftOrder = readDraftOrder({ league, teams, config, tradedPicks });

  const snapshotPath = store.saveSnapshot(league.season, week, {
    week,
    season: league.season,
    played,
    settled,
    // Captured after the week, to fill a gap (catchUpWeeks): its team names,
    // records and standings are the league's as of that capture, not as of the
    // week. Absent otherwise, so an ordinary snapshot is unchanged.
    ...(backfilled ? { backfilled: true } : {}),
    ...(afterSeason ? { fetchedAfterSeason: true } : {}),
    // What the status report (src/inspect.mjs) names the league by offline:
    // a snapshot is the only thing a league file carries that saw the league.
    // `bestBall` is the setting this week was read under (wasBestBall).
    league: {
      name: league.name ?? null,
      detectedFormat: league.format?.detectedType ?? null,
      bestBall: league.bestBall === true,
    },
    teams: teams.map((team) => ({
      rosterId: team.rosterId,
      name: team.name,
      manager: team.manager,
      record: team.record,
      seasonPointsFor: team.seasonPointsFor,
    })),
    // Absent rather than null in a format where nobody is ever eliminated: an
    // absent key cannot be printed, a null one invites a guess.
    ...(elimination ? { elimination } : {}),
    ...(danger ? { danger } : {}),
    ...(faab ? { faab } : {}),
    ...(byeExposure ? { byeExposure } : {}),
    ...(draftOrder ? { draftOrder } : {}),
    // Never both: a week with no single score keeps the marker, not an
    // analysis of zeros.
    ...(analysis ? { analysis } : { multiWeekMatchup }),
  });

  return {
    analysis,
    ...(multiWeekMatchup ? { multiWeekMatchup } : {}),
    transactions: weekData.transactions,
    // The week's moves are unknown (an ESPN week imported without its
    // transactions file), not none: editions must not call the week quiet.
    ...(weekData.transactionsUnavailable ? { transactionsUnavailable: true } : {}),
    played,
    ...(elimination ? { elimination } : {}),
    ...(danger ? { danger } : {}),
    ...(faab ? { faab } : {}),
    ...(byeExposure ? { byeExposure } : {}),
    ...(draftOrder ? { draftOrder } : {}),
    // The playoff brackets as they stood when the week was fetched (a playoff
    // week of a provider that reads them); read from the raw bundle, not kept
    // in the snapshot.
    ...(weekData.brackets ? { brackets: weekData.brackets } : {}),
    rawPath,
    snapshotPath,
    kept: false,
  };
}

/**
 * The last week that is over: Sleeper's own last scored week when the provider
 * tracks one, else the provider's current week minus one. 0 before the season
 * starts.
 */
export async function lastCompletedWeek({ provider = null, client = null, league, config = null }) {
  const source = providerInstance({ provider, client, league, config });
  if (source.capabilities.lastScoredWeek && Number.isInteger(league.lastScoredWeek) && league.lastScoredWeek >= 0) {
    return league.lastScoredWeek;
  }
  const current = await source.currentWeek({ league });
  if (!current.week) throw new Error('Could not determine the current week, so the last completed week is unknown.');
  return Math.max(0, current.week - 1);
}

/**
 * Saves every completed week that has no settled snapshot on disk, weeks 1
 * through the last completed week (or `through`, when that is earlier), in
 * ascending order: captureWeek builds the guillotine ledger and the FAAB
 * market from the weeks already stored, so a later week must never be
 * captured before an earlier one. A settled week is skipped without a fetch
 * (isSettledSnapshot), which makes a second run a no-op. A week asked for
 * beyond the last completed one is reported, not fetched.
 *
 * Every snapshot written is flagged `backfilled`: it carries today's team
 * names and records, because the provider keeps no history of them. An earlier
 * season is caught up the same way, with its own league open and `afterSeason`
 * passed on to captureWeek.
 *
 * `onWeek({ week, status, result })` is called as each week finishes, `status`
 * being 'saved', 'settled', 'not-played' (no scores yet) or 'not-completed'.
 *
 * → `{ lastCompleted, through, weeks: [{ week, status, result }] }`
 */
export async function catchUpWeeks({ through = null, onWeek = () => {}, ...ctx }) {
  const { store, league } = ctx;
  const lastCompleted = await lastCompletedWeek(ctx);
  const target = Number.isInteger(through) ? through : lastCompleted;
  const weeks = [];
  const finish = (entry) => {
    weeks.push(entry);
    onWeek(entry);
  };
  for (let week = 1; week <= target; week += 1) {
    if (week > lastCompleted) {
      finish({ week, status: 'not-completed', result: null });
      continue;
    }
    if (isSettledSnapshot(store.loadSnapshot(league.season, week), league)) {
      finish({ week, status: 'settled', result: null });
      continue;
    }
    const result = await captureWeek({ ...ctx, week, backfilled: true });
    finish({ week, status: result.played || result.multiWeekMatchup ? 'saved' : 'not-played', result });
  }
  return { lastCompleted, through: target, weeks };
}

/** Weeks 1 through `throughWeek` with no settled snapshot on disk, oldest first. Reads only the disk. */
export function weeksWithoutSettledSnapshot({ store, league, throughWeek }) {
  const missing = [];
  for (let week = 1; week <= throughWeek; week += 1) {
    if (!isSettledSnapshot(store.loadSnapshot(league.season, week), league)) missing.push(week);
  }
  return missing;
}

/**
 * Before an edition about `week` that looks back over the season: saves every
 * earlier week that has no settled snapshot, so the strength window, rivalry
 * records, player histories, the guillotine ledger and the FAAB market do not
 * silently leave a skipped week out. It is catchUpWeeks' loop, stopped at
 * `week - 1`: a settled week is never fetched again, and every snapshot it
 * writes is flagged `backfilled`.
 *
 * A provider with an import route (ESPN under ESPN_ROUTE=import) is never
 * asked for anything: the weeks whose pages are not saved come back as
 * `unsaved`, for the edition to name, and nothing is captured.
 *
 * → `{ missing, weeks, unsaved }`: `missing` the weeks found without a settled
 *   snapshot, `weeks` catchUpWeeks' entries (empty when nothing was missing or
 *   nothing could be fetched), `unsaved` the import route's weeks still to save.
 */
export async function captureEarlierWeeks({ week, onWeek = () => {}, ...ctx }) {
  const missing = weeksWithoutSettledSnapshot({ store: ctx.store, league: ctx.league, throughWeek: week - 1 });
  if (missing.length === 0) return { missing, weeks: [], unsaved: [] };
  const source = providerInstance(ctx);
  if (typeof source.savedPages === 'function') {
    const saved = new Set((source.savedPages()?.weeks ?? []).map((entry) => entry.week));
    return { missing, weeks: [], unsaved: missing.filter((gap) => !saved.has(gap)) };
  }
  const { weeks } = await catchUpWeeks({ ...ctx, provider: source, through: week - 1, onWeek });
  return { missing, weeks, unsaved: [] };
}
