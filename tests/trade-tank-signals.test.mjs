import test from 'node:test';
import assert from 'node:assert/strict';

import { buildContext, buildPrompt } from '../src/promptContext.mjs';
import { projectDraftOrder } from '../src/analysis/draftOrder.mjs';
import { positionalShape } from '../src/analysis/transactions.mjs';
import { futurePickOwnership } from '../src/league/draftCapital.mjs';
import { normalizePlayers } from '../src/sleeper/normalize.mjs';
import { assets } from './fixtures/assets.mjs';
import {
  RULE,
  TEAMS_AFTER_WEEK_4,
  LEAGUE,
  TRADED_PICKS,
  ROSTER_IDS,
  REBUILD_SZN,
  SACK_LUNCH,
  WAIVER_WIRE,
  tradedPick,
} from './fixtures/mock-dynasty-league.mjs';

/**
 * Tank signals on a trade: Rebuild Szn (1-3, projected to miss the playoffs,
 * holding its own 2027 1st at 1.02) sells three veteran starters to The Waiver
 * Wire (3-1, a projected playoff team) for younger depth and The Waiver Wire's
 * 2028 1st. The order sorts the non-playoff group on max points-for, lowest
 * first, so every point of lineup Rebuild Szn sheds bears on its own pick.
 */

const SLOTS = ['QB', 'RB', 'WR', 'TE', 'FLEX'];

const players = normalizePlayers({
  qbR: { full_name: 'Rebuild Quarterback', position: 'QB', team: 'NYJ', age: 25 },
  rbV: { full_name: 'Veteran Back', position: 'RB', team: 'DAL', age: 29 },
  wrV: { full_name: 'Veteran Receiver', position: 'WR', team: 'SEA', age: 28 },
  teV: { full_name: 'Veteran Tight End', position: 'TE', team: 'KC', age: 31 },
  rbY: { full_name: 'Young Back', position: 'RB', team: 'ATL', age: 22 },
  wrY: { full_name: 'Young Receiver', position: 'WR', team: 'HOU', age: 22 },
  rbY2: { full_name: 'Second Young Back', position: 'RB', team: 'CHI', age: 22 },
  teY: { full_name: 'Young Tight End', position: 'TE', team: 'NE', age: 23 },
  qbW: { full_name: 'Wire Quarterback', position: 'QB', team: 'BUF', age: 28 },
  rbW: { full_name: 'Wire Back', position: 'RB', team: 'SF', age: 26 },
  wrW: { full_name: 'Wire Receiver', position: 'WR', team: 'MIN', age: 26 },
  teW: { full_name: 'Wire Tight End', position: 'TE', team: 'DET', age: 27 },
  wrW2: { full_name: 'Wire Second Receiver', position: 'WR', team: 'LAR', age: 27 },
});

const VALUES = {
  qbR: 18, rbV: 14, wrV: 13, teV: 10, rbY: 6, wrY: 7,
  rbY2: 5, teY: 3, qbW: 20, rbW: 15, wrW: 16, teW: 8, wrW2: 9,
};
const valueOf = (id) => VALUES[id] ?? null;
const shape = (ids) => positionalShape({ playerIds: ids, startingSlots: SLOTS, players, valueOf });

const pick = (season, round, originalRosterId) => ({ season, round, originalRosterId });

/** A side as src/analysis/transactions.mjs#enrichTransactions shapes it, with its roster before and after. */
function sideOf({ rosterId, team, before, gave, got, picksIn = [], picksOut = [] }) {
  const after = [...before.filter((id) => !gave.includes(id)), ...got];
  return {
    rosterId,
    team,
    received: { players: got.map((id) => ({ id })), picks: picksIn, faab: 0 },
    gaveUp: { players: gave.map((id) => ({ id })), picks: picksOut, faab: 0 },
    roster: {
      asOfWeek: 5,
      valueBasis: 'points per game, for the test',
      before: shape(before),
      after: shape(after),
      received: got.map((id) => ({ id, startsAfter: null })),
      gaveUp: gave.map((id) => ({ id, startedBefore: null })),
    },
  };
}

const WIRE_FIRST = pick('2028', 1, WAIVER_WIRE);

function tradeOf({ sellerPicksIn = [WIRE_FIRST], sellerGot = ['rbY2', 'teY'], sellerGave = ['rbV', 'wrV', 'teV'] } = {}) {
  return {
    type: 'trade',
    week: 5,
    completedAt: '2026-10-07T02:21:00.000Z',
    sides: [
      sideOf({
        rosterId: REBUILD_SZN,
        team: 'Rebuild Szn',
        before: ['qbR', 'rbV', 'wrV', 'teV', 'rbY', 'wrY'],
        gave: sellerGave,
        got: sellerGot,
        picksIn: sellerPicksIn,
      }),
      sideOf({
        rosterId: WAIVER_WIRE,
        team: 'The Waiver Wire',
        before: ['qbW', 'rbW', 'wrW', 'teW', 'wrW2', ...sellerGot],
        gave: sellerGot,
        got: sellerGave,
        picksOut: sellerPicksIn,
      }),
    ],
    playerHistory: [],
    scoring: null,
  };
}

