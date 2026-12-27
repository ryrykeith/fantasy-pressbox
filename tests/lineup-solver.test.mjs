/**
 * Who can fill which slot, and the best lineup those rules allow
 * (src/analysis/lineup.mjs).
 *
 * Sleeper decides by a player's `fantasy_positions`, a list, not by the one
 * `position` it prints. The bug this pins: a two-way player filed as DB and
 * listed as DB and WR, or a fullback listed as RB, could start on Sleeper and
 * nowhere here, so a team could score more than its "best possible" lineup.
 * Every name, id and score here is invented.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { bestLineup, canFill, canReplaceStarter } from '../src/analysis/lineup.mjs';
import { positionalShape } from '../src/analysis/transactions.mjs';
import { analyzeWeek, optimalLineup } from '../src/analysis/week.mjs';
import { buildContext, describePlayer } from '../src/promptContext.mjs';
import { normalizePlayer, normalizePlayers, normalizeTransactions, normalizeWeekRosters } from '../src/sleeper/normalize.mjs';
import { RAW_PLAYERS, rankingsContext } from './fixtures/player-dictionary-league.mjs';

const PLAYERS = normalizePlayers({
  twoway: { full_name: 'Tru Both', position: 'DB', fantasy_positions: ['DB', 'WR'], team: 'BUF' },
  full: { full_name: 'Bo Plow', position: 'FB', fantasy_positions: ['RB'], team: 'BUF' },
  rb: { full_name: 'Rex Carter', position: 'RB', fantasy_positions: ['RB'], team: 'BUF' },
  wr: { full_name: 'Wes Lane', position: 'WR', fantasy_positions: ['WR'], team: 'BUF' },
});
const POINTS = { full: 9, twoway: 20, rb: 4, wr: 5 };
const IDS = Object.keys(POINTS);
const entry = (id) => ({ id, points: POINTS[id], player: PLAYERS[id] });
const picked = (lineup) => lineup.map((slot) => slot.entry?.id ?? null);

test("a player's positions are Sleeper's list, else his one position, else none", () => {
  const positions = (raw) => normalizePlayer('p', { full_name: 'Any One', ...raw }).positions;
  assert.deepEqual(positions({ position: 'DB', fantasy_positions: ['DB', 'WR'] }), ['DB', 'WR']);
  assert.deepEqual(positions({ position: 'DB', fantasy_positions: ['DB', null, 7, 'WR'] }), ['DB', 'WR']);
  for (const list of [undefined, null, [], [null], 'WR']) {
    assert.deepEqual(positions({ position: 'QB', fantasy_positions: list }), ['QB']);
    assert.deepEqual(positions({ fantasy_positions: list }), []);
  }
  // The printed position is still Sleeper's own.
  assert.equal(PLAYERS.twoway.position, 'DB');
  assert.equal(PLAYERS.full.position, 'FB');
});

test('a player fills every slot his positions allow, and only those', () => {
  for (const slot of ['WR', 'FLEX', 'WRRB_FLEX', 'REC_FLEX', 'SUPER_FLEX', 'DB', 'IDP_FLEX']) {
    assert.equal(canFill(slot, entry('twoway')), true, slot);
  }
  for (const slot of ['QB', 'RB', 'TE', 'LB']) assert.equal(canFill(slot, entry('twoway')), false, slot);
  for (const slot of ['RB', 'FLEX']) assert.equal(canFill(slot, entry('full')), true, slot);
  assert.equal(canFill('WR', entry('full')), false);
});

test('a player without the list (ESPN, older saved data) is read by his position; one with neither fits nowhere', () => {
  assert.equal(canFill('FLEX', { player: { position: 'RB' } }), true);
  assert.equal(canFill('WR', { player: { position: 'RB' } }), false);
  assert.equal(canFill('RB', { player: { position: null, positions: [] } }), false);
  assert.equal(canFill('RB', { player: { position: null } }), false);
  assert.equal(canFill('RB', null), false);
});

test('the best lineup is known for a player with positions and no position, and unknown for one with neither', () => {
  const total = (player) => optimalLineup(['WR'], [{ id: 'a', points: 7, player }])?.total ?? null;
  assert.equal(total({ position: null, positions: ['WR'] }), 7);
  assert.equal(total({ position: null, positions: [] }), null);
  assert.equal(total({ position: null }), null);
});

test('a benched two-way player can replace a WR, not an RB', () => {
  const lineup = [
    { slot: 'RB', entry: entry('rb') },
    { slot: 'WR', entry: entry('wr') },
  ];
  assert.equal(canReplaceStarter({ lineup, out: 1, entry: entry('twoway') }), true);
  assert.equal(canReplaceStarter({ lineup, out: 0, entry: entry('twoway') }), false);
});

test("a week's potential points are never below the legal lineup Sleeper counted", () => {
  const week = (starterIds) =>
    analyzeWeek({
      league: { season: '2026', startingSlots: ['RB', 'WR'], format: { type: 'guillotine', source: 'declared' } },
      teams: [{ rosterId: 1, name: 'Punt Intended', manager: 'manager1', record: { wins: 0, losses: 0, ties: 0 } }],
      rosters: [
        {
          rosterId: 1,
          playerIds: IDS,
          starterIds,
          starterPoints: starterIds.map((id) => POINTS[id]),
          playerPoints: POINTS,
          points: starterIds.reduce((sum, id) => sum + POINTS[id], 0),
          pairingKey: null,
        },
      ],
      players: PLAYERS,
      week: 4,
    });

  const best = week(['full', 'twoway']);
  const [side] = best.teamWeeks;
  assert.deepEqual([side.points, side.potentialPoints, side.lineupEfficiency], [29, 29, 100]);
  // What is printed is still the one position Sleeper files him under.
  assert.deepEqual(side.starters.map((starter) => starter.position), ['FB', 'DB']);
  assert.equal(best.awards.benchPain, null);

  // Left on the bench, he is the bench pain award.
  const pain = week(['full', 'wr']).awards.benchPain;
  assert.deepEqual([pain.name, pain.replacedStarter, pain.pointsGained], ['Tru Both', 'Wes Lane', 15]);
});

test("a trade side's roster counts a player at every position he can start at", () => {
  const shape = positionalShape({
    playerIds: IDS,
    startingSlots: ['RB', 'WR', 'FLEX'],
    players: PLAYERS,
    valueOf: (id) => POINTS[id],
  });
  assert.deepEqual(
    Object.entries(shape.byPosition).map(([position, { rostered }]) => [position, rostered]),
    [['RB', 2], ['WR', 2], ['TE', 0]],
  );
  assert.deepEqual(shape.projectedStarters.map((starter) => starter.id), ['full', 'twoway', 'wr']);
});

test("no context gains a field: a player's list of positions never reaches one", () => {
  const api = { analyzeWeek, normalizeTransactions, normalizeWeekRosters, buildContext, describePlayer };
  const marked = Object.fromEntries(
    Object.entries(RAW_PLAYERS).map(([id, raw]) => [id, { ...raw, fantasy_positions: [raw.position, 'NOT_PRINTED'] }]),
  );
  assert.deepEqual(rankingsContext(api, normalizePlayers(marked)), rankingsContext(api, normalizePlayers(RAW_PLAYERS)));
});

// --- Against a brute-force answer --------------------------------------------

/** A seeded generator (mulberry32), so every run tests the same rosters. */
function seeded(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The most points any legal lineup scores: every way to fill or skip each slot. */
function bruteForceTotal(slots, candidates) {
  const best = (index, used) => {
    if (index === slots.length) return 0;
    let most = best(index + 1, used);
    candidates.forEach((candidate, at) => {
      if (used & (1 << at) || !canFill(slots[index], candidate)) return;
      most = Math.max(most, candidate.points + best(index + 1, used | (1 << at)));
    });
    return most;
  };
  return best(0, 0);
}

const candidate = (id, points, positions) => ({ id, points, player: { position: positions[0], positions } });

const SLOTS = ['QB', 'RB', 'WR', 'TE', 'FLEX', 'WRRB_FLEX', 'REC_FLEX', 'SUPER_FLEX', 'IDP_FLEX', 'DB', 'LB'];
const LISTS = [
  ['QB'], ['RB'], ['WR'], ['TE'], ['DB'], ['LB'],
  ['DB', 'WR'], ['QB', 'TE'], ['RB', 'LB'], ['TE', 'DL'], ['RB', 'WR'], ['QB', 'DB'],
];

test('the solver matches a brute-force best lineup on every seeded roster', () => {
  const random = seeded(20261226);
  const pick = (list) => list[Math.floor(random() * list.length)];
  for (let round = 0; round < 4000; round++) {
    // Half the rounds hold the two flexes that overlap without one containing the other.
    const slots = [...(round % 2 ? ['WRRB_FLEX', 'REC_FLEX'] : []), ...Array.from({ length: 3 }, () => pick(SLOTS))];
    // Whole numbers, so ties and scoreless players come up often.
    const candidates = Array.from({ length: 4 + Math.floor(random() * 4) }, (_, at) =>
      candidate(`p${at}`, Math.floor(random() * 25), pick(LISTS)),
    );
    const shown = JSON.stringify({ round, slots, roster: candidates.map((c) => [c.id, c.points, c.player.positions]) });

    const { lineup, total } = bestLineup({ slots, candidates });
    assert.equal(total, bruteForceTotal(slots, candidates), shown);
    const held = lineup.filter((slot) => slot.entry);
    assert.equal(new Set(held.map((slot) => slot.entry.id)).size, held.length, `one slot each: ${shown}`);
    assert.ok(held.every((slot) => canFill(slot.slot, slot.entry)), `legal: ${shown}`);
  }
});

test('starters move along a chain of slots when the best lineup needs it', () => {
  const candidates = [
    candidate('a', 10, ['QB', 'RB']),
    candidate('b', 9, ['RB', 'WR']),
    candidate('c', 8, ['WR', 'TE']),
    candidate('d', 7, ['QB']),
  ];
  const { lineup, total } = bestLineup({ slots: ['QB', 'RB', 'WR', 'TE'], candidates });
  assert.deepEqual(picked(lineup), ['d', 'a', 'b', 'c']);
  assert.equal(total, 34);
});
