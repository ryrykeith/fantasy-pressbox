import test from 'node:test';
import assert from 'node:assert/strict';

import { movedPlayerIds, seasonAvailability } from '../src/analysis/availability.mjs';
import { readAvailability } from '../src/pipeline.mjs';
import { STATS_VIEW, checkedPlayerWeeks, normalizePlayerStats } from '../src/sleeper/playerStats.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { assets } from './fixtures/assets.mjs';

// Availability: games played and started, missed weeks, snap share and points
// per game played, per season. Every stats response is invented in the shape
// observed on 2026-10-22 (src/sleeper/playerStats.mjs); nothing reaches the
// network. CAR's byes: week 5 in 2026, week 14 in 2025 (config/bye-weeks.*.yml).

/** A week's entry as Sleeper sends it, with the fields availability reads. */
const game = (week, { team = 'CAR', gp = 1, gs = 1, snaps = 48, teamSnaps = 64, points = 10 } = {}) => ({
  week,
  team,
  stats: { gp, gs, off_snp: snaps, tm_off_snp: teamSnaps, pts_std: points, pts_half_ppr: points, pts_ppr: points },
});

/** A season's weeks as readPlayerStats hands them to availability. */
function weeksOf(body, { throughWeek, season = 2026, currentTeam = null } = {}) {
  return normalizePlayerStats(
    { weeks: checkedPlayerWeeks(STATS_VIEW, body) },
    { receptionRate: 0.5, throughWeek, byeWeeks: assets.byeWeekTable(season), currentTeam },
  );
}

/**
 * A starting tight end who played weeks 1, 2, 4 and 6, sat week 5 on CAR's
 * bye, and missed weeks 3 and 7: about 9.6 points in each game he played.
 */
const STARTER_TE = {
  1: game(1, { points: 10, snaps: 50 }),
  2: game(2, { points: 9, snaps: 40 }),
  3: null,
  4: game(4, { points: 9.8, snaps: 56 }),
  5: null,
  6: game(6, { points: 9.6, snaps: 46 }),
};

test('a starter who missed two of six games shows 4 of 6 played, the missed weeks and points per game played', () => {
  const facts = seasonAvailability(weeksOf(STARTER_TE, { throughWeek: 7 }), { current: true });
  assert.equal(facts.role, 'starter');
  assert.deepEqual(facts.roleFrom, ['starts']);
  assert.equal(facts.gamesPlayed, 4);
  assert.equal(facts.teamGames, 6);
  assert.deepEqual(facts.missedWeeks, [3, 7]);
  assert.deepEqual(facts.byeWeeks, [5]);
  // Per game played, not per rostered week: two missed games would make it 6.4.
  assert.equal(facts.pointsPerGamePlayed, 9.6);
  assert.equal(facts.pointsGames, 4);
});

test('games started are reported beside games played', () => {
  const body = { ...STARTER_TE, 2: game(2, { gs: 0, points: 9 }) };
  const facts = seasonAvailability(weeksOf(body, { throughWeek: 6 }));
  assert.equal(facts.gamesPlayed, 4);
  assert.equal(facts.gamesStarted, 3);
  assert.equal(facts.startsUnknown, 0);
});

test('a played game with 0 points counts as played, and a bye is not a missed game', () => {
  const body = { 1: game(1), 2: game(2, { points: 0 }), 3: game(3), 4: game(4), 5: null, 6: game(6) };
  const facts = seasonAvailability(weeksOf(body, { throughWeek: 6 }));
  assert.equal(facts.gamesPlayed, 5);
  assert.equal(facts.teamGames, 5);
  assert.deepEqual(facts.missedWeeks, []);
  assert.deepEqual(facts.byeWeeks, [5]);
  assert.equal(facts.pointsPerGamePlayed, 8);
});

test('snap share is averaged over the games played only', () => {
  const facts = seasonAvailability(weeksOf(STARTER_TE, { throughWeek: 7 }));
  // 50/64, 40/64, 56/64, 46/64: weeks 3, 5 and 7 add nothing, not zeros.
  assert.equal(facts.snapShare, Math.round(((50 + 40 + 56 + 46) / 4 / 64) * 1000) / 1000);
  assert.equal(facts.snapShareGames, 4);
});

test('a backup who did not play is reported as not playing, never as missing a game, with no snap share', () => {
  // A third-string quarterback: three games of mop-up duty, none started.
  const body = {
    1: game(1, { gs: 0, snaps: 4, points: 1 }),
    2: null,
    3: game(3, { gs: 0, snaps: 9, points: 2.2 }),
    4: null,
    6: game(6, { gs: 0, snaps: 2, points: 0 }),
    7: null,
  };
  const facts = seasonAvailability(weeksOf(body, { throughWeek: 7 }), {
    current: true,
    depthChart: { position: 'QB', order: 3 },
  });
  assert.equal(facts.role, 'backup');
  assert.equal(facts.gamesPlayed, 3);
  assert.equal(facts.gamesStarted, 0);
  assert.deepEqual(facts.missedWeeks, []);
  assert.deepEqual(facts.didNotPlayWeeks, [2, 4, 7]);
  assert.equal(facts.snapShare, null);
});

