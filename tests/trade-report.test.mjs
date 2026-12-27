import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { marketValueQuery, normalizeMarketValues } from '../src/fantasycalc/client.mjs';
import { currentSeeds } from '../src/analysis/standings.mjs';
import { enrichTransactions } from '../src/analysis/transactions.mjs';
import { seasonAvailability } from '../src/analysis/availability.mjs';
import { restOfSeasonProjection } from '../src/analysis/projectedRole.mjs';
import {
  deriveScoringProfile,
  normalizePlayers,
  normalizeTransactions,
  normalizeWeekRosters,
} from '../src/sleeper/normalize.mjs';
import { ageStageSummary, ageStageText, playerAgeStage } from '../src/analysis/fiveYearPlan.mjs';
import { resolveAgeCurves } from '../src/settings.mjs';
import { TASKS, buildContext, buildPrompt, describePlayer } from '../src/promptContext.mjs';
import { readMarketValues } from '../src/pipeline.mjs';
import { createStore } from '../src/store.mjs';
import { checkPosts } from '../src/validate.mjs';
import { assets } from './fixtures/assets.mjs';

/**
 * The trade report: a DJ Moore-shaped week 3 trade — a receiver and a 2027
 * 2nd one way, a 2027 1st the other — graded against a FantasyCalc snapshot.
 */

const STARTING_SLOTS = ['QB', 'WR', 'WR', 'TE', 'SUPER_FLEX'];

const players = normalizePlayers({
  qbA: { full_name: 'Quarterback A', position: 'QB', team: 'BUF' },
  qbB: { full_name: 'Quarterback B', position: 'QB', team: 'KC' },
  wrDJ: { full_name: 'DJ Moore', position: 'WR', team: 'BUF', age: 29, injury_status: 'Questionable', depth_chart_position: 'SWR', depth_chart_order: 2 },
  wrA1: { full_name: 'Receiver A1', position: 'WR', team: 'MIA' },
  teA: { full_name: 'Tight End A', position: 'TE', team: 'LV' },
  wrB1: { full_name: 'Receiver B1', position: 'WR', team: 'CIN' },
  teB: { full_name: 'Tight End B', position: 'TE', team: 'DET' },
});

const team = (rosterId, name, wins, losses, pointsFor, potential) => ({
  rosterId,
  name,
  manager: `${name.toLowerCase().replace(/\s+/g, '')}_mgr`,
  record: { wins, losses, ties: 0 },
  seasonPointsFor: pointsFor,
  seasonPointsAgainst: 300,
  seasonPotentialPoints: potential,
  playerIds: [],
  starterIds: [],
  taxiIds: [],
  reserveIds: [],
});

const teams = [
  team(1, 'Rebuild Szn', 1, 3, 486.67, 597.05),
  team(2, 'Taco Tuesday', 3, 1, 480.1, 590.3),
  team(3, 'Bystanders', 3, 1, 510.2, 600.0),
];
const teamsByRosterId = new Map(teams.map((t) => [t.rosterId, t]));

function league(type = 'dynasty', scoring = { rec: 0.5, bonus_rec_te: 0.5 }) {
  return {
    name: 'Test League',
    season: '2026',
    status: 'in_season',
    startingSlots: STARTING_SLOTS,
    benchSlots: 5,
    taxiSlots: type === 'dynasty' ? 3 : 0,
    playoffTeams: 2,
    playoffWeekStart: 15,
    waiverBudget: 100,
    format: {
      type,
      source: 'declared',
      declaredType: type,
      detectedType: type,
      scoring: deriveScoringProfile(scoring, { startingSlots: STARTING_SLOTS }),
    },
  };
}

const CONFIG = {
  leagueDisplayName: null,
  editorial: {
    tone: 'dry',
    roast_intensity: 'medium',
    ranking_emoji: {},
    output: { sleeper_max_chars: 900, include_emoji: false },
    banned_phrases: ['Only time will tell.'],
    awards: {},
  },
  rankings: { weekly: {} },
};

const entry = (rosterId, points, starters) => ({
  roster_id: rosterId,
  players: Object.keys(points),
  starters,
  players_points: points,
});

