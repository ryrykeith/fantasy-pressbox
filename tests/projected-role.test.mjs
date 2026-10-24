import test from 'node:test';
import assert from 'node:assert/strict';

import {
  contingentRole,
  depthChartAbove,
  DEFAULT_PROJECTION_SPLIT_SHARE,
  restOfSeasonProjection,
} from '../src/analysis/projectedRole.mjs';
import { seasonAvailability } from '../src/analysis/availability.mjs';
import { starterValueSource } from '../src/analysis/starterValue.mjs';
import { contingentBackups, readProjectedRoles } from '../src/pipeline.mjs';
import { DEFAULT_RANKINGS, resolveProjectionSplitShare, resolveSettings } from '../src/settings.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { assets } from './fixtures/assets.mjs';

// A moved player's role ahead: his rest-of-season projection, split where it
// changes level, and whether his starts were fill-ins for the player above
// him on today's depth chart. Every number is invented; nothing reaches the
// network.

const projectionRows = (pointsByWeek) =>
  Object.entries(pointsByWeek).map(([week, points]) => ({ week: Number(week), gamesPlayed: 1, points }));

/** Weeks 7..18 at `early` through `lastEarly`, then `late`. */
const levelChange = (early, late, lastEarly) =>
  projectionRows(Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i + 7, i + 7 <= lastEarly ? early : late])));

/* ------------------------------------------------------ rest of season */

test('a weekly projection that halves from some week is split there', () => {
  const out = restOfSeasonProjection(levelChange(8.2, 4.0, 8), { fromWeek: 7, throughWeek: 18 });
  assert.deepEqual(out.segments, [
    { fromWeek: 7, throughWeek: 8, weeks: 2, pointsPerGame: 8.2 },
    { fromWeek: 9, throughWeek: 18, weeks: 10, pointsPerGame: 4 },
  ]);
  assert.deepEqual(out.notProjectedWeeks, []);
});

test('a steady projection, matchup noise and all, is one rest-of-season figure', () => {
  const steady = projectionRows({ 7: 8, 8: 9.1, 9: 7.2, 10: 8.4, 11: 7.6, 12: 8.8, 13: 7.9, 14: 8.3 });
  const out = restOfSeasonProjection(steady, { fromWeek: 7, throughWeek: 14 });
  assert.equal(out.segments.length, 1);
  assert.deepEqual(out.segments[0], { fromWeek: 7, throughWeek: 14, weeks: 8, pointsPerGame: 8.2 });
});

test('one week out of line is a matchup, not a role change', () => {
  const dip = projectionRows({ 7: 8, 8: 8, 9: 8, 10: 2, 11: 8, 12: 8 });
  assert.equal(restOfSeasonProjection(dip, { fromWeek: 7, throughWeek: 12 }).segments.length, 1);
  const lastWeek = projectionRows({ 7: 8, 8: 8, 9: 8, 10: 8, 11: 8, 12: 2 });
  assert.equal(restOfSeasonProjection(lastWeek, { fromWeek: 7, throughWeek: 12 }).segments.length, 1);
});

test('the split share is configurable, and a change below it is no split', () => {
  const rows = levelChange(10, 8, 10); // a 20% drop
  assert.equal(restOfSeasonProjection(rows, { fromWeek: 7, throughWeek: 18 }).segments.length, 1);
  assert.equal(restOfSeasonProjection(rows, { fromWeek: 7, throughWeek: 18, share: 0.15 }).segments.length, 2);
  assert.equal(DEFAULT_PROJECTION_SPLIT_SHARE, 0.3);
});

test('a level that changes twice is three figures', () => {
  const rows = projectionRows({ 7: 10, 8: 10, 9: 10, 10: 4, 11: 4, 12: 4, 13: 12, 14: 12, 15: 12 });
  const out = restOfSeasonProjection(rows, { fromWeek: 7, throughWeek: 15 });
  assert.deepEqual(out.segments.map((s) => [s.fromWeek, s.throughWeek, s.pointsPerGame]), [[7, 9, 10], [10, 12, 4], [13, 15, 12]]);
});

