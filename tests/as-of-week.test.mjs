/**
 * A past week's edition, built from that week's league facts (src/asOfWeek.mjs).
 *
 * On a copy of an operator league, rankings --week 9 built after week 14 gave
 * each team today's record, today's roster and injury tags, and called one
 * roster by its week-9 name in `thisWeek` and its new name in `teams`. These
 * build a made-up four-team season in two moments: the league as it stood
 * after week 9, and after week 14, by which time one team has been renamed,
 * two have traded, another has made a pickup and a player has been hurt. A
 * week-9 edition built in the second moment must read like the one built in
 * the first, and say nothing from weeks 10 to 14.
 *
 * Every team, manager, player and ID here is invented, and nothing touches
 * the network: the Sleeper API is a stand-in answering from the season below.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  analysisAsOf,
  describeWeekRuns,
  isPastWeek,
  namesAsOfWeek,
  namesInWeek,
  otherNamesThrough,
  recordsThrough,
  teamsAsOfWeek,
  withoutInjuryTags,
} from '../src/asOfWeek.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { normalizeWeek } from '../src/sleeper/normalize.mjs';

/* ----------------------------------------------------------- the pieces */

test('a week is past once a later week is scored; a preview is past once its own week is', () => {
  const league = { lastScoredWeek: 14 };
  assert.equal(isPastWeek({ league, week: 9, forwardLooking: false }), true);
  assert.equal(isPastWeek({ league, week: 14, forwardLooking: false }), false);
  assert.equal(isPastWeek({ league, week: 14, forwardLooking: true }), true);
  assert.equal(isPastWeek({ league, week: 15, forwardLooking: true }), false);
  // Nothing says which week is current.
  assert.equal(isPastWeek({ league: { lastScoredWeek: null }, week: 1, forwardLooking: false }), false);
});

const side = (rosterId, points, opponentPoints, extra = {}) => ({
  rosterId,
  team: `Team ${rosterId}`,
  points,
  opponentPoints,
  result: points > opponentPoints ? 'W' : points < opponentPoints ? 'L' : 'T',
  ...extra,
});
const played = (week, ...teamWeeks) => ({ week, played: true, analysis: { teamWeeks } });

test('records count the saved regular-season weeks through the week, and name the ones not on disk', () => {
  const snapshots = [
    played(1, side(1, 100, 90, { potentialPoints: 110 }), side(2, 90, 100, { potentialPoints: 95 })),
    played(2, side(1, 80.25, 80.25, { potentialPoints: 90 }), side(2, 80.25, 80.25)),
    played(4, side(1, 70, 75.5, { potentialPoints: 80 }), side(2, 75.5, 70, { potentialPoints: 76 })),
    { week: 5, played: false },
    played(6, side(1, 120, 60), side(2, 60, 120)),
  ];
  const { byRosterId, countedWeeks, missingWeeks } = recordsThrough({ snapshots, throughWeek: 6, playoffWeekStart: 6 });
  assert.deepEqual(countedWeeks, [1, 2, 4]);
  // Week 3 is not on disk; week 5 had no games; week 6 is the playoffs.
  assert.deepEqual(missingWeeks, [3]);
  assert.deepEqual(byRosterId.get(1), {
    record: { wins: 1, losses: 1, ties: 1 },
    pointsFor: 250.25,
    pointsAgainst: 245.75,
    potentialPoints: 280,
  });
  // A week with no potential points makes the season's unknown.
  assert.equal(byRosterId.get(2).potentialPoints, null);
});

test('a backfilled snapshot names nobody; a live one names every roster', () => {
  const teams = [{ rosterId: 1, name: 'Old Name', manager: 'm1' }];
  assert.deepEqual(namesInWeek({ week: 9, teams, backfilled: true }), new Map());
  assert.deepEqual(namesInWeek({ week: 9, teams }), new Map([[1, { name: 'Old Name', manager: 'm1' }]]));
  assert.deepEqual(namesInWeek(null), new Map());
});