test("the top of today's depth chart makes a regular starter this season, and says nothing about last season", () => {
  const body = { 1: game(1, { gs: 0 }), 2: null, 3: game(3, { gs: 0 }) };
  const chart = { position: 'RB', order: 1 };
  const now = seasonAvailability(weeksOf(body, { throughWeek: 3 }), { current: true, depthChart: chart });
  assert.equal(now.role, 'starter');
  assert.deepEqual(now.roleFrom, ['depthChart']);
  assert.deepEqual(now.missedWeeks, [2]);

  const before = seasonAvailability(weeksOf(body, { throughWeek: 3, season: 2025 }), { current: false, depthChart: chart });
  assert.equal(before.role, 'backup');
  assert.deepEqual(before.missedWeeks, []);
  assert.deepEqual(before.didNotPlayWeeks, [2]);
});

test('without starts or a depth chart, a week without a game is not called missed', () => {
  const body = { 1: { week: 1, team: 'CAR', stats: { gp: 1, pts_half_ppr: 7 } }, 2: null };
  // Starts not reported at all (a played week whose gamesStarted is unknown).
  const unknownStarts = weeksOf(body, { throughWeek: 2 }).map((week) => ({ ...week, gamesStarted: null }));
  const facts = seasonAvailability(unknownStarts);
  assert.equal(facts.role, 'unknown');
  assert.equal(facts.gamesStarted, null);
  assert.equal(facts.startsUnknown, 1);
  assert.deepEqual(facts.missedWeeks, []);
  assert.deepEqual(facts.didNotPlayWeeks, [2]);

  // Sleeper's played week with no gs is a game off the bench (tests/absent-gs.test.mjs): a backup's.
  const sleeper = seasonAvailability(weeksOf(body, { throughWeek: 2 }));
  assert.deepEqual([sleeper.role, sleeper.gamesStarted, sleeper.startsUnknown], ['backup', 0, 0]);
  assert.deepEqual(sleeper.missedWeeks, []);
  assert.deepEqual(sleeper.didNotPlayWeeks, [2]);
});

test('a season with no stats row at all is not on record, not a season of missed games', () => {
  const weeks = normalizePlayerStats({ weeks: {} }, { receptionRate: 0.5, throughWeek: 18, byeWeeks: assets.byeWeekTable(2025) });
  const facts = seasonAvailability(weeks);
  assert.equal(facts.onRecord, false);
  assert.equal(facts.gamesPlayed, 0);
  assert.deepEqual(facts.missedWeeks, []);
});

test('movedPlayerIds lists each traded player once, and nothing from a trade sent without contents', () => {
  const trades = [
    {
      sides: [
        { received: { players: [{ id: 'a' }] }, gaveUp: { players: [{ id: 'b' }] } },
        { received: { players: [{ id: 'b' }] }, gaveUp: { players: [{ id: 'a' }, { id: 'c' }] } },
      ],
    },
    { contentsUnknown: true },
  ];
  assert.deepEqual(movedPlayerIds(trades), ['a', 'b', 'c']);
});

// --- Reading both seasons ------------------------------------------------------

function league({ provider = 'sleeper' } = {}) {
  return {
    id: '000000000000000000',
    provider,
    season: '2026',
    lastScoredWeek: 7,
    format: { type: 'dynasty', scoring: { reception: { base: 0.5, premiumPositions: [] } } },
  };
}

/** A client stand-in answering per player and season. */
function fakeClient(bodies) {
  const calls = [];
  return {
    calls,
    leagueId: '000000000000000000',
    async playerStats(id, season) {
      calls.push(`${id}/${season}`);
      return structuredClone(bodies[`${id}/${season}`] ?? null);
    },
  };
}

const LAST_SEASON = Object.fromEntries(
  Array.from({ length: 18 }, (_, i) => i + 1).map((week) => [week, week === 14 || week === 9 ? null : game(week, { points: 12 })]),
);

test('last season and this season are reported separately, this season first', async () => {
  const client = fakeClient({ 'te1/2026': STARTER_TE, 'te1/2025': LAST_SEASON });
  const result = await readAvailability({
    store: createMemoryStore(),
    assets,
    league: league(),
    client,
    players: { te1: { team: 'CAR', depthChart: { position: 'TE', order: 1 } } },
    playerIds: ['te1'],
    week: 9,
  });
  assert.deepEqual(result.seasons.map((season) => [season.season, season.throughWeek]), [['2026', 7], ['2025', 18]]);
  const [now, before] = result.seasons.map((season) => season.players.te1);
  assert.deepEqual([now.gamesPlayed, now.teamGames, now.missedWeeks], [4, 6, [3, 7]]);
  assert.deepEqual([before.gamesPlayed, before.teamGames, before.missedWeeks, before.byeWeeks], [16, 17, [9], [14]]);
  assert.equal(result.points, 'half-PPR');
});

test('a player whose stats cannot be read is unavailable for that season, with the reason, never zeros', async () => {
  const client = fakeClient({ 'te1/2026': STARTER_TE });
  const result = await readAvailability({ store: createMemoryStore(), assets, league: league(), client, playerIds: ['te1'], week: 7 });
  assert.ok(result.seasons[0].players.te1);
  assert.equal(result.seasons[1].players.te1, undefined);
  assert.match(result.seasons[1].unavailable.te1, /is empty \(Sleeper answered 404\)/);
});

test('an ESPN league gets an unavailable entry, not zeros, and nothing is contacted', async () => {
  const client = fakeClient({});
  const result = await readAvailability({ store: createMemoryStore(), assets, league: league({ provider: 'espn' }), client, playerIds: ['1'], week: 7 });
  assert.deepEqual(Object.keys(result), ['unavailable']);
  assert.match(result.unavailable, /ESPN/);
  assert.deepEqual(client.calls, []);
});
