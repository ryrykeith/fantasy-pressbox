import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { starterValueSource, unreadableStatsWarning } from '../src/analysis/starterValue.mjs';
import { enrichTransactions } from '../src/analysis/transactions.mjs';
import { readStarterValues, readTransactions } from '../src/pipeline.mjs';
import { describePlayer } from '../src/promptContext.mjs';
import { DEFAULT_RANKINGS, resolveSettings, resolveTradeBlend } from '../src/settings.mjs';
import { deriveScoringProfile, normalizePlayers, normalizeTransactions, normalizeWeekRosters } from '../src/sleeper/normalize.mjs';
import { createStore } from '../src/store.mjs';
import { assets } from './fixtures/assets.mjs';

// Who starts for a side of a trade: the lineup solver ranks on a blend of
// points per game PLAYED and this week's projection (src/analysis/starterValue.mjs),
// never on the literal Sleeper lineup and never on points per rostered week.
// Every number is invented; nothing reaches the network.

const EVEN = { perGameWeight: 1, projectionWeight: 1 };

/* ------------------------------------------------------------- the value */

const source = (overrides = {}) =>
  starterValueSource({
    week: 7,
    blend: EVEN,
    perGame: { te: { pointsPerGame: 9.6, gamesPlayed: 4 } },
    perGameThrough: 6,
    projections: { te: [{ week: 7, gamesPlayed: 1, points: 9.3 }] },
    ...overrides,
  });

test('the value is the configured blend of per-game average and this week\'s projection', () => {
  assert.equal(source().valueOf('te').value, 9.45);
  assert.equal(source({ blend: { perGameWeight: 3, projectionWeight: 1 } }).valueOf('te').value, 9.525);
  assert.equal(source({ blend: { perGameWeight: 0, projectionWeight: 1 } }).valueOf('te').value, 9.3);
  assert.deepEqual(source().valueOf('te'), { value: 9.45, pointsPerGame: 9.6, projection: 9.3, projectionNote: null });
  assert.match(source().basis, /blend of points per game played, weeks 1–6.*\(weight 1\).*week 7 projection \(weight 1\)/);
});

test('a player on a bye is ranked on his per-game average and marked', () => {
  const bye = source({ onBye: ['te'] }).valueOf('te');
  assert.deepEqual(bye, { value: 9.6, pointsPerGame: 9.6, projection: null, projectionNote: 'bye' });
});

test('a player Sleeper does not project to play is ranked on his average and marked, not on a 0', () => {
  for (const projections of [{ te: [] }, { te: [{ week: 7, gamesPlayed: 0, points: 0 }] }, { te: [{ week: 7, gamesPlayed: 1, points: null }] }]) {
    const out = source({ projections }).valueOf('te');
    assert.equal(out.value, 9.6);
    assert.equal(out.projectionNote, 'no projection');
  }
  // A projection that could not be read is its own note.
  assert.equal(source({ projections: {} }).valueOf('te').projectionNote, 'projection unread');
});

test('without projections the value is the per-game average and the basis says it fell back', () => {
  const fallback = source({ projections: null, projectionsUnavailable: 'ESPN does not report projections' });
  assert.deepEqual(fallback.valueOf('te'), { value: 9.6, pointsPerGame: 9.6 });
  assert.equal(fallback.usesProjections, false);
  assert.match(fallback.basis, /projections are not used \(ESPN does not report projections\)/);
});

test('a player with no game yet is ranked on his projection, and one with nothing is unscored', () => {
  const rookie = source({ perGame: {} });
  assert.equal(rookie.valueOf('te').value, 9.3);
  assert.equal(rookie.valueOf('te').pointsPerGame, null);
  assert.equal(rookie.valueOf('nobody').value, null);
  // Stats that could not be read are unscored, never a 0 average.
  const unread = source({ unreadable: ['te'] });
  assert.equal(unread.valueOf('te').pointsPerGame, null);
  assert.match(unread.basis, /1 player\(s\) whose stats could not be read are unscored/);
});

test('an unscored player is named in the basis and in the CLI warning, so he can be traced', () => {
  const names = ['Tight End A (TE, KC, age 27)', 'Receiver B (WR, FA)'];
  const unread = source({ unreadable: ['te', 'wr'], unreadableNames: names });
  assert.match(unread.basis, /2 player\(s\) whose stats could not be read are unscored \(Tight End A \(TE, KC, age 27\); Receiver B \(WR, FA\)\)/);
  assert.equal(
    unreadableStatsWarning(names),
    'Stats could not be read for 2 rostered player(s): Tight End A (TE, KC, age 27); Receiver B (WR, FA). They are unscored when solving who starts.',
  );
});

