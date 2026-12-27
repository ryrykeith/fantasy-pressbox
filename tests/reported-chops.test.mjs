import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { WEEK_STATUS, buildEliminationLedger, survivorsAt } from '../src/analysis/elimination.mjs';
import { describeEliminationLedger } from '../src/eliminationReport.mjs';
import { captureWeek, readByeExposure, readDangerBoard, readEliminationLedger, readFaabMarket } from '../src/pipeline.mjs';
import { gradePredictions } from '../src/rankingGrades.mjs';
import { normalizePlayers } from '../src/sleeper/normalize.mjs';
import { createStore } from '../src/store.mjs';
import { assets } from './fixtures/assets.mjs';

// The elimination ledger in a league Sleeper runs as Chopped: each chop comes
// from the week Sleeper wrote on the roster (docs/sleeper-data.md, "Chopped
// leagues"). Invented teams and scores only.

const SLOTS = ['QB', 'RB', 'WR'];
const NAMES = { 1: 'Alpha', 2: 'Bravo', 3: 'Charlie', 4: 'Delta', 5: 'Echo' };

/** Sleeper empties a chopped roster but leaves its owner. */
const team = (rosterId, choppedWeek = null) => ({
  rosterId,
  ownerId: `owner-${rosterId}`,
  name: NAMES[rosterId],
  playerIds: choppedWeek ? [] : ['qb', 'rb', 'wr'],
  choppedWeek,
});

const teamsOf = (choppedWeeks, count = 5) =>
  Array.from({ length: count }, (_, index) => team(index + 1, choppedWeeks[index + 1] ?? null));

const week = (number, scores, { played = true } = {}) => ({
  week: number,
  played,
  scores: Object.entries(scores).map(([rosterId, points]) => ({ rosterId: Number(rosterId), points })),
});

const WEEKS = [
  week(1, { 1: 120, 2: 110, 3: 100, 4: 90, 5: 80 }),
  week(2, { 1: 120, 2: 110, 3: 100, 4: 90, 5: 0 }),
  week(3, { 1: 120, 2: 110, 3: 100, 4: 0, 5: 0 }),
  week(4, { 1: 120, 2: 110, 3: 0, 4: 0, 5: 0 }),
];
const SEASON = { 5: 1, 4: 2, 3: 3, 2: 4 };

const ledgerOf = (options) =>
  buildEliminationLedger({ startingSlots: SLOTS, providerChops: 'reported', weeks: WEEKS, ...options });

const chops = (ledger) => ledger.history.map((entry) => [entry.week, entry.team, entry.source]);
const alive = (ledger) => ledger.survivors.map((entry) => entry.team);

test('a whole reported season runs down to one survivor', () => {
  const ledger = ledgerOf({ teams: teamsOf(SEASON) });
  assert.deepEqual(chops(ledger), [
    [1, 'Echo', 'reported'],
    [2, 'Delta', 'reported'],
    [3, 'Charlie', 'reported'],
    [4, 'Bravo', 'reported'],
  ]);
  assert.deepEqual(alive(ledger), ['Alpha']);
  assert.deepEqual(ledger.warnings, []);
  assert.deepEqual(ledger.unresolvedWeeks, []);
});

test('weeks after the last chop, whose chopped rosters score again, change nothing', () => {
  const weeks = [...WEEKS, week(5, { 1: 100, 2: 90, 3: 130, 4: 20, 5: 70 }), week(6, { 1: 10, 2: 90, 3: 130, 4: 20, 5: 70 })];
  const ledger = ledgerOf({ teams: teamsOf(SEASON), weeks });
  assert.equal(ledger.history.length, 4);
  assert.deepEqual(alive(ledger), ['Alpha']);
  assert.deepEqual(ledger.weeks.slice(4).map((entry) => entry.status), [WEEK_STATUS.DECIDED, WEEK_STATUS.DECIDED]);
  assert.deepEqual(ledger.warnings, []);
});

test('a chop Sleeper has not posted is never worked out from scores', () => {
  // Echo is the lowest scorer and its roster is already empty.
  const teams = teamsOf({}).map((entry) => (entry.rosterId === 5 ? { ...entry, playerIds: [] } : entry));
  const ledger = ledgerOf({ teams, weeks: WEEKS.slice(0, 1) });
  assert.deepEqual(ledger.history, []);
  assert.equal(ledger.weeks[0].status, WEEK_STATUS.UNRESOLVED);
  assert.equal(ledger.weeks[0].candidate.team, 'Echo');
  assert.equal(ledger.weeks[0].note, 'Sleeper has not posted the chop');
  assert.match(describeEliminationLedger(ledger).join('\n'), /not resolved — Sleeper has not posted the chop, lowest scorer Echo/);
});

