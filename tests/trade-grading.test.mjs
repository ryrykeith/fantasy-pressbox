import test from 'node:test';
import assert from 'node:assert/strict';

import { buildContext, buildPrompt } from '../src/promptContext.mjs';
import { backedUpStarterIds, lineupEffect } from '../src/tradeFit.mjs';
import { assets } from './fixtures/assets.mjs';
import {
  AVAILABILITY,
  CONFIG,
  HAMMERS_NAME,
  HAMMERS_STARTERS,
  LEAGUE,
  MARKET,
  PLAYERS,
  PROJECTED_ROLES,
  REBUILD_NAME,
  TEAMS,
  TRADE,
  WEEK,
  draftOrder,
} from './fixtures/reviewed-trade.mjs';

/**
 * The grading guidance, held to the reviewed trade (tests/fixtures/reviewed-trade.mjs):
 * a 2-4 team sells three veteran starters to a contender whose lineup none of
 * them enters. What is asserted is the context the prompt receives and the
 * prompt's own words, never a model's output.
 */

function context({ league = LEAGUE, config = CONFIG, trade = TRADE } = {}) {
  return buildContext({
    task: 'trade-report',
    config,
    league,
    teams: TEAMS,
    players: PLAYERS,
    week: WEEK,
    enrichedTransactions: [trade],
    draftOrder: league.format.type === 'dynasty' ? draftOrder() : null,
    marketValues: MARKET,
    availability: AVAILABILITY,
    projectedRoles: PROJECTED_ROLES,
  });
}

const side = (ctx, name) => ctx.trades[0].sides.find((s) => s.team === name);
const moved = (players, name) => players.find((p) => p.player.startsWith(name));
const prompt = (ctx) => buildPrompt({ task: 'trade-report', context: ctx, assets });

/* ------------------------------------------------------------ the fixture's facts */

test("the contender's lineup is unchanged: the trade is described as a depth move", () => {
  const hammers = side(context(), HAMMERS_NAME);
  assert.equal(hammers.lineupEffect.startersChanged, false);
  assert.deepEqual(hammers.lineupEffect.entered, []);
  assert.deepEqual(hammers.lineupEffect.left, []);
  assert.match(hammers.lineupEffect.depthMove.read, /This is a depth move/);
  assert.match(hammers.lineupEffect.depthMove.read, /not the market total/);
  for (const player of hammers.received.players) assert.equal(player.startsAfter, null, player.player);
  assert.equal(hammers.roster.startingLineupPoints.change, 0);
});

test('a depth move names the starters each new player backs up, with their availability', () => {
  const { depth } = side(context(), HAMMERS_NAME).lineupEffect.depthMove;
  const tightEnd = moved(depth, 'Old Reliable');
  assert.deepEqual(tightEnd.backsUp.map((b) => b.starter), ['Hammer Tight End (TE, BAL, age 26)']);
  const back = moved(depth, 'Iron Horse');
  assert.deepEqual(back.backsUp.map((b) => b.starter.split(' (')[0]), ['Hammer Back', 'Hammer Second Back']);
  const [hurt] = back.backsUp;
  assert.equal(hurt.availability[0].gamesPlayed, 5);
  assert.deepEqual(hurt.availability[0].missedWeeks, [5]);
  // Every starter it backs up is one the edition reads availability for.
  assert.deepEqual(
    backedUpStarterIds([TRADE], PLAYERS).sort(),
    HAMMERS_STARTERS.filter((id) => !id.startsWith('qb')).sort(),
  );
});

test('the seller changes its lineup, so its trade is no depth move', () => {
  const rebuild = side(context(), REBUILD_NAME);
  assert.equal(rebuild.lineupEffect.startersChanged, true);
  assert.equal(rebuild.lineupEffect.depthMove, undefined);
  assert.deepEqual(rebuild.lineupEffect.left.map((p) => p.split(' (')[0]), ['Iron Horse', 'Fading Star', 'Old Reliable']);
  assert.ok(rebuild.roster.startingLineupPoints.change < 0);
});