/* ---------------------------------------------------- the settings (blend) */

test('the blend is an even one by default and is set under trade in rankings.yml', () => {
  assert.deepEqual(resolveTradeBlend(DEFAULT_RANKINGS), EVEN);
  const load = (trade) => resolveSettings({ defaults: { rankings: DEFAULT_RANKINGS }, league: { rankings: { trade } } }).rankings;
  assert.deepEqual(resolveTradeBlend(load({ projection_weight: 3 })), { perGameWeight: 1, projectionWeight: 3 });
  assert.throws(() => load({ per_game_weight: -1 }), /trade\.per_game_weight.*0 or more/);
  assert.throws(() => load({ per_game_weight: 0, projection_weight: 0 }), /both 0/);
  assert.throws(() => load({ per_game: 1 }), /does not read/);
  assert.throws(() => load({ projection_weight: '2' }), /trade\.projection_weight/);
});

/* ------------------------------------------------- the solver (a trade) */

const STARTING_SLOTS = ['QB', 'WR', 'WR', 'FLEX'];
const players = normalizePlayers({
  qbB: { full_name: 'Quarterback B', position: 'QB', team: 'KC' },
  wrDJ: { full_name: 'DJ Moore', position: 'WR', team: 'CHI' },
  wrB1: { full_name: 'Receiver B1', position: 'WR', team: 'CIN' },
  wrB2: { full_name: 'Receiver B2', position: 'WR', team: 'LAR' },
  wrB3: { full_name: 'Receiver B3', position: 'WR', team: 'DAL' },
  rbB: { full_name: 'Back B', position: 'RB', team: 'DET' },
  qbA: { full_name: 'Quarterback A', position: 'QB', team: 'BUF' },
});
const teams = [
  { rosterId: 1, name: 'Pick Six Appeal' },
  { rosterId: 2, name: 'Deep Receivers' },
];
const teamsByRosterId = new Map(teams.map((t) => [t.rosterId, t]));
const league = (week = 3) => ({
  season: '2026',
  lastScoredWeek: week - 1,
  provider: 'sleeper',
  startingSlots: STARTING_SLOTS,
  waiverBudget: null,
  format: { type: 'dynasty', scoring: deriveScoringProfile({}, { startingSlots: STARTING_SLOTS }) },
});

const entry = (rosterId, points, starters) => ({ roster_id: rosterId, players: Object.keys(points), starters, players_points: points });
// Roster 2 gives up a back and receives a receiver who, in the literal lineup, never started.
const roster1 = (starters) => entry(1, { qbA: 20, wrDJ: 15, rbB: 0 }, starters);
const roster2 = (starters) => entry(2, { qbB: 18, wrB1: 20, wrB2: 18, wrB3: 16 }, starters);

const rawTrade = (week) => ({
  transaction_id: 'trade-1',
  type: 'trade',
  status: 'complete',
  leg: week,
  status_updated: Date.UTC(2026, 8, 22, 3, 30),
  roster_ids: [1, 2],
  adds: { wrDJ: 2 },
  drops: { wrDJ: 1 },
  draft_picks: [],
  waiver_budget: [],
});

const trade = (week = 3) => normalizeTransactions([rawTrade(week)], { teamsByRosterId, players, describePlayer, league: league(week) });

function enrich({ literalStarters, starterValues, week = 3 }) {
  const rosters = [roster1(literalStarters.one), roster2(literalStarters.two)];
  const weeks = Array.from({ length: week }, (_, i) => ({ week: i + 1, rosters: normalizeWeekRosters(rosters) }));
  const [result] = enrichTransactions({ transactions: trade(week), league: league(week), teams, players, weeks, starterValues });
  return result.sides.find((side) => side.rosterId === 2).roster;
}

// Roster 2 receives wrDJ (12 a game played, projected 30) against three
// receivers at 20, 18 and 16 for two WR slots and a flex.
const VALUES = (blend, extra = {}) => ({
  blend,
  perGame: {
    qbB: { pointsPerGame: 18, gamesPlayed: 2 },
    wrDJ: { pointsPerGame: 12, gamesPlayed: 2 },
    wrB1: { pointsPerGame: 20, gamesPlayed: 2 },
    wrB2: { pointsPerGame: 18, gamesPlayed: 2 },
    wrB3: { pointsPerGame: 16, gamesPlayed: 2 },
  },
  perGameThrough: 2,
  projections: {
    qbB: [{ week: 3, gamesPlayed: 1, points: 18 }],
    wrDJ: [{ week: 3, gamesPlayed: 1, points: 30 }],
    wrB1: [{ week: 3, gamesPlayed: 1, points: 20 }],
    wrB2: [{ week: 3, gamesPlayed: 1, points: 18 }],
    wrB3: [{ week: 3, gamesPlayed: 1, points: 16 }],
  },
  ...extra,
});
const LITERAL = { one: ['qbA', 'wrDJ'], two: ['qbB', 'wrB1', 'wrB2', 'wrB3'] };