test('a tie is open until Sleeper posts the chop, then settled without a warning', () => {
  const weeks = [week(1, { 1: 120, 2: 110, 3: 100, 4: 80, 5: 80 })];
  const before = ledgerOf({ teams: teamsOf({}), weeks });
  assert.deepEqual(before.unresolvedWeeks, [1]);
  assert.match(before.weeks[0].note, /2 teams tied on 80, and Sleeper has not posted the chop/);
  assert.deepEqual(before.weeks[0].tiedCandidates.map((entry) => entry.team), ['Delta', 'Echo']);

  const after = ledgerOf({ teams: teamsOf({ 4: 1 }), weeks });
  assert.deepEqual(chops(after), [[1, 'Delta', 'reported']]);
  assert.deepEqual(after.warnings, []);
});

test('a score corrected after the chop keeps Sleeper\'s team and names both', () => {
  const ledger = ledgerOf({ teams: teamsOf({ 4: 1 }), weeks: WEEKS.slice(0, 1) });
  assert.deepEqual(chops(ledger), [[1, 'Delta', 'reported']]);
  assert.equal(ledger.warnings.length, 1);
  assert.match(ledger.warnings[0], /^Week 1: Sleeper says Delta was chopped \(90\), but Echo scored less \(80\)/);
});

test('a declared team replaces Sleeper\'s for that week only, and the warning names both', () => {
  const declared = [{ week: 1, team: 'Delta' }];
  const ledger = ledgerOf({ teams: teamsOf(SEASON), declared });
  // Delta is not counted out again in week 2, and Echo stays in.
  assert.deepEqual(chops(ledger), [
    [1, 'Delta', 'declared'],
    [3, 'Charlie', 'reported'],
    [4, 'Bravo', 'reported'],
  ]);
  assert.deepEqual(alive(ledger), ['Alpha', 'Echo']);
  assert.deepEqual(ledger.unresolvedWeeks, [2]);
  assert.match(ledger.weeks[1].note, /Sleeper names Delta, but config\/guillotine\.yml has another week/);
  assert.equal(ledger.warnings.length, 2);
  assert.match(ledger.warnings[0], /^Week 1: config\/guillotine\.yml says Delta was chopped, but Sleeper says Echo\. The file is being used/);
  assert.match(ledger.warnings[1], /^Week 2: Sleeper says Delta was chopped, but config\/guillotine\.yml says that was week 1/);
});

test('two weeks declared the other way round are both the file\'s', () => {
  const declared = [{ week: 1, team: 'Delta' }, { week: 2, team: 'Echo' }];
  const ledger = ledgerOf({ teams: teamsOf(SEASON), declared });
  assert.deepEqual(chops(ledger).slice(0, 2), [[1, 'Delta', 'declared'], [2, 'Echo', 'declared']]);
  assert.deepEqual(alive(ledger), ['Alpha']);
  assert.equal(ledger.warnings.length, 2);
  for (const warning of ledger.warnings) assert.match(warning, /Delta.*Echo|Echo.*Delta/);
});

test('a team declared in a later week than Sleeper\'s waits for the file\'s week', () => {
  const declared = [{ week: 2, team: 'Echo' }];
  const ledger = ledgerOf({ teams: teamsOf(SEASON), declared, weeks: WEEKS.slice(0, 2) });
  assert.deepEqual(chops(ledger), [[2, 'Echo', 'declared']]);
  assert.deepEqual(ledger.unresolvedWeeks, [1]);
  assert.match(ledger.warnings[0], /^Week 1: Sleeper says Echo was chopped, but .* week 2/);
  assert.match(ledger.warnings[1], /^Week 2: .* says Echo was chopped, but Sleeper says Delta/);
});

test('a declared week that agrees with Sleeper is quiet', () => {
  const ledger = ledgerOf({ teams: teamsOf(SEASON), declared: [{ week: 1, team: 'Echo' }] });
  assert.equal(ledger.history[0].source, 'declared');
  assert.equal(ledger.history.length, 4);
  assert.deepEqual(ledger.warnings, []);
});

