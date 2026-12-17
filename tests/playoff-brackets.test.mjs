import test from 'node:test';
import assert from 'node:assert/strict';

import { getProvider } from '../src/providers.mjs';
import { normalizeBracketRow, normalizeBrackets, normalizeWeek } from '../src/sleeper/normalize.mjs';
import { sleeperProvider } from '../src/sleeper/provider.mjs';
import {
  LEAGUE,
  LOSERS_BRACKET,
  PLAYOFF_WEEK_START,
  WINNERS_BRACKET,
  week15Bundle,
  week15Matchups,
} from './fixtures/playoff-league.mjs';

/**
 * Sleeper's winners and losers brackets: fetched with each playoff week and
 * saved as Sleeper returned them, then read as bracket games. Every id, name
 * and row is made up (tests/fixtures/playoff-league.mjs).
 */

/** A client that answers from the fixture and writes down every request. */
function recordingClient() {
  const asked = [];
  const answer = (name, value) => async (...args) => {
    asked.push([name, ...args]);
    return structuredClone(value);
  };
  return {
    asked,
    leagueId: LEAGUE.id,
    matchups: answer('matchups', week15Matchups()),
    transactions: answer('transactions', []),
    winnersBracket: answer('winnersBracket', WINNERS_BRACKET),
    losersBracket: answer('losersBracket', LOSERS_BRACKET),
  };
}

test("a playoff week's raw bundle holds both brackets exactly as Sleeper returned them", async () => {
  const client = recordingClient();
  const provider = sleeperProvider.forClient(client, { league: LEAGUE });
  const bundle = await provider.fetchWeek(PLAYOFF_WEEK_START);
  assert.deepEqual(bundle.winnersBracket, WINNERS_BRACKET);
  assert.deepEqual(bundle.losersBracket, LOSERS_BRACKET);
  assert.deepEqual(
    client.asked.map(([name]) => name).sort(),
    ['losersBracket', 'matchups', 'transactions', 'winnersBracket'],
  );
});

test('a later playoff week fetches the brackets again, as they stand then', async () => {
  const client = recordingClient();
  await sleeperProvider.forClient(client, { league: LEAGUE }).fetchWeek(PLAYOFF_WEEK_START + 2);
  assert.equal(client.asked.filter(([name]) => name.endsWith('Bracket')).length, 2);
});

test('a regular-season week has no brackets and asks for none', async () => {
  const client = recordingClient();
  const bundle = await sleeperProvider.forClient(client, { league: LEAGUE }).fetchWeek(PLAYOFF_WEEK_START - 1);
  assert.equal('winnersBracket' in bundle, false);
  assert.equal('losersBracket' in bundle, false);
  assert.deepEqual(client.asked.map(([name]) => name).sort(), ['matchups', 'transactions']);
});

test('a league that does not say when its playoffs start asks for no bracket', async () => {
  const client = recordingClient();
  const league = { ...LEAGUE, playoffWeekStart: null };
  const bundle = await sleeperProvider.forClient(client, { league }).fetchWeek(PLAYOFF_WEEK_START);
  assert.equal('winnersBracket' in bundle, false);
  assert.equal(client.asked.some(([name]) => name.endsWith('Bracket')), false);
});

test('bracket rows normalize to bracket, round, match, slots, winner, loser and place', () => {
  const brackets = normalizeBrackets(week15Bundle());
  assert.equal(brackets.winners.length, 7);
  assert.equal(brackets.losers.length, 7);
  assert.deepEqual(new Set(brackets.winners.map((game) => game.round)), new Set([1, 2, 3]));

  // A round-1 game: two rosters, nothing played yet.
  assert.deepEqual(brackets.winners[0], {
    bracket: 'winners',
    round: 1,
    match: 1,
    slots: [{ rosterId: 9 }, { rosterId: 1 }],
    winner: null,
    loser: null,
    place: null,
  });
  // A round-2 row: a bye team against the winner of a round-1 match.
  assert.deepEqual(brackets.winners[2].slots, [{ rosterId: 7 }, { rosterId: null, from: 'winner', match: 2 }]);
  // The row fed by the two round-1 losers, and the last round's places.
  assert.deepEqual(brackets.winners[4].slots, [
    { rosterId: null, from: 'loser', match: 1 },
    { rosterId: null, from: 'loser', match: 2 },
  ]);
  assert.deepEqual(
    brackets.winners.map((game) => game.place),
    [null, null, null, null, 5, 1, 3],
  );
  assert.ok(brackets.losers.every((game) => game.bracket === 'losers'));
});

test("a played row keeps Sleeper's w and l, and a filled slot keeps the match it came from", () => {
  const game = normalizeBracketRow({ r: 2, m: 4, t1: 2, t2: 9, t2_from: { w: 1 }, w: 9, l: 2 }, 'losers');
  assert.deepEqual(game, {
    bracket: 'losers',
    round: 2,
    match: 4,
    slots: [{ rosterId: 2 }, { rosterId: 9, from: 'winner', match: 1 }],
    winner: 9,
    loser: 2,
    place: null,
  });
});

test('a row that is not a game is skipped, and a missing bracket is null beside the other', () => {
  const brackets = normalizeBrackets({ winnersBracket: [null, 'row', { r: 1 }, WINNERS_BRACKET[0]], losersBracket: null });
  assert.equal(brackets.winners.length, 1);
  assert.equal(brackets.losers, null);
  assert.equal(normalizeBrackets({ week: 3 }), null);
});

test('WeekData carries brackets in a playoff week only', () => {
  const playoff = normalizeWeek(week15Bundle(), { league: LEAGUE });
  assert.equal(playoff.brackets.winners.length, 7);
  const { winnersBracket, losersBracket, ...regular } = week15Bundle();
  assert.equal('brackets' in normalizeWeek({ ...regular, week: 14 }, { league: LEAGUE }), false);
});

test('Sleeper reports brackets; ESPN does not, and reads none', () => {
  assert.equal(sleeperProvider.capabilities.brackets, true);
  assert.equal(getProvider('espn').capabilities.brackets, false);
});