test('a week he is not projected to play is listed, never averaged in as 0, and his bye is its own', () => {
  const rows = [
    ...projectionRows({ 7: 8, 8: 8, 10: 8 }),
    { week: 11, gamesPlayed: 0, points: 0 },
    { week: 12, gamesPlayed: 1, points: null },
  ];
  const out = restOfSeasonProjection(rows, { fromWeek: 7, throughWeek: 13, byeWeek: 9 });
  assert.deepEqual(out.segments, [{ fromWeek: 7, throughWeek: 10, weeks: 3, pointsPerGame: 8 }]);
  assert.deepEqual(out.notProjectedWeeks, [11, 12, 13]);
  assert.equal(out.byeWeek, 9);
  // A bye already behind him is not reported.
  assert.equal(restOfSeasonProjection(rows, { fromWeek: 10, throughWeek: 13, byeWeek: 9 }).byeWeek, null);
  // Nothing projected at all is no figure, not a 0.
  assert.deepEqual(restOfSeasonProjection([], { fromWeek: 7, throughWeek: 9 }).segments, []);
});

test('the split share is set under trade in rankings.yml and checked at load', () => {
  assert.equal(resolveProjectionSplitShare(DEFAULT_RANKINGS), 0.3);
  const load = (trade) => resolveSettings({ defaults: { rankings: DEFAULT_RANKINGS }, league: { rankings: { trade } } }).rankings;
  assert.equal(resolveProjectionSplitShare(load({ projection_split_share: 0.5 })), 0.5);
  assert.throws(() => load({ projection_split_share: 0 }), /trade\.projection_split_share/);
  assert.throws(() => load({ projection_split_share: 1.5 }), /no more than 1/);
});

/* ------------------------------------------------------- fill-in starts */

const PLAYERS = {
  qb1: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 1 } },
  qb2: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 2 } },
  qb3: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 3 } },
  other: { team: 'MIA', position: 'QB', depthChart: { position: 'QB', order: 1 } },
  wr: { team: 'NYJ', position: 'WR', depthChart: { position: 'LWR', order: 1 } },
  noSlot: { team: 'NYJ', position: 'QB', depthChart: null },
};

test("the players above him are his team's, at his chart position, in chart order", () => {
  assert.deepEqual(depthChartAbove(PLAYERS, 'qb3'), ['qb1', 'qb2']);
  assert.deepEqual(depthChartAbove(PLAYERS, 'qb1'), []);
  assert.deepEqual(depthChartAbove(PLAYERS, 'noSlot'), []);
});

/** A season's weeks from `{ week: 'played'|'missed'|'bye' }`, a start where `starts` lists the week. */
const weeksOf = (statuses, { starts = [], points = 10 } = {}) =>
  Object.entries(statuses).map(([week, status]) => ({
    week: Number(week),
    status,
    team: 'NYJ',
    gamesPlayed: status === 'played' ? 1 : null,
    gamesStarted: status === 'played' ? (starts.includes(Number(week)) ? 1 : 0) : null,
    offensiveSnaps: null,
    teamOffensiveSnaps: null,
    points: status === 'played' ? (typeof points === 'function' ? points(Number(week)) : points) : null,
  }));

// The starter missed weeks 3 to 5; the third-stringer started 4 and 5, then sat.
const STARTER = weeksOf({ 1: 'played', 2: 'played', 3: 'missed', 4: 'missed', 5: 'missed', 6: 'played', 7: 'played' }, { starts: [1, 2, 6, 7] });
const BACKUP = weeksOf({ 1: 'played', 2: 'missed', 3: 'played', 4: 'played', 5: 'played', 6: 'played', 7: 'played' }, { starts: [3] });
const THIRD = weeksOf(
  { 1: 'missed', 2: 'missed', 3: 'missed', 4: 'played', 5: 'played', 6: 'missed', 7: 'missed' },
  { starts: [4, 5], points: (week) => (week === 4 ? 17 : 13) },
);

