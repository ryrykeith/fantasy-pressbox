import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readPlayerProjections, readPlayerStats, playerPointsScoring, regularSeasonWeeks } from '../src/pipeline.mjs';
import { createClient, playerWeeksUrl } from '../src/sleeper/client.mjs';
import {
  SleeperShapeError,
  STATS_VIEW,
  checkedPlayerWeeks,
  normalizePlayerProjections,
  normalizePlayerStats,
} from '../src/sleeper/playerStats.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { createStore } from '../src/store.mjs';
import { assets } from './fixtures/assets.mjs';

// Sleeper's per-player stats and projections (docs/sleeper-data.md, "Observed,
// not documented"). Every response here is invented in the shape observed on
// 2026-10-22; nothing reaches the network: the clients below are stand-ins,
// and the one test of the real client replaces fetch.

const SEASON = '2026';

/** A Sleeper league as openLeague normalizes it, with only what these readers need. */
function league({ rec = 0.5, lastScoredWeek = 6, provider = 'sleeper', premium = [] } = {}) {
  return {
    id: '000000000000000000',
    provider,
    season: SEASON,
    lastScoredWeek,
    format: { type: 'dynasty', scoring: { reception: { base: rec, premiumPositions: premium } } },
  };
}

/** One week's entry as observed: stats under `stats`, the team beside them. */
const played = (week, team, stats = {}) => ({
  week,
  season: SEASON,
  team,
  category: 'stat',
  stats: { gp: 1, gs: 1, off_snp: 50, tm_off_snp: 64, pts_std: 10, pts_half_ppr: 12.5, pts_ppr: 15, rec_yd: 88, ...stats },
});

/**
 * A player on CAR (bye in week 5 of 2026, config/bye-weeks.2026.yml) who played
 * weeks 1-4, sat week 5 on the bye, missed week 6, and has week 7 still to come.
 */
const STATS_BODY = {
  1: played(1, 'CAR'),
  2: played(2, 'CAR', { gs: 0, off_snp: 20 }),
  3: played(3, 'CAR'),
  4: played(4, 'CAR'),
  5: null,
  6: null,
  7: played(7, 'CAR'),
};

const PROJECTIONS_BODY = {
  6: { week: 6, team: 'CAR', category: 'proj', stats: { gp: 1, pts_std: 8, pts_half_ppr: 9.5, pts_ppr: 11 } },
  7: { week: 7, team: 'CAR', category: 'proj', stats: { gp: 1, pts_std: 7, pts_half_ppr: 8, pts_ppr: 9 } },
  8: null,
};

/** A client stand-in that answers per player and counts every request. */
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

// --- The shape check ----------------------------------------------------------

test('checkedPlayerWeeks keeps only the fields read, and keeps a week without stats as null', () => {
  const weeks = checkedPlayerWeeks(STATS_VIEW, STATS_BODY);
  assert.deepEqual(weeks['1'], {
    gp: 1, gs: 1, off_snp: 50, tm_off_snp: 64, pts_std: 10, pts_half_ppr: 12.5, pts_ppr: 15, team: 'CAR',
  });
  assert.equal(weeks['5'], null);
  assert.equal('rec_yd' in weeks['1'], false);
});

test('a response that fails the shape check throws, naming the field and never the value', () => {
  const cases = [
    [{ 2: { stats: { pts_ppr: 4 } } }, '2.stats.gp is missing'],
    [{ 3: { stats: { gp: 1, off_snp: 'forty' } } }, '3.stats.off_snp must be a number, found string'],
    [{ 4: { team: 'CAR' } }, '4.stats is missing'],
    [{ 1: { week: 2, stats: { gp: 1 } } }, '1.week names a different week'],
    [{ preseason: null }, 'is not a week number'],
    [[], 'the response must be an object keyed by week'],
    [null, 'the response is empty'],
  ];
  for (const [body, named] of cases) {
    assert.throws(
      () => checkedPlayerWeeks(STATS_VIEW, body),
      (error) => error instanceof SleeperShapeError && error.message.includes(named) && !error.message.includes('forty'),
      named,
    );
  }
});

