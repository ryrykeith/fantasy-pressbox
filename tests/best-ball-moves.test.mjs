/**
 * Trades, pickups and long-range reports in a best ball league, and leagues
 * with trades or pickups switched off (docs/best-ball.md, docs/sleeper-data.md).
 *
 * Every name, ID and score is invented.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bestBallStarters } from '../src/analysis/bestBallStarters.mjs';
import { upcomingByeExposure } from '../src/analysis/byeExposure.mjs';
import { buildFiveYearPlan } from '../src/analysis/fiveYearPlan.mjs';
import { buildRosterWindow } from '../src/analysis/rosterWindow.mjs';
import { buildCardFacts } from '../src/cardFacts.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { describeQuietTransactionWeek, prepareEdition, summarizeTransactionWeek } from '../src/edition.mjs';
import { fiveYearPlanUnavailable, fiveYearPlanView } from '../src/fiveYearPlan.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { TASKS, buildContext, buildPrompt, systemPromptOnly, taskPromptOnly } from '../src/promptContext.mjs';
import { DEFAULT_RANKINGS, resolveAgeCurves } from '../src/settings.mjs';
import { normalizeLeague } from '../src/sleeper/normalize.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { backedUpStarterIds, lineupEffect } from '../src/tradeFit.mjs';
import { assets } from './fixtures/assets.mjs';
import {
  AVAILABILITY,
  CONFIG,
  HAMMERS_NAME,
  LEAGUE,
  MARKET,
  PLAYERS as TRADE_PLAYERS,
  PROJECTED_ROLES,
  TEAMS as TRADE_TEAMS,
  TRADE,
  WEEK,
  draftOrder,
} from './fixtures/reviewed-trade.mjs';

const flat = (text) => text.replace(/\s+/g, ' ');

/* --------------------------------------------------- trades and pickups off */

const rawLeague = (settings = {}) => ({
  league_id: '000000000000000000',
  name: 'Invented League',
  season: '2026',
  status: 'in_season',
  sport: 'nfl',
  roster_positions: ['QB', 'RB', 'BN'],
  scoring_settings: { rec: 1 },
  settings: { num_teams: 2, ...settings },
});

test('normalizeLeague reads trades and pickups as off only for 1', () => {
  const read = (settings) => {
    const { tradesOff, pickupsOff } = normalizeLeague(rawLeague(settings));
    return [tradesOff, pickupsOff];
  };
  assert.deepEqual(read({ disable_trades: 1, disable_adds: 1 }), [true, true]);
  assert.deepEqual(read({ disable_trades: 1 }), [true, false]);
  assert.deepEqual(read({ disable_adds: 1 }), [false, true]);
  for (const value of [0, null, undefined, 2, '1', true]) {
    assert.deepEqual(read({ disable_trades: value, disable_adds: value }), [false, false], String(value));
  }
});

test('a quiet week says so when the league has the moves switched off', () => {
  const nothing = summarizeTransactionWeek([]);
  assert.match(describeQuietTransactionWeek(nothing, 4, { tradesOff: true, pickupsOff: true }), /has trades and pickups switched off/);
  assert.match(describeQuietTransactionWeek(nothing, 4, { pickupsOff: true }), /has pickups switched off/);
  const pickups = summarizeTransactionWeek([{ type: 'waiver' }]);
  assert.match(describeQuietTransactionWeek(pickups, 4, { tradesOff: true }), /no trades.*has trades switched off/);
  assert.doesNotMatch(describeQuietTransactionWeek(pickups, 4, { pickupsOff: true }), /switched off/);
  for (const summary of [nothing, pickups]) assert.doesNotMatch(describeQuietTransactionWeek(summary, 4), /switched off/);
  // A trade already made is still reported.
  assert.equal(describeQuietTransactionWeek(summarizeTransactionWeek([{ type: 'trade' }]), 4, { tradesOff: true }), null);
});

