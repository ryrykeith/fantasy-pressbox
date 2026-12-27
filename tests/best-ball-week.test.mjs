/**
 * A best ball week (docs/best-ball.md): nobody set a lineup, so none is judged,
 * and until the week is settled its points are the best lineup so far, never
 * the placeholder Sleeper sends.
 *
 * Every name, ID and score here is invented.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { recordsThrough } from '../src/asOfWeek.mjs';
import { buildContext } from '../src/promptContext.mjs';
import { captureWeek } from '../src/pipeline.mjs';
import { gradePredictions } from '../src/rankingGrades.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { createStore } from '../src/store.mjs';

const SLOTS = ['QB', 'RB', 'WR', 'FLEX'];
const LINEUP_FIELDS = ['potentialPoints', 'lineupEfficiency', 'optimalLineup'];
const LINEUP_AWARDS = ['benchPain', 'managerOfTheWeek', 'lineupMalpractice'];

/** `'RB Rex Carter'` → a dictionary record; a leading `?` is no position on file. */
function playerOf(id) {
  const [position, ...name] = id.split(' ');
  return { id, name: name.join(' '), position: position === '?' ? null : position, team: 'BUF', injuryStatus: null };
}

// Each roster's players and points. The best lineups total 71 and 60.
const PUNT = { 'QB Quinn Arms': 20, 'RB Rex Carter': 3, 'WR Wes Lane': 9, 'WR Wade Pike': 15, 'RB Dale Moss': 25, 'WR Cal Reed': 11 };
const BLUES = { 'QB Ned Fields': 30, 'RB Abe Stone': 10, 'WR Gus Hart': 12, 'TE Tad Bloom': 8, 'QB Case Holt': 5 };
const PUNT_BEST = ['QB Quinn Arms', 'RB Dale Moss', 'WR Wade Pike', 'WR Cal Reed'];
const BLUES_BEST = ['QB Ned Fields', 'RB Abe Stone', 'WR Gus Hart', 'TE Tad Bloom'];
// What Sleeper sends until the week settles: somebody's starters, and their total.
const PUNT_PLACEHOLDER = ['QB Quinn Arms', 'RB Rex Carter', 'WR Wes Lane', 'WR Cal Reed'];
const BLUES_PLACEHOLDER = ['QB Case Holt', 'RB Abe Stone', 'WR Gus Hart', 'TE Tad Bloom'];

const total = (points, ids) => ids.reduce((sum, id) => sum + points[id], 0);
const matchup = (rosterId, points, starters) => ({
  roster_id: rosterId,
  matchup_id: 1,
  points: total(points, starters),
  starters,
  starters_points: starters.map((id) => points[id]),
  players: Object.keys(points),
  players_points: points,
});

const UNDERWAY = [matchup(1, PUNT, PUNT_PLACEHOLDER), matchup(2, BLUES, BLUES_PLACEHOLDER)];
const SETTLED = [matchup(1, PUNT, PUNT_BEST), matchup(2, BLUES, BLUES_BEST)];

/** captureWeek's input for week 4, with a client that serves these matchups. */
function setup({ matchups, bestBall = true, settled = false, type = 'redraft', store = createMemoryStore(), reserve = [] }) {
  const names = ['Punt Intended', 'Bye Week Blues'];
  const teams = matchups.map((entry, index) => ({
    rosterId: entry.roster_id,
    name: names[index],
    manager: `manager${index + 1}`,
    ownerId: `owner${index + 1}`,
    record: { wins: 1, losses: 1, ties: 0 },
    playerIds: entry.players,
    starterIds: entry.starters,
    reserveIds: index === 0 ? reserve : [],
    taxiIds: [],
  }));
  const ids = matchups.flatMap((entry) => entry.players);
  return {
    client: { matchups: async () => matchups, transactions: async () => [] },
    store,
    assets: { byeWeekTable: () => new Map([['BUF', 7]]) },
    league: {
      id: '1',
      season: '2026',
      bestBall,
      startingSlots: SLOTS,
      lastScoredWeek: settled ? 4 : 3,
      waiverBudget: 100,
      format: { type, source: 'declared' },
    },
    teams,
    players: Object.fromEntries(ids.map((id) => [id, playerOf(id)])),
    week: 4,
    config: { guillotine: { eliminations: [] } },
  };
}

const capture = async (options) => (await captureWeek(setup(options))).analysis;
const starterNames = (side) => side.starters.map((entry) => entry.name);
const nameOf = (id) => playerOf(id).name;

function assertNoLineupJudged(analysis) {
  const sides = [...analysis.teamWeeks, ...analysis.games.flatMap((game) => game.teams)];
  for (const side of sides) for (const field of LINEUP_FIELDS) assert.ok(!(field in side), field);
  for (const award of LINEUP_AWARDS) assert.ok(!(award in analysis.awards), award);
}

