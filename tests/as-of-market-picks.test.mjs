/**
 * A past week's market values, pick ownership and player facts
 * (src/asOfWeek.mjs, src/pipeline.mjs#readMarketValuesAsOf and
 * #readTradedPicksAsOf).
 *
 * A week-9 ranking built after week 14 used to rate strength on FantasyCalc
 * values fetched that day (and save them as week 9's), and show pick
 * ownership after every later trade. These build a made-up four-team dynasty
 * season: one pick trade in week 5, another in week 11, and FantasyCalc
 * answering with today's values. The week-9 edition must show week 5's trade
 * and not week 11's, and rate strength on a market saved during week 9 or
 * leave market_value out, saying why.
 *
 * Every team, manager, player, ID and value here is invented, and nothing
 * touches the network: Sleeper and FantasyCalc are stand-ins.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  marketSavedDuring,
  nflTeamsInWeek,
  nflWeekKickoff,
  playersAsOfWeek,
  undoPickTrades,
} from '../src/asOfWeek.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';

/* ----------------------------------------------------------- the pieces */

test('an NFL week kicks off the Thursday after Labor Day, a week apart', () => {
  // 2026: Labor Day is 7 September, so week 1 is Thursday 10 September.
  assert.equal(new Date(nflWeekKickoff('2026', 1)).toISOString(), '2026-09-10T00:00:00.000Z');
  assert.equal(new Date(nflWeekKickoff(2026, 9)).toISOString(), '2026-11-05T00:00:00.000Z');
  // 2025: Labor Day is 1 September, week 1 Thursday 4 September.
  assert.equal(new Date(nflWeekKickoff(2025, 1)).toISOString(), '2025-09-04T00:00:00.000Z');
  assert.equal(nflWeekKickoff('not a year', 1), null);
});