test('a player whose starts all came while the player above him was out is a contingent backup, naming the weeks', () => {
  const role = contingentRole({ weeks: THIRD, above: ['qb1', 'qb2'], aboveWeeks: { qb1: STARTER, qb2: BACKUP } });
  assert.equal(role.contingent, true);
  assert.deepEqual(role.startWeeks, [4, 5]);
  assert.deepEqual(role.fillIns, [{ week: 4, outAbove: ['qb1'] }, { week: 5, outAbove: ['qb1'] }]);
  assert.equal(role.fillInPointsPerGame, 15);
  assert.equal(role.unknown, null);
});

test('a start with everyone above him on the field is a start in his own right', () => {
  // The backup started week 3 while the starter was out; give him a week 7 start beside the starter too.
  const both = weeksOf({ 3: 'played', 7: 'played' }, { starts: [3, 7] });
  assert.equal(contingentRole({ weeks: both, above: ['qb1'], aboveWeeks: { qb1: STARTER } }).contingent, false);
  // A teammate on a bye that week was not standing above him.
  const onBye = weeksOf({ 4: 'played' }, { starts: [4] });
  const byeWeeks = weeksOf({ 4: 'bye' });
  assert.equal(contingentRole({ weeks: onBye, above: ['qb1'], aboveWeeks: { qb1: byeWeeks } }).contingent, false);
  // Nobody above him, or no start at all: nothing to call a fill-in.
  assert.equal(contingentRole({ weeks: THIRD, above: [], aboveWeeks: {} }).contingent, false);
  const benchOnly = weeksOf({ 1: 'played' });
  assert.deepEqual(contingentRole({ weeks: benchOnly, above: ['qb1'], aboveWeeks: { qb1: STARTER } }).startWeeks, []);
});

test('a start beside a teammate whose stats could not be read is unknown, not a fill-in', () => {
  const role = contingentRole({ weeks: weeksOf({ 6: 'played' }, { starts: [6] }), above: ['qb1'], aboveWeeks: {} });
  assert.equal(role.contingent, false);
  assert.match(role.unknown, /could not be read/);
});

test("a contingent backup's fill-in starts do not make him a regular starter, so a week he sat is not missed", () => {
  const depthChart = { position: 'QB', order: 3 };
  const plain = seasonAvailability(THIRD, { current: true, depthChart });
  assert.equal(plain.role, 'starter');
  assert.deepEqual(plain.missedWeeks, [1, 2, 3, 6, 7]);
  const fillIn = seasonAvailability(THIRD, { current: true, depthChart, fillInStarts: true });
  assert.equal(fillIn.role, 'backup');
  assert.equal(fillIn.fillInStarts, true);
  assert.deepEqual(fillIn.missedWeeks, []);
  assert.deepEqual(fillIn.didNotPlayWeeks, [1, 2, 3, 6, 7]);
  assert.equal(fillIn.snapShare, null);
});

test("the solver ranks a contingent backup on his projection, none counting as 0, never on his fill-in games", () => {
  const values = (projections) =>
    starterValueSource({
      week: 8,
      blend: { perGameWeight: 1, projectionWeight: 1 },
      perGame: { qb3: { pointsPerGame: 15, gamesPlayed: 2 } },
      perGameThrough: 7,
      projections,
      contingent: ['qb3'],
    });
  assert.deepEqual(values({ qb3: [] }).valueOf('qb3'), {
    value: 0,
    pointsPerGame: null,
    projection: null,
    projectionNote: 'no projection',
    contingent: true,
  });
  assert.equal(values({ qb3: [{ week: 8, gamesPlayed: 1, points: 3.1 }] }).valueOf('qb3').value, 3.1);
  assert.match(values({ qb3: [] }).basis, /contingent backup .* ranked on his week 8 projection alone, none counting as 0/);
  // No projections at all: 0, not his fill-in average.
  const none = starterValueSource({ week: 8, blend: { perGameWeight: 1, projectionWeight: 1 }, perGame: { qb3: { pointsPerGame: 15 } }, perGameThrough: 7, contingent: ['qb3'] });
  assert.deepEqual(none.valueOf('qb3'), { value: 0, pointsPerGame: null, contingent: true });
});

/* -------------------------------------------------------------- the reader */

const league = (provider = 'sleeper') => ({
  id: '000000000000000000',
  provider,
  season: '2026',
  lastScoredWeek: 7,
  format: { type: 'dynasty', scoring: { reception: { base: 0.5, premiumPositions: [] } } },
});