test('a settled week has Sleeper\'s lineup and points, and judges nobody', async () => {
  const analysis = await capture({ matchups: SETTLED, settled: true });
  assertNoLineupJudged(analysis);
  assert.ok(!('notFinal' in analysis));
  const [punt, blues] = analysis.teamWeeks;
  assert.deepEqual([punt.points, punt.result, punt.margin, blues.points], [71, 'W', 11, 60]);
  assert.deepEqual(starterNames(punt), PUNT_BEST.map(nameOf));
  assert.deepEqual(punt.benchHighlights.map((entry) => entry.name), ['Wes Lane', 'Rex Carter']);
  assert.deepEqual(analysis.awards.teamOfTheWeek, { team: 'Punt Intended', points: 71 });
});

test('a settled week keeps Sleeper\'s score even where our solver would differ', async () => {
  const analysis = await capture({ matchups: UNDERWAY, settled: true });
  assert.equal(analysis.teamWeeks[0].points, total(PUNT, PUNT_PLACEHOLDER));
});

test('a week under way has the best lineup so far, whatever placeholder Sleeper sends', async () => {
  const analysis = await capture({ matchups: UNDERWAY });
  assertNoLineupJudged(analysis);
  assert.equal(analysis.notFinal, true);
  const [punt, blues] = analysis.teamWeeks;
  assert.deepEqual([punt.points, blues.points, blues.opponentPoints], [71, 60, 71]);
  assert.deepEqual(starterNames(punt), PUNT_BEST.map(nameOf));
  assert.deepEqual([punt.result, blues.result, analysis.games[0].margin], ['W', 'L', 11]);
  assert.deepEqual(analysis.scoringOrder.map((entry) => entry.points), [71, 60]);

  // The placeholder is never read: with none of it, the answer is the same.
  const none = UNDERWAY.map((entry) => ({ ...entry, points: 0, starters: ['0', '0', '0', '0'], starters_points: [0, 0, 0, 0] }));
  assert.deepEqual(await capture({ matchups: none }), analysis);
});

test('a player in a reserve slot is not in the best lineup so far', async () => {
  const analysis = await capture({ matchups: UNDERWAY, reserve: ['RB Dale Moss'] });
  assert.equal(analysis.teamWeeks[0].points, 20 + 3 + 15 + 11);
});

test('a player with no position leaves his team\'s score unknown, with the reason', async () => {
  const unknown = { ...PUNT, '? Al Nobody': 40 };
  const matchups = [matchup(1, unknown, PUNT_PLACEHOLDER), UNDERWAY[1]];
  const captured = await captureWeek(setup({ matchups }));
  const { analysis } = captured;
  const [punt, blues] = analysis.teamWeeks;
  assert.deepEqual([punt.points, punt.starters, punt.benchHighlights], [null, [], []]);
  assert.equal(punt.pointsUnavailable, 'The best lineup so far cannot be worked out: no position is on file for Al Nobody.');
  assert.deepEqual([blues.points, blues.opponentPoints], [60, null]);
  for (const side of [punt, blues]) assert.ok(!('result' in side) && !('margin' in side));
  const [game] = analysis.games;
  assert.deepEqual([game.winner, game.loser, game.margin, game.combinedPoints], [null, null, null, null]);
  assert.deepEqual(analysis.awards, {});
  assert.deepEqual(analysis.scoringOrder, [
    { rank: null, team: 'Bye Week Blues', points: 60 },
    { rank: null, team: 'Punt Intended', points: null },
  ]);
  const graded = gradePredictions([{ team_a: 'Punt Intended', team_b: 'Bye Week Blues', predicted_winner: 'Punt Intended' }], analysis);
  assert.deepEqual([graded.total, graded.results[0].reason], [0, 'a score is not known']);

  // Settled, Sleeper's own score is known.
  assert.equal((await capture({ matchups, settled: true })).teamWeeks[0].points, matchups[0].points);

  // With both scores unknown the week has still begun, and before kickoff it has not.
  const both = [matchups[0], matchup(2, { ...BLUES, '? Bo Nobody': 1 }, BLUES_PLACEHOLDER)];
  assert.equal((await captureWeek(setup({ matchups: both }))).played, true);
  const kickoff = both.map((entry) => ({
    ...entry,
    points: 0,
    players_points: Object.fromEntries(entry.players.map((id) => [id, 0])),
  }));
  assert.equal((await captureWeek(setup({ matchups: kickoff }))).played, false);
});

test('a preview of a week with an unknown score gives the reason, not the placeholder', async () => {
  const input = setup({ matchups: [matchup(1, { ...PUNT, '? Al Nobody': 40 }, PUNT_PLACEHOLDER), UNDERWAY[1]] });
  const { analysis } = await captureWeek(input);
  const context = buildContext({
    task: 'preview',
    config: {
      leagueDisplayName: null,
      editorial: { tone: 'dry', roast_intensity: 1, ranking_emoji: '', output: {}, banned_phrases: [], awards: {} },
      rankings: { weights: { redraft: { starting_lineup: 1 } }, weekly: {} },
    },
    league: { ...input.league, name: 'Made-Up League', teamCount: 2, benchSlots: 2, taxiSlots: 0 },
    teams: input.teams,
    players: input.players,
    week: 4,
    upcomingAnalysis: analysis,
    weekUnderway: { scoresReadAt: null },
  });
  const [punt, blues] = context.upcomingMatchups[0].teams;
  assert.ok(!('pointsSoFar' in punt) && !('starters' in punt));
  assert.equal(blues.pointsSoFar, 60);
  assert.equal(
    context.unavailable.find((entry) => entry.field === 'startingLineups').why,
    'Punt Intended: The best lineup so far cannot be worked out: no position is on file for Al Nobody.',
  );
});