function tradeContext(league = {}, trades = [TRADE]) {
  return buildContext({
    task: 'trade-report',
    config: CONFIG,
    league: { ...LEAGUE, ...league },
    teams: TRADE_TEAMS,
    players: TRADE_PLAYERS,
    week: WEEK,
    enrichedTransactions: trades,
    draftOrder: draftOrder(),
    marketValues: MARKET,
    availability: AVAILABILITY,
    projectedRoles: PROJECTED_ROLES,
  });
}

test('with trades off, a trade already made is still graded, and a report about none says why', () => {
  const context = tradeContext({ tradesOff: true });
  assert.equal(context.trades.length, 1);
  assert.match(flat(buildPrompt({ task: 'trade-report', context, assets })), /A trade that is in the context was already made/);
  const refusal = (league) => () => buildPrompt({ task: 'trade-report', context: tradeContext(league, []), assets });
  assert.throws(refusal({ tradesOff: true }), /switched off/);
  assert.throws(refusal({}), (error) => !/switched off/.test(error.message));
});

test('a waiver report about no pickup says when pickups are off', () => {
  const refusal = (league) => () =>
    buildPrompt({
      task: 'waiver-report',
      assets,
      context: buildContext({
        task: 'waiver-report',
        config: CONFIG,
        league: { ...LEAGUE, ...league },
        teams: TRADE_TEAMS,
        players: TRADE_PLAYERS,
        week: WEEK,
        enrichedTransactions: [],
      }),
    });
  assert.throws(refusal({ pickupsOff: true }), /has pickups switched off/);
  assert.throws(refusal({}), (error) => !/switched off/.test(error.message));
});

const formatsOf = (task) =>
  /survival|chop/.test(task) ? ['guillotine'] : /tank|future-stock|five-year/.test(task) ? ['dynasty'] : ['dynasty', 'redraft'];
const instructions = (task, format, context) =>
  flat(`${systemPromptOnly(format, { assets, context })}\n\n${taskPromptOnly(task, format, { assets, context })}`);

test('no edition is told to suggest a move the league has switched off, in either length', () => {
  const off = { tradesOff: { note: 'x' }, pickupsOff: { note: 'x' } };
  for (const task of TASKS) {
    for (const format of formatsOf(task)) {
      for (const length of ['short', 'full']) {
        const name = `${task} ${format} ${length}`;
        const text = instructions(task, format, { length, ...off });
        assert.match(text, /Never suggest, predict or ask for a trade/, name);
        assert.match(text, /Waiver claims and free-agent pickups are switched off/, name);
        assert.doesNotMatch(text, /trade currency|picks are the currency|Sell before the cliff|what to buy with/, name);
        assert.doesNotMatch(instructions(task, format, { length }), /switched off|tradesOff|pickupsOff/, name);
      }
    }
  }
});

/* --------------------------------------------------------------- trade fit */

const hammersOf = (context) => context.trades[0].sides.find((side) => side.team === HAMMERS_NAME);

test('a trade for depth is a depth move in an ordinary league and depth that can score in best ball', () => {
  const ordinary = hammersOf(tradeContext()).lineupEffect;
  assert.ok(ordinary.depthMove);
  assert.ok(!('depthThatCanScore' in ordinary));

  const context = tradeContext({ bestBall: true });
  const hammers = hammersOf(context);
  assert.ok(!('depthMove' in hammers.lineupEffect));
  assert.equal(hammers.lineupEffect.startersChanged, false);
  assert.equal(hammers.lineupEffect.depthThatCanScore.length, hammers.received.players.length);
  // The projected lineup before and after is unchanged by the setting.
  assert.deepEqual(hammers.roster, hammersOf(tradeContext()).roster);
  assert.match(context.bestBall.depth, /depth that can score/);
  assert.doesNotMatch(JSON.stringify(context.trades), /, (started|benched)/);

  assert.deepEqual(backedUpStarterIds([TRADE], TRADE_PLAYERS, { bestBall: true }), []);
  assert.ok(backedUpStarterIds([TRADE], TRADE_PLAYERS).length > 0);
  assert.equal(lineupEffect(null, TRADE_PLAYERS, { bestBall: true }), null);
});