const weeks = [
  { week: 1, rosters: normalizeWeekRosters([entry(1, { qbA: 20, wrDJ: 18.5, wrA1: 8, teA: 6 }, ['qbA', 'wrDJ', 'wrA1', 'teA']), entry(2, { qbB: 18, wrB1: 20, teB: 9 }, ['qbB', 'wrB1', 'teB'])]) },
  { week: 2, rosters: normalizeWeekRosters([entry(1, { qbA: 22, wrDJ: -0.1, wrA1: 9, teA: 5 }, ['qbA', 'wrDJ', 'wrA1', 'teA']), entry(2, { qbB: 17, wrB1: 15, teB: 7 }, ['qbB', 'wrB1', 'teB'])]) },
  { week: 3, rosters: normalizeWeekRosters([entry(1, { qbA: 21, wrA1: 9, teA: 6 }, ['qbA', 'wrA1', 'teA']), entry(2, { qbB: 19, wrB1: 14, teB: 8, wrDJ: 9.7 }, ['qbB', 'wrB1', 'teB', 'wrDJ'])]) },
];

const rawTrade = {
  transaction_id: 'trade-dj',
  type: 'trade',
  status: 'complete',
  leg: 3,
  status_updated: Date.UTC(2026, 8, 30, 2, 21),
  roster_ids: [1, 2],
  adds: { wrDJ: 2 },
  drops: { wrDJ: 1 },
  draft_picks: [
    { season: '2027', round: 1, roster_id: 2, owner_id: 1, previous_owner_id: 2 },
    { season: '2027', round: 2, roster_id: 1, owner_id: 2, previous_owner_id: 1 },
  ],
  waiver_budget: [],
};

const rawWaiver = {
  transaction_id: 'claim-1',
  type: 'waiver',
  status: 'complete',
  leg: 3,
  status_updated: Date.UTC(2026, 8, 29),
  roster_ids: [3],
  adds: { teB2: 3 },
  drops: null,
  settings: { waiver_bid: 5 },
};

function enriched(l = league()) {
  return enrichTransactions({
    transactions: normalizeTransactions([rawTrade, rawWaiver], { teamsByRosterId, players, describePlayer, league: l }),
    league: l,
    teams,
    players,
    weeks,
  });
}

// FantasyCalc's own shape, trimmed to the fields this project reads.
const FANTASYCALC = [
  { player: { name: 'DJ Moore', position: 'WR', sleeperId: 'wrDJ', maybeAge: 29.43 }, value: 2097, overallRank: 100, positionRank: 37 },
  { player: { name: 'Nobody Sleeper Knows', position: 'WR', sleeperId: null }, value: 50, overallRank: 400, positionRank: 150 },
  { player: { name: '2027 1st (Early)', position: 'PICK' }, value: 5128, overallRank: 20, positionRank: 1 },
  { player: { name: '2027 1st (Mid)', position: 'PICK' }, value: 3377, overallRank: 40, positionRank: 2 },
  { player: { name: '2027 1st', position: 'PICK' }, value: 3116, overallRank: 45, positionRank: 3 },
  { player: { name: '2027 1st (Late)', position: 'PICK' }, value: 2594, overallRank: 60, positionRank: 4 },
  { player: { name: '2027 2nd', position: 'PICK' }, value: 1500, overallRank: 120, positionRank: 9 },
  { player: { name: '2026 Pick 1.05', position: 'PICK' }, value: 4000, overallRank: 30, positionRank: 5 },
];

const marketSnapshot = (l = league()) => {
  const query = marketValueQuery({ format: l.format, teamCount: 12 });
  return {
    source: 'FantasyCalc',
    label: query.label,
    fetchedAt: '2026-10-08T23:17:05.924Z',
    week: 3,
    params: query.params,
    caveats: query.caveats,
    ...normalizeMarketValues(FANTASYCALC),
  };
};

function context({
  l = league(),
  marketValues = marketSnapshot(l),
  transactions = enriched(l),
  availability = null,
  projectedRoles = null,
  roster = teams,
} = {}) {
  return buildContext({
    availability,
    projectedRoles,
    task: 'trade-report',
    config: CONFIG,
    league: l,
    teams: roster,
    players,
    week: 3,
    transactions: normalizeTransactions([rawTrade], { teamsByRosterId, players, describePlayer, league: l }),
    enrichedTransactions: transactions,
    marketValues,
  });
}

const field = (ctx, name) => ctx.unavailable.find((entry) => entry.field === name);
const side = (ctx, name) => ctx.trades[0].sides.find((s) => s.team === name);

/* ------------------------------------------------------------ FantasyCalc */

test('the market query is built from the resolved format and scoring profile', () => {
  const query = marketValueQuery({ format: league().format, teamCount: 12 });
  assert.deepEqual(query.params, { isDynasty: true, numQbs: 2, numTeams: 12, ppr: 0.5 });
  assert.equal(
    query.url,
    'https://api.fantasycalc.com/values/current?isDynasty=true&numQbs=2&numTeams=12&ppr=0.5',
  );
  assert.equal(query.label, 'dynasty, superflex, 12 teams, half-PPR');

  const redraft = marketValueQuery({ format: league('redraft', { rec: 1 }).format, teamCount: 10 });
  assert.deepEqual(redraft.params, { isDynasty: false, numQbs: 2, numTeams: 10, ppr: 1 });
});

