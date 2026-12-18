/**
 * captureWeek saves a week fetched after the league scored a later week as
 * backfilled, whoever asked for it: its names and taxi/IR lists are today's.
 * The week just scored and the current week stay live. Stub client, made-up
 * names and ids; nothing touches the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { captureWeek } from '../src/pipeline.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { normalizePlayers } from '../src/sleeper/normalize.mjs';

const PLAYERS = normalizePlayers({
  qb: { full_name: 'Quinn Arms', position: 'QB', team: 'BUF', injury_status: null },
  rb: { full_name: 'Rex Carter', position: 'RB', team: 'DAL', injury_status: null },
});

const TEAMS = [
  { rosterId: 1, ownerId: 'o1', name: 'Punt Intended', manager: 'm1', record: { wins: 2, losses: 2, ties: 0 }, playerIds: ['qb'], taxiIds: ['rb'], reserveIds: [] },
  { rosterId: 2, ownerId: 'o2', name: 'Pick Six Appeal', manager: 'm2', record: { wins: 2, losses: 2, ties: 0 }, playerIds: ['rb'], taxiIds: [], reserveIds: ['qb'] },
];

const client = {
  matchups: async (week) => [
    { roster_id: 1, matchup_id: 1, points: 100 + week, starters: ['qb'], starters_points: [100 + week], players: ['qb'], players_points: { qb: 100 + week } },
    { roster_id: 2, matchup_id: 1, points: 90 + week, starters: ['rb'], starters_points: [90 + week], players: ['rb'], players_points: { rb: 90 + week } },
  ],
  transactions: async () => [],
};

const league = (lastScoredWeek) => ({
  id: '123',
  season: '2026',
  startingSlots: ['QB', 'RB'],
  format: { type: 'redraft', source: 'declared' },
  ...(lastScoredWeek === undefined ? {} : { lastScoredWeek }),
});

const capture = (store, week, lastScoredWeek, extra = {}) =>
  captureWeek({ client, store, league: league(lastScoredWeek), teams: TEAMS, players: PLAYERS, week, ...extra });

test('a week before the last scored week is saved backfilled, with no slotLists', async () => {
  const store = createMemoryStore();
  await capture(store, 9, 14);
  assert.equal(store.loadSnapshot('2026', 9).backfilled, true);
  assert.equal(store.loadRaw('2026', 9).slotLists, undefined);
});

test('the last scored week and a later week stay live, with slotLists', async () => {
  const store = createMemoryStore();
  await capture(store, 14, 14);
  await capture(store, 15, 14);
  for (const week of [14, 15]) {
    assert.notEqual(store.loadSnapshot('2026', week).backfilled, true);
    assert.deepEqual(store.loadRaw('2026', week).slotLists.map((entry) => entry.taxiIds), [['rb'], []]);
  }
});

test("a league with no last scored week keeps the caller's flag", async () => {
  const store = createMemoryStore();
  await capture(store, 3, undefined);
  assert.notEqual(store.loadSnapshot('2026', 3).backfilled, true);
  assert.ok(store.loadRaw('2026', 3).slotLists);
  await capture(store, 4, undefined, { backfilled: true });
  assert.equal(store.loadSnapshot('2026', 4).backfilled, true);
  assert.equal(store.loadRaw('2026', 4).slotLists, undefined);
});