/** Sleeper's per-week body: a stats row where the player played, nothing where he did not. */
const statsBody = (weeks) =>
  Object.fromEntries(
    weeks.map((week) => [
      week.week,
      week.status === 'played' ? { team: 'NYJ', stats: { gp: 1, gs: week.gamesStarted, pts_half_ppr: week.points } } : null,
    ]),
  );
const projectionBody = (pointsByWeek) =>
  Object.fromEntries(Object.entries(pointsByWeek).map(([week, points]) => [week, { stats: { gp: 1, pts_half_ppr: points } }]));

function fakeClient({ stats = {}, projections = {} }) {
  const calls = { stats: [], projections: [] };
  return {
    calls,
    leagueId: '000000000000000000',
    async playerStats(id, season) {
      calls.stats.push(id);
      return structuredClone(stats[`${id}/${season}`] ?? null);
    },
    async playerProjections(id) {
      calls.projections.push(id);
      return structuredClone(projections[id] ?? null);
    },
  };
}

test('the reader gives each moved player his rest of season and his fill-in check', async () => {
  const client = fakeClient({
    stats: { 'qb3/2026': statsBody(THIRD), 'qb1/2026': statsBody(STARTER), 'qb2/2026': statsBody(BACKUP), 'wr/2026': statsBody(STARTER) },
    projections: {
      qb3: {},
      wr: projectionBody(Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 8, i + 8 <= 10 ? 8.2 : 4]))),
    },
  });
  const roles = await readProjectedRoles({
    store: createMemoryStore(),
    assets,
    league: league(),
    client,
    players: PLAYERS,
    playerIds: ['qb3', 'wr'],
    week: 8,
    share: 0.3,
  });
  assert.equal(roles.fromWeek, 8);
  assert.equal(roles.throughWeek, 18);
  // NYJ's 2026 bye is week 13 (config/bye-weeks.2026.yml): left out, not a week without a projection.
  assert.equal(roles.players.wr.restOfSeason.byeWeek, 13);
  assert.deepEqual(roles.players.wr.restOfSeason.notProjectedWeeks, []);
  assert.deepEqual(roles.players.wr.restOfSeason.segments.map((s) => [s.fromWeek, s.throughWeek, s.pointsPerGame]), [[8, 10, 8.2], [11, 18, 4]]);
  assert.deepEqual(roles.players.qb3.restOfSeason.segments, []);
  assert.equal(roles.players.qb3.role.contingent, true);
  assert.deepEqual(roles.players.qb3.role.above, ['qb1', 'qb2']);
  assert.equal(roles.players.wr.role.contingent, false);
  assert.deepEqual(contingentBackups(roles), ['qb3']);
  // The players above him are read for the check, and nobody else.
  assert.deepEqual([...new Set(client.calls.stats)].sort(), ['qb1', 'qb2', 'qb3', 'wr']);
});

test('a projection that cannot be read is unavailable, never 0, and the fill-in check still runs', async () => {
  // Sleeper answers 404 for his projections: no answer is not "no projection".
  const client = fakeClient({ stats: { 'qb3/2026': statsBody(THIRD), 'qb1/2026': statsBody(STARTER), 'qb2/2026': statsBody(BACKUP) } });
  const roles = await readProjectedRoles({ store: createMemoryStore(), assets, league: league(), client, players: PLAYERS, playerIds: ['qb3'], week: 8, share: 0.3 });
  assert.match(roles.unavailable.qb3, /404/);
  assert.equal(roles.players.qb3.restOfSeason, null);
  assert.deepEqual(contingentBackups(roles), ['qb3']);
});

test('an ESPN league gets an unavailable entry and nothing is contacted', async () => {
  const client = fakeClient({});
  const roles = await readProjectedRoles({ store: createMemoryStore(), assets, league: league('espn'), client, players: PLAYERS, playerIds: ['qb3'], week: 8, share: 0.3 });
  assert.match(roles.unavailable, /ESPN/);
  assert.deepEqual(client.calls, { stats: [], projections: [] });
  assert.deepEqual(contingentBackups(roles), []);
});
