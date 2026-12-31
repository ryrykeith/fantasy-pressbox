/**
 * Keeping the finished weeks a build fetched (src/keepWeeks.mjs): what the
 * website copies from its throwaway store into the league's own.
 *
 * Every league, team and ID here is invented.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createMemoryStore, keepSettledWeeks, parseLeagueFile, serializeLeagueFile } from '../src/core/index.mjs';
import { newLeagueFile } from '../src/leagueFile.mjs';
import { createStore } from '../src/store.mjs';

const SEASON = '2026';
const league = { season: SEASON, lastScoredWeek: 3, format: { type: 'redraft' } };
const SAVED_AT = '2026-09-15T12:00:00.000Z';

const snapshot = (week, { settled = true, name = 'Punt Intended', ...rest } = {}) => ({
  savedAt: SAVED_AT,
  week,
  season: SEASON,
  played: true,
  settled,
  teams: [{ rosterId: 1, name }],
  ...rest,
});
const bundle = (week, mark = 'build') => ({ provider: 'sleeper', week, matchups: [{ mark }] });
const market = (week, mark = 'build') => ({ week, players: {}, picks: [], mark });

function saveWeek(store, week, options = {}, mark = 'build') {
  store.saveRaw(SEASON, week, bundle(week, mark));
  store.saveSnapshot(SEASON, week, snapshot(week, options));
}

/** The league file of everything a memory store holds, as text. */
function fileText(store) {
  const seasons = {};
  for (const [kind, bySeason] of Object.entries(store.data)) {
    for (const [season, files] of Object.entries(bySeason)) {
      seasons[season] ??= {};
      seasons[season][kind] = Object.fromEntries(
        Object.entries(files).map(([file, value]) => [file.replace(/\.json$/, ''), value]),
      );
    }
  }
  const file = newLeagueFile({ leagueId: '000000000000000001', surface: 'web' });
  return serializeLeagueFile({ ...file, seasons });
}

test('a settled week the league lacks is copied, with its own savedAt and backfilled flag', () => {
  const from = createMemoryStore();
  const into = createMemoryStore();
  saveWeek(from, 1, { backfilled: true });
  saveWeek(from, 2);

  assert.deepEqual(keepSettledWeeks({ from, into, league }), { raw: [1, 2], snapshots: [1, 2], market: [] });
  // saveSnapshot stamps savedAt, and the copied one wins over the stamp.
  assert.equal(into.loadSnapshot(SEASON, 1).savedAt, SAVED_AT);
  assert.equal(into.loadSnapshot(SEASON, 1).backfilled, true);
  assert.equal('backfilled' in into.loadSnapshot(SEASON, 2), false);
  assert.deepEqual(into.data, from.data);
});

test('an unsettled week is never copied, and an unsettled copy in the league is replaced by a settled one', () => {
  const from = createMemoryStore();
  const into = createMemoryStore();
  saveWeek(into, 1, { settled: false, name: 'Half Played' }, 'league');
  saveWeek(from, 1);
  saveWeek(from, 2, { settled: false });

  assert.deepEqual(keepSettledWeeks({ from, into, league }), { raw: [1], snapshots: [1], market: [] });
  assert.equal(into.loadSnapshot(SEASON, 1).teams[0].name, 'Punt Intended');
  assert.equal(into.loadRaw(SEASON, 1).matchups[0].mark, 'build');
  assert.equal(into.loadSnapshot(SEASON, 2), null);
  assert.equal(into.loadRaw(SEASON, 2), null);
});

test('a settled week in the league is not touched, even when its raw bundle is missing', () => {
  const from = createMemoryStore();
  const into = createMemoryStore();
  saveWeek(into, 1, { name: 'As It Was' }, 'league');
  into.saveSnapshot(SEASON, 2, snapshot(2, { name: 'As It Was' }));
  saveWeek(from, 1);
  saveWeek(from, 2);
  const before = structuredClone(into.data);

  assert.deepEqual(keepSettledWeeks({ from, into, league }), { raw: [], snapshots: [], market: [] });
  assert.deepEqual(into.data, before);
});