test("a week with no live snapshot takes each roster's latest live name at or before it, else today's", () => {
  const history = [
    ...[1, 2, 3, 4, 5, 6, 7].map((week) => ({ week, rosterId: 1, name: 'Old Name', manager: 'm1' })),
    // Captured after the fact: not a name the team went by that week.
    { week: 9, rosterId: 1, name: 'Later Name', manager: 'm1b', backfilled: true },
    { week: 12, rosterId: 1, name: 'Later Name', manager: 'm1b' },
    // Roster 2 is first named live after week 9.
    { week: 11, rosterId: 2, name: 'Newcomer', manager: 'm2' },
  ];
  const todays = [
    { rosterId: 1, name: 'Later Name', manager: 'm1b' },
    { rosterId: 2, name: 'Newcomer', manager: 'm2' },
  ];
  const backfilled = { week: 9, backfilled: true, teams: [{ rosterId: 1, name: 'Later Name', manager: 'm1b' }] };
  const names = namesAsOfWeek({ snapshot: backfilled, history, week: 9 });
  const shown = teamsAsOfWeek({ teams: todays, week: 9, names, records: new Map(), rosters: [] });
  assert.deepEqual(shown.map((team) => [team.name, team.manager]), [['Old Name', 'm1'], ['Newcomer', 'm2']]);
  // The other names listed beside it: today's name was not seen through week 9.
  assert.deepEqual(otherNamesThrough({ history, week: 9, teams: shown }), []);

  // A week with its own live snapshot is unchanged.
  const live = { week: 9, teams: [{ rosterId: 1, name: 'Nine Name', manager: 'm9' }] };
  const own = namesAsOfWeek({ snapshot: live, history, week: 9 });
  assert.deepEqual(own.get(1), { name: 'Nine Name', manager: 'm9' });
  // The current week's edition, with a live snapshot naming everyone, is unchanged too.
  const current = { week: 14, teams: todays };
  const now = namesAsOfWeek({ snapshot: current, history, week: 14 });
  assert.deepEqual(now.get(1), { name: 'Later Name', manager: 'm1b' });
});

test('other names are the ones seen through the week in live snapshots, with their weeks', () => {
  const history = [
    ...[1, 2, 3].map((week) => ({ week, rosterId: 1, name: 'First Name' })),
    ...[4, 5, 7].map((week) => ({ week, rosterId: 1, name: 'Second Name' })),
    { week: 6, rosterId: 1, name: 'Shown Name' },
    // Captured after its week: the name it carries is the one at capture.
    { week: 6, rosterId: 1, name: 'Later Name', backfilled: true },
    // Taken after the week: it had not happened yet.
    { week: 10, rosterId: 1, name: 'Future Name' },
    { week: 3, rosterId: 2, name: 'Never Renamed' },
  ];
  const teams = [
    { rosterId: 1, name: 'Shown Name' },
    { rosterId: 2, name: 'Never Renamed' },
  ];
  assert.deepEqual(otherNamesThrough({ history, week: 9, teams }), [
    {
      rosterId: 1,
      team: 'Shown Name',
      otherNames: [
        { name: 'First Name', weeks: 'weeks 1–3' },
        { name: 'Second Name', weeks: 'weeks 4–5 and 7' },
      ],
    },
  ]);
  assert.equal(describeWeekRuns([4]), 'week 4');
});

test("a week's analysis takes each side's as-of name everywhere it names the team", () => {
  const analysis = {
    teamWeeks: [
      { rosterId: 1, team: 'New Name', record: { wins: 9, losses: 1 }, opponent: 'Other' },
      { rosterId: 2, team: 'Other', opponent: 'New Name' },
    ],
    games: [{ winner: 'New Name', loser: 'Other' }],
    starters: [{ id: 'p1', injuryStatus: 'Out' }],
  };
  const teams = new Map([
    [1, { rosterId: 1, name: 'Old Name', manager: 'm1', record: { wins: 5, losses: 4 } }],
    [2, { rosterId: 2, name: 'Other', manager: 'm2', record: { wins: 4, losses: 5 } }],
  ]);
  const shown = analysisAsOf(analysis, teams, { injuries: false });
  assert.equal(shown.teamWeeks[0].team, 'Old Name');
  assert.deepEqual(shown.teamWeeks[0].record, { wins: 5, losses: 4 });
  assert.equal(shown.teamWeeks[1].opponent, 'Old Name');
  assert.deepEqual(shown.games[0], { winner: 'Old Name', loser: 'Other' });
  assert.equal(shown.starters[0].injuryStatus, null);
  assert.equal(JSON.stringify(shown).includes('New Name'), false);
});