test('the veterans carry their age-curve stages, availability and role ahead', () => {
  const players = side(context(), HAMMERS_NAME).received.players;
  const tightEnd = moved(players, 'Old Reliable');
  assert.equal(tightEnd.availability[0].gamesPlayed, 4);
  assert.equal(tightEnd.availability[0].teamGames, 6);
  assert.deepEqual(tightEnd.availability[0].missedWeeks, [3, 4]);
  assert.equal(tightEnd.ageCurve.text, 'declining, 2 seasons before the cliff');

  const back = moved(players, 'Iron Horse');
  assert.equal(back.ageCurve.text, 'declining, last season before the cliff');

  const receiver = moved(players, 'Fading Star');
  assert.equal(receiver.roleAhead.restOfSeason, 'about 10.4 a week through week 8, about 5.1 a week from week 9');

  assert.deepEqual(side(context(), HAMMERS_NAME).ageCurveSummary, { received: '1 at peak, 2 declining', gaveUp: '3 before peak' });
});

test('the seller carries a tank signal and its draft position', () => {
  const rebuild = side(context(), REBUILD_NAME);
  assert.equal(rebuild.draftPosition.belowPlayoffLine, true);
  assert.equal(rebuild.draftPosition.ownRound1Pick.heldBy, REBUILD_NAME);
  assert.ok(rebuild.tankSignal, 'the seller carries a tank signal');
  assert.deepEqual(rebuild.tankSignal.evidence.picksReceived, [`2028 round 1 (${HAMMERS_NAME})`]);
  assert.equal('tankSignal' in side(context(), HAMMERS_NAME), false);
});

test('the third-string quarterback is a contingent backup, his starts fill-ins', () => {
  const carl = moved(side(context(), REBUILD_NAME).received.players, 'Clipboard Carl');
  assert.equal(carl.roleAhead.role, 'contingent backup');
  assert.deepEqual(carl.roleAhead.fillIn.weeks, [2, 3]);
  assert.match(carl.roleAhead.fillIn.why, /Steel Town Starter/);
  assert.equal(carl.startsAfter, null);
});

test('each side quotes its market total with its best single asset', () => {
  const ctx = context();
  const hammers = side(ctx, HAMMERS_NAME).receivedMarketTotal;
  assert.equal(hammers.value, 2400 + 2600 + 3100);
  assert.deepEqual(hammers.bestAsset, { item: 'Fading Star', value: 3100 });
  const rebuild = side(ctx, REBUILD_NAME).receivedMarketTotal;
  assert.equal(rebuild.value, 2200 + 2000 + 900 + 2600);
  assert.deepEqual(rebuild.bestAsset, { item: '2028 round 1 pick', value: 2600 });
  // What a side gave up is the other side's received list, with its own best asset and count.
  assert.deepEqual(side(ctx, HAMMERS_NAME).gaveUpMarketTotal.bestAsset, rebuild.bestAsset);
  assert.equal(side(ctx, HAMMERS_NAME).gaveUpMarketTotal.value, rebuild.value);
  assert.deepEqual(side(ctx, REBUILD_NAME).gaveUpMarketTotal.bestAsset, hammers.bestAsset);
  assert.equal(hammers.count, 3);
  assert.equal(rebuild.count, 4);
  // The contender's total is the larger one, which is why the market alone graded it up.
  assert.ok(hammers.value > rebuild.value);
});

/* ------------------------------------------------------------ the prompt */

test('the prompt no longer calls the market the anchor, and ranks fit, availability, age and tank signal ahead of it', () => {
  const text = prompt(context());
  assert.doesNotMatch(text, /it is the anchor/);
  assert.match(text, /The market is one input, not the anchor/);
  const order = ['**Fit, first for a side that is contending**', '**Availability and age stage', '**A tank signal.**', '**Market value.**'];
  const at = order.map((heading) => text.indexOf(heading));
  for (const [i, index] of at.entries()) assert.ok(index >= 0, order[i]);
  assert.deepEqual([...at].sort((a, b) => a - b), at);
  assert.match(text, /call the trade a\s+depth move/);
  assert.match(text, /`bestAsset`/);
  assert.match(text, /favours the side receiving more pieces/);
  assert.match(text, /`gaveUpMarketTotal`/);
});