test('a best ball trade prompt never says a trade for depth improves nothing, in either length', () => {
  for (const format of ['dynasty', 'redraft', 'guillotine']) {
    for (const length of ['short', 'full']) {
      const bestBall = flat(taskPromptOnly('trade-report', format, { assets, context: { length, bestBall: { note: 'x' } } }));
      assert.doesNotMatch(bestBall, /depth move|depthMove|has not improved its lineup|sitting on a bench/);
      assert.match(bestBall, /never say such a trade changed nothing/);
      const ordinary = flat(taskPromptOnly('trade-report', format, { assets, context: { length } }));
      assert.match(ordinary, /call the trade a depth move/);
      assert.match(ordinary, /has not improved its lineup/);
    }
  }
});

test("a trade card's facts are the same in a best ball league", () => {
  const facts = (league) =>
    buildCardFacts({ task: 'trade-report', context: tradeContext(league), league: { ...LEAGUE, ...league }, teams: TRADE_TEAMS });
  assert.deepEqual(facts({ bestBall: true }), facts({}));
});

test('tank watch says nobody can lose on purpose through a lineup, in a best ball league only', () => {
  const bestBall = flat(taskPromptOnly('tank-watch', 'dynasty', { assets, context: { bestBall: { note: 'x' } } }));
  assert.match(bestBall, /cannot lose on purpose by sitting its good players/);
  assert.match(bestBall, /Points for and max points-for are the same number here/);
  assert.doesNotMatch(taskPromptOnly('tank-watch', 'dynasty', { assets, context: {} }), /on purpose|same number here/);
});

/* ------------------------------------------- who the starters are, on facts */

const PLAYERS = {
  q1: { name: 'Quill Ashby', position: 'QB', team: 'BUF', age: 24 },
  r1: { name: 'Uri Ellwood', position: 'RB', team: 'CAR', age: 23 },
  r2: { name: 'Olin Marsh', position: 'RB', team: 'DAL', age: 31 },
};
// Sleeper's list for today names r2. r1 has outscored him.
const TEAM = { rosterId: 1, name: 'Sunday Scaries', playerIds: ['q1', 'r1', 'r2'], starterIds: ['q1', 'r2'], seasonPointsFor: 90 };
const SLOTS = ['QB', 'RB'];
const WEEKS = [
  { week: 1, rosters: [{ rosterId: 1, playerIds: ['q1', 'r1', 'r2'], starterIds: ['q1', 'r1'], playerPoints: { q1: 20, r1: 25, r2: 5 } }] },
  { week: 2, rosters: [{ rosterId: 1, playerIds: ['q1', 'r1', 'r2'], starterIds: ['q1', 'r2'], playerPoints: { q1: 10, r1: 4, r2: 15 } }] },
];
const scored = (weeks = WEEKS, team = TEAM) => bestBallStarters({ teams: [team], slots: SLOTS, weeks, players: PLAYERS });

test('the starters are the best legal lineup by points scored, never the placeholder', () => {
  assert.deepEqual(scored().teams.get(1), { starterIds: ['q1', 'r1'] });
  assert.deepEqual(scored().weeks, [1, 2]);
  // Anyone set aside is left out, and nobody scoring is not a lineup.
  assert.deepEqual(scored(WEEKS, { ...TEAM, taxiIds: ['r1'] }).teams.get(1), { starterIds: ['q1', 'r2'] });
  assert.match(scored([]).teams.get(1).unavailable, /no scored week/);
  assert.match(scored(WEEKS, { ...TEAM, playerIds: ['x9'] }).teams.get(1).unavailable, /no player on this roster has scored/);
});

test('rosterWindow: the scored lineup in best ball, today\'s in an ordinary league', () => {
  const read = (options) => buildRosterWindow({ teams: [TEAM], players: PLAYERS, weeks: WEEKS, ...options });
  const ordinary = read({});
  assert.equal(ordinary.teams[0].starters.meanAge, 27.5);
  assert.ok(!('startersBasis' in ordinary));

  const bestBall = read({ bestBall: scored() });
  assert.equal(bestBall.teams[0].starters.meanAge, 23.5);
  assert.match(bestBall.startersBasis, /best legal lineup by points scored in weeks 1 and 2/);

  const unknown = read({ weeks: [], bestBall: scored([]) });
  assert.match(unknown.teams[0].starters.unavailable, /no scored week/);
  assert.equal(unknown.teams[0].starters.meanAge, undefined);
  assert.equal(unknown.teams[0].positions.RB.starters, null);
  assert.match(unknown.startersBasis.unavailable, /no scored week/);
});