test('a team declared twice leaves the second week to Sleeper', () => {
  const declared = [{ week: 1, team: 'Echo' }, { week: 2, team: 'Echo' }];
  const ledger = ledgerOf({ teams: teamsOf(SEASON), declared });
  assert.deepEqual(chops(ledger)[1], [2, 'Delta', 'reported']);
  assert.match(ledger.warnings[0], /already out/);
});

test('a past week says nothing about teams chopped later', () => {
  const ledger = ledgerOf({ teams: teamsOf(SEASON), throughWeek: 2, weeks: WEEKS.slice(0, 2) });
  assert.deepEqual(chops(ledger).map(([number]) => number), [1, 2]);
  assert.deepEqual(alive(ledger), ['Alpha', 'Bravo', 'Charlie']);
  assert.deepEqual(ledger.warnings, []);

  // Run by hand, today's empty rosters are all there is to go on.
  const byHand = ledgerOf({ teams: teamsOf(SEASON), throughWeek: 2, weeks: WEEKS.slice(0, 2), providerChops: null });
  assert.equal(byHand.warnings.length, 2);
});

test('an emptied roster nobody gives a week to is still named', () => {
  const teams = teamsOf({ 5: 1 }).map((entry) => (entry.rosterId === 1 ? { ...entry, playerIds: [] } : entry));
  const ledger = ledgerOf({ teams, weeks: WEEKS.slice(0, 1) });
  assert.equal(ledger.warnings.length, 1);
  assert.match(ledger.warnings[0], /Alpha looks chopped in Sleeper .* no week accounts for it/);
});

test('two teams chopped in one week both leave and both go in history', () => {
  const ledger = ledgerOf({ teams: teamsOf({ 4: 1, 5: 1 }), weeks: WEEKS.slice(0, 1) });
  assert.deepEqual(chops(ledger), [[1, 'Echo', 'reported'], [1, 'Delta', 'reported']]);
  assert.equal(ledger.weeks[0].eliminated.team, 'Echo');
  assert.deepEqual(ledger.weeks[0].alsoEliminated.map((entry) => entry.team), ['Delta']);
  assert.equal(ledger.weeks[0].survivorCount, 3);
  assert.deepEqual(survivorsAt(ledger, 1).map((entry) => entry.team), ['Alpha', 'Bravo', 'Charlie']);
  // Two lowest scores for two chops is what the scores say.
  assert.deepEqual(ledger.warnings, []);
  assert.match(describeEliminationLedger(ledger).join('\n'), /week 1 {2}Echo \(reported by Sleeper\) and Delta \(reported by Sleeper\)/);
});

test('declaring one of two teams Sleeper chopped together does not drop the other', () => {
  const ledger = ledgerOf({ teams: teamsOf({ 4: 1, 5: 1 }), weeks: WEEKS.slice(0, 1), declared: [{ week: 1, team: 'Delta' }] });
  assert.deepEqual(chops(ledger), [[1, 'Delta', 'declared'], [1, 'Echo', 'reported']]);
  assert.deepEqual(ledger.warnings, []);
});

test('a league that starts in week 2 has no chop to look for in week 1', () => {
  const weeks = [week(1, { 1: 0, 2: 0, 3: 0 }, { played: false }), week(2, { 1: 120, 2: 110, 3: 90 })];
  const ledger = ledgerOf({ teams: teamsOf({ 3: 2 }, 3), weeks });
  assert.equal(ledger.weeks[0].status, WEEK_STATUS.NOT_PLAYED);
  assert.deepEqual(chops(ledger), [[2, 'Charlie', 'reported']]);
  assert.deepEqual(ledger.warnings, []);
});

/* ----------------------------------------- leagues where Sleeper reports none */