test('a week with no raw bundle does not leave a half-played one under a settled snapshot', () => {
  const from = createMemoryStore();
  const into = createMemoryStore();
  from.saveSnapshot(SEASON, 1, snapshot(1));
  from.saveSnapshot(SEASON, 2, snapshot(2));
  saveWeek(into, 1, { settled: false }, 'league');

  assert.deepEqual(keepSettledWeeks({ from, into, league }), { raw: [], snapshots: [2], market: [] });
  assert.equal(into.loadSnapshot(SEASON, 1).settled, false);
});

test('market values are copied for any week the league has none for, and never replaced', () => {
  const from = createMemoryStore();
  const into = createMemoryStore();
  into.saveMarketValues(SEASON, 1, market(1, 'league'));
  from.saveMarketValues(SEASON, 1, market(1));
  from.saveMarketValues(SEASON, 4, market(4)); // not yet scored

  assert.deepEqual(keepSettledWeeks({ from, into, league }), { raw: [], snapshots: [], market: [4] });
  assert.equal(into.loadMarketValues(SEASON, 1).mark, 'league');
  assert.deepEqual(into.loadMarketValues(SEASON, 4), market(4));
});

test('only the league season and only history is copied, and `from` is left as it was', () => {
  const from = createMemoryStore();
  const into = createMemoryStore();
  saveWeek(from, 1);
  from.saveSnapshot('2025', 2, snapshot(2));
  from.saveMarketValues('2025', 2, market(2));
  from.savePlayerStats(SEASON, '101', { weeks: {} });
  from.savePlayerProjections(SEASON, 1, { players: {} });
  from.saveLeagueHistory(SEASON, { seasons: [] });
  from.saveRankings(SEASON, 'week-1', { week: 1, rankings: [] });
  from.savePredictions(SEASON, 1, []);
  from.saveEdition(SEASON, 1, 'rankings', { text: 'x', from: 'pasted' });
  const before = structuredClone(from.data);

  keepSettledWeeks({ from, into, league });
  assert.deepEqual(from.data, before);
  assert.deepEqual(Object.keys(into.data).sort(), ['raw', 'snapshots']);
  assert.deepEqual(Object.keys(into.data.snapshots), [SEASON]);
});

test('it works between stores on disk', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'pressbox-keep-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const from = createStore({ dataDir: join(root, 'from') });
  const into = createStore({ dataDir: join(root, 'into') });
  saveWeek(from, 1);
  from.saveMarketValues(SEASON, 1, market(1));

  assert.deepEqual(keepSettledWeeks({ from, into, league }), { raw: [1], snapshots: [1], market: [1] });
  assert.deepEqual(into.loadSnapshot(SEASON, 1), from.loadSnapshot(SEASON, 1));
});

test('a league file that only gained weeks is still written as version 1', () => {
  const from = createMemoryStore();
  const into = createMemoryStore();
  saveWeek(from, 1);
  from.saveMarketValues(SEASON, 1, market(1));
  keepSettledWeeks({ from, into, league });

  const text = fileText(into);
  assert.equal(JSON.parse(text).schemaVersion, 1);
  assert.equal(parseLeagueFile(text).seasons[SEASON].snapshots['week-1'].savedAt, SAVED_AT);
});

test('a saved ESPN bundle loses its people, so the league file can still be written', () => {
  const member = '{00000000-1111-2222-3333-444444444444}';
  const page = {
    provider: 'espn',
    week: 1,
    matchups: {
      members: [{ id: member, firstName: 'Invented', lastName: 'Person' }],
      teams: [{ id: 1, owners: [member], primaryOwner: member }],
    },
    transactions: { transactions: [{ id: 'invented-1', memberId: member }] },
  };
  const from = createMemoryStore();
  const into = createMemoryStore();
  from.saveRaw(SEASON, 1, page);
  from.saveSnapshot(SEASON, 1, snapshot(1));

  keepSettledWeeks({ from, into, league });
  assert.deepEqual(into.loadRaw(SEASON, 1).matchups, { members: [], teams: [{ id: 1, owners: [] }] });
  assert.deepEqual(into.loadRaw(SEASON, 1).transactions, { transactions: [{ id: 'invented-1' }] });
  assert.doesNotThrow(() => fileText(into));
  assert.deepEqual(from.loadRaw(SEASON, 1), page);
});
