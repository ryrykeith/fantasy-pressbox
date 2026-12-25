/**
 * The bench pain award names one bench-for-starter swap, and only one the
 * league's starting slots allow (src/analysis/week.mjs#bestSwap over
 * src/analysis/lineup.mjs#canReplaceStarter).
 *
 * The bug this pins: the award paired a team's best bench player with its
 * lowest starter whatever their positions, so a one-QB league was told a
 * benched QB replaced a running back. Every name here is invented.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { canReplaceStarter } from '../src/analysis/lineup.mjs';
import { analyzeWeek, withLegalBenchPain } from '../src/analysis/week.mjs';
import { captureWeek } from '../src/pipeline.mjs';
import { createStore } from '../src/store.mjs';

const ONE_QB = ['QB', 'RB', 'WR', 'FLEX'];

/** `'RB Rex Carter'` → a dictionary record. The id is the whole string; a leading `?` is no position on file. */
function playerOf(id) {
  const [position, ...name] = id.split(' ');
  return { id, name: name.join(' '), position: position === '?' ? null : position, team: 'BUF', injuryStatus: null };
}

/**
 * One WeekData roster from `[id, points]` pairs, in slot order. A null id is
 * an empty slot; null points are unreported (ESPN).
 */
function roster(rosterId, starters, bench, extra = {}) {
  const listed = [...starters, ...bench].filter(([id]) => id !== null);
  return {
    rosterId,
    playerIds: listed.map(([id]) => id),
    starterIds: starters.map(([id]) => id),
    starterPoints: starters.map(([, points]) => points),
    playerPoints: Object.fromEntries(listed.filter(([, points]) => points !== null)),
    noPointsIds: listed.filter(([, points]) => points === null).map(([id]) => id),
    points: Number(starters.reduce((sum, [, points]) => sum + (points ?? 0), 0).toFixed(2)),
    pairingKey: 1,
    ...extra,
  };
}

const TEAM_NAMES = ['Punt Intended', 'Bye Week Blues'];
const TEAMS = TEAM_NAMES.map((name, index) => ({ rosterId: index + 1, name, manager: `manager${index + 1}`, record: { wins: 1, losses: 1, ties: 0 } }));

/** Week 4 of these rosters. A lone roster gets an opponent with nobody on the bench, so the two are paired. */
function analyze(sides, { slots = ONE_QB, type = 'redraft' } = {}) {
  const rosters = sides.length > 1 ? sides : [...sides, roster(2, [['QB Ned Fields', 1]], [])];
  const ids = rosters.flatMap((side) => side.playerIds);
  return analyzeWeek({
    league: { season: '2026', startingSlots: slots, format: { type, source: 'declared' } },
    teams: TEAMS,
    rosters,
    players: Object.fromEntries(ids.map((id) => [id, playerOf(id)])),
    week: 4,
  });
}
const benchPain = (rosters, options) => analyze(rosters, options).awards.benchPain;

const STARTERS = [['QB Quinn Arms', 20], ['RB Rex Carter', 0.7], ['WR Wes Lane', 9], ['TE Tad Bloom', 11]];

test('a one-QB league: a benched QB never replaces an RB, and the best legal swap wins', () => {
  assert.deepEqual(benchPain([roster(1, STARTERS, [['QB Case Holt', 27.96], ['WR Wade Pike', 14.5]])]), {
    team: 'Punt Intended',
    // The QB for the QB, not for the 0.7 RB. The WR would gain 5.5 at most.
    name: 'Case Holt',
    position: 'QB',
    nflTeam: 'BUF',
    points: 27.96,
    replacedStarter: 'Quinn Arms',
    replacedPosition: 'QB',
    replacedPoints: 20,
    pointsGained: 7.96,
  });

  const pain = benchPain([roster(1, STARTERS, [['QB Case Holt', 27.96], ['RB Dale Moss', 12]])]);
  assert.deepEqual([pain.name, pain.replacedStarter, pain.pointsGained], ['Dale Moss', 'Rex Carter', 11.3]);
});

test('across teams the largest gain wins, not the most bench points', () => {
  const pain = benchPain([
    roster(1, STARTERS, [['QB Case Holt', 27.96]]),
    roster(2, [['QB Ned Fields', 30], ['RB Abe Stone', 1], ['WR Cal Reed', 10], ['WR Gus Hart', 10]], [['RB Ike Dunn', 15]]),
  ]);
  assert.deepEqual([pain.team, pain.name, pain.points, pain.pointsGained], ['Bye Week Blues', 'Ike Dunn', 15, 14]);
});