test("the player dictionary loses today's injury tags and nothing else", () => {
  const players = { a: { name: 'A', injuryStatus: 'Out' }, b: { name: 'B', injuryStatus: null } };
  assert.deepEqual(withoutInjuryTags(players), { a: { name: 'A', injuryStatus: null }, b: { name: 'B', injuryStatus: null } });
});

/* --------------------------------------------------------- the season */

const LEAGUE_ID = '000000000000000000';
const BASE = 'https://api.sleeper.app/v1';
const SEASON = '2026';
const STARTING_SLOTS = ['QB', 'RB', 'WR', 'FLEX'];

const OLD_NAME = 'Gridiron Gnomes';
const NEW_NAME = 'Gnome Sweet Gnome';
const USERS = (renamed) => [
  { user_id: 'u1', display_name: 'gnomekeeper', metadata: { team_name: renamed ? NEW_NAME : OLD_NAME } },
  { user_id: 'u2', display_name: 'wizardry', metadata: { team_name: 'Waiver Wire Wizards' } },
  { user_id: 'u3', display_name: 'mobboss', metadata: { team_name: 'Bench Mob' } },
  { user_id: 'u4', display_name: 'forever4', metadata: { team_name: 'Fourth and Forever' } },
];

const PLAYER_NAMES = {
  qb: ['Quill Ashby', 'Rook Bellamy', 'Sable Corwin', 'Tenny Draycott'],
  rb: ['Uri Ellwood', 'Vance Fairleigh', 'Wyn Galloway', 'Xan Hollis'],
  wr: ['Yarrow Ingle', 'Zeb Jessop', 'Abel Kestrel', 'Bram Lattimore'],
  wr2: ['Colm Merrow', 'Dov Nettle', 'Emry Osgood', 'Fenn Pellow'],
  te: ['Gale Quarry', 'Hask Rendle', 'Ivo Swale', 'Jory Thorne'],
};
const POSITION = { qb: 'QB', rb: 'RB', wr: 'WR', wr2: 'WR', te: 'TE' };
/** Sleeper's /players/nfl. `hurt` adds the injury a week-14 reader would see. */
function rawPlayers({ hurt }) {
  const players = {};
  for (const [slot, names] of Object.entries(PLAYER_NAMES)) {
    names.forEach((full_name, i) => {
      players[`t${i + 1}${slot}`] = { full_name, position: POSITION[slot], team: 'BUF', age: 25 };
    });
  }
  players.fa1 = { full_name: 'Kip Upton', position: 'TE', team: 'KC', age: 23 };
  players.fa2 = { full_name: 'Lark Vesey', position: 'TE', team: 'KC', age: 22 };
  if (hurt) players.t3rb.injury_status = 'Out';
  return players;
}

/**
 * Each roster's players in `week`. After week 9 rosters 1 and 2 trade their
 * second receiver and their back (in week 10); roster 3 picks up fa1 for its
 * tight end in week 9, and roster 4 fa2 for its tight end in week 12.
 */
function rosterIn(rosterId, week) {
  const own = (slot) => `t${rosterId}${slot}`;
  let ids = { qb: own('qb'), rb: own('rb'), wr: own('wr'), wr2: own('wr2'), te: own('te') };
  if (week >= 10 && rosterId === 1) ids = { ...ids, rb: 't2rb' };
  if (week >= 10 && rosterId === 2) ids = { ...ids, rb: 't1rb' };
  if (week >= 9 && rosterId === 3) ids = { ...ids, te: 'fa1' };
  if (week >= 12 && rosterId === 4) ids = { ...ids, te: 'fa2' };
  return ids;
}

/** A side's points in a week: fixed, distinct and never a tie. */
const pointsOf = (rosterId, week) => 80 + rosterId * 7 + ((rosterId * week * 13) % 29) + rosterId / 10;
/** Who plays whom: three pairings in turn. */
const PAIRINGS = [
  [[1, 2], [3, 4]],
  [[1, 3], [2, 4]],
  [[1, 4], [2, 3]],
];
const opponentOf = (rosterId, week) => PAIRINGS[week % 3].flat()[PAIRINGS[week % 3].flat().indexOf(rosterId) ^ 1];