test('the solver ranks on the configured blend: a strong projection puts a receiver in the lineup', () => {
  const even = enrich({ literalStarters: LITERAL, starterValues: VALUES(EVEN) });
  assert.equal(even.received[0].startsAfter, 'WR');
  // The same numbers with the projection ignored leave him on the bench.
  const averageOnly = enrich({ literalStarters: LITERAL, starterValues: VALUES({ perGameWeight: 1, projectionWeight: 0 }) });
  assert.equal(averageOnly.received[0].startsAfter, null);
  assert.match(even.valueBasis, /blend of points per game played.*week 3 projection/);
  const line = even.after.projectedStarters.find((s) => s.id === 'wrDJ');
  assert.deepEqual([line.pointsPerGame, line.projection, line.projectionNote], [12, 30, null]);
});

test('a player on a bye is ranked on his per-game average and the starter line says so', () => {
  const bye = enrich({ literalStarters: LITERAL, starterValues: VALUES(EVEN, { onBye: ['wrDJ'] }) });
  assert.equal(bye.received[0].startsAfter, null);
  const benched = bye.after.projectedStarters.find((s) => s.id === 'wrDJ');
  assert.equal(benched, undefined);
  const withBye = enrich({ literalStarters: LITERAL, starterValues: VALUES(EVEN, { onBye: ['wrB1'] }) });
  const line = withBye.after.projectedStarters.find((s) => s.id === 'wrB1');
  assert.deepEqual([line.projection, line.projectionNote], [null, 'bye']);
});

test('without projections the solver falls back to per-game averages and valueBasis says so', () => {
  const roster = enrich({
    literalStarters: LITERAL,
    starterValues: VALUES(EVEN, { projections: null, projectionsUnavailable: 'ESPN does not report projections' }),
  });
  assert.equal(roster.received[0].startsAfter, null);
  assert.match(roster.valueBasis, /projections are not used \(ESPN does not report projections\)/);
  assert.equal('projection' in roster.after.projectedStarters[0], false);
});

test('a contingent backup is ranked on his projection, none as 0, never on his fill-in average', () => {
  // A 40-a-game fill-in average would start him; with no projection he is ranked on 0 and sits.
  const fillIn = (contingent) =>
    enrich({
      literalStarters: LITERAL,
      starterValues: VALUES(EVEN, {
        perGame: { ...VALUES(EVEN).perGame, wrDJ: { pointsPerGame: 40, gamesPlayed: 2 } },
        projections: { ...VALUES(EVEN).projections, wrDJ: [] },
        contingent,
      }),
    });
  assert.equal(fillIn([]).received[0].startsAfter, 'WR');
  const contingent = fillIn(['wrDJ']);
  assert.equal(contingent.received[0].startsAfter, null);
  assert.match(contingent.valueBasis, /contingent backup/);
});

test('changing the literal Sleeper lineup changes neither startsAfter nor startedBefore', () => {
  const sets = [
    LITERAL,
    { one: ['qbA', 'rbB'], two: ['qbB', 'wrB3'] },
    { one: [], two: [] },
  ];
  const results = sets.map((literalStarters) => {
    const roster = enrich({ literalStarters, starterValues: VALUES(EVEN) });
    return [roster.received, roster.gaveUp, roster.before.projectedStarters, roster.after.projectedStarters];
  });
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[2], results[0]);
});

/* ------------------------------------------------ the reader (pipeline) */

const STATS_WEEK = (week, points, { gp = 1, team = 'CHI' } = {}) => ({ week, team, stats: { gp, pts_half_ppr: points } });
const projectionBody = (week, points) => ({ [week]: { stats: { gp: 1, pts_half_ppr: points } } });

/** A client answering per player; a player with no entry has an empty body (404). */
function fakeClient({ stats = {}, projections = {} } = {}) {
  const calls = { stats: [], projections: [] };
  return {
    calls,
    leagueId: '000000000000000000',
    async playerStats(id, season) {
      calls.stats.push(`${id}/${season}`);
      return structuredClone(stats[id] ?? null);
    },
    async playerProjections(id, season) {
      calls.projections.push(`${id}/${season}`);
      return structuredClone(projections[id] ?? null);
    },
  };
}