function project({ rule = RULE, picks = TRADED_PICKS } = {}) {
  return projectDraftOrder({
    league: LEAGUE,
    teams: TEAMS_AFTER_WEEK_4,
    rule,
    picks: futurePickOwnership({ tradedPicks: picks, rosterIds: ROSTER_IDS, roundsPerDraft: 5, season: '2027' }),
  });
}

const config = (order = RULE) => ({
  leagueDisplayName: null,
  editorial: {
    tone: 'dry',
    roast_intensity: 'medium',
    ranking_emoji: {},
    output: { sleeper_max_chars: 900, include_emoji: false },
    banned_phrases: [],
    awards: {},
  },
  rankings: { weekly: {} },
  ...(order ? { rookieDraft: { order, tankWatch: { startWeek: null } } } : {}),
});

function context({ rule = RULE, draftOrder = project({ rule }), trade = tradeOf(), league = LEAGUE, order = rule } = {}) {
  return buildContext({
    task: 'trade-report',
    config: config(order),
    league: { ...league, name: 'Fantasy Island', startingSlots: SLOTS, benchSlots: 5, taxiSlots: 3 },
    teams: TEAMS_AFTER_WEEK_4,
    players,
    week: 5,
    enrichedTransactions: [trade],
    draftOrder,
  });
}

const side = (ctx, name) => ctx.trades[0].sides.find((s) => s.team === name);
const field = (ctx, name) => ctx.unavailable.find((entry) => entry.field === name);

/* ------------------------------------------------------------ lineup points */

test("a roster's shape carries its projected starting lineup's points on the solver's value", () => {
  const before = shape(['qbR', 'rbV', 'wrV', 'teV', 'rbY', 'wrY']);
  // QB 18 + RB 14 + WR 13 + TE 10 + FLEX 7.
  assert.equal(before.lineupPoints, 62);
  assert.equal(before.unscoredStarters, 0);
  const unscored = positionalShape({ playerIds: ['qbR', 'nobody'], startingSlots: ['QB', 'RB'], players, valueOf });
  assert.equal(unscored.lineupPoints, 18);
});

test('the change in projected weekly starting-lineup points is reported for every side', () => {
  const ctx = context();
  assert.deepEqual(side(ctx, 'Rebuild Szn').roster.startingLineupPoints, { before: 62, after: 39, change: -23 });
  assert.deepEqual(side(ctx, 'The Waiver Wire').roster.startingLineupPoints, { before: 68, after: 75, change: 7 });
});

/* ------------------------------------------------------------ draft position */

test("each side's draft position: the playoff line, its own 1st, the sort and the picks that moved", () => {
  const seller = side(context(), 'Rebuild Szn').draftPosition;
  assert.equal(seller.draft, '2027');
  assert.equal(seller.belowPlayoffLine, true);
  assert.equal(seller.playoffLine, 'projected to miss the playoffs');
  assert.deepEqual(seller.ownRound1Pick, { projectedPick: '1.02', of: 12, heldBy: 'Rebuild Szn' });
  assert.equal(seller.groupOrderedBy, 'lowest max points-for first');
  assert.equal(seller.lineupChangeBearsOnSlot, true);
  assert.match(seller.lineupChangeOnSlot, /max points-for/);
  assert.match(seller.lineupChangeOnSlot, /23 points lower/);
  assert.match(seller.lineupChangeOnSlot, /earlier/);
  assert.deepEqual(seller.picks, { received: ['2028 round 1 (The Waiver Wire)'], gaveUp: [] });

  const buyer = side(context(), 'The Waiver Wire').draftPosition;
  assert.equal(buyer.belowPlayoffLine, false);
  assert.equal(buyer.playoffLine, 'projected playoff team');
  assert.deepEqual(buyer.ownRound1Pick, { projectedPick: '1.12', of: 12, heldBy: 'The Waiver Wire' });
  assert.match(buyer.lineupChangeOnSlot, /7 points higher/);
  assert.match(buyer.lineupChangeOnSlot, /later/);
  assert.deepEqual(buyer.picks, { received: [], gaveUp: ['2028 round 1 (The Waiver Wire)'] });
});