test('the prompt ties the letter gap to the verdict, and the verdict names what decided it', () => {
  const text = prompt(context());
  assert.match(text, /The gap between the two grades is the verdict/);
  assert.match(text, /A narrow win: two steps apart at most/);
  assert.match(text, /A- against\s+B- is three steps and is not narrow/);
  assert.match(text, /the fact from the context that decided it/);
});

test('the prompt and the superflex entry make a contingent backup quarterback insurance, not a superflex asset', () => {
  const ctx = context();
  const superflex = ctx.league.positionalValue.find((entry) => entry.factor === 'superflex');
  assert.match(superflex.instruction, /scarcity is in quarterbacks who start/);
  assert.match(superflex.instruction, /insurance, worth a line at most/);
  assert.match(superflex.instruction, /never weigh him as a starter, as meaningful superflex depth/);
  const text = prompt(ctx);
  assert.match(text, /`contingent\s+backup` is insurance/);
  assert.match(text, /meaningful cost to the side that gave him up/);
});

test('the existing rules stay: cite only the context, the credit line, and rivals framed but not graded', () => {
  const text = prompt(context());
  assert.match(text, /Cite only players, picks and teams that appear in `trades`/);
  assert.match(text, /ends\s+with its `line`, exactly as written/);
  assert.match(text, /The rivalry changes how the deal is framed, never its grades/);
});

/* ------------------------------------------------------------ ranking preset */

const presetRankings = (preset) => ({
  weekly: {},
  weights: { dynasty: { lineup: 0.35, depth: 0.1, market_value: 0.25, age_window: 0.15, draft_capital: 0.15 } },
  presets: {
    'win-now': { weights: { dynasty: { lineup: 0.45, depth: 0.15, market_value: 0.2, age_window: 0.1, draft_capital: 0.1 } } },
  },
  preset,
});

test("a dynasty trade report carries the league's declared ranking preset, and none when it declares none", () => {
  const declared = context({ config: { ...CONFIG, rankings: presetRankings('win-now') } });
  assert.equal(declared.editorial.rankingPreset, 'win-now');
  assert.equal(declared.editorial.rankingWeights, undefined);
  assert.equal('rankingPreset' in context().editorial, false);
  assert.match(prompt(declared), /`editorial.rankingPreset`, when present/);
});

/* ------------------------------------------------------------ other formats */

test('redraft and guillotine prompts keep their own branches and gain only the facts that apply', () => {
  for (const type of ['redraft', 'guillotine']) {
    const league = { ...LEAGUE, format: { ...LEAGUE.format, type, declaredType: type, detectedType: type } };
    const text = prompt(context({ league }));
    assert.doesNotMatch(text, /age stage|tank signal|rankingPreset/i, type);
    assert.match(text, /\*\*Availability, against the side taking it on\.\*\*/, type);
    assert.match(text, /call the trade a\s+depth move/, type);
  }
  const redraft = prompt(context({ league: { ...LEAGUE, format: { ...LEAGUE.format, type: 'redraft' } } }));
  assert.match(redraft, /Ignore draft picks\s+entirely and do not grade either side on age or future value/);
});

/* ------------------------------------------------------------ lineupEffect */

test('lineupEffect: no roster, no effect; an empty slot filled is a lineup change', () => {
  assert.equal(lineupEffect(null, PLAYERS), null);
  const starters = (ids) => ({ projectedStarters: ids.map((id, i) => ({ slot: `S${i}`, id, position: id ? 'WR' : null })) });
  const filled = lineupEffect(
    { before: starters(['wrH1', null]), after: starters(['wrH1', null]), received: [{ id: 'wrYoung' }] },
    PLAYERS,
  );
  assert.equal(filled.startersChanged, false);
  assert.deepEqual(filled.depthMove, [{ id: 'wrYoung', backsUp: ['wrH1'] }]);
  const emptied = lineupEffect({ before: starters(['wrH1', 'wrH2']), after: starters(['wrH1', null]), received: [] }, PLAYERS);
  assert.equal(emptied.startersChanged, true);
  assert.deepEqual(emptied.left, ['wrH2']);
});
