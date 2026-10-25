import test from 'node:test';
import assert from 'node:assert/strict';

import { contingentRole, depthChartAbove } from '../src/analysis/projectedRole.mjs';
import { seasonAvailability } from '../src/analysis/availability.mjs';
import { contingentBackups, readAvailability, readProjectedRoles } from '../src/pipeline.mjs';
import { STATS_VIEW, checkedPlayerWeeks, normalizePlayerStats } from '../src/sleeper/playerStats.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { assets } from './fixtures/assets.mjs';
import { activeNoPlay, game } from './fixtures/active-no-play.mjs';

// Sleeper leaves zero-valued fields out of a week's stats (docs/sleeper-data.md,
// observed 2026-10-24). In a week with gp of 1 or more, a player who came off
// the bench has no gs: that is 0 starts, not unknown. off_snp and the points
// fields are not read that way: absent, they stay null.
//
// The third-string quarterback here is invented, modelled on a real one's
// observed 2026 season: week 1 null, week 2 a relief appearance (gp 1, no gs,
// 10 of 74 snaps), weeks 3 and 6 active with no gp, weeks 4 and 5 fill-in
// starts (gp 1, gs 1) while the invented starter above him did not play. In
// 2025 none of his 3 games carried gs. Every id and team is invented; the NYJ
// bye is week 13 in 2026 and week 9 in 2025 (config/bye-weeks.*.yml).

const league = {
  id: '000000000000000000',
  provider: 'sleeper',
  season: '2026',
  lastScoredWeek: 6,
  format: { type: 'dynasty', scoring: { reception: { base: 0.5, premiumPositions: [] } } },
};

/** A game off the bench, as observed: gp 1 and no gs field at all. */
const relief = (week, { season = '2026', snaps = 10, points = 1.2 } = {}) => ({
  week,
  season,
  team: 'NYJ',
  category: 'stat',
  stats: { gp: 1, off_snp: snaps, tm_off_snp: 74, pts_std: points, pts_half_ppr: points, pts_ppr: points },
});

const PLAYERS = {
  qbStart: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 1 } },
  qbTwo: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 2 } },
  qbThree: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 3 } },
};

const THIRD_2026 = {
  1: null,
  2: relief(2),
  3: activeNoPlay(3),
  4: game(4, { points: 14, snaps: 62 }),
  5: game(5, { points: 11, snaps: 62 }),
  6: activeNoPlay(6),
};
const THIRD_2025 = { 3: relief(3, { season: '2025' }), 11: relief(11, { season: '2025' }), 16: relief(16, { season: '2025' }) };

/** The starter above him: every game a start, out in weeks 4 and 5. */
const STARTER_2026 = { 1: game(1), 2: game(2), 3: game(3), 4: null, 5: null, 6: game(6) };
/** The second-stringer: active every week, never on the field. */
const SECOND_2026 = Object.fromEntries([1, 2, 3, 4, 5, 6].map((week) => [week, activeNoPlay(week)]));

const STATS = {
  'qbThree/2026': THIRD_2026,
  'qbThree/2025': THIRD_2025,
  'qbStart/2026': STARTER_2026,
  'qbStart/2025': {},
  'qbTwo/2026': SECOND_2026,
  'qbTwo/2025': {},
};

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

const normalize = (body, throughWeek = 6, season = 2026) =>
  normalizePlayerStats({ weeks: checkedPlayerWeeks(STATS_VIEW, body) }, { receptionRate: 0.5, throughWeek, byeWeeks: assets.byeWeekTable(season) });

test('in a played week an absent gs is 0 starts; an absent off_snp or points field is still null', () => {
  const [week] = normalize({ 1: { team: 'NYJ', stats: { gp: 1, tm_off_snp: 74 } } }, 1);
  assert.deepEqual(week, {
    week: 1, status: 'played', team: 'NYJ', gamesPlayed: 1, gamesStarted: 0, offensiveSnaps: null, teamOffensiveSnaps: 74, points: null,
  });
  // A week with no game played says nothing about starts.
  assert.equal(normalize({ 1: null }, 1)[0].gamesStarted, null);
  assert.equal(normalize({ 1: { team: 'NYJ', stats: { gp: 0 } } }, 1)[0].gamesStarted, null);
});