test('on points-for the lineup change bears on the slot; on record it does not', () => {
  const pointsFor = { groups: RULE.groups.map((group) => ({ ...group, sort: 'points_for' })) };
  const onPoints = side(context({ rule: pointsFor }), 'Rebuild Szn').draftPosition;
  assert.equal(onPoints.lineupChangeBearsOnSlot, true);
  assert.match(onPoints.lineupChangeOnSlot, /points-for/);

  const record = { groups: RULE.groups.map((group) => ({ ...group, sort: 'record' })) };
  const onRecord = side(context({ rule: record }), 'Rebuild Szn').draftPosition;
  assert.equal(onRecord.groupOrderedBy, 'worst record first');
  assert.equal(onRecord.lineupChangeBearsOnSlot, false);
  assert.match(onRecord.lineupChangeOnSlot, /only through the games it wins or loses/);
});

/* ------------------------------------------------------------ tank signal */

test('a side below the line that sheds lineup points and adds a 1st carries a tankSignal with its evidence', () => {
  const signal = side(context(), 'Rebuild Szn').tankSignal;
  assert.ok(signal, 'the seller carries a tank signal');
  assert.deepEqual(signal.evidence, {
    belowPlayoffLine: 'projected to miss the playoffs (1-3)',
    ownRound1Pick: '2027 1.02 of 12, held by Rebuild Szn',
    startingLineupPoints: '62 → 39 a week (-23)',
    lineupChangeOnSlot: side(context(), 'Rebuild Szn').draftPosition.lineupChangeOnSlot,
    picksReceived: ['2028 round 1 (The Waiver Wire)'],
    picksGivenUp: [],
  });
  assert.match(signal.read, /read/);
  assert.doesNotMatch(signal.read, /intend|wants to|is trying/);
});

test("a contender's side carries no tankSignal", () => {
  assert.equal('tankSignal' in side(context(), 'The Waiver Wire'), false);
});

test('a side below the line that adds a pick but raises its lineup carries none', () => {
  // Rebuild Szn takes the veterans' places with better players: its lineup goes up.
  const trade = tradeOf({ sellerGave: ['rbY'], sellerGot: ['rbV'] });
  trade.sides[0].roster.before = shape(['qbR', 'rbY', 'wrY', 'teY']);
  trade.sides[0].roster.after = shape(['qbR', 'rbV', 'wrY', 'teY']);
  assert.equal('tankSignal' in side(context({ trade }), 'Rebuild Szn'), false);
});

test("a side whose own 1st someone else holds carries none, and its draft position says who holds it", () => {
  const draftOrder = project({ picks: [...TRADED_PICKS, tradedPick('2027', 1, REBUILD_SZN, SACK_LUNCH)] });
  const seller = side(context({ draftOrder }), 'Rebuild Szn');
  assert.deepEqual(seller.draftPosition.ownRound1Pick, { projectedPick: '1.02', of: 12, heldBy: 'Sack Lunch' });
  assert.match(seller.draftPosition.ownRound1PickNote, /Sack Lunch/);
  assert.equal('tankSignal' in seller, false);
});

/* ------------------------------------------------------------ without an order */

test('without a declared order, tank signals are unavailable with that reason, not a later-draft one', () => {
  const ctx = context({ order: null, draftOrder: null });
  assert.equal('draftPosition' in side(ctx, 'Rebuild Szn'), false);
  const entry = field(ctx, 'tankSignals');
  assert.match(entry.why, /No rookie draft order is declared in config\/rookie-draft\.yml/);
  assert.match(entry.instruction, /tank/);
  // The lineup change is still reported: it does not depend on the order.
  assert.equal(side(ctx, 'Rebuild Szn').roster.startingLineupPoints.change, -23);
});

test("a league that does not report its playoff field gets that reason", () => {
  const ctx = context({ draftOrder: null, league: { ...LEAGUE, playoffTeams: null } });
  assert.match(field(ctx, 'tankSignals').why, /how many teams make the playoffs/);
  assert.doesNotMatch(field(ctx, 'tankSignals').why, /declared/);
});

test('a projectable order carries no tankSignals entry, and a redraft league none at all', () => {
  assert.equal(field(context(), 'tankSignals'), undefined);
  const redraft = context({ draftOrder: null, league: { ...LEAGUE, format: { type: 'redraft', source: 'declared' } } });
  assert.equal(field(redraft, 'tankSignals'), undefined);
  assert.equal('draftPosition' in side(redraft, 'Rebuild Szn'), false);
});

/* ------------------------------------------------------------ the prompt */

test('the prompt frames a tank as a read with evidence, never as intent', () => {
  const ctx = context();
  const prompt = buildPrompt({ task: 'trade-report', context: ctx, assets });
  assert.match(prompt, /`tankSignal`/);
  assert.match(prompt, /as your read/);
  assert.match(prompt, /never as a fact about what its manager\s+intends/);
  assert.match(prompt, /draft position and\s+future value/);
  const motives = field(ctx, 'managerMotives');
  assert.match(motives.instruction, /tankSignal/);
});