test('a superflex league can name a benched QB replacing the starter in SUPER_FLEX', () => {
  const pain = benchPain([roster(1, STARTERS, [['QB Case Holt', 27.96]])], { slots: ['QB', 'RB', 'WR', 'SUPER_FLEX'] });
  assert.deepEqual([pain.name, pain.replacedStarter, pain.replacedPosition, pain.pointsGained], ['Case Holt', 'Tad Bloom', 'TE', 16.96]);

  // With an RB in SUPER_FLEX, he covers RB and the 0.7 comes out.
  const starters = [...STARTERS.slice(0, 3), ['RB Dale Moss', 11]];
  const moved = benchPain([roster(1, starters, [['QB Case Holt', 27.96]])], { slots: ['QB', 'RB', 'WR', 'SUPER_FLEX'] });
  assert.deepEqual([moved.name, moved.replacedStarter, moved.pointsGained], ['Case Holt', 'Rex Carter', 27.26]);
});

test('a starter may move slots to make room: a bench RB for the WR when the flex WR covers him', () => {
  const starters = [['QB Quinn Arms', 20], ['RB Rex Carter', 15], ['WR Wes Lane', 2], ['WR Wade Pike', 12]];
  const pain = benchPain([roster(1, starters, [['RB Dale Moss', 10]])]);
  assert.deepEqual([pain.name, pain.replacedStarter, pain.pointsGained], ['Dale Moss', 'Wes Lane', 8]);

  // A TE in the flex cannot cover WR, so the same RB gains nothing.
  assert.equal(benchPain([roster(1, [...starters.slice(0, 3), ['TE Tad Bloom', 12]], [['RB Dale Moss', 10]])]), null);
});

test('canReplaceStarter follows a chain of moves, and never moves a starter with no position', () => {
  const lineup = (...held) => held.map(([slot, position]) => ({ slot, entry: { player: { position } } }));
  const rb = { player: { position: 'RB' } };
  // The TE goes out: the other TE takes his slot, the WR takes REC_FLEX, and the RB takes WRRB_FLEX.
  const chain = lineup(['TE', 'TE'], ['REC_FLEX', 'TE'], ['WRRB_FLEX', 'WR']);
  assert.equal(canReplaceStarter({ lineup: chain, out: 0, entry: rb }), true);
  assert.equal(canReplaceStarter({ lineup: lineup(['TE', 'TE'], ['FLEX', null]), out: 0, entry: rb }), false);
  assert.equal(canReplaceStarter({ lineup: lineup(['RB', null]), out: 0, entry: rb }), true);
  assert.equal(canReplaceStarter({ lineup: lineup(['FLEX', 'RB']), out: 0, entry: { player: { position: null } } }), false);
});

test('no legal swap that gains points is no award', () => {
  const starters = [['QB Quinn Arms', 30], ['RB Rex Carter', 0.7], ['WR Wes Lane', 9], ['TE Tad Bloom', 11]];
  assert.equal(benchPain([roster(1, starters, [['QB Case Holt', 27.96]])]), null);
  // An equal score gains nothing.
  assert.equal(benchPain([roster(1, starters, [['RB Dale Moss', 0.7]])]), null);
  assert.equal(benchPain([roster(1, starters, [['? Al Nobody', 40]])]), null);
});

test('null points: never replaced, never brought in, but the starter may still move', () => {
  const starters = [['QB Quinn Arms', 20], ['RB Rex Carter', null], ['WR Wes Lane', 9], ['TE Tad Bloom', 11]];
  assert.equal(benchPain([roster(1, starters, [['QB Case Holt', 5], ['WR Wade Pike', null]])]), null);
  const pain = benchPain([roster(1, starters, [['RB Dale Moss', 12]])]);
  assert.deepEqual([pain.replacedStarter, pain.pointsGained], ['Tad Bloom', 1]);

  const flexNull = [['QB Quinn Arms', 20], ['RB Rex Carter', 15], ['WR Wes Lane', 2], ['WR Wade Pike', null]];
  const moved = benchPain([roster(1, flexNull, [['RB Dale Moss', 10]])]);
  assert.deepEqual([moved.replacedStarter, moved.pointsGained], ['Wes Lane', 8]);
});

test('an empty slot is filled as an empty slot, with no player name', () => {
  const pain = benchPain([roster(1, [STARTERS[0], [null, 0], ...STARTERS.slice(2)], [['QB Case Holt', 27.96], ['RB Dale Moss', 9.5]])]);
  assert.deepEqual(
    [pain.name, pain.replacedStarter, pain.replacedPosition, pain.replacedPoints, pain.pointsGained],
    ['Dale Moss', 'empty slot', null, 0, 9.5],
  );
});