test('a TE premium, which FantasyCalc cannot price, is stated as a caveat', () => {
  const premium = marketValueQuery({ format: league().format, teamCount: 12 });
  assert.deepEqual(premium.caveats.map((c) => c.factor), ['tightEndPremium']);
  const plain = marketValueQuery({ format: league('dynasty', { rec: 0.5 }).format, teamCount: 12 });
  assert.deepEqual(plain.caveats, []);
});

test('reception scoring FantasyCalc does not price is rounded and said so', () => {
  const query = marketValueQuery({ format: league('dynasty', { rec: 0.8 }).format, teamCount: 12 });
  assert.equal(query.params.ppr, 1);
  assert.match(query.caveats[0].why, /pays 0\.8 per reception/);
});

test('market entries are keyed by Sleeper id, and picks by season and round with their tiers', () => {
  const { players: priced, picks } = normalizeMarketValues(FANTASYCALC);
  assert.deepEqual(priced, {
    wrDJ: { name: 'DJ Moore', position: 'WR', value: 2097, overallRank: 100, positionRank: 37, age: 29.4 },
  });
  assert.deepEqual(picks, {
    '2027-1': { season: '2027', round: 1, generic: 3116, tiers: { Early: 5128, Mid: 3377, Late: 2594 } },
    '2027-2': { season: '2027', round: 2, generic: 1500, tiers: {} },
  });
});

/* -------------------------------------------------------------- pipeline */

function fakeFetch(body, { ok = true, status = 200 } = {}) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    return { ok, status, json: async () => body };
  };
  return { impl, calls };
}

test('the market is fetched once per week, saved, and read back on a re-run', async () => {
  const store = createStore({ dataDir: mkdtempSync(join(tmpdir(), 'pressbox-market-')) });
  const { impl, calls } = fakeFetch(FANTASYCALC);
  const first = await readMarketValues({ store, league: league(), teams, week: 3, fetchImpl: impl });
  assert.equal(first.source, 'FantasyCalc');
  assert.equal(first.players.wrDJ.value, 2097);
  assert.match(first.fetchedAt, /^\d{4}-\d{2}-\d{2}T/);

  const again = await readMarketValues({ store, league: league(), teams, week: 3, fetchImpl: impl });
  assert.deepEqual(again, first);
  assert.equal(calls.length, 1);

  await readMarketValues({ store, league: league(), teams, week: 3, fetchImpl: impl, refresh: true });
  assert.equal(calls.length, 2);
});

test('a failed market fetch is an unavailable result, not a failed edition', async () => {
  const store = createStore({ dataDir: mkdtempSync(join(tmpdir(), 'pressbox-market-')) });
  const down = fakeFetch(null, { ok: false, status: 503 });
  const result = await readMarketValues({ store, league: league(), teams, week: 3, fetchImpl: down.impl });
  assert.match(result.unavailable, /HTTP 503/);
  assert.equal(store.loadMarketValues('2026', 3), null);

  const offline = async () => {
    throw new TypeError('fetch failed');
  };
  const unreachable = await readMarketValues({ store, league: league(), teams, week: 3, fetchImpl: offline });
  assert.match(unreachable.unavailable, /Could not reach FantasyCalc/);
});

/* ------------------------------------------------------------- standings */

test('current seeds order by wins, then points-for', () => {
  assert.deepEqual([...currentSeeds(teams)], [[3, 1], [2, 2], [1, 3]]);
});

/* --------------------------------------------------------------- context */

test('the trade report is a registered task', () => {
  assert.ok(TASKS.includes('trade-report'));
});

test('only trades are graded, and the incidental transaction colour is not repeated', () => {
  const ctx = context();
  assert.equal(ctx.trades.length, 1);
  assert.equal(ctx.transactions, undefined);
  assert.equal(field(ctx, 'transactions'), undefined);
});

test('a side with a tie shows it in its standing', () => {
  const roster = teams.map((t) => (t.name === 'Taco Tuesday' ? { ...t, record: { wins: 2, losses: 1, ties: 1 } } : t));
  assert.equal(side(context({ roster }), 'Taco Tuesday').standing.record, '2-1-1');
  assert.equal(side(context({ roster }), 'Rebuild Szn').standing.record, '1-3');
});