function storeWithTrade(week) {
  const store = createStore({ dataDir: mkdtempSync(join(tmpdir(), 'pressbox-')) });
  for (let w = 1; w <= week; w++) {
    store.saveRaw('2026', w, {
      week: w,
      matchups: [roster1(['qbA']), roster2(['qbB'])],
      transactions: w === week ? [rawTrade(week)] : [],
    });
    store.saveSnapshot('2026', w, { week: w, settled: w < week, played: w < week });
  }
  return store;
}

const common = (store, week, client) => ({
  store,
  assets,
  league: {
    ...league(week),
    id: '000000000000000000',
    // Half-PPR, so the stats and projections below are read in pts_half_ppr.
    format: { type: 'dynasty', scoring: { reception: { base: 0.5, premiumPositions: [] } } },
  },
  teams,
  players,
  describePlayer,
  client,
  blend: EVEN,
  week,
});

test('a game he missed is no week of 0: the average is over games played, before the trade week', async () => {
  // DJ played weeks 1 and 3 at 10 and 20, sat week 2 (a 0 in points per rostered game), and week 4 is after the trade.
  const client = fakeClient({
    stats: { wrDJ: { 1: STATS_WEEK(1, 10), 2: null, 3: STATS_WEEK(3, 20), 4: STATS_WEEK(4, 99) } },
    projections: { wrDJ: projectionBody(4, 14) },
  });
  const store = storeWithTrade(4);
  const values = await readStarterValues(common(store, 4, client));

  assert.equal(values.unavailable, undefined);
  assert.deepEqual(values.perGame.wrDJ, { pointsPerGame: 15, gamesPlayed: 2 });
  assert.equal(values.perGameThrough, 3);
  assert.deepEqual(values.projections.wrDJ, [{ week: 4, gamesPlayed: 1, points: 14 }]);
  // Every rostered player is read, the ones who did not move included; a player nothing was returned for is unread.
  assert.deepEqual(client.calls.stats.map((call) => call.split('/')[0]).sort(), ['qbA', 'qbB', 'rbB', 'wrB1', 'wrB2', 'wrB3', 'wrDJ']);
  assert.deepEqual(values.unreadable.sort(), ['qbA', 'qbB', 'rbB', 'wrB1', 'wrB2', 'wrB3']);
  // Each is named by his player line, so an unscored player can be traced.
  assert.deepEqual(values.unreadableNames.slice().sort(), values.unreadable.map((id) => describePlayer(id, players[id])).sort());
  assert.ok(values.unreadableNames.includes('Quarterback A (QB, BUF)'), values.unreadableNames.join('; '));

  const [read] = readTransactions({ ...common(store, 4, client), starterValues: values });
  const line = read.sides.find((side) => side.rosterId === 2).roster.after.projectedStarters.find((s) => s.id === 'wrDJ');
  assert.deepEqual([line.pointsPerGame, line.projection], [15, 14]);
});

test('a player whose team is on a bye the trade week is marked on it', async () => {
  // DET (Back B) and CIN (Receiver B1) are off in week 6 (config/bye-weeks.2026.yml); nobody else rostered is.
  const client = fakeClient({ stats: { rbB: { 1: STATS_WEEK(1, 8, { team: 'DET' }) } }, projections: { rbB: projectionBody(7, 12) } });
  const store = storeWithTrade(6);
  const values = await readStarterValues(common(store, 6, client));
  assert.deepEqual(values.onBye.sort(), ['rbB', 'wrB1']);
});

test('when no projection can be read the reader still returns the averages and says why', async () => {
  // Sleeper answers 404 for every projection: none was read, which is not a week of zeros.
  const client = fakeClient({ stats: { wrDJ: { 1: STATS_WEEK(1, 10) } } });
  const values = await readStarterValues(common(storeWithTrade(3), 3, client));
  assert.equal(values.projections, null);
  assert.match(values.projectionsUnavailable, /./);
  assert.equal(values.perGame.wrDJ.pointsPerGame, 10);
});

test('an ESPN league contacts nothing and gets no starter values', async () => {
  const client = fakeClient();
  const input = common(storeWithTrade(3), 3, client);
  const values = await readStarterValues({ ...input, league: { ...input.league, provider: 'espn' } });
  assert.match(values.unavailable, /ESPN/);
  assert.deepEqual(client.calls, { stats: [], projections: [] });
});