test('a guillotine best ball week: the ledger reads the same settled scores, and a live one the best lineups', async () => {
  const settled = await captureWeek(setup({ matchups: SETTLED, settled: true, type: 'guillotine' }));
  const ordinary = await captureWeek(setup({ matchups: SETTLED, settled: true, type: 'guillotine', bestBall: false }));
  assertNoLineupJudged(settled.analysis);
  assert.deepEqual(settled.analysis.games, []);
  assert.deepEqual(settled.elimination, ordinary.elimination);
  assert.deepEqual(settled.danger, ordinary.danger);

  const live = await captureWeek(setup({ matchups: UNDERWAY, type: 'guillotine' }));
  assert.equal(live.elimination.weeks.at(-1).candidate.points, 60);

  const unknown = [matchup(1, { ...PUNT, '? Al Nobody': 40 }, PUNT_PLACEHOLDER), UNDERWAY[1]];
  const partial = await captureWeek(setup({ matchups: unknown, type: 'guillotine' }));
  assert.ok(partial.elimination.warnings.some((line) => line.includes('no score for Punt Intended')));
  assert.ok(!('candidate' in partial.elimination.weeks.at(-1)));
});

/* ------------------------------------------------------------- saved weeks */

/** Capture a settled week on disk, change its saved record, and read it again. */
async function readBack(t, { savedAs, readAs, change }) {
  const dataDir = mkdtempSync(join(tmpdir(), 'pressbox-best-ball-week-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const store = createStore({ dataDir });
  await captureWeek(setup({ matchups: SETTLED, settled: true, bestBall: savedAs, store }));
  const path = store.snapshotPath('2026', 4);
  const saved = store.loadSnapshot('2026', 4);
  change?.(saved);
  writeFileSync(path, JSON.stringify(saved, null, 2));
  const onDisk = readFileSync(path, 'utf8');
  const again = await captureWeek(setup({ matchups: SETTLED, settled: true, bestBall: readAs, store }));
  assert.equal(again.kept, true);
  assert.equal(readFileSync(path, 'utf8'), onDisk, 'the file is unchanged');
  return { analysis: again.analysis, saved };
}

test('a week saved before best ball was read loses the judgements as it is read, its file unchanged', async (t) => {
  const { analysis, saved } = await readBack(t, {
    savedAs: false,
    readAs: true,
    change: (snapshot) => delete snapshot.league.bestBall,
  });
  assert.ok('managerOfTheWeek' in saved.analysis.awards && 'potentialPoints' in saved.analysis.teamWeeks[0]);
  assertNoLineupJudged(analysis);
  assert.deepEqual(analysis, await capture({ matchups: SETTLED, settled: true }));
});

test('a saved week is read under the setting it was saved with, whatever the league is now', async (t) => {
  const ordinary = await readBack(t, { savedAs: false, readAs: true });
  assert.equal(ordinary.saved.league.bestBall, false);
  assert.deepEqual(ordinary.analysis, ordinary.saved.analysis);
  assert.ok('managerOfTheWeek' in ordinary.analysis.awards);

  const bestBall = await readBack(t, { savedAs: true, readAs: false });
  assert.equal(bestBall.saved.league.bestBall, true);
  assertNoLineupJudged(bestBall.analysis);
});

test('season potential points add a best ball week\'s points, by the week\'s own setting', () => {
  const snapshot = (week, bestBall, side) => ({
    week,
    played: true,
    league: bestBall === undefined ? {} : { bestBall },
    analysis: { teamWeeks: [{ rosterId: 1, result: 'W', opponentPoints: 50, ...side }] },
  });
  const snapshots = [
    snapshot(1, false, { points: 80, potentialPoints: 100 }),
    snapshot(2, true, { points: 90 }),
    // Saved before the flag, with an old potential-points figure.
    snapshot(3, undefined, { points: 70, potentialPoints: 60 }),
  ];
  const potential = (bestBall) => recordsThrough({ snapshots, throughWeek: 3, bestBall }).byRosterId.get(1).potentialPoints;
  assert.equal(potential(true), 100 + 90 + 70);
  assert.equal(potential(false), 100 + 90 + 60);
});

test('an ordinary league\'s week is judged as before, settled or not', async () => {
  const live = await capture({ matchups: UNDERWAY, bestBall: false });
  assert.deepEqual(await capture({ matchups: UNDERWAY, bestBall: false, settled: true }), live);
  assert.ok(!('notFinal' in live));
  const [punt] = live.teamWeeks;
  assert.deepEqual([punt.points, punt.potentialPoints], [total(PUNT, PUNT_PLACEHOLDER), 71]);
  for (const award of LINEUP_AWARDS) assert.ok(live.awards[award], award);
});