function matchups(week) {
  return [1, 2, 3, 4].map((rosterId) => {
    const ids = rosterIn(rosterId, week);
    const starters = [ids.qb, ids.rb, ids.wr, ids.wr2];
    const total = pointsOf(rosterId, week);
    const each = [total * 0.4, total * 0.3, total * 0.2, total * 0.1].map((n) => Number(n.toFixed(2)));
    each[3] = Number((total - each[0] - each[1] - each[2]).toFixed(2));
    return {
      roster_id: rosterId,
      matchup_id: PAIRINGS[week % 3].findIndex((pair) => pair.includes(rosterId)) + 1,
      points: Number(total.toFixed(2)),
      starters,
      starters_points: each,
      players: [...starters, ids.te],
      players_points: { ...Object.fromEntries(starters.map((id, i) => [id, each[i]])), [ids.te]: 1 },
    };
  });
}

const TRANSACTIONS = {
  9: [
    {
      transaction_id: 'w9-pickup',
      type: 'free_agent',
      status: 'complete',
      leg: 9,
      status_updated: Date.UTC(2026, 9, 28, 15),
      roster_ids: [3],
      adds: { fa1: 3 },
      drops: { t3te: 3 },
      draft_picks: [],
      waiver_budget: [],
      settings: null,
    },
  ],
  10: [
    {
      transaction_id: 'w10-trade',
      type: 'trade',
      status: 'complete',
      leg: 10,
      status_updated: Date.UTC(2026, 10, 4, 15),
      roster_ids: [1, 2],
      adds: { t2rb: 1, t1rb: 2 },
      drops: { t1rb: 1, t2rb: 2 },
      draft_picks: [],
      waiver_budget: [],
      settings: null,
    },
  ],
  12: [
    {
      transaction_id: 'w12-pickup',
      type: 'free_agent',
      status: 'complete',
      leg: 12,
      status_updated: Date.UTC(2026, 10, 18, 15),
      roster_ids: [4],
      adds: { fa2: 4 },
      drops: { t4te: 4 },
      draft_picks: [],
      waiver_budget: [],
      settings: null,
    },
  ],
};

/** Each roster's record and points through `week`, as Sleeper reports them. */
function standingsThrough(rosterId, week) {
  let wins = 0;
  let losses = 0;
  let pointsFor = 0;
  for (let w = 1; w <= week; w += 1) {
    const mine = pointsOf(rosterId, w);
    if (mine > pointsOf(opponentOf(rosterId, w), w)) wins += 1;
    else losses += 1;
    pointsFor += Number(mine.toFixed(2));
  }
  return { wins, losses, pointsFor: Number(pointsFor.toFixed(2)) };
}