test('each side carries its standing, its players with market values and its roster shape', () => {
  const ctx = context();
  const taco = side(ctx, 'Taco Tuesday');
  assert.deepEqual(taco.standing, {
    team: 'Taco Tuesday',
    record: '3-1',
    currentSeed: 2,
    pointsFor: 480.1,
    maxPointsFor: 590.3,
  });
  assert.deepEqual(taco.received.players, [
    {
      player: "DJ Moore (WR, BUF, age 29) [Questionable], SWR 2 on today's depth chart",
      startsAfter: 'WR',
      ageCurve: {
        stage: 'declining',
        seasonsUntilDecline: 0,
        seasonsUntilCliff: 3,
        text: 'declining, 3 seasons before the cliff',
      },
      market: { value: 2097, overallRank: 100, positionRank: 'WR37', age: 29.4 },
    },
  ]);
  assert.equal(taco.roster.asOfWeek, 3);
  assert.ok(taco.roster.startersAfter.includes('WR DJ Moore 9.2'));
  // SUPER_FLEX makes a running back startable, so an empty RB room is shown.
  assert.equal(taco.roster.depthBefore, 'QB 1, WR 1, TE 1, RB 0');
  assert.equal(taco.roster.depthAfter, 'QB 1, WR 2, TE 1, RB 0');

  const rebuildSzn = side(ctx, 'Rebuild Szn');
  assert.ok(rebuildSzn.roster.startersAfter.includes('WR EMPTY'));
  assert.deepEqual(rebuildSzn.gaveUp.players[0].startedBefore, 'WR');
});

test('starter lines show the per-game average beside this week\'s projection, and the basis names the blend', () => {
  const l = league();
  const values = (extra = {}) => ({
    blend: { perGameWeight: 1, projectionWeight: 1 },
    perGame: { wrDJ: { pointsPerGame: 9.2, gamesPlayed: 2 } },
    perGameThrough: 2,
    projections: { wrDJ: [{ week: 3, gamesPlayed: 1, points: 11.4 }] },
    ...extra,
  });
  const lines = (starterValues) => {
    const transactions = enrichTransactions({
      transactions: normalizeTransactions([rawTrade], { teamsByRosterId, players, describePlayer, league: l }),
      league: l,
      teams,
      players,
      weeks,
      starterValues,
    });
    return side(context({ l, transactions }), 'Taco Tuesday').roster;
  };

  const blended = lines(values());
  assert.ok(blended.startersAfter.includes('WR DJ Moore 9.2/g, proj 11.4'));
  assert.match(blended.valueBasis, /blend of points per game played, weeks 1–2/);

  assert.ok(lines(values({ onBye: ['wrDJ'] })).startersAfter.includes('WR DJ Moore 9.2/g, bye'));
  assert.ok(lines(values({ projections: { wrDJ: [] } })).startersAfter.includes('WR DJ Moore 9.2/g, no projection'));

  const fallback = lines(values({ projections: null, projectionsUnavailable: 'ESPN does not report projections' }));
  assert.ok(fallback.startersAfter.includes('WR DJ Moore 9.2'));
  assert.match(fallback.valueBasis, /projections are not used \(ESPN does not report projections\)/);
});

test('a dynasty pick carries its original team\'s facts and market range, never a tier', () => {
  const ctx = context();
  const [pick] = side(ctx, 'Rebuild Szn').received.picks;
  assert.deepEqual(pick, {
    pick: '2027 round 1',
    originalTeam: 'Taco Tuesday',
    originalTeamNow: {
      team: 'Taco Tuesday',
      record: '3-1',
      currentSeed: 2,
      pointsFor: 480.1,
      maxPointsFor: 590.3,
    },
    market: { generic: 3116, tiers: { Early: 5128, Mid: 3377, Late: 2594 } },
  });

  const slot = field(ctx, 'projectedDraftSlot');
  assert.ok(slot, 'a traded pick needs the projectedDraftSlot entry');
  assert.match(slot.instruction, /Do not place any pick in a tier/);
  assert.match(slot.instruction, /do not name a draft slot/);
});

test('each side\'s received total is summed for the model, with picks at their generic value', () => {
  const ctx = context();
  assert.deepEqual(side(ctx, 'Taco Tuesday').receivedMarketTotal, {
    value: 2097 + 1500,
    basis: 'players plus picks at their generic value',
    bestAsset: { item: 'DJ Moore', value: 2097 },
    count: 2,
    unpriced: [],
  });
  assert.equal(side(ctx, 'Rebuild Szn').receivedMarketTotal.value, 3116);
  assert.deepEqual(side(ctx, 'Rebuild Szn').receivedMarketTotal.bestAsset, { item: '2027 round 1 pick', value: 3116 });
});