test('a market belongs to its week from the Tuesday before kickoff to the next week’s Thursday', () => {
  const at = (iso) => marketSavedDuring({ fetchedAt: iso, season: '2026', week: 9 });
  assert.equal(at('2026-11-03T00:00:00.000Z').ok, true, 'the Tuesday before');
  assert.equal(at('2026-11-10T09:00:00.000Z').ok, true, 'the Tuesday after the week’s games');
  assert.equal(at('2026-11-12T20:00:00.000Z').ok, true, 'week 10’s Thursday, before its evening kickoff');
  const late = at('2026-11-13T01:00:00.000Z');
  assert.equal(late.ok, false);
  assert.match(late.reason, /after week 10's games began/);
  assert.match(at('2026-12-17T12:00:00.000Z').reason, /fetched 2026-12-17/);
  assert.match(at('2026-10-01T00:00:00.000Z').reason, /before the week/);
  assert.match(marketSavedDuring({ fetchedAt: undefined, season: '2026', week: 9 }).reason, /no fetch time/);
});

const trade = (week, rosterId, from, pick) => ({
  type: 'trade',
  week,
  completedAt: null,
  sides: [{ rosterId, received: { picks: [{ ...pick, from }] } }],
});

test('later pick trades are undone, latest first, back to the week’s owners', () => {
  const pick = { season: '2027', round: 1, originalRosterId: 1 };
  // Roster 1's 1st went to 2 in week 10, and on to 3 in week 12.
  const today = [{ ...pick, ownerRosterId: 3, previousOwnerRosterId: 2 }];
  const laterTrades = [trade(10, 2, 1, pick), trade(12, 3, 2, pick)];
  assert.deepEqual(undoPickTrades({ tradedPicks: today, laterTrades }), { tradedPicks: [], undone: 2 });
  // Only the week-12 move is after the week: the pick was roster 2's then.
  const halfway = undoPickTrades({ tradedPicks: today, laterTrades: [laterTrades[1]] });
  assert.deepEqual(halfway.tradedPicks, [{ ...pick, ownerRosterId: 2, previousOwnerRosterId: null }]);
  // A pick traded back home since is listed with its original team today, or
  // not at all; undoing the return puts it back with the team that had it.
  const back = undoPickTrades({ tradedPicks: [], laterTrades: [trade(13, 1, 4, pick)] });
  assert.deepEqual(back.tradedPicks, [{ ...pick, ownerRosterId: 4, previousOwnerRosterId: null }]);
  // Nothing later: today's list as it is.
  assert.deepEqual(undoPickTrades({ tradedPicks: today, laterTrades: [] }).tradedPicks, today);
});

test('a later trade naming a pick its side does not hold cannot be undone', () => {
  const pick = { season: '2027', round: 2, originalRosterId: 3 };
  const result = undoPickTrades({ tradedPicks: [{ ...pick, ownerRosterId: 4 }], laterTrades: [trade(11, 2, 3, pick)] });
  assert.match(result.unavailable, /2027 round 2 pick traded in week 11 cannot be traced back/);
});

test("a past week's players have their age on the week's kickoff and the NFL team its live snapshot recorded", () => {
  const players = {
    a: { id: 'a', name: 'Ada Birch', position: 'RB', team: 'NYJ', age: 27, birthDate: '1999-12-01' },
    b: { id: 'b', name: 'Bo Cray', position: 'WR', team: 'DAL', age: 30, birthDate: null },
    c: { id: 'c', name: 'Cy Dunn', position: 'TE', team: 'SEA', age: 24, birthDate: '2002-01-15' },
  };
  const snapshot = {
    week: 9,
    analysis: {
      teamWeeks: [
        { starters: [{ name: 'Ada Birch', position: 'RB', nflTeam: 'MIA' }], benchHighlights: [{ name: 'Bo Cray', position: 'WR', nflTeam: 'DAL' }] },
      ],
    },
  };
  const then = playersAsOfWeek(players, { season: '2026', week: 9, nflTeams: nflTeamsInWeek(snapshot) });
  // 26 on 5 November 2026; his birthday in December makes him 27 today.
  assert.equal(then.a.age, 26);
  assert.equal(then.a.team, 'MIA');
  // No birth date: today's age is kept.
  assert.equal(then.b.age, 30);
  assert.equal(then.c.age, 24);
  assert.equal(then.c.team, 'SEA', 'a player the week did not list keeps his team');
  // A backfilled snapshot's teams are the ones at capture.
  assert.deepEqual(nflTeamsInWeek({ ...snapshot, backfilled: true }), new Map());
});

/* --------------------------------------------------------- the season */

const LEAGUE_ID = '000000000000000001';
const BASE = 'https://api.sleeper.app/v1';
const SEASON = '2026';
const SLOTS = ['QB', 'RB', 'WR', 'FLEX'];

const rosterIds = [1, 2, 3, 4];
const playerIds = (rosterId) => ['qb', 'rb', 'wr', 'te'].map((slot) => `r${rosterId}${slot}`);
const POSITION = { qb: 'QB', rb: 'RB', wr: 'WR', te: 'TE' };

function rawPlayers() {
  const players = {};
  for (const rosterId of rosterIds) {
    for (const id of playerIds(rosterId)) {
      players[id] = { full_name: `Player ${id.toUpperCase()}`, position: POSITION[id.slice(2)], team: 'BUF', age: 26, birth_date: '2000-06-01' };
    }
  }
  return players;
}

const pointsOf = (rosterId, week) => 70 + rosterId * 9 + ((rosterId * week * 7) % 23) + rosterId / 10;
const PAIRS = [
  [[1, 2], [3, 4]],
  [[1, 3], [2, 4]],
  [[1, 4], [2, 3]],
];

function matchups(week) {
  return rosterIds.map((rosterId) => {
    const ids = playerIds(rosterId);
    const total = Number(pointsOf(rosterId, week).toFixed(2));
    const starters = ids.slice(0, 3);
    const each = [total * 0.5, total * 0.3].map((n) => Number(n.toFixed(2)));
    each.push(Number((total - each[0] - each[1]).toFixed(2)));
    return {
      roster_id: rosterId,
      matchup_id: PAIRS[week % 3].findIndex((pair) => pair.includes(rosterId)) + 1,
      points: total,
      starters: [...starters, ids[3]].slice(0, 4),
      starters_points: [...each, 0],
      players: ids,
      players_points: { ...Object.fromEntries(starters.map((id, i) => [id, each[i]])), [ids[3]]: 0 },
    };
  });
}

/** A completed trade of one pick: `to` receives `original`'s pick from `from`. */
const pickTrade = (id, week, { season, round, original, from, to }) => ({
  transaction_id: id,
  type: 'trade',
  status: 'complete',
  leg: week,
  status_updated: Date.UTC(2026, 8, 10 + 7 * week),
  roster_ids: [from, to],
  adds: null,
  drops: null,
  draft_picks: [{ season, round, roster_id: original, owner_id: to, previous_owner_id: from }],
  waiver_budget: [],
  settings: null,
});

// Week 5: roster 3 sends its 2027 2nd to roster 4. Week 11: roster 1 sends its 2027 1st to roster 2.
const TRANSACTIONS = {
  5: [pickTrade('w5-trade', 5, { season: '2027', round: 2, original: 3, from: 3, to: 4 })],
  11: [pickTrade('w11-trade', 11, { season: '2027', round: 1, original: 1, from: 1, to: 2 })],
};

const tradedPicksAfter = (lastScored) =>
  Object.entries(TRANSACTIONS)
    .filter(([week]) => Number(week) <= lastScored)
    .flatMap(([, list]) => list.flatMap((entry) => entry.draft_picks));

const MARKET = [
  ...rosterIds.flatMap((rosterId) =>
    playerIds(rosterId).map((id) => ({ player: { name: id, position: 'RB', sleeperId: id }, value: 1000 * rosterId })),
  ),
  { player: { name: '2027 1st', position: 'PICK' }, value: 3000 },
  { player: { name: '2027 2nd', position: 'PICK' }, value: 1000 },
  { player: { name: '2027 3rd', position: 'PICK' }, value: 300 },
];

let fantasyCalcCalls = 0;

/** Sleeper and FantasyCalc as they stand once `lastScored` weeks have been played. */
function installSeason(lastScored) {
  const league = `/league/${LEAGUE_ID}`;
  const answers = {
    '/state/nfl': { season: SEASON, season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': rawPlayers(),
    [league]: {
      league_id: LEAGUE_ID,
      name: 'Invented Pick Ledger League',
      season: SEASON,
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: [...SLOTS, 'BN', 'BN'],
      scoring_settings: { rec: 1, pass_td: 4 },
      settings: {
        type: 2,
        num_teams: 4,
        leg: lastScored + 1,
        last_scored_leg: lastScored,
        playoff_teams: 2,
        playoff_week_start: 15,
        draft_rounds: 3,
      },
    },
    [`${league}/users`]: rosterIds.map((id) => ({ user_id: `u${id}`, display_name: `manager${id}`, metadata: { team_name: `Team Fixture ${id}` } })),
    [`${league}/rosters`]: rosterIds.map((rosterId) => ({
      roster_id: rosterId,
      owner_id: `u${rosterId}`,
      players: playerIds(rosterId),
      starters: playerIds(rosterId).slice(0, 4),
      settings: { wins: 0, losses: 0, ties: 0, fpts: 0, fpts_decimal: 0 },
    })),
    [`${league}/traded_picks`]: tradedPicksAfter(lastScored),
    [`${league}/drafts`]: [],
    [`${league}/winners_bracket`]: [],
    [`${league}/losers_bracket`]: [],
  };
  globalThis.fetch = async (url) => {
    if (new URL(url).host === 'api.fantasycalc.com') {
      fantasyCalcCalls += 1;
      return new Response(JSON.stringify(MARKET), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    const path = String(url).startsWith(BASE) ? String(url).slice(BASE.length) : null;
    const week = /^\/league\/\d+\/(matchups|transactions)\/(\d+)$/.exec(path ?? '');
    let body = path in answers ? answers[path] : undefined;
    // The current week's transactions so far, as well as every scored week.
    if (week && Number(week[2]) <= lastScored + 1) {
      body = week[1] === 'matchups' ? matchups(Number(week[2])) : (TRANSACTIONS[week[2]] ?? []);
    }
    if (body === undefined) throw new Error(`the stand-in API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function workspace() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-as-of-market-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE_ID}\nLEAGUE_FORMAT=dynasty\nLEAGUE_FIRST_SEASON=2026\n`);
  return loadConfig({ workspaceRoot: root });
}

async function build(task, week, { store, config }) {
  const said = [];
  const warnings = [];
  const prepared = await prepareEdition({
    task,
    week,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log: { say: (line) => said.push(line), warn: (line) => warnings.push(line) },
  });
  return { ...prepared, said, warnings };
}

/** A league folder with weeks 1 to 14 saved, built when week 14 was the current week. */
async function seasonThrough14() {
  const store = createMemoryStore();
  const config = workspace();
  installSeason(14);
  const today = await build('rankings', 14, { store, config });
  return { store, config, today };
}

const unavailableComponent = (context, component) => context.strength?.unavailable?.find((entry) => entry.component === component);
const capitalText = (context) => JSON.stringify(context.futureDraftCapital ?? null);

test('a current-week ranking shows both pick trades and rates on the market it fetched', async () => {
  const { today, store } = await seasonThrough14();
  assert.match(capitalText(today.context), /Team Fixture 1 1st/);
  assert.match(capitalText(today.context), /Team Fixture 3 2nd/);
  assert.equal(unavailableComponent(today.context, 'market_value'), undefined);
  assert.equal(today.said.some((line) => /before the current week/.test(line)), false);
  assert.ok(store.loadMarketValues(SEASON, 14), 'the week-14 market is saved');
});

test('a week-9 ranking built after week 14 shows week 5’s pick trade and not week 11’s', async () => {
  const { store, config } = await seasonThrough14();
  const { context } = await build('rankings', 9, { store, config });
  const capital = capitalText(context);
  assert.match(capital, /Team Fixture 3 2nd/, 'the week-5 trade had happened');
  assert.doesNotMatch(capital, /Team Fixture 1 1st/, 'the week-11 trade had not');
  // The strength rating's pick capital is week 9's too: roster 2 does not hold roster 1's 1st.
  const two = context.strength.teams.find((team) => team.team === 'Team Fixture 2');
  const one = context.strength.teams.find((team) => team.team === 'Team Fixture 1');
  assert.ok(two && one);
  assert.equal(JSON.stringify(context).includes('w11-trade'), false);
});

test('with no week-9 market saved, the strength rating lists market_value as unavailable and fetches nothing', async () => {
  const { store, config } = await seasonThrough14();
  const before = fantasyCalcCalls;
  const { context, warnings } = await build('rankings', 9, { store, config });
  assert.equal(fantasyCalcCalls, before, 'no FantasyCalc call for a past week');
  assert.equal(store.loadMarketValues(SEASON, 9), null, "today's values are not saved as week 9's");
  const entry = unavailableComponent(context, 'market_value');
  assert.ok(entry, JSON.stringify(context.strength?.unavailable));
  assert.match(entry.reason, /as of week 9 are not known: no FantasyCalc values were saved during week 9/);
  assert.match(unavailableComponent(context, 'draft_capital').reason, /as of week 9 are not known/);
  assert.equal('market_value' in (context.strength.weightsUsed ?? {}), false, 'left out, not counted as zero');
  assert.ok(warnings.some((line) => /left out of week 9's strength rating/.test(line)), warnings.join('\n'));
});

test('a week-9 market saved during week 9 is used; one fetched after week 10 began is not', async () => {
  const { store, config } = await seasonThrough14();
  const week14 = store.loadMarketValues(SEASON, 14);
  store.saveMarketValues(SEASON, 9, { ...week14, week: 9, fetchedAt: '2026-11-10T15:00:00.000Z' });
  const kept = await build('rankings', 9, { store, config });
  assert.equal(unavailableComponent(kept.context, 'market_value'), undefined);
  assert.equal(kept.context.strength.valueSource.week, 9);

  store.saveMarketValues(SEASON, 9, { ...week14, week: 9, fetchedAt: '2026-12-17T15:00:00.000Z' });
  const late = await build('rankings', 9, { store, config });
  assert.match(unavailableComponent(late.context, 'market_value').reason, /after week 10's games began/);
});

test('a later pick trade that cannot be traced back leaves futureDraftCapital out, saying why', async () => {
  const { store, config } = await seasonThrough14();
  // Sleeper's list today says roster 4 holds roster 1's 1st, which the saved week-11 trade gave roster 2.
  installSeason(14);
  const answer = globalThis.fetch;
  globalThis.fetch = async (url) =>
    String(url).endsWith('/traded_picks')
      ? new Response(JSON.stringify([{ season: '2027', round: 1, roster_id: 1, owner_id: 4, previous_owner_id: 2 }]), { status: 200 })
      : answer(url);
  try {
    const { context, warnings } = await build('rankings', 9, { store, config });
    assert.equal(context.futureDraftCapital, undefined);
    const entry = context.unavailable.find((item) => item.field === 'futureDraftCapital');
    assert.match(entry.why, /Who held which future pick at week 9 is not known: a 2027 round 1 pick traded in week 11 cannot be traced back/);
    assert.match(unavailableComponent(context, 'draft_capital').reason, /cannot be traced back/);
    assert.ok(warnings.some((line) => /Future draft capital is left out of week 9's edition/.test(line)));
  } finally {
    installSeason(14);
  }
});