// --- Normalizing --------------------------------------------------------------

test('a week with no game is a bye when the table says so, and missed when it does not', () => {
  const byeWeeks = assets.byeWeekTable(2026);
  const weeks = normalizePlayerStats(
    { weeks: checkedPlayerWeeks(STATS_VIEW, STATS_BODY) },
    { receptionRate: 0.5, throughWeek: 6, byeWeeks },
  );
  assert.deepEqual(
    weeks.map((w) => [w.week, w.status]),
    [[1, 'played'], [2, 'played'], [3, 'played'], [4, 'played'], [5, 'bye'], [6, 'missed']],
  );
  assert.deepEqual(weeks[1], {
    week: 2, status: 'played', team: 'CAR', gamesPlayed: 1, gamesStarted: 0, offensiveSnaps: 20, teamOffensiveSnaps: 64, points: 12.5,
  });
  // No numbers for a week without stats: null, never 0.
  assert.deepEqual(weeks[5], {
    week: 6, status: 'missed', team: 'CAR', gamesPlayed: null, gamesStarted: null, offensiveSnaps: null, teamOffensiveSnaps: null, points: null,
  });
});

test('without a bye-week table, a week with no game is unaccounted, not missed', () => {
  const weeks = normalizePlayerStats({ weeks: checkedPlayerWeeks(STATS_VIEW, STATS_BODY) }, { receptionRate: 1, throughWeek: 6 });
  assert.deepEqual(weeks.slice(4).map((w) => w.status), ['unaccounted', 'unaccounted']);
  assert.equal(weeks[0].points, 15);
});

test('a field Sleeper left out is null, not 0, except gs in a played week (tests/absent-gs.test.mjs)', () => {
  const weeks = normalizePlayerStats(
    { weeks: checkedPlayerWeeks(STATS_VIEW, { 1: { team: 'KC', stats: { gp: 1, pts_std: 3 } } }) },
    { receptionRate: 0, throughWeek: 1 },
  );
  assert.deepEqual(weeks[0], {
    week: 1, status: 'played', team: 'KC', gamesPlayed: 1, gamesStarted: 0, offensiveSnaps: null, teamOffensiveSnaps: null, points: 3,
  });
});

test('projections list the weeks Sleeper projects from the given week, leaving out a week it does not', () => {
  const weeks = normalizePlayerProjections({ weeks: checkedPlayerWeeks('player projections', PROJECTIONS_BODY) }, { receptionRate: 1, fromWeek: 7 });
  assert.deepEqual(weeks, [{ week: 7, gamesPlayed: 1, points: 9 }]);
});

// --- Reception scoring --------------------------------------------------------

test("points follow the league's reception scoring, with a caveat when it is approximated", () => {
  assert.deepEqual(playerPointsScoring(league({ rec: 0.5 }).format, 'Sleeper'), { receptionRate: 0.5, label: 'half-PPR', caveats: [] });
  assert.equal(playerPointsScoring(league({ rec: 1 }).format, 'Sleeper').caveats.length, 0);

  const odd = playerPointsScoring(league({ rec: 0.8 }).format, 'Sleeper');
  assert.equal(odd.receptionRate, 1);
  assert.equal(odd.caveats[0].factor, 'receptionScoring');
  assert.match(odd.caveats[0].why, /pays 0\.8 per reception.*full PPR points/);

  const unknown = playerPointsScoring(league({ rec: null }).format, 'Sleeper');
  assert.equal(unknown.receptionRate, 0);
  assert.match(unknown.caveats[0].why, /did not report a per-reception rate/);

  const premium = playerPointsScoring(league({ rec: 0.5, premium: ['TE'] }).format, 'Sleeper');
  assert.deepEqual(premium.caveats.map((c) => c.factor), ['tightEndPremium']);
});

test('readPlayerStats reads the points field the league scoring picks', async () => {
  const client = fakeClient({ stats: { 4046: STATS_BODY } });
  const result = await readPlayerStats({ store: createMemoryStore(), assets, league: league({ rec: 1 }), client, playerIds: ['4046'] });
  assert.equal(result.points, 'full PPR');
  assert.equal(result.players['4046'][0].points, 15);
});