test('the whole bench is read, less anyone in a reserve slot', () => {
  const qbs = ['Al', 'Bo', 'Cy', 'Di', 'Ed'].map((first, index) => [`QB ${first} Holt`, 19 - index]);
  const bench = [...qbs, ['RB Dale Moss', 6], ['RB Ike Dunn', 25]];
  const side = (extra) => roster(1, STARTERS, bench, extra);
  assert.equal(benchPain([side()]).name, 'Ike Dunn');
  // Dale Moss is sixth on the bench without him, behind five QBs.
  const pain = benchPain([side({ reserveIds: ['RB Ike Dunn'] })]);
  assert.deepEqual([pain.name, pain.pointsGained], ['Dale Moss', 5.3]);
});

test('a guillotine week reads the same rule', () => {
  const analysis = analyze([roster(1, STARTERS, [['QB Case Holt', 27.96], ['RB Dale Moss', 12]])], { type: 'guillotine' });
  assert.deepEqual(analysis.games, []);
  assert.deepEqual([analysis.awards.benchPain.name, analysis.awards.benchPain.replacedStarter], ['Dale Moss', 'Rex Carter']);
});

/* ------------------------------------------------------------- saved weeks */

for (const type of ['redraft', 'guillotine']) {
  test(`a settled ${type} week saved with an illegal swap is read back corrected, its file unchanged`, async (t) => {
    const dataDir = mkdtempSync(join(tmpdir(), 'pressbox-bench-pain-'));
    t.after(() => rmSync(dataDir, { recursive: true, force: true }));
    const store = createStore({ dataDir });
    const league = { id: '1', season: '2026', startingSlots: ONE_QB, lastScoredWeek: 4, waiverBudget: 100, format: { type, source: 'declared' } };
    const sides = [roster(1, STARTERS, [['QB Case Holt', 27.96], ['RB Dale Moss', 12]]), roster(2, STARTERS, [])];
    const players = Object.fromEntries(sides[0].playerIds.map((id) => [id, playerOf(id)]));
    const client = {
      matchups: async () =>
        sides.map((side) => ({
          roster_id: side.rosterId,
          matchup_id: 1,
          points: side.points,
          starters: side.starterIds,
          starters_points: side.starterPoints,
          players: side.playerIds,
          players_points: side.playerPoints,
        })),
      transactions: async () => [],
    };
    const assets = { byeWeekTable: () => new Map([['BUF', 7]]) };
    const teams = TEAMS.map((team, index) => ({ ...team, playerIds: sides[index].playerIds, starterIds: sides[index].starterIds }));
    const ctx = { client, store, assets, league, teams, players, week: 4, config: { guillotine: { eliminations: [] } } };
    const fresh = await captureWeek(ctx);
    assert.equal(fresh.analysis.awards.benchPain.name, 'Dale Moss');

    // The snapshot as it was written before the award checked positions.
    const path = store.snapshotPath('2026', 4);
    const old = store.loadSnapshot('2026', 4);
    old.analysis.awards.benchPain = {
      team: 'Punt Intended', name: 'Case Holt', position: 'QB', nflTeam: 'BUF', points: 27.96, replacedStarter: 'Rex Carter', replacedPoints: 0.7,
    };
    writeFileSync(path, JSON.stringify(old, null, 2));
    const onDisk = readFileSync(path, 'utf8');

    const again = await captureWeek(ctx);
    assert.equal(again.kept, true);
    assert.deepEqual(again.analysis, fresh.analysis, 'the award is corrected and every other fact is as saved');
    assert.equal(readFileSync(path, 'utf8'), onDisk);
  });
}

test('an old week with an empty slot says so, and one with no legal swap has no award', () => {
  const old = (rosters, award) => {
    const analysis = analyze(rosters);
    return { ...analysis, awards: { ...analysis.awards, benchPain: award } };
  };
  const award = { team: 'Punt Intended', name: 'Case Holt', points: 27.96, replacedStarter: 'Unknown player 0', replacedPoints: 0 };
  const empty = [STARTERS[0], [null, 0], ...STARTERS.slice(2)];
  const filled = withLegalBenchPain(old([roster(1, empty, [['QB Case Holt', 19], ['RB Dale Moss', 9.5]])], award), ONE_QB);
  assert.deepEqual([filled.awards.benchPain.name, filled.awards.benchPain.replacedStarter], ['Dale Moss', 'empty slot']);
  assert.equal(withLegalBenchPain(old([roster(1, STARTERS, [['QB Case Holt', 19]])], award), ONE_QB).awards.benchPain, null);
});

test('a week saved since the fix keeps its award, which the top 5 bench players could not reproduce', () => {
  const qbs = ['Al', 'Bo', 'Cy', 'Di', 'Ed'].map((first, index) => [`QB ${first} Holt`, 19 - index]);
  const analysis = analyze([roster(1, STARTERS, [...qbs, ['RB Dale Moss', 6]])]);
  assert.equal(analysis.awards.benchPain.name, 'Dale Moss');
  assert.equal(withLegalBenchPain(analysis, ONE_QB), analysis);
  assert.equal(withLegalBenchPain(null, ONE_QB), null);
});