test('byeExposure: the scored lineup in best ball, today\'s in an ordinary league, and never a 0 when not known', () => {
  const byeWeeks = new Map([['BUF', 9], ['CAR', 3], ['DAL', 4]]);
  const read = (bestBall) =>
    upcomingByeExposure({ teams: [TEAM], players: PLAYERS, byeWeeks, fromWeek: 3, weekCount: 2, source: 'test', bestBall })[0];
  const onBye = (entry) => entry.weeks.map((week) => week.playerIds);
  assert.deepEqual(onBye(read(null)), [[], ['r2']]);
  assert.ok(!('scoredWeeks' in read(null)));
  assert.deepEqual(onBye(read(scored())), [['r1'], []]);
  assert.deepEqual(read(scored()).scoredWeeks, [1, 2]);
  const unknown = read(scored([]));
  assert.match(unknown.startersUnavailable, /no scored week/);
  assert.ok(!('weeks' in unknown));
});

test('fiveYearPlan: the scored lineup in best ball, today\'s in an ordinary league', () => {
  const read = (league, weeks = WEEKS) =>
    buildFiveYearPlan({
      league: { season: '2026', draftStatus: 'complete', draftRounds: 2, startingSlots: SLOTS, ...league },
      team: TEAM,
      teams: [TEAM],
      players: PLAYERS,
      weeks,
      ageCurves: resolveAgeCurves(DEFAULT_RANKINGS),
      pickCapital: null,
      strength: null,
      market: null,
    });
  const starters = (plan) => plan.players.filter((row) => row.starter).map((row) => row.id);

  const ordinary = read({});
  assert.deepEqual(starters(ordinary), ['q1', 'r2']);
  assert.ok(!('startersBasis' in ordinary));
  assert.match(ordinary.starterProduction.basis, /today's starters/);

  const bestBall = read({ bestBall: true });
  assert.deepEqual(starters(bestBall), ['q1', 'r1']);
  assert.match(bestBall.startersBasis, /best legal lineup by points scored/);
  assert.doesNotMatch(bestBall.starterProduction.basis, /today's starters/);
  assert.ok(fiveYearPlanView(bestBall).bench);

  const unknown = read({ bestBall: true }, []);
  for (const season of unknown.bySeason) {
    assert.match(season.startersPastDecline.unavailable, /no scored week/);
    assert.match(season.starterPointsBeforeCliff.unavailable, /no scored week/);
  }
  const view = fiveYearPlanView(unknown);
  assert.equal(view.roster.length, 3);
  assert.ok(!('starters' in view) && !('bench' in view));
  assert.ok(fiveYearPlanUnavailable({ plan: unknown }).some((entry) => entry.field === 'starters'));
  assert.ok(!fiveYearPlanUnavailable({ plan: bestBall }).some((entry) => entry.field === 'starters'));
  const others = (tradesOff) => fiveYearPlanUnavailable({ plan: ordinary, tradesOff }).find((entry) => entry.field === 'otherRosters');
  assert.match(others(true).instruction, /switched off/);
  assert.match(others(false).instruction, /what this team would give up/);
  // An ordinary league with no scored week still has today's starters.
  assert.deepEqual(starters(read({}, [])), ['q1', 'r2']);
});

/* ------------------------------------------------------ built end to end */

const LEAGUE_ID = '000000000000000000';
const BASE = 'https://api.sleeper.app/v1';
const NAMES = ['Sunday Scaries', 'Bench Mob', 'Punt Intended'];
const RAW_PLAYERS = Object.fromEntries(
  [1, 2, 3].flatMap((id) => [
    [`q${id}`, { full_name: `Quarterback ${id}`, position: 'QB', team: 'BUF', age: 24 }],
    [`good${id}`, { full_name: `Scorer ${id}`, position: 'RB', team: 'CAR', age: 23 }],
    [`placeholder${id}`, { full_name: `Placeholder ${id}`, position: 'RB', team: 'BUF', age: 31 }],
  ]),
);
const POINTS = { q: 20, good: 25, placeholder: 3 };

/** Weeks 1 to 4 are settled with the real best lineup; today's list is the placeholder. */
function installLeague(settings, { type }) {
  const root = `/league/${LEAGUE_ID}`;
  const rosterOf = (id) => [`q${id}`, `good${id}`, `placeholder${id}`];
  const matchups = (week) =>
    [1, 2, 3].map((id) => {
      const score = (player) => (week <= 4 ? POINTS[player.slice(0, -1)] + id : 0);
      const starters = week <= 4 ? [`q${id}`, `good${id}`] : [`q${id}`, `placeholder${id}`];
      return {
        roster_id: id,
        matchup_id: type === 'guillotine' ? null : id <= 2 ? 1 : null,
        points: starters.reduce((sum, player) => sum + score(player), 0),
        starters,
        starters_points: starters.map(score),
        players: rosterOf(id),
        players_points: Object.fromEntries(rosterOf(id).map((player) => [player, score(player)])),
      };
    });
  const answers = {
    '/state/nfl': { season: '2026', season_type: 'regular', week: 5, leg: 5 },
    '/players/nfl': RAW_PLAYERS,
    [root]: {
      ...rawLeague({ num_teams: 3, leg: 5, last_scored_leg: 4, playoff_teams: 2, playoff_week_start: 15, draft_rounds: 2, waiver_budget: 100, ...settings }),
      season_type: 'regular',
    },
    [`${root}/users`]: NAMES.map((team_name, i) => ({ user_id: `u${i + 1}`, display_name: `gm${i + 1}`, metadata: { team_name } })),
    [`${root}/rosters`]: NAMES.map((_, i) => ({
      roster_id: i + 1,
      owner_id: `u${i + 1}`,
      players: rosterOf(i + 1),
      starters: [`q${i + 1}`, `placeholder${i + 1}`],
      settings: { wins: 2, losses: 2, ties: 0, fpts: 180, fpts_decimal: 0 },
    })),
    [`${root}/traded_picks`]: [],
    [`${root}/drafts`]: [],
  };
  globalThis.fetch = async (url) => {
    const path = String(url).startsWith(BASE) ? String(url).slice(BASE.length) : '';
    const week = /\/matchups\/(\d+)$/.exec(path);
    const body = week ? matchups(Number(week[1])) : /\/transactions\/\d+$/.test(path) ? [] : answers[path];
    if (body === undefined) throw new Error(`the fake Sleeper API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

const folders = [];
const realFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = realFetch;
  folders.forEach((folder) => rmSync(folder, { recursive: true, force: true }));
});

async function build(task, type, settings, { store = createMemoryStore(), week = 5, ...options } = {}) {
  installLeague(settings, { type });
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-best-ball-moves-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE_ID}\nLEAGUE_FORMAT=${type}\nLEAGUE_FIRST_SEASON=2026\n`);
  const config = loadConfig({ workspaceRoot: root });
  const said = [];
  const edition = await prepareEdition({
    task,
    week,
    options,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log: { say: (line) => said.push(line), warn: (line) => said.push(line) },
  });
  return { ...edition, said: said.join('\n'), store };
}

test('a five-year plan of a best ball league names the scored lineup as its starters', async () => {
  const bestBall = await build('five-year-plan', 'dynasty', { best_ball: 1, type: 2 }, { team: 'Sunday Scaries' });
  const { starters, startersBasis } = bestBall.context.fiveYearPlan;
  assert.match(JSON.stringify(starters), /Scorer 1/);
  assert.doesNotMatch(JSON.stringify(starters), /Placeholder/);
  assert.match(startersBasis, /weeks 1, 2, 3 and 4/);
  const ordinary = await build('five-year-plan', 'dynasty', { best_ball: 0, type: 2 }, { team: 'Sunday Scaries' });
  assert.match(JSON.stringify(ordinary.context.fiveYearPlan.starters), /Placeholder 1/);
  assert.doesNotMatch(ordinary.prompt, /best ?ball/i);
});

test('a future stock of a best ball league ages the scored lineup', async () => {
  const windowOf = ({ context }) => context.teams.find((team) => team.team === 'Sunday Scaries').window;
  const bestBall = await build('future-stock', 'dynasty', { best_ball: 1, type: 2 });
  assert.match(windowOf(bestBall).startingLineupAge, /mean 23\.5/);
  assert.match(bestBall.context.rosterWindow.startersBasis, /Nobody sets a lineup.*weeks 1, 2, 3 and 4/);
  assert.match(bestBall.prompt, /`rosterWindow\.startersBasis`/);
  const ordinary = await build('future-stock', 'dynasty', { best_ball: 0, type: 2 });
  assert.match(windowOf(ordinary).startingLineupAge, /mean 27\.5/);
  assert.ok(!('startersBasis' in ordinary.context.rosterWindow));
});

test('a survival preview of a best ball league counts the byes of the scored lineup, saving earlier weeks first', async () => {
  const byes = ({ context }) =>
    context.byeExposure.find((entry) => entry.team === 'Bench Mob').weeks.flatMap((week) => week.players);
  const bestBall = await build('survival-preview', 'guillotine', { best_ball: 1 });
  // CAR, the scorers' team, is off in week 5 of the shipped 2026 table; BUF is not.
  assert.ok(byes(bestBall).some((player) => player.startsWith('Scorer 2')));
  assert.ok(!byes(bestBall).some((player) => player.startsWith('Placeholder')));
  assert.match(bestBall.context.bestBall.byeExposure, /points scored in weeks 1, 2, 3 and 4/);
  assert.match(flat(bestBall.prompt), /That is not a team with nobody on a bye/);

  const ordinary = await build('survival-preview', 'guillotine', { best_ball: 0 });
  assert.ok(!byes(ordinary).some((player) => player.startsWith('Scorer')));
  assert.ok(ordinary.context.faabMarket);
});

test('with pickups off, an elimination edition has no market and says why', async () => {
  const { context } = await build('survival-preview', 'guillotine', { best_ball: 1, disable_adds: 1 });
  assert.equal(context.faabMarket, undefined);
  assert.match(context.unavailable.find((entry) => entry.field === 'faabMarket').why, /Pickups are switched off/);
  assert.ok(context.pickupsOff);
  assert.equal(context.tradesOff, undefined);
});

test('a saved best ball week whose byes were counted from the placeholder is read again, and its file kept', async () => {
  const { store } = await build('survival-rankings', 'guillotine', { best_ball: 1 }, { week: 4 });
  const saved = store.loadSnapshot('2026', 4);
  const old = { ...saved, byeExposure: [2, 3].map((rosterId) => ({ rosterId, team: NAMES[rosterId - 1], weeks: [{ week: 5, startersOnBye: 0, playerIds: [] }] })) };
  store.saveSnapshot('2026', 4, old);
  const { context } = await build('survival-rankings', 'guillotine', { best_ball: 1 }, { store, week: 4 });
  const mob = context.byeExposure.find((entry) => entry.team === 'Bench Mob');
  assert.ok(mob.weeks.some((week) => week.players.some((player) => player.startsWith('Scorer 2'))));
  assert.deepEqual(store.loadSnapshot('2026', 4).byeExposure, old.byeExposure);
});

test('the transactions command tells a league with trades off why there is no edition', async () => {
  const off = await build('trade-report', 'redraft', { disable_trades: 1, disable_adds: 1 }, { week: 4 });
  assert.equal(off.built, false);
  assert.match(off.message, /no completed transactions.*trades and pickups switched off/);
  const on = await build('trade-report', 'redraft', {}, { week: 4 });
  assert.doesNotMatch(on.message, /switched off/);
});