// --- Caching ------------------------------------------------------------------

test('stats for a settled week are fetched once and read from disk after', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'pressbox-player-stats-'));
  try {
    const store = createStore({ dataDir });
    const client = fakeClient({ stats: { 4046: STATS_BODY } });
    const first = await readPlayerStats({ store, assets, league: league(), client, playerIds: ['4046'] });
    assert.deepEqual(client.calls.stats, ['4046/2026']);

    // Only settled weeks are kept: week 7 has not been played in this league yet.
    const saved = JSON.parse(readFileSync(join(dataDir, 'player-stats', '2026', '4046.json'), 'utf8'));
    assert.equal(saved.settledThrough, 6);
    assert.deepEqual(Object.keys(saved.weeks), ['1', '2', '3', '4', '5', '6']);

    // A second run, even from a new store over the same folder and with no client at all, fetches nothing.
    const again = await readPlayerStats({ store: createStore({ dataDir }), assets, league: league(), playerIds: ['4046'] });
    assert.deepEqual(again.players, first.players);
    assert.deepEqual(client.calls.stats, ['4046/2026']);

    // Once week 7 settles the season is fetched again, and the weeks already saved stay as they were.
    const changed = { ...STATS_BODY, 1: played(1, 'CAR', { pts_half_ppr: 99 }) };
    const later = fakeClient({ stats: { 4046: changed } });
    const next = await readPlayerStats({ store, assets, league: league({ lastScoredWeek: 7 }), client: later, playerIds: ['4046'] });
    assert.deepEqual(later.calls.stats, ['4046/2026']);
    assert.equal(next.players['4046'].length, 7);
    assert.equal(next.players['4046'][0].points, 12.5);
    assert.equal(next.players['4046'][6].status, 'played');
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('refresh fetches a settled season again and replaces it', async () => {
  const store = createMemoryStore();
  await readPlayerStats({ store, assets, league: league(), client: fakeClient({ stats: { 4046: STATS_BODY } }), playerIds: ['4046'] });
  const corrected = { ...STATS_BODY, 1: played(1, 'CAR', { pts_half_ppr: 13 }) };
  const client = fakeClient({ stats: { 4046: corrected } });
  const result = await readPlayerStats({ store, assets, league: league(), client, playerIds: ['4046'], refresh: true });
  assert.equal(client.calls.stats.length, 1);
  assert.equal(result.players['4046'][0].points, 13);
});

test('a response that fails the shape check is reported unavailable, naming the field, and nothing is saved', async () => {
  const store = createMemoryStore();
  const client = fakeClient({ stats: { 4046: { 1: { team: 'CAR', stats: { pts_ppr: 12 } } }, 17: STATS_BODY } });
  const result = await readPlayerStats({ store, assets, league: league(), client, playerIds: ['4046', '17'] });
  assert.match(result.unavailable['4046'], /player stats response does not match the observed shape: 1\.stats\.gp is missing/);
  assert.equal(result.players['4046'], undefined);
  assert.equal(store.loadPlayerStats(SEASON, '4046'), null);
  // The other player is unaffected.
  assert.equal(result.players['17'].length, 6);
});

test('a 404 is unavailable, not a season of zeros', async () => {
  const result = await readPlayerStats({ store: createMemoryStore(), assets, league: league(), client: fakeClient(), playerIds: ['9999'] });
  assert.match(result.unavailable['9999'], /the response is empty/);
});

test('an earlier season reads every week, and with no bye table shipped says so', async () => {
  const client = fakeClient({ stats: { 4046: { 1: played(1, 'CAR'), 2: null } } });
  const result = await readPlayerStats({ store: createMemoryStore(), assets, league: league(), client, playerIds: ['4046'], season: 2019 });
  assert.equal(result.settledThrough, regularSeasonWeeks(2019));
  assert.equal(result.settledThrough, 17);
  assert.equal(result.byeWeeks, null);
  assert.match(result.byeWeeksUnavailable, /node scripts\/fetch-bye-weeks\.mjs 2019/);
  assert.equal(result.players['4046'][1].status, 'unaccounted');
});

test('a later season than the league is refused', async () => {
  await assert.rejects(
    readPlayerStats({ store: createMemoryStore(), assets, league: league(), client: fakeClient(), playerIds: ['1'], season: 2027 }),
    /the league's season \(2026\) or an earlier one/,
  );
});

test('projections are saved per week and reused on a re-run', async () => {
  const store = createMemoryStore();
  const client = fakeClient({ projections: { 4046: PROJECTIONS_BODY, 17: PROJECTIONS_BODY } });
  const first = await readPlayerProjections({ store, league: league(), client, playerIds: ['4046'], week: 7 });
  assert.deepEqual(first.players['4046'], [{ week: 7, gamesPlayed: 1, points: 8 }]);
  assert.deepEqual(Object.keys(store.loadPlayerProjections(SEASON, 7).players['4046'].weeks), ['7', '8']);

  // A re-run reads the saved numbers even though Sleeper's have moved.
  const moved = fakeClient({ projections: { 4046: { 7: { stats: { gp: 1, pts_half_ppr: 1 } } }, 17: PROJECTIONS_BODY } });
  const again = await readPlayerProjections({ store, league: league(), client: moved, playerIds: ['4046', '17'], week: 7 });
  assert.deepEqual(again.players['4046'], first.players['4046']);
  assert.equal(again.fetchedAt['4046'], first.fetchedAt['4046']);
  // A player not saved for the week yet is fetched and added.
  assert.deepEqual(moved.calls.projections, ['17/2026']);
  assert.ok(store.loadPlayerProjections(SEASON, 7).players['17']);

  // Another week is its own snapshot.
  await readPlayerProjections({ store, league: league(), client: moved, playerIds: ['4046'], week: 8 });
  assert.deepEqual(moved.calls.projections, ['17/2026', '4046/2026']);
});

test('a projections response that fails the shape check is unavailable, naming the field', async () => {
  const client = fakeClient({ projections: { 4046: { 7: { stats: { gp: '1' } } } } });
  const result = await readPlayerProjections({ store: createMemoryStore(), league: league(), client, playerIds: ['4046'], week: 7 });
  assert.match(result.unavailable['4046'], /player projections response.*7\.stats\.gp must be a number/);
});

// --- The capability gate ------------------------------------------------------

test('an ESPN league reports both unavailable through the capability gate, contacting nothing', async () => {
  const untouchable = new Proxy({}, { get: () => assert.fail('the client must not be touched') });
  const espn = league({ provider: 'espn' });
  const stats = await readPlayerStats({ store: createMemoryStore(), league: espn, client: untouchable, playerIds: ['1'] });
  const projections = await readPlayerProjections({ store: createMemoryStore(), league: espn, client: untouchable, playerIds: ['1'], week: 3 });
  assert.deepEqual(stats, { unavailable: 'ESPN player stats (games played, games started, snaps, weekly points) are not read in this version.' });
  assert.deepEqual(projections, { unavailable: 'ESPN player projections are not read in this version.' });
});

// --- The client ---------------------------------------------------------------

test('the client asks the observed per-player endpoints', async () => {
  assert.equal(
    playerWeeksUrl('stats', '4046', 2025),
    'https://api.sleeper.app/stats/nfl/player/4046?season_type=regular&season=2025&grouping=week',
  );
  const original = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    return new Response(JSON.stringify(STATS_BODY), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const client = createClient({ leagueId: '000000000000000000' });
    assert.deepEqual(await client.playerStats('4046', 2026), structuredClone(STATS_BODY));
    await client.playerProjections('4046', 2026);
  } finally {
    globalThis.fetch = original;
  }
  assert.deepEqual(asked, [
    'https://api.sleeper.app/stats/nfl/player/4046?season_type=regular&season=2026&grouping=week',
    'https://api.sleeper.app/projections/nfl/player/4046?season_type=regular&season=2026&grouping=week',
  ]);
});

test('the store refuses a player ID that could name a path', () => {
  assert.throws(() => createMemoryStore().loadPlayerStats(SEASON, '../snapshots/2026/week-1'), /not a player ID the store can file/);
});