test('the relief appearance is a game without a start, and his starts are the fill-ins of weeks 4 and 5', () => {
  const weeks = normalize(THIRD_2026);
  assert.deepEqual(weeks[1], {
    week: 2, status: 'played', team: 'NYJ', gamesPlayed: 1, gamesStarted: 0, offensiveSnaps: 10, teamOffensiveSnaps: 74, points: 1.2,
  });
  const above = depthChartAbove(PLAYERS, 'qbThree');
  assert.deepEqual(above, ['qbStart', 'qbTwo']);
  const role = contingentRole({ weeks, above, aboveWeeks: { qbStart: normalize(STARTER_2026), qbTwo: normalize(SECOND_2026) } });
  assert.equal(role.unknown, null);
  assert.equal(role.contingent, true);
  assert.deepEqual(role.startWeeks, [4, 5]);
  assert.deepEqual(role.fillIns.map((fillIn) => fillIn.week), [4, 5]);
  assert.equal(role.fillInPointsPerGame, 12.5);
});

test('a third-stringer with fill-in starts is a backup who did not play weeks 1, 3 and 6, none missed', async () => {
  const client = fakeClient();
  const playerIds = ['qbThree'];
  const roles = await readProjectedRoles({ store: createMemoryStore(), assets, league, client, players: PLAYERS, playerIds, week: 7, share: 0.3 });
  assert.equal(roles.players.qbThree.role.contingent, true);
  assert.deepEqual(roles.players.qbThree.role.fillIns.map((fillIn) => fillIn.week), [4, 5]);
  assert.deepEqual(contingentBackups(roles), ['qbThree']);

  const availability = await readAvailability({
    store: createMemoryStore(),
    assets,
    league,
    client,
    players: PLAYERS,
    playerIds,
    week: 6,
    contingent: contingentBackups(roles),
  });
  const [now, last] = availability.seasons;
  const facts = now.players.qbThree;
  assert.equal(facts.role, 'backup');
  assert.equal(facts.fillInStarts, true);
  assert.deepEqual([facts.gamesPlayed, facts.gamesStarted, facts.startsUnknown], [3, 2, 0]);
  assert.deepEqual(facts.didNotPlayWeeks, [1, 3, 6]);
  assert.deepEqual(facts.missedWeeks, []);

  // Last season: three games off the bench, none carrying gs, is a backup's season.
  assert.equal(last.season, '2025');
  const before = last.players.qbThree;
  assert.notEqual(before.role, 'unknown');
  assert.equal(before.role, 'backup');
  assert.deepEqual([before.gamesPlayed, before.gamesStarted, before.startsUnknown], [3, 0, 0]);
  assert.deepEqual(before.missedWeeks, []);
});

test('a regular starter whose played weeks all carry gs reads exactly as before', () => {
  const weeks = normalize(STARTER_2026);
  assert.deepEqual(
    weeks.map((week) => [week.week, week.status, week.gamesStarted]),
    [[1, 'played', 1], [2, 'played', 1], [3, 'played', 1], [4, 'missed', null], [5, 'missed', null], [6, 'played', 1]],
  );
  const facts = seasonAvailability(weeks, { current: true, depthChart: PLAYERS.qbStart.depthChart });
  assert.equal(facts.role, 'starter');
  assert.deepEqual(facts.roleFrom, ['starts', 'depthChart']);
  assert.deepEqual([facts.gamesPlayed, facts.gamesStarted, facts.startsUnknown], [4, 4, 0]);
  assert.deepEqual(facts.missedWeeks, [4, 5]);
  assert.deepEqual(facts.didNotPlayWeeks, []);
  assert.equal(facts.teamGames, 6);
  assert.equal(facts.snapShare, 0.968);
  assert.equal(facts.pointsPerGamePlayed, 10);
});
