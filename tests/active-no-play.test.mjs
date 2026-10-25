import test from 'node:test';
import assert from 'node:assert/strict';

import { seasonAvailability } from '../src/analysis/availability.mjs';
import { starterValueSource } from '../src/analysis/starterValue.mjs';
import { contingentBackups, readAvailability, readPlayerStats, readProjectedRoles } from '../src/pipeline.mjs';
import { SleeperShapeError, STATS_VIEW, checkedPlayerWeeks, normalizePlayerStats } from '../src/sleeper/playerStats.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { assets } from './fixtures/assets.mjs';
import { BACKUP_QB2, BACKUP_QB3, PLAYERS, RECEIVER, STARTER_QB1, activeNoPlay } from './fixtures/active-no-play.mjs';

// A week Sleeper has a player active for but with no game played (`gms_active`
// and no `gp`; docs/sleeper-data.md, observed 2026-10-24) is a week he did not
// play, not a shape error that makes his whole season unavailable.

const league = {
  id: '000000000000000000',
  provider: 'sleeper',
  season: '2026',
  lastScoredWeek: 7,
  format: { type: 'dynasty', scoring: { reception: { base: 0.5, premiumPositions: [] } } },
};

const STATS = { 'qb1/2026': STARTER_QB1, 'qb2/2026': BACKUP_QB2, 'qb3/2026': BACKUP_QB3, 'wr/2026': RECEIVER };

function fakeClient() {
  return {
    leagueId: league.id,
    async playerStats(id, season) {
      return structuredClone(STATS[`${id}/${season}`] ?? null);
    },
    async playerProjections() {
      return {};
    },
  };
}

const normalize = (body, throughWeek = 7) =>
  normalizePlayerStats({ weeks: checkedPlayerWeeks(STATS_VIEW, body) }, { receptionRate: 0.5, throughWeek, byeWeeks: assets.byeWeekTable(2026) });

test('an active week with no gp normalizes as not played: 0 games, no points, snaps or share', () => {
  const [week] = normalize({ 1: activeNoPlay(1) }, 1);
  assert.deepEqual(week, {
    week: 1,
    status: 'active, did not play',
    team: 'NYJ',
    gamesPlayed: 0,
    gamesStarted: 0,
    offensiveSnaps: null,
    teamOffensiveSnaps: 62,
    points: null,
  });
});

test('only gms_active is kept from an active week, not the rank or defensive and special-teams snap fields', () => {
  assert.deepEqual(checkedPlayerWeeks(STATS_VIEW, { 1: activeNoPlay(1) })['1'], { gms_active: 1, tm_off_snp: 62, team: 'NYJ' });
});

test('a stats object with neither gp nor gms_active is still refused, naming gp; gms_active must be a number', () => {
  assert.throws(
    () => checkedPlayerWeeks(STATS_VIEW, { 2: { team: 'NYJ', stats: { tm_off_snp: 62 } } }),
    (error) => error instanceof SleeperShapeError && error.message.includes('2.stats.gp is missing'),
  );
  assert.throws(
    () => checkedPlayerWeeks(STATS_VIEW, { 2: { stats: { gms_active: 'yes' } } }),
    (error) => error instanceof SleeperShapeError && error.message.includes('2.stats.gms_active must be a number, found string'),
  );
});

test('a backup reads "did not play" for his active weeks and keeps the weeks he started', () => {
  const facts = seasonAvailability(normalize(BACKUP_QB3), { current: true, depthChart: PLAYERS.qb3.depthChart, fillInStarts: true });
  assert.equal(facts.role, 'backup');
  assert.deepEqual(facts.didNotPlayWeeks, [1, 2, 3, 6, 7]);
  assert.deepEqual(facts.missedWeeks, []);
  assert.equal(facts.gamesPlayed, 2);
  assert.equal(facts.gamesStarted, 2);
  assert.equal(facts.snapShare, null);
  assert.equal(facts.pointsPerGamePlayed, 15);
});

test("a regular starter's active week with no snap reads missed", () => {
  const facts = seasonAvailability(normalize(STARTER_QB1), { current: true, depthChart: PLAYERS.qb1.depthChart });
  assert.equal(facts.role, 'starter');
  assert.deepEqual(facts.missedWeeks, [3, 4, 5]);
  assert.equal(facts.teamGames, 7);
});

test('one such week no longer makes a player unavailable or unscored in the solver', async () => {
  const stats = await readPlayerStats({ store: createMemoryStore(), assets, league, client: fakeClient(), playerIds: ['wr'] });
  assert.deepEqual(stats.unavailable, {});
  assert.equal(stats.players.wr.length, 7);

  const { pointsPerGamePlayed, pointsGames } = seasonAvailability(stats.players.wr, { current: true });
  assert.equal(pointsGames, 6);
  const source = starterValueSource({
    week: 8,
    blend: { perGameWeight: 1, projectionWeight: 1 },
    perGame: { wr: { pointsPerGame: pointsPerGamePlayed, gamesPlayed: pointsGames } },
    perGameThrough: 7,
  });
  assert.equal(source.valueOf('wr').value, 10);
});

test('a player with such weeks gets availability and a role ahead, not an unavailable entry', async () => {
  const client = fakeClient();
  const playerIds = ['qb3'];
  const roles = await readProjectedRoles({ store: createMemoryStore(), assets, league, client, players: PLAYERS, playerIds, week: 8, share: 0.3 });
  assert.equal(roles.unavailable?.qb3, undefined);
  assert.equal(roles.players.qb3.role.contingent, true);
  assert.deepEqual(roles.players.qb3.role.startWeeks, [4, 5]);
  assert.deepEqual(contingentBackups(roles), ['qb3']);

  const availability = await readAvailability({
    store: createMemoryStore(),
    assets,
    league,
    client,
    players: PLAYERS,
    playerIds,
    week: 7,
    contingent: contingentBackups(roles),
  });
  const [now] = availability.seasons;
  assert.equal(now.unavailable?.qb3, undefined);
  assert.equal(now.players.qb3.role, 'backup');
  assert.deepEqual(now.players.qb3.didNotPlayWeeks, [1, 2, 3, 6, 7]);
});