test('eliminations off, or a league run by hand, has the ledger it always had', () => {
  // Echo is chopped by hand. The weeks on the rosters are wrong on purpose:
  // reading them would change the ledger.
  const teams = teamsOf({}, 3).map((entry) => (entry.rosterId === 3 ? { ...entry, ownerId: null, playerIds: [] } : entry));
  const marked = teams.map((entry) => ({ ...entry, choppedWeek: 1 }));
  const weeks = [week(1, { 1: 120, 2: 110, 3: 90 }), week(2, { 1: 100, 2: 100, 3: 0 })];
  const roster = [1, 2, 3].map((rosterId) => ({ rosterId, team: NAMES[rosterId] }));
  const charlie = { rosterId: 3, team: 'Charlie', source: 'derived' };
  const expected = {
    throughWeek: 2,
    source: 'config/guillotine.yml',
    hasDeclaredLedger: false,
    declaredWeeks: [],
    teams: roster,
    weeks: [
      {
        week: 1,
        status: 'eliminated',
        eliminated: charlie,
        candidate: { rosterId: 3, team: 'Charlie', points: 90 },
        survivorCount: 2,
      },
      {
        week: 2,
        status: 'unresolved',
        note: '2 teams tied on 100, so the lowest scorer is not a fact',
        tiedCandidates: [
          { rosterId: 1, team: 'Alpha', points: 100 },
          { rosterId: 2, team: 'Bravo', points: 100 },
        ],
        survivorCount: 2,
      },
    ],
    history: [{ week: 1, ...charlie }],
    survivors: roster.slice(0, 2),
    survivorCount: 2,
    eliminatedCount: 1,
    unresolvedWeeks: [2],
    warnings: [],
  };
  for (const providerChops of [undefined, null, 'off']) {
    assert.deepEqual(buildEliminationLedger({ teams: marked, startingSlots: SLOTS, weeks, providerChops }), expected);
  }
});

/* ------------------------------------------------------- doctor and grading */

test('doctor says Sleeper reported the chops and asks for no declared ledger', () => {
  const text = describeEliminationLedger(ledgerOf({ teams: teamsOf(SEASON) })).join('\n');
  assert.match(text, /week 1 {2}Echo \(reported by Sleeper\)/);
  assert.doesNotMatch(text, /No declared ledger|guillotine\.yml/);

  const byHand = describeEliminationLedger(ledgerOf({ teams: teamsOf(SEASON), providerChops: 'off' })).join('\n');
  assert.match(byHand, /Echo \(derived\)[\s\S]*No declared ledger/);
});

test('a called chop is graded against Sleeper\'s, and says so', () => {
  const graded = gradePredictions(
    [{ week: 1, predicted_chop: 'Echo' }],
    { week: 1, teamWeeks: [{ team: 'Echo', points: 80 }] },
    { eliminationLedger: ledgerOf({ teams: teamsOf(SEASON) }) },
  );
  assert.equal(graded.results[0].chop_source, 'reported');
  assert.equal(graded.results[0].correct, true);
});

/* ------------------------------------------------- every caller passes it on */

test('capture, doctor, the danger board, the waiver market and byes all read Sleeper\'s chop', async () => {
  const store = createStore({ dataDir: mkdtempSync(join(tmpdir(), 'pressbox-reported-')) });
  // Bravo is chopped although Charlie scored less, so a caller that worked it
  // out from scores would leave Bravo in. It still has its players, so the bye
  // report would list it too.
  const teams = teamsOf({ 2: 1 }, 3).map((entry) => ({ ...entry, playerIds: ['qb', 'rb', 'wr'] }));
  const matchup = (rosterId, points) => ({
    roster_id: rosterId, matchup_id: rosterId, points,
    starters: ['qb'], starters_points: [points], players: ['qb'], players_points: { qb: points },
  });
  const players = normalizePlayers({ qb: { full_name: 'Quinn Arms', position: 'QB', team: 'BUF' } });
  const league = {
    id: '123', season: '2026', startingSlots: SLOTS, waiverBudget: 100,
    providerChops: 'reported', format: { type: 'guillotine', source: 'declared' },
  };
  const client = {
    matchups: async (number) => [matchup(1, 120), matchup(2, number === 1 ? 100 : 0), matchup(3, 90)],
    transactions: async () => [],
  };
  await captureWeek({ client, store, assets, league, teams, players, week: 1 });
  const captured = await captureWeek({ client, store, assets, league, teams, players, week: 2 });
  assert.deepEqual(chops(captured.elimination), [[1, 'Bravo', 'reported']]);

  const ctx = { store, assets, league, teams, players, throughWeek: 2 };
  assert.deepEqual(chops(readEliminationLedger(ctx)), [[1, 'Bravo', 'reported']]);
  assert.deepEqual(readFaabMarket(ctx), captured.faab);
  assert.deepEqual(readDangerBoard(ctx), captured.danger);
  assert.deepEqual(readByeExposure(ctx), captured.byeExposure);
  for (const read of [readFaabMarket, readDangerBoard, readByeExposure]) {
    const without = read({ ...ctx, league: { ...league, providerChops: null } });
    assert.notDeepEqual(read(ctx), without, read.name);
  }
});