/** The Sleeper API as it stands once `lastScored` weeks have been played. */
function installSeason(lastScored, { slots = false } = {}) {
  const renamed = lastScored >= 10;
  const league = `/league/${LEAGUE_ID}`;
  const rosters = [1, 2, 3, 4].map((rosterId) => {
    const ids = rosterIn(rosterId, lastScored);
    const { wins, losses, pointsFor } = standingsThrough(rosterId, lastScored);
    return {
      roster_id: rosterId,
      owner_id: `u${rosterId}`,
      players: Object.values(ids),
      starters: [ids.qb, ids.rb, ids.wr, ids.wr2],
      ...(slots && rosterId === 1 ? { taxi: ['t1te'] } : {}),
      ...(slots && rosterId === 2 ? { reserve: ['t2te'] } : {}),
      settings: { wins, losses, ties: 0, fpts: Math.floor(pointsFor), fpts_decimal: Math.round((pointsFor % 1) * 100) },
    };
  });
  const answers = {
    '/state/nfl': { season: SEASON, season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': rawPlayers({ hurt: lastScored >= 13 }),
    [league]: {
      league_id: LEAGUE_ID,
      name: 'Invented As-Of League',
      season: SEASON,
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: [...STARTING_SLOTS, 'BN', 'BN'],
      scoring_settings: { rec: 1, pass_td: 4 },
      settings: {
        num_teams: 4,
        leg: lastScored + 1,
        last_scored_leg: lastScored,
        playoff_teams: 2,
        playoff_week_start: 15,
        draft_rounds: 3,
        ...(slots ? { taxi_slots: 2 } : {}),
      },
    },
    [`${league}/users`]: USERS(renamed),
    [`${league}/rosters`]: rosters,
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
  };
  globalThis.fetch = async (url) => {
    const path = String(url).startsWith(BASE) ? String(url).slice(BASE.length) : null;
    const week = /^\/league\/\d+\/(matchups|transactions)\/(\d+)$/.exec(path ?? '');
    let body = path in answers ? answers[path] : undefined;
    if (week && Number(week[2]) <= lastScored) {
      body = week[1] === 'matchups' ? matchups(Number(week[2])) : (TRANSACTIONS[week[2]] ?? []);
    }
    if (body === undefined) throw new Error(`the stand-in Sleeper API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function workspace() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-as-of-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE_ID}\nLEAGUE_FORMAT=redraft\nLEAGUE_FIRST_SEASON=2026\n`);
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

/**
 * One league folder carried through the season: the week-9 edition built
 * when week 9 was the current week, then weeks 10 to 14 saved by the week-14
 * edition. Built once and shared; each test reads it and builds on a copy of
 * the store's state only by reading.
 */
const season = (async () => {
  const store = createMemoryStore();
  const config = workspace();
  installSeason(9);
  const atTheTime = await build('rankings', 9, { store, config });
  installSeason(14);
  const today = await build('rankings', 14, { store, config });
  return { store, config, atTheTime, today };
})();

const teamNamed = (context, name) => context.teams.find((team) => team.team === name);
const rosterNames = (team) => team.roster.map((line) => (typeof line === 'string' ? line : JSON.stringify(line)));

test('the folder holds week 9 as a live snapshot under the old name, and week 14 under the new one', async () => {
  const { store } = await season;
  assert.equal(store.loadSnapshot(SEASON, 9).backfilled, undefined);
  assert.equal(store.loadSnapshot(SEASON, 9).teams.find((team) => team.rosterId === 1).name, OLD_NAME);
  assert.equal(store.loadSnapshot(SEASON, 12).backfilled, true);
  assert.equal(store.loadSnapshot(SEASON, 14).teams.find((team) => team.rosterId === 1).name, NEW_NAME);
});

test('a week-9 ranking built after week 14 has week-9 records, rosters and names', async () => {
  const { store, config, atTheTime } = await season;
  const past = await build('rankings', 9, { store, config });
  assert.ok(past.said.some((line) => /Week 9 is before the current week: records through week 9/.test(line)), past.said.join('\n'));

  // Every roster as the week-9 reader saw it: the same record, points and
  // players as the edition built at the time.
  for (const then of atTheTime.context.teams) {
    const now = teamNamed(past.context, then.team);
    assert.ok(now, `${then.team} is in the week-9 edition built after week 14`);
    assert.equal(now.record, then.record, then.team);
    assert.equal(now.pointsFor, then.pointsFor, then.team);
    assert.deepEqual(rosterNames(now).sort(), rosterNames(then).sort(), then.team);
  }
  assert.equal(teamNamed(past.context, OLD_NAME).record, `${standingsThrough(1, 9).wins}-${standingsThrough(1, 9).losses}`);
  // The same week's games, under the same names and with the same records.
  assert.ok(past.context.thisWeek.games.length > 0);
  assert.deepEqual(past.context.thisWeek, atTheTime.context.thisWeek);
});

/** Whether a context carries an injury tag, as a roster line (`[Out]`) or a field. */
const carriesInjury = (text) => text.includes('[Out]') || text.includes('"injuryStatus":"Out"');

test('a week-9 edition built after week 14 says nothing from weeks 10 to 14', async () => {
  const { store, config, today } = await season;
  // What the checks below look for is there to be found today.
  const now = JSON.stringify(today.context);
  assert.ok(now.includes(NEW_NAME) && now.includes('Lark Vesey') && now.includes('Vance Fairleigh') && carriesInjury(now));
  for (const task of ['rankings', 'recap', 'preview']) {
    const { prompt, context } = await build(task, 9, { store, config });
    const text = JSON.stringify(context);
    // The rename, the week-10 trade, the week-12 pickup and the week-13 injury.
    assert.equal(text.includes(NEW_NAME), false, `${task} names the team by its week-10 name`);
    assert.equal(prompt.includes(NEW_NAME), false, `${task}'s prompt names the team by its week-10 name`);
    assert.equal(text.includes('Lark Vesey'), false, `${task} carries the week-12 pickup`);
    assert.equal(carriesInjury(text), false, `${task} carries the week-13 injury`);
    assert.equal(/w10-trade|w12-pickup/.test(text), false, task);
    const gnomes = context.teams?.find((team) => team.team === OLD_NAME);
    if (gnomes) {
      assert.ok(rosterNames(gnomes).some((line) => line.includes('Uri Ellwood')), `${task}: the back roster 1 traded in week 10 is still its own`);
      assert.equal(rosterNames(gnomes).some((line) => line.includes('Vance Fairleigh')), false, task);
    }
  }
});

test("a week-9 recap's transactions are week 9's, under week 9's names", async () => {
  const { store, config } = await season;
  const { context } = await build('recap', 9, { store, config });
  const moves = JSON.stringify(context.transactions);
  assert.match(moves, /Kip Upton/);
  assert.match(moves, /Bench Mob/);
  assert.doesNotMatch(moves, /Lark Vesey|Vance Fairleigh/);
});

test('a week-9 preview counts records through week 8', async () => {
  const { store, config } = await season;
  const { context, said } = await build('preview', 9, { store, config });
  assert.ok(said.some((line) => /records through week 8/.test(line)), said.join('\n'));
  const through8 = standingsThrough(1, 8);
  assert.match(JSON.stringify(context), new RegExp(`"${through8.wins}-${through8.losses}"`));
});

test("a renamed team's other names are listed with the weeks they were seen", async () => {
  const { store, config } = await season;
  // Week 9 itself shows the old name, and no other name had been seen by then.
  const week9 = await build('rankings', 9, { store, config });
  assert.equal(week9.context.otherTeamNames, undefined);
  // Week 13 has no live snapshot (weeks 10-13 were saved by the week-14 run):
  // the team keeps the latest live name before it, not today's, and today's
  // name, first seen live in week 14, is not listed.
  const week13 = await build('rankings', 13, { store, config });
  assert.ok(teamNamed(week13.context, OLD_NAME));
  assert.equal(teamNamed(week13.context, NEW_NAME), undefined);
  assert.equal(week13.context.otherTeamNames, undefined);
});

test('a current-week edition is built as before: no as-of note, no other names, today’s rosters', async () => {
  const { today, atTheTime } = await season;
  for (const { said, context } of [today, atTheTime]) {
    assert.equal(said.some((line) => /before the current week/.test(line)), false);
    assert.equal('otherTeamNames' in context, false);
    assert.equal(context.unavailable.some((entry) => entry.field === 'rosterSlots'), false);
  }
  assert.ok(teamNamed(today.context, NEW_NAME));
  assert.equal(teamNamed(today.context, NEW_NAME).record, `${standingsThrough(1, 14).wins}-${standingsThrough(1, 14).losses}`);
});

/* ------------------------------------------------- written after the fact */

const AFTER_THE_FACT_HEADING = '## Written after the fact';

test('a past-week ranking, recap and preview each say they are written as of their week', async () => {
  const { store, config } = await season;
  const asOf = { rankings: 'the end of week 9', recap: 'the end of week 9', preview: "before week 9's games" };
  for (const [task, writeAsOf] of Object.entries(asOf)) {
    const { context, prompt } = await build(task, 9, { store, config });
    assert.deepEqual(context.writtenAfterTheFact, { week: 9, builtAfterWeek: 14, writeAsOf }, task);
    assert.ok(prompt.includes(AFTER_THE_FACT_HEADING), `${task}'s prompt carries the section`);
    assert.match(prompt, /Nothing after that moment has happened/, task);
    assert.match(prompt, /No foreshadowing\. Never write "would go on to"/, task);
    assert.match(prompt, /even one you know from real NFL news after that week/, task);
    assert.match(prompt, /Call every team by the name the context gives it, and only that name/, task);
    // The markers are resolved, never handed to the model.
    assert.doesNotMatch(prompt, /<!--\s*(if|end if)/, task);
  }
});

/**
 * The stand-in API with the pairings of the week after the last scored one
 * published (at zero points, as Sleeper lists them before kickoff), so a
 * current-week preview has games to preview.
 */
function installSeasonWithUpcomingWeek(lastScored) {
  installSeason(lastScored);
  const answer = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith(`/league/${LEAGUE_ID}/matchups/${lastScored + 1}`)) {
      const upcoming = matchups(lastScored + 1).map((side) => ({
        ...side,
        points: 0,
        starters_points: side.starters_points.map(() => 0),
        players_points: Object.fromEntries(Object.keys(side.players_points).map((id) => [id, 0])),
      }));
      return new Response(JSON.stringify(upcoming), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (String(url).endsWith(`/league/${LEAGUE_ID}/transactions/${lastScored + 1}`)) {
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return answer(url);
  };
}

test('a current-week ranking, recap and preview say nothing about being written after the fact', async () => {
  const { store, config, today } = await season;
  installSeason(14);
  const recap = await build('recap', 14, { store, config });
  const fresh = { store: createMemoryStore(), config: workspace() };
  installSeasonWithUpcomingWeek(9);
  try {
    const preview = await build('preview', 10, fresh);
    for (const [task, { context, prompt }] of Object.entries({ rankings: today, recap, preview })) {
      assert.equal('writtenAfterTheFact' in context, false, task);
      assert.equal(prompt.includes(AFTER_THE_FACT_HEADING), false, `${task}'s prompt has no after-the-fact section`);
      assert.doesNotMatch(prompt, /would go on to|written after the fact/i, task);
      assert.doesNotMatch(prompt, /<!--\s*(if|end if)/, task);
    }
  } finally {
    installSeason(14);
  }
});

/* ------------------------------------------- taxi squad and injured reserve */

const rosterSlotsEntry = (context) => context.unavailable.find((entry) => entry.field === 'rosterSlots');

test('a past week without saved slot lists says its roster list includes taxi and IR players', async () => {
  const { store, config } = await season;
  // Week 12 was backfilled, so it has no lists of its own.
  const { context } = await build('rankings', 12, { store, config });
  const entry = rosterSlotsEntry(context);
  assert.ok(entry, 'the rosterSlots entry is there');
  assert.match(entry.why, /includes any injured reserve players, and which ones is not known/);
  assert.match(entry.instruction, /Do not count a whole roster list as available depth/);
  assert.match(entry.instruction, /starter option/);
});

test('a backfilled capture saves no slot lists, and an old bundle without them still reads', async () => {
  const { store } = await season;
  assert.equal(store.loadRaw(SEASON, 12).slotLists, undefined);
  assert.equal(store.loadRaw(SEASON, 9).slotLists.length, 4, 'a live capture saves a list per roster');
  const old = structuredClone(store.loadRaw(SEASON, 9));
  delete old.slotLists;
  const rosters = normalizeWeek(old).rosters;
  assert.equal(rosters.length, 4);
  assert.equal('taxiIds' in rosters[0], false);
});

test("a week captured live saves each roster's taxi and reserve ids, and a later past-week edition splits the roster", async () => {
  const store = createMemoryStore();
  const config = workspace();
  installSeason(9, { slots: true });
  const live = await build('rankings', 9, { store, config });
  assert.deepEqual(
    store.loadRaw(SEASON, 9).slotLists.map(({ rosterId, taxiIds, reserveIds }) => [rosterId, taxiIds, reserveIds]),
    [[1, ['t1te'], []], [2, [], ['t2te']], [3, [], []], [4, [], []]],
  );
  // A current-week edition is unchanged: no rosterSlots entry.
  assert.equal(rosterSlotsEntry(live.context), undefined);
  installSeason(14, { slots: true });
  try {
    const past = await build('rankings', 9, { store, config });
    assert.equal(rosterSlotsEntry(past.context), undefined);
    const one = teamNamed(past.context, OLD_NAME);
    assert.equal(JSON.stringify(one.roster).includes('Gale Quarry'), false);
    assert.equal(JSON.stringify(one.taxiSquad).includes('Gale Quarry'), true);
    const two = teamNamed(past.context, 'Waiver Wire Wizards');
    assert.equal(JSON.stringify(two.roster).includes('Hask Rendle'), false);
    assert.equal(JSON.stringify(two.injuredReserve).includes('Hask Rendle'), true);
  } finally {
    installSeason(14);
  }
});