test('the market is labelled with its source, settings, fetch date and caveats', () => {
  const ctx = context();
  assert.equal(ctx.marketValues.source, 'FantasyCalc');
  assert.equal(ctx.marketValues.settings, 'dynasty, superflex, 12 teams, half-PPR');
  assert.equal(ctx.marketValues.fetchedAt, '2026-10-08T23:17:05.924Z');
  assert.deepEqual(ctx.marketValues.caveats.map((c) => c.factor), ['tightEndPremium']);
  assert.match(field(ctx, 'marketValuesAtTradeTime').why, /2026-10-08T23:17:05.924Z/);
});

test('the prototype\'s unavailable entries are always present', () => {
  const ctx = context();
  for (const name of ['managerMotives', 'projections', 'injuryDetail']) assert.ok(field(ctx, name), name);
});

test('the side that gave a player up reads the same depth chart line, labelled as today', () => {
  const ctx = context();
  assert.match(side(ctx, 'Rebuild Szn').gaveUp.players[0].player, /SWR 2 on today's depth chart/);
});

/* ----------------------------------------------------------- availability */

/** One season's weeks as normalizePlayerStats reports them, from compact rows. */
const seasonWeeks = (rows) =>
  rows.map(([week, status, { gs = 1, snaps = 50, points = 10 } = {}]) => ({
    week,
    status,
    team: 'BUF',
    gamesPlayed: status === 'played' ? 1 : null,
    gamesStarted: status === 'played' ? gs : null,
    offensiveSnaps: status === 'played' ? snaps : null,
    teamOffensiveSnaps: status === 'played' ? 64 : null,
    points: status === 'played' ? points : null,
  }));

/**
 * readAvailability's result for the trade, with DJ Moore (the one moved
 * player) given this season's `weeks`; last season could not be read unless
 * `lastSeasonUnavailable` is false.
 */
function availabilityFor(weeks, { current = true, depthChart = null, lastSeasonUnavailable = true } = {}) {
  return {
    source: 'Sleeper',
    points: 'half-PPR',
    caveats: [],
    seasons: [
      {
        season: '2026',
        current,
        throughWeek: 3,
        byeWeeks: 'config/bye-weeks.2026.yml',
        players: { wrDJ: seasonAvailability(seasonWeeks(weeks), { current, depthChart }) },
        unavailable: {},
      },
      {
        season: '2025',
        current: false,
        throughWeek: 18,
        byeWeeks: null,
        byeWeeksUnavailable: 'No bye-week table for 2025.',
        players: {},
        unavailable: lastSeasonUnavailable ? { wrDJ: 'Sleeper answered 503.' } : {},
      },
    ],
  };
}

const STARTER_WEEKS = [[1, 'played', { snaps: 48 }], [2, 'missed'], [3, 'played', { snaps: 56, points: 0 }]];

test('each moved player carries his availability per season, this season first, as facts', () => {
  const ctx = context({ availability: availabilityFor(STARTER_WEEKS) });
  const [now, before] = side(ctx, 'Taco Tuesday').received.players[0].availability;
  assert.deepEqual(now, {
    season: '2026',
    through: 'week 3',
    role: 'regular starter (started most of the games he played)',
    gamesPlayed: 2,
    teamGames: 3,
    gamesStarted: 2,
    missedWeeks: [2],
    offensiveSnapShare: '81%',
    snapShareGames: 2,
    pointsPerGamePlayed: 5,
  });
  assert.deepEqual(before, { season: '2025', through: 'week 18', unavailable: 'Sleeper answered 503.' });
  // The side that gave him up reads the same facts.
  assert.deepEqual(side(ctx, 'Rebuild Szn').gaveUp.players[0].availability, [now, before]);
  assert.deepEqual(ctx.availability, {
    source: 'Sleeper',
    seasons: [{ season: '2026', through: 'week 3' }, { season: '2025', through: 'week 18' }],
    points: 'half-PPR',
  });
  assert.equal(field(ctx, 'availability'), undefined);
});

test('a backup who did not play reads "did not play (backup)", with no missed weeks and no snap share', () => {
  const weeks = [[1, 'played', { gs: 0, snaps: 5 }], [2, 'missed'], [3, 'missed']];
  const ctx = context({ availability: availabilityFor(weeks, { depthChart: { position: 'WR', order: 4 } }) });
  const [now] = side(ctx, 'Taco Tuesday').received.players[0].availability;
  assert.equal(now.role, 'backup');
  assert.equal(now.gamesStarted, 0);
  assert.equal('missedWeeks' in now, false);
  assert.deepEqual(now.didNotPlay.weeks, [2, 3]);
  assert.match(now.didNotPlay.why, /did not play \(backup\)/);
  assert.equal('offensiveSnapShare' in now, false);
});

test('a week whose bye cannot be told is listed as such, with the entry naming the missing table', () => {
  const availability = availabilityFor([], { lastSeasonUnavailable: false });
  availability.seasons[1].players.wrDJ = seasonAvailability(seasonWeeks([[1, 'played'], [2, 'unaccounted'], [3, 'played']]));
  const ctx = context({ availability });
  const [, before] = side(ctx, 'Taco Tuesday').received.players[0].availability;
  assert.deepEqual(before.weeksWithoutAGameByeUnknown, [2]);
  assert.equal('teamGames' in before, false);
  assert.match(field(ctx, 'availabilityByeWeeks').why, /No bye-week table for 2025/);
});

test('without player stats (an ESPN league), no player carries availability and the entry says why', () => {
  const ctx = context({ availability: { unavailable: 'ESPN player stats are not read in this version.' } });
  assert.equal('availability' in side(ctx, 'Taco Tuesday').received.players[0], false);
  assert.equal(ctx.availability, undefined);
  const entry = field(ctx, 'availability');
  assert.match(entry.why, /ESPN player stats are not read/);
  assert.match(entry.instruction, /do not call any player durable or fragile/);
});

test('the prompt keeps any injury read the model\'s own, never a fact', () => {
  const prompt = buildPrompt({ task: 'trade-report', context: context({ availability: availabilityFor(STARTER_WEEKS) }), assets });
  assert.match(prompt, /injury-prone, durable or fragile is your read/);
  assert.match(prompt, /`didNotPlay` are not missed games/);
});

/* ------------------------------------------------------------ role ahead */

/** readProjectedRoles' result for the trade, with DJ Moore's entry. */
const rolesFor = (entry, extra = {}) => ({
  source: 'Sleeper',
  season: '2026',
  fromWeek: 3,
  throughWeek: 18,
  share: 0.3,
  points: 'half-PPR',
  caveats: [],
  players: { wrDJ: { depthChart: { position: 'SWR', order: 2 }, ...entry } },
  unavailable: {},
  ...extra,
});
const rest = (segments, { notProjectedWeeks = [], byeWeek = null } = {}) =>
  restOfSeasonProjection(
    segments.flatMap(([from, through, points]) =>
      Array.from({ length: through - from + 1 }, (_, i) => ({ week: from + i, gamesPlayed: 1, points })),
    ).filter((row) => !notProjectedWeeks.includes(row.week)),
    { fromWeek: 3, throughWeek: 18, byeWeek },
  );
const roleAhead = (ctx) => side(ctx, 'Taco Tuesday').received.players[0].roleAhead;

test('a projection that halves shows the split and the week, as an expectation in figures', () => {
  const ctx = context({ projectedRoles: rolesFor({ restOfSeason: rest([[3, 8, 8.2], [9, 18, 4]], { byeWeek: 7 }), role: null }) });
  const view = roleAhead(ctx);
  assert.equal(view.restOfSeason, 'about 8.2 a week through week 8, about 4.0 a week from week 9');
  assert.deepEqual(view.restOfSeasonLevels, [
    { weeks: 'weeks 3–8', pointsPerGame: 8.2, projectedGames: 5 },
    { weeks: 'weeks 9–18', pointsPerGame: 4, projectedGames: 10 },
  ]);
  assert.equal(view.byeWeek, 7);
  // The same player is described the same way on the side that gave him up.
  assert.deepEqual(side(ctx, 'Rebuild Szn').gaveUp.players[0].roleAhead, view);
  assert.deepEqual(ctx.restOfSeason, { source: 'Sleeper', weeks: 'weeks 3–18', points: 'half-PPR', splitWhenLevelChangesBy: '30%' });
  assert.equal(field(ctx, 'projections'), undefined);
});

test('a steady projection shows one rest-of-season figure', () => {
  const view = roleAhead(context({ projectedRoles: rolesFor({ restOfSeason: rest([[3, 18, 8.2]], { notProjectedWeeks: [12] }) }) }));
  assert.equal(view.restOfSeason, 'about 8.2 a week (weeks 3–18)');
  assert.equal('restOfSeasonLevels' in view, false);
  assert.deepEqual(view.notProjectedWeeks, [12]);
});

test('the prompt says projections are expectations and forbids inventing why one changes', () => {
  const prompt = buildPrompt({ task: 'trade-report', context: context({ projectedRoles: rolesFor({ restOfSeason: rest([[3, 18, 8]]) }) }), assets });
  assert.match(prompt, /A projection is\s+the projector's expectation, not a fact/);
  assert.match(prompt, /Nothing here says why a projection changes\. Do not invent a\s+reason/);
});

test("a contingent backup names his fill-in weeks, and his fill-in average is never his expected output", () => {
  const role = { above: ['qbA'], startWeeks: [1, 2], contingent: true, fillIns: [{ week: 1, outAbove: ['qbA'] }, { week: 2, outAbove: ['qbA'] }], fillInPointsPerGame: 14.3, unknown: null };
  const ctx = context({ projectedRoles: rolesFor({ restOfSeason: rest([]), role }) });
  const view = roleAhead(ctx);
  assert.equal(view.role, 'contingent backup');
  assert.deepEqual(view.startsThisSeason, [1, 2]);
  assert.deepEqual(view.fillIn.weeks, [1, 2]);
  assert.match(view.fillIn.why, /week 1: Quarterback A .* out; week 2: Quarterback A .* out/);
  assert.equal(view.fillIn.pointsPerGame, 14.3);
  assert.match(view.fillIn.note, /not his expected weekly output/);
  assert.equal(view.restOfSeason, 'no projection for weeks 3–18');
  const prompt = buildPrompt({ task: 'trade-report', context: ctx, assets });
  assert.match(prompt, /never as what he\s+is expected to score/);
});

test('a player whose starts were his own says so, and an unchecked one says why', () => {
  const own = roleAhead(context({ projectedRoles: rolesFor({ restOfSeason: rest([[3, 18, 8]]), role: { above: ['qbA'], startWeeks: [1], contingent: false, fillIns: [], fillInPointsPerGame: null, unknown: null } }) }));
  assert.equal(own.startsWereFillIns, false);
  const unread = roleAhead(context({ projectedRoles: rolesFor({ restOfSeason: rest([[3, 18, 8]]), contingentUnknown: 'Sleeper answered 503.' }) }));
  assert.equal(unread.fillInCheck, 'Not known: Sleeper answered 503.');
});

test('without projections (an ESPN league), no player carries a role ahead and the entry says why', () => {
  for (const projectedRoles of [null, { unavailable: 'ESPN player projections are not read in this version.' }]) {
    const ctx = context({ projectedRoles });
    assert.equal('roleAhead' in side(ctx, 'Taco Tuesday').received.players[0], false);
    assert.equal(ctx.restOfSeason, undefined);
    assert.match(field(ctx, 'projections').instruction, /do not say\s+his role is growing or shrinking/);
  }
  const unchecked = context({ projectedRoles: rolesFor({ restOfSeason: rest([[3, 18, 8]]) }, { contingentUnavailable: 'no stats.' }) });
  assert.match(field(unchecked, 'fillInStarts').instruction, /Do not call any player a fill-in/);
});

test('without a market, no value reaches the model and the reason is stated', () => {
  const ctx = context({ marketValues: { unavailable: 'FantasyCalc returned HTTP 503' } });
  assert.equal(ctx.marketValues, undefined);
  const taco = side(ctx, 'Taco Tuesday');
  assert.equal(taco.receivedMarketTotal, undefined);
  assert.equal('market' in taco.received.players[0], false);
  assert.equal('market' in taco.received.picks[0], false);
  const entry = field(ctx, 'marketValues');
  assert.match(entry.why, /HTTP 503/);
  assert.match(entry.instruction, /Do not quote, estimate or recall any trade value/);
  assert.equal(field(ctx, 'marketValuesAtTradeTime'), undefined);
});

test('a redraft trade carries no picks and says picks are not an asset', () => {
  const l = league('redraft');
  const ctx = context({ l });
  for (const s of ctx.trades[0].sides) {
    assert.equal(s.received.picks, undefined);
    assert.equal(s.gaveUp.picks, undefined);
  }
  assert.equal(side(ctx, 'Taco Tuesday').receivedMarketTotal.basis, 'players only');
  assert.equal(field(ctx, 'projectedDraftSlot'), undefined);
  assert.match(field(ctx, 'draftPicks').why, /redraft league/);
});

test('a guillotine trade carries no picks, no record and no seed', () => {
  const l = league('guillotine');
  const ctx = context({ l });
  const taco = side(ctx, 'Taco Tuesday');
  assert.equal(taco.received.picks, undefined);
  assert.deepEqual(taco.standing, { team: 'Taco Tuesday', pointsFor: 480.1, maxPointsFor: 590.3 });
  assert.match(field(ctx, 'draftPicks').why, /eliminated/);
});

/* ---------------------------------------------------------------- prompt */

test('the prompt states the format\'s rule for picks and nothing from the others', () => {
  const dynasty = buildPrompt({ task: 'trade-report', context: context(), assets });
  assert.match(dynasty, /# Trade Report/);
  assert.match(dynasty, /do not\s+put it in a tier or name a slot/);
  assert.doesNotMatch(dynasty, /weekly floor/);

  const redraft = buildPrompt({ task: 'trade-report', context: context({ l: league('redraft') }), assets });
  assert.match(redraft, /Ignore draft picks\s+entirely/);
  assert.doesNotMatch(redraft, /projectedDraftSlot` entry/);

  const guillotine = buildPrompt({ task: 'trade-report', context: context({ l: league('guillotine') }), assets });
  assert.match(guillotine, /weekly floor/);
});

test('the prompt allows a trade with no clear winner', () => {
  const prompt = buildPrompt({ task: 'trade-report', context: context(), assets });
  assert.match(prompt, /no clear winner may be called exactly that/);
});

test('a trade report with no trade in it is refused', () => {
  const quiet = context({ transactions: enriched().filter((t) => t.type !== 'trade') });
  assert.equal(quiet.trades, undefined);
  assert.throws(() => buildPrompt({ task: 'trade-report', context: quiet, assets }), /no completed trade/);
});

test('an edition in the requested four-post shape passes the Sleeper length check', () => {
  const max = context().editorial.sleeperMaxChars;
  const edition = [
    'TRADE REPORT • 1/4\n\nTaco Tuesday gets DJ Moore and a 2027 round 2 pick. Rebuild Szn get a 2027 round 1.',
    'TRADE REPORT • 2/4\n\nTACO TUESDAY: B\nDJ Moore fills a receiver slot that was otherwise thin.',
    'TRADE REPORT • 3/4\n\nREBUILD_SZN AND THE BOYS: B-\nA 1-3 team turning a starter into a 1st.',
    'TRADE REPORT • 4/4\n\nVERDICT: even. Where Taco Tuesday finishes decides it.',
  ].join('\n%%%\n');
  const result = checkPosts(edition, { maxChars: max });
  assert.equal(result.count, 4);
  assert.ok(result.allOk);
});

/* ------------------------------------------------------------- age curve */

const CURVES = resolveAgeCurves({});

test('a 29-year-old RB is on his last season before the cliff; a 26-year-old WR is at peak, before decline', () => {
  const rb = playerAgeStage({ position: 'RB', age: 29 }, CURVES);
  assert.deepEqual(rb, { stage: 'declining', seasonsUntilDecline: 0, seasonsUntilCliff: 1 });
  assert.equal(ageStageText(rb), 'declining, last season before the cliff');
  const wr = playerAgeStage({ position: 'WR', age: 26 }, CURVES);
  assert.equal(wr.stage, 'peak');
  assert.equal(wr.seasonsUntilDecline, 3);
  assert.equal(ageStageText(wr), 'at peak, 3 seasons before decline');
  assert.equal(playerAgeStage({ position: 'TE', age: 33 }, CURVES).stage, 'cliff');
});

test('a player with no age or no curve is unstaged, never guessed', () => {
  assert.match(playerAgeStage({ position: 'WR' }, CURVES).unavailable.reason, /no age/);
  assert.match(playerAgeStage({ position: 'K', age: 30 }, CURVES).unavailable.reason, /no curve for K/);
  assert.match(playerAgeStage(undefined, CURVES).unavailable.reason, /not in the player dictionary/);
});

test('a dynasty side carries a summary of the stages it received and gave up', () => {
  const ctx = context();
  assert.deepEqual(side(ctx, 'Taco Tuesday').ageCurveSummary, { received: '1 declining', gaveUp: 'no players' });
  assert.equal(ageStageSummary([{ stage: 'peak' }, { stage: 'peak' }, { stage: 'cliff' }, { unavailable: {} }]),
    '2 at peak, 1 past the cliff, 1 with no stage');
});

test('redraft and guillotine trade reports carry no stages', () => {
  for (const type of ['redraft', 'guillotine']) {
    const ctx = context({ l: league(type) });
    for (const s of ctx.trades[0].sides) {
      assert.equal(s.ageCurveSummary, undefined);
      for (const p of [...s.received.players, ...s.gaveUp.players]) assert.equal(p.ageCurve, undefined);
    }
  }
});
