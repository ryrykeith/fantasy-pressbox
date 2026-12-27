import test from 'node:test';
import assert from 'node:assert/strict';

import { buildRootingReport, LEFT_OUT_REASONS, weightsFromOrder } from '../src/rooting.mjs';
import { findManagerLeagues, leagueTeams, loadRootingReport } from '../src/providers.mjs';
import { createAccountClient } from '../src/sleeper/client.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import * as core from '../src/core/index.mjs';

// Every username, team, player and ID here is invented.

const BUILT_AT = '2026-12-20T17:00:00.000Z';
const ME = '900000000000000001';
const PRIVATE_KEYS = ['email', 'phone', 'real_name', 'token'];

const PLAYERS = {
  1001: { full_name: 'Avery Quill', position: 'QB', team: 'KC' },
  1002: { full_name: 'Bram Ostler', position: 'RB', team: 'DET' },
  1003: { full_name: 'Cato Wren', position: 'WR', team: 'MIA' },
  1004: { full_name: 'Dace Holloway', position: 'TE', team: 'SF' },
  1005: { full_name: 'Ezra Pell', position: 'WR', team: 'BUF' },
  1006: { full_name: 'Fenn Marlow', position: 'RB', team: 'PHI' },
};

/** A stub Sleeper client over in-memory raw shapes. `calls` records every request. */
function stubClient({ state = { season: '2026', week: 12 }, users = {}, userLeagues = {}, leagues = {}, players = PLAYERS } = {}) {
  const calls = [];
  const leagueOf = (id) => {
    const entry = leagues[id];
    if (entry?.fail) throw new Error('Sleeper returned HTTP 500');
    return entry ?? null;
  };
  return {
    calls,
    async state() {
      calls.push('state');
      return state;
    },
    async user(username) {
      calls.push(`user ${username}`);
      return users[username] ?? null;
    },
    async userLeagues(userId, season) {
      calls.push(`userLeagues ${userId} ${season}`);
      return userLeagues[userId] ?? [];
    },
    async league(id) {
      calls.push(`league ${id}`);
      return leagueOf(id)?.league ?? null;
    },
    async rosters(id) {
      calls.push(`rosters ${id}`);
      const entry = leagueOf(id);
      if (entry?.failRosters) throw new Error('Sleeper returned HTTP 500');
      return entry?.rosters ?? null;
    },
    async users(id) {
      calls.push(`users ${id}`);
      return leagueOf(id)?.users ?? null;
    },
    async matchups(id, week) {
      calls.push(`matchups ${id} ${week}`);
      return leagueOf(id)?.matchups?.[week] ?? [];
    },
    async winnersBracket(id) {
      calls.push(`winners ${id}`);
      return leagueOf(id)?.winners ?? null;
    },
    async losersBracket(id) {
      calls.push(`losers ${id}`);
      return leagueOf(id)?.losers ?? null;
    },
    async players() {
      calls.push('players');
      return players;
    },
  };
}

const roster = (rosterId, ownerId, extra = {}) => ({ roster_id: rosterId, owner_id: ownerId, settings: { wins: 0, losses: 0, ties: 0 }, ...extra });
const user = (userId, displayName, teamName) => ({ user_id: userId, display_name: displayName, metadata: { team_name: teamName } });
const entry = (rosterId, matchupId, starters) => ({ roster_id: rosterId, matchup_id: matchupId, starters, players: starters });

/** A two-team in-season league: me on roster 1 against roster 2. */
function headToHead({ id, name, mine, theirs, week = 12, settings = {}, status = 'in_season' }) {
  return {
    league: { league_id: id, name, status, settings: { playoff_week_start: 15, ...settings } },
    rosters: [roster(1, ME), roster(2, '900000000000000002')],
    users: [user(ME, 'quillfan', 'Quill Drivers'), user('900000000000000002', 'rivalry_ron', 'Ron Rockets')],
    matchups: { [week]: [entry(1, 1, mine), entry(2, 1, theirs)] },
  };
}

// ---------------------------------------------------------------- the score

/** buildRootingReport input for a set of `{ id, weight, mine, theirs }` leagues. */
function input(leagues, players = { 1001: { name: 'Avery Quill', position: 'QB', team: 'KC' } }) {
  return {
    season: '2026',
    week: 12,
    builtAt: BUILT_AT,
    players,
    leagues: leagues.map(({ id, weight, mine = [], theirs = [] }) => ({
      leagueId: id,
      name: `League ${id}`,
      weight,
      team: 'Quill Drivers',
      opponent: 'Ron Rockets',
      titleRace: null,
      starters: { mine, opponent: theirs },
    })),
  };
}

test('started by me at weights 3 and 2 and by an opponent at 4, a player scores 1 and is root for', () => {
  const report = buildRootingReport(
    input([
      { id: 'a', weight: 3, mine: ['1001'] },
      { id: 'b', weight: 2, mine: ['1001'] },
      { id: 'c', weight: 4, theirs: ['1001'] },
    ]),
  );
  assert.equal(report.players.for.length, 1);
  const [row] = report.players.for;
  assert.equal(row.score, 1);
  assert.equal(row.name, 'Avery Quill');
  assert.deepEqual(
    row.leagues.map(({ leagueId, side, weight }) => [leagueId, side, weight]),
    [['c', 'opponent', 4], ['a', 'mine', 3], ['b', 'mine', 2]],
  );
  assert.deepEqual(report.players.against, []);
  assert.deepEqual(report.players.neutral, []);
});

test('at 1 and 1 against 2 the player is neutral, with both sides listed', () => {
  const report = buildRootingReport(
    input([
      { id: 'a', weight: 1, mine: ['1001'] },
      { id: 'b', weight: 1, mine: ['1001'] },
      { id: 'c', weight: 2, theirs: ['1001'] },
    ]),
  );
  assert.equal(report.players.neutral.length, 1);
  const [row] = report.players.neutral;
  assert.equal(row.score, 0);
  assert.deepEqual(new Set(row.leagues.map((league) => league.side)), new Set(['mine', 'opponent']));
  assert.equal(row.leagues.length, 3);
});

test('a player only the opponent starts is root against; fractional weights that cancel are neutral', () => {
  const report = buildRootingReport(
    input([
      { id: 'a', weight: 0.1, mine: ['1002'] },
      { id: 'b', weight: 0.2, mine: ['1002'] },
      { id: 'c', weight: 0.3, theirs: ['1002', '1003'] },
    ], {}),
  );
  assert.deepEqual(report.players.neutral.map((row) => row.playerId), ['1002']);
  assert.deepEqual(report.players.against.map((row) => [row.playerId, row.score]), [['1003', -0.3]]);
  // A player the dictionary does not know is named as unknown, never guessed.
  assert.equal(report.players.against[0].name, 'Unknown player 1003');
});

test('rows are ordered by absolute score, then most leagues, then name, then playerId', () => {
  const players = {
    1001: { name: 'Zed', position: 'QB', team: 'KC' },
    1002: { name: 'Abe', position: 'RB', team: 'DET' },
    1003: { name: 'Abe', position: 'WR', team: 'MIA' },
    1004: { name: 'Moe', position: 'TE', team: 'SF' },
    1005: { name: 'Cy', position: 'WR', team: 'BUF' },
  };
  const report = buildRootingReport(
    input(
      [
        { id: 'a', weight: 3, mine: ['1005', '1004'], theirs: ['1006'] },
        { id: 'b', weight: 2, mine: ['1001', '1002', '1003', '1004'] },
        { id: 'c', weight: 1, mine: ['1001'], theirs: ['1004'] },
      ],
      players,
    ),
  );
  // 1004: 3 + 2 - 1 = 4. 1001: 2 + 1 = 3 in two leagues; 1005: 3 in one. 1002 and 1003 tie on
  // score, leagues and name, so playerId decides.
  assert.deepEqual(
    report.players.for.map((row) => [row.playerId, row.score]),
    [['1004', 4], ['1001', 3], ['1005', 3], ['1002', 2], ['1003', 2]],
  );
  assert.deepEqual(report.players.against.map((row) => row.playerId), ['1006']);
});

test('the same input gives deeply equal output whatever order the leagues or starters arrive in', () => {
  const leagues = [
    { id: 'a', weight: 3, mine: ['1001', '1002', '1003'], theirs: ['1004', '1005'] },
    { id: 'b', weight: 2, mine: ['1004', '1006'], theirs: ['1001', '1003'] },
    { id: 'c', weight: 1, mine: ['1005'], theirs: ['1002', '1006'] },
    { id: 'd', weight: 2, mine: ['1003'], theirs: ['1001'] },
  ];
  const players = Object.fromEntries(Object.entries(PLAYERS).map(([id, p]) => [id, { name: p.full_name, position: p.position, team: p.team }]));
  const first = buildRootingReport(input(leagues, players));
  const shuffled = [...leagues].reverse().map((league) => ({
    ...league,
    mine: [...league.mine].reverse(),
    theirs: [...league.theirs].reverse(),
  }));
  const ignoredA = { leagueId: 'x', name: 'League x', weight: 0 };
  const ignoredB = { leagueId: 'y', name: 'League y', weight: 0 };
  const withIgnoredFirst = input(shuffled, players);
  withIgnoredFirst.leagues.unshift(ignoredB, ignoredA);
  const withIgnoredLast = input(leagues, players);
  withIgnoredLast.leagues.push(ignoredA, ignoredB);
  assert.deepEqual(buildRootingReport(input(shuffled, players)), first);
  assert.deepEqual(buildRootingReport(withIgnoredFirst), buildRootingReport(withIgnoredLast));
  // And twice over the same input.
  assert.deepEqual(buildRootingReport(input(leagues, players)), first);
});

test('empty slots and repeated ids are not starters', () => {
  const report = buildRootingReport(input([{ id: 'a', weight: 2, mine: ['1001', '1001', null] }]));
  assert.deepEqual(report.players.for.map((row) => [row.playerId, row.score]), [['1001', 2]]);
});

test("Sleeper's empty-slot id 0 is never a starter", async () => {
  const client = stubClient({ leagues: { a: headToHead({ id: 'a', name: 'Quill Cup', mine: ['0', '1001'], theirs: ['0'] }) } });
  const report = await loadRootingReport({ client, builtAt: BUILT_AT, leagues: [{ leagueId: 'a', rosterId: 1, weight: 1 }] });
  assert.deepEqual(report.players, {
    for: [{ playerId: '1001', name: 'Avery Quill', position: 'QB', team: 'KC', score: 1, leagues: [{ leagueId: 'a', name: 'Quill Cup', side: 'mine', weight: 1 }] }],
    against: [],
    neutral: [],
  });
});

test('a weight must be a finite number of 0 or more, and 0 leaves the league out as ignored', () => {
  for (const weight of [-1, Number.NaN, Infinity, '3', null]) {
    assert.throws(() => buildRootingReport(input([{ id: 'a', weight, mine: ['1001'] }])), /weight must be a number of 0 or more/);
  }
  const report = buildRootingReport(input([{ id: 'a', weight: 0, mine: ['1001'] }]));
  assert.deepEqual(report.leagues, []);
  assert.deepEqual(report.leftOut, [{ leagueId: 'a', name: 'League a', reason: LEFT_OUT_REASONS.ignored, code: 'ignored' }]);
  assert.deepEqual(report.players, { for: [], against: [], neutral: [] });
});

test('weightsFromOrder gives n leagues n, n - 1 ... 1, and refuses a repeat', () => {
  assert.deepEqual([...weightsFromOrder(['a', 'b', 'c'])], [['a', 3], ['b', 2], ['c', 1]]);
  assert.deepEqual([...weightsFromOrder([])], []);
  assert.throws(() => weightsFromOrder(['a', 'b', 'a']), /listed twice/);
});

test('every reason is a plain sentence', () => {
  for (const [code, reason] of Object.entries(LEFT_OUT_REASONS)) {
    assert.match(reason, /^[A-Z].*\.$/, code);
  }
});

test('every reason is written to the person whose report it is, never about them', () => {
  for (const [code, reason] of Object.entries(LEFT_OUT_REASONS)) {
    assert.doesNotMatch(reason, /\b(they|their|them)\b/i, code);
  }
  assert.equal(LEFT_OUT_REASONS['no-team'], 'You have no team in this league.');
  assert.equal(LEFT_OUT_REASONS['no-lineup'], 'Your lineup for this week is empty.');
  assert.match(LEFT_OUT_REASONS['wrong-season'], /another season.*this season's league ID/);
});

// ---------------------------------------------------------- the account

function accountClient() {
  return stubClient({
    users: {
      quillfan: {
        user_id: ME,
        display_name: 'QuillFan',
        email: 'nobody@example.invalid',
        phone: '+10000000000',
        real_name: 'Invented Person',
        token: 'not-a-real-token',
      },
    },
    userLeagues: {
      [ME]: [
        { league_id: '700000000000000001', name: 'Quill Cup', status: 'in_season', settings: {}, total_rosters: 2 },
        { league_id: '700000000000000002', name: 'Co-owned Club', status: 'in_season', settings: {}, total_rosters: 2 },
        { league_id: '700000000000000003', name: 'Draft Day Soon', status: 'pre_draft', settings: {}, total_rosters: 2 },
        { league_id: '700000000000000004', name: 'Best Ball Bash', status: 'in_season', settings: { best_ball: 1 }, total_rosters: 2 },
        { league_id: '700000000000000005', name: 'Left Behind', status: 'in_season', settings: {}, total_rosters: 2 },
        { league_id: '700000000000000006', name: 'Broken League', status: 'in_season', settings: {}, total_rosters: 10 },
      ],
    },
    leagues: {
      '700000000000000001': { rosters: [roster(1, ME), roster(2, '9')] },
      '700000000000000002': { rosters: [roster(1, '9'), roster(4, '8', { co_owners: [ME] })] },
      '700000000000000003': { rosters: [roster(1, ME), roster(2, '9')] },
      '700000000000000004': { rosters: [roster(1, ME), roster(2, '9')] },
      '700000000000000005': { rosters: [roster(1, null), roster(2, '9')] },
      '700000000000000006': { failRosters: true },
    },
  });
}

test('findManagerLeagues lists the leagues with the roster owned or co-owned and why any cannot count', async () => {
  const client = accountClient();
  const found = await findManagerLeagues({ username: 'quillfan', client });
  assert.deepEqual(found.account, { userId: ME, displayName: 'QuillFan' });
  assert.equal(found.season, '2026');
  assert.equal(found.week, 12);
  assert.deepEqual(
    found.leagues.map(({ leagueId, rosterId, canCount, code, teams }) => [leagueId.slice(-1), rosterId, canCount, code, teams]),
    [
      ['1', 1, true, null, 2],
      ['2', 4, true, null, 2],
      ['3', 1, false, 'not-started', 2],
      ['4', 1, true, null, 2],
      ['5', null, false, 'no-team', 2],
      ['6', null, false, 'unreadable', 10],
    ],
  );
  for (const league of found.leagues) {
    assert.equal(league.reason, league.code ? LEFT_OUT_REASONS[league.code] : null);
  }
  assert.ok(client.calls.includes(`userLeagues ${ME} 2026`));
});

test('nothing findManagerLeagues returns holds a private field of the Sleeper user', async () => {
  const found = await findManagerLeagues({ username: 'quillfan', client: accountClient() });
  const keys = [];
  JSON.stringify(found, (key, value) => {
    keys.push(key);
    return value;
  });
  for (const key of PRIVATE_KEYS) assert.ok(!keys.includes(key), key);
  const text = JSON.stringify(found);
  for (const value of ['nobody@example.invalid', '+10000000000', 'Invented Person', 'not-a-real-token']) {
    assert.ok(!text.includes(value), value);
  }
});

test('an unknown username throws a message naming it', async () => {
  await assert.rejects(
    findManagerLeagues({ username: 'nosuchmanager', client: accountClient() }),
    (error) => error.message.includes('"nosuchmanager"') && !/email|token/.test(error.message),
  );
  await assert.rejects(findManagerLeagues({ username: '  ', client: accountClient() }), /username is needed/);
});

test('the account client encodes the username and reads Sleeper null as not found', async () => {
  const original = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const body = String(url).endsWith('/state/nfl') ? '{"season":"2026","week":12}' : 'null';
    return new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    await assert.rejects(findManagerLeagues({ username: 'a b/c?d', client: createAccountClient() }), /"a b\/c\?d"/);
  } finally {
    globalThis.fetch = original;
  }
  assert.ok(asked.includes('https://api.sleeper.app/v1/user/a%20b%2Fc%3Fd'), asked.join('\n'));
});

test('leagueTeams lists a league\'s teams and refuses an unknown league', async () => {
  const client = stubClient({ leagues: { '700000000000000001': headToHead({ id: '700000000000000001', name: 'Quill Cup', mine: [], theirs: [] }) } });
  assert.deepEqual(await leagueTeams({ leagueId: '700000000000000001', client }), {
    leagueId: '700000000000000001',
    name: 'Quill Cup',
    season: null, // the league does not say
    teams: [
      { rosterId: 1, team: 'Quill Drivers', manager: 'quillfan' },
      { rosterId: 2, team: 'Ron Rockets', manager: 'rivalry_ron' },
    ],
  });
  await assert.rejects(leagueTeams({ leagueId: '799999999999999999', client }), /"799999999999999999"/);
});

test('leagueTeams gives the league\'s own season, and an unknown league or username has a code', async () => {
  const past = headToHead({ id: '700000000000000009', name: 'Quill Cup', mine: [], theirs: [] });
  past.league.season = 2025;
  past.league.status = 'complete';
  const client = stubClient({ leagues: { '700000000000000009': past } });
  assert.equal((await leagueTeams({ leagueId: '700000000000000009', client })).season, '2025');
  await assert.rejects(leagueTeams({ leagueId: '799999999999999999', client }), (error) => {
    assert.equal(error.code, 'unknown-league');
    assert.equal(error.message, 'Sleeper has no league with ID "799999999999999999".');
    return true;
  });
  await assert.rejects(findManagerLeagues({ username: 'nosuchmanager', client: accountClient() }), (error) => {
    assert.equal(error.code, 'unknown-username');
    assert.equal(error.message, 'Sleeper has no user called "nosuchmanager". Check the spelling of the username.');
    return true;
  });
});

test('a league from another season is left out as wrong-season, with nothing more read for it', async () => {
  const past = headToHead({ id: 'p', name: 'Quill Cup 2025', mine: ['1004'], theirs: ['1005'] });
  past.league.season = '2025';
  past.league.status = 'complete';
  const pastIgnored = headToHead({ id: 'q', name: 'Old Ignored', mine: ['1004'], theirs: [] });
  pastIgnored.league.season = '2025';
  const pastDrafting = headToHead({ id: 'd', name: 'Old Draft', mine: [], theirs: [], status: 'drafting' });
  pastDrafting.league.season = '2025';
  const current = headToHead({ id: 'a', name: 'Quill Cup', mine: ['1001'], theirs: ['1002'] });
  current.league.season = '2026';
  const client = stubClient({ leagues: { p: past, q: pastIgnored, d: pastDrafting, a: current, n: headToHead({ id: 'n', name: 'No Season', mine: ['1003'], theirs: [] }) } });
  const report = await loadRootingReport({
    client,
    builtAt: BUILT_AT,
    leagues: [
      { leagueId: 'p', rosterId: 1, weight: 4 },
      { leagueId: 'q', rosterId: 1, weight: 0 },
      { leagueId: 'd', rosterId: null, weight: 1 },
      { leagueId: 'a', rosterId: 1, weight: 2 },
      { leagueId: 'n', rosterId: 1, weight: 1 },
    ],
  });
  assert.deepEqual(report.leagues.map((league) => league.leagueId), ['a', 'n']);
  const codes = Object.fromEntries(report.leftOut.map((league) => [league.leagueId, league.code]));
  assert.deepEqual(codes, { p: 'wrong-season', d: 'wrong-season', q: 'ignored' });
  assert.equal(report.leftOut.find((league) => league.leagueId === 'p').reason, LEFT_OUT_REASONS['wrong-season']);
  assert.equal(report.leftOut.find((league) => league.leagueId === 'p').name, 'Quill Cup 2025');
  for (const id of ['p', 'd', 'q']) {
    assert.deepEqual(client.calls.filter((call) => new RegExp(` ${id}( |$)`).test(call)), [`league ${id}`], id);
  }
  assert.deepEqual(report.players.for.map((row) => row.playerId).sort(), ['1001', '1003']);
  assert.ok(!report.players.for.concat(report.players.against).some((row) => row.playerId === '1004'));
});

test('when Sleeper does not say the season, a league with a season is read as before', async () => {
  const league = headToHead({ id: 'p', name: 'Quill Cup', mine: ['1001'], theirs: [] });
  league.league.season = '2025';
  const client = stubClient({ state: { week: 12 }, leagues: { p: league } });
  const report = await loadRootingReport({ client, builtAt: BUILT_AT, leagues: [{ leagueId: 'p', rosterId: 1, weight: 1 }] });
  assert.deepEqual(report.leagues.map((entry) => entry.leagueId), ['p']);
});

/** Runs `fn` with setTimeout mocked, ticking until it settles, so getJson's retry waits cost nothing. */
async function withoutWaiting(t, fn) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let settled = false;
  const run = fn().finally(() => {
    settled = true;
  });
  while (!settled) {
    await new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(5000);
  }
  t.mock.timers.reset();
  return run;
}

/** Points global fetch at `answer(attempt)` for the length of `fn`. */
async function withFetch(answer, fn) {
  const original = globalThis.fetch;
  let attempt = 0;
  globalThis.fetch = async () => answer(attempt++);
  try {
    return await fn();
  } finally {
    globalThis.fetch = original;
  }
}

const status = (code) => new Response('{}', { status: code, headers: { 'content-type': 'application/json' } });

test('Sleeper answering 429 every time throws code rate-limited and status 429, the message unchanged', async (t) => {
  await withFetch(
    () => status(429),
    () =>
      withoutWaiting(t, () =>
        assert.rejects(createAccountClient().state(), (error) => {
          assert.equal(error.code, 'rate-limited');
          assert.equal(error.status, 429);
          assert.match(error.message, /^Could not reach Sleeper \(https:\/\/api\.sleeper\.app\/v1\/state\/nfl\)\. Check your internet connection\. Sleeper rate-limited this request \(HTTP 429\)\.$/);
          return true;
        }),
      ),
  );
});

test('no answer at all throws code unreachable and no status', async (t) => {
  await withFetch(
    () => {
      throw new TypeError('fetch failed');
    },
    () =>
      withoutWaiting(t, () =>
        assert.rejects(createAccountClient().league('700000000000000001'), (error) => {
          assert.equal(error.code, 'unreachable');
          assert.equal(error.status, undefined);
          assert.match(error.message, /^Could not reach Sleeper .*Check your internet connection\. fetch failed$/);
          return true;
        }),
      ),
  );
});

test('an HTTP error answer such as 503 has its status and no code', async (t) => {
  await withFetch(
    () => status(503),
    () =>
      withoutWaiting(t, () =>
        assert.rejects(createAccountClient().rosters('700000000000000001'), (error) => {
          assert.equal(error.status, 503);
          assert.equal(error.code, undefined);
          assert.match(error.message, /Sleeper returned HTTP 503/);
          return true;
        }),
      ),
  );
});

test('a 429 that turns into a 503 is not rate-limited, and a 429 then no answer is', async (t) => {
  await withFetch(
    (attempt) => status(attempt === 0 ? 429 : 503),
    () => withoutWaiting(t, () => assert.rejects(createAccountClient().state(), (error) => error.status === 503 && error.code === undefined)),
  );
  await withFetch(
    (attempt) => {
      if (attempt === 0) return status(429);
      throw new TypeError('fetch failed');
    },
    () => withoutWaiting(t, () => assert.rejects(createAccountClient().state(), (error) => error.code === 'rate-limited' && error.status === 429)),
  );
});

// ---------------------------------------------------------- loading a week

test('loadRootingReport counts what it can and leaves every other league out with its reason', async () => {
  const guillotine = headToHead({ id: 'g', name: 'Chopping Block', mine: ['1005'], theirs: [] });
  guillotine.matchups[12] = [entry(1, 1, ['1005']), entry(2, 2, ['1006'])];
  const bye = headToHead({ id: 'y', name: 'Bye Bay', mine: ['1005'], theirs: [] });
  bye.matchups[12] = [entry(1, null, ['1005']), entry(2, null, ['1006'])];
  const bestBallBye = headToHead({ id: 'bb', name: 'Best Ball Bash', mine: ['1004'], theirs: [], settings: { best_ball: 1 } });
  bestBallBye.matchups[12] = [entry(1, null, ['1004']), entry(2, null, ['1006'])];
  const noLineup = headToHead({ id: 'l', name: 'Empty Bench', mine: ['0', '0'], theirs: ['1005'] });
  const notMine = headToHead({ id: 'm', name: 'Missing Me', mine: ['1005'], theirs: [] });
  const client = stubClient({
    leagues: {
      a: headToHead({ id: 'a', name: 'Quill Cup', mine: ['1001', '1002'], theirs: ['1003'] }),
      b: headToHead({ id: 'b', name: 'Second Shelf', mine: ['1003'], theirs: ['1001', '0'] }),
      i: headToHead({ id: 'i', name: 'Ignored Inn', mine: ['1004'], theirs: [] }),
      s: headToHead({ id: 's', name: 'Draft Day Soon', mine: ['1004'], theirs: [], status: 'drafting' }),
      bb: bestBallBye,
      g: guillotine,
      y: bye,
      l: noLineup,
      m: notMine,
      x: { fail: true },
    },
  });
  const cache = createMemoryPlayerCache();
  const report = await loadRootingReport({
    client,
    playerCache: cache,
    builtAt: BUILT_AT,
    leagues: [
      { leagueId: 'x', rosterId: 1, weight: 9 },
      { leagueId: 'a', rosterId: 1, weight: 3 },
      { leagueId: 'b', rosterId: 1, weight: 2 },
      { leagueId: 'i', rosterId: 1, weight: 0 },
      { leagueId: 's', rosterId: 1, weight: 1 },
      { leagueId: 'bb', rosterId: 1, weight: 1 },
      { leagueId: 'g', rosterId: 1, weight: 1 },
      { leagueId: 'y', rosterId: 1, weight: 1 },
      { leagueId: 'l', rosterId: 1, weight: 1 },
      { leagueId: 'm', rosterId: 7, weight: 1 },
      { leagueId: 'nt', rosterId: null, weight: 1 },
    ],
  });
  assert.equal(report.season, '2026');
  assert.equal(report.week, 12);
  assert.equal(report.builtAt, BUILT_AT);

  assert.deepEqual(report.leagues, [
    { leagueId: 'a', name: 'Quill Cup', weight: 3, team: 'Quill Drivers', opponent: 'Ron Rockets', titleRace: null },
    { leagueId: 'b', name: 'Second Shelf', weight: 2, team: 'Quill Drivers', opponent: 'Ron Rockets', titleRace: null },
  ]);
  const reasons = Object.fromEntries(report.leftOut.map((league) => [league.leagueId, league.code]));
  assert.deepEqual(reasons, {
    x: 'unreadable',
    bb: 'no-opponent',
    g: 'no-opponent',
    l: 'no-lineup',
    m: 'no-team',
    nt: 'unreadable', // no such league: Sleeper's 404 is null
    s: 'not-started',
    y: 'no-opponent',
    i: 'ignored',
  });
  for (const league of report.leftOut) assert.equal(league.reason, LEFT_OUT_REASONS[league.code]);
  assert.equal(report.leftOut.find((league) => league.leagueId === 'i').name, 'Ignored Inn');

  // 1001: +3 in a, -2 in b. 1002: +3. 1003: -3 in a, +2 in b.
  assert.deepEqual(report.players.for.map((row) => [row.name, row.position, row.team, row.score]), [
    ['Bram Ostler', 'RB', 'DET', 3],
    ['Avery Quill', 'QB', 'KC', 1],
  ]);
  assert.deepEqual(report.players.against.map((row) => [row.name, row.score]), [['Cato Wren', -1]]);

  // An ignored league is read for its name only; the player list is fetched once.
  assert.deepEqual(client.calls.filter((call) => / i( |$)/.test(call)), ['league i']);
  assert.equal(client.calls.filter((call) => call === 'players').length, 1);
  assert.ok(await cache.get('players-nfl'));
});

test('a league with no team of theirs is left out, and a failed league leaves the others in', async () => {
  const client = stubClient({
    leagues: {
      a: headToHead({ id: 'a', name: 'Quill Cup', mine: ['1001'], theirs: ['1002'] }),
      x: { fail: true },
    },
  });
  const report = await loadRootingReport({
    client,
    builtAt: BUILT_AT,
    leagues: [
      { leagueId: 'x', rosterId: 1, weight: 2 },
      { leagueId: 'a', rosterId: 1, weight: 1 },
    ],
  });
  assert.deepEqual(report.leagues.map((league) => league.leagueId), ['a']);
  assert.deepEqual(report.leftOut.map((league) => [league.leagueId, league.code]), [['x', 'unreadable']]);
  assert.deepEqual(report.players.for.map((row) => row.playerId), ['1001']);
});

test('the player list comes from the cache when it is fresh', async () => {
  const cache = createMemoryPlayerCache();
  await cache.set('players-nfl', PLAYERS);
  const client = stubClient({ leagues: { a: headToHead({ id: 'a', name: 'Quill Cup', mine: ['1001'], theirs: [] }) } });
  const report = await loadRootingReport({ client, playerCache: cache, builtAt: BUILT_AT, leagues: [{ leagueId: 'a', rosterId: 1, weight: 1 }] });
  assert.equal(report.players.for[0].name, 'Avery Quill');
  assert.ok(!client.calls.includes('players'));
});

test('loadRootingReport refuses bad league lists before reading anything', async () => {
  const client = stubClient();
  await assert.rejects(loadRootingReport({ client, leagues: [] }), /at least one league/);
  await assert.rejects(loadRootingReport({ client, leagues: [{ leagueId: 'a', rosterId: 1, weight: -1 }] }), /League a's weight/);
  await assert.rejects(
    loadRootingReport({ client, leagues: [{ leagueId: 'a', rosterId: 1, weight: 1 }, { leagueId: 'a', rosterId: 1, weight: 2 }] }),
    /listed twice/,
  );
  await assert.rejects(loadRootingReport({ client, week: 0, leagues: [{ leagueId: 'a', rosterId: 1, weight: 1 }] }), /week/);
  assert.deepEqual(client.calls, []);
});

test('in a playoff week titleRace says whether the team can still win the title, and the league still counts', async () => {
  const playoff = (id, name) => ({
    league: {
      league_id: id,
      name,
      status: 'in_season',
      settings: { playoff_week_start: 15, playoff_teams: 4, playoff_round_type: 0 },
    },
    rosters: [1, 2, 3, 4, 5, 6].map((rosterId) => roster(rosterId, rosterId === 1 || rosterId === 5 ? ME : `9${rosterId}`)),
    users: [user(ME, 'quillfan', 'Quill Drivers')],
    matchups: {
      15: [
        entry(1, 1, ['1001']),
        entry(4, 1, ['1002']),
        entry(2, 2, ['1003']),
        entry(3, 2, ['1004']),
        entry(5, 3, ['1005']),
        entry(6, 3, ['1006']),
      ],
    },
    winners: [
      { r: 1, m: 1, t1: 1, t2: 4 },
      { r: 1, m: 2, t1: 2, t2: 3 },
      { r: 2, m: 3, t1: null, t2: null, t1_from: { w: 1 }, t2_from: { w: 2 }, p: 1 },
      { r: 2, m: 4, t1: null, t2: null, t1_from: { l: 1 }, t2_from: { l: 2 }, p: 3 },
    ],
    losers: [{ r: 1, m: 1, t1: 5, t2: 6 }],
  });
  const client = stubClient({ state: { season: '2026', week: 15 }, leagues: { p: playoff('p', 'Playoff Pit'), q: playoff('q', 'Consolation Cove') } });
  const report = await loadRootingReport({
    client,
    builtAt: BUILT_AT,
    leagues: [
      { leagueId: 'p', rosterId: 1, weight: 2 },
      { leagueId: 'q', rosterId: 5, weight: 1 },
    ],
  });
  assert.equal(report.week, 15);
  assert.deepEqual(report.leagues.map((league) => [league.leagueId, league.titleRace]), [['p', true], ['q', false]]);
  assert.deepEqual(report.leftOut, []);
});

// -------------------------------------------------------------- best ball

/**
 * A best ball league, me on roster 1 against roster 2. `starters` is what
 * Sleeper sends until a week settles: a placeholder, here every slot empty.
 */
function bestBall({ id, name, mine, theirs, starters = ['0', '0'], slots = ['RB', 'FLEX', 'BN'], myRoster = {}, theirRoster = {}, settings = {} }) {
  const league = headToHead({ id, name, mine: starters, theirs: starters, settings: { best_ball: 1, ...settings } });
  league.league.roster_positions = slots;
  league.rosters = [roster(1, ME, myRoster), roster(2, '900000000000000002', theirRoster)];
  league.matchups[12][0].players = mine;
  league.matchups[12][1].players = theirs;
  return league;
}

/** The report over a client's leagues, me on roster 1 in each, from `{ [leagueId]: weight }`. */
const load = (client, weights) =>
  loadRootingReport({ client, builtAt: BUILT_AT, leagues: Object.entries(weights).map(([leagueId, weight]) => ({ leagueId, rosterId: 1, weight })) });

const scores = (rows) => rows.map((row) => [row.playerId, row.score]);

test('in a best ball league every rostered player who can fill a slot counts, on both sides, at full weight', async () => {
  // 1001 is a quarterback, and the league starts none.
  const client = stubClient({ leagues: { b: bestBall({ id: 'b', name: 'Best Ball Bash', mine: ['1001', '1002', '1003'], theirs: ['1004', '1005'] }) } });
  const report = await load(client, { b: 4 });
  assert.deepEqual(scores(report.players.for), [['1002', 4], ['1003', 4]]);
  assert.deepEqual(scores(report.players.against), [['1004', -4], ['1005', -4]]);
  assert.deepEqual(report.leagues, [
    { leagueId: 'b', name: 'Best Ball Bash', weight: 4, team: 'Quill Drivers', opponent: 'Ron Rockets', titleRace: null, bestBall: true },
  ]);
  assert.deepEqual(report.players.for[0].leagues, [{ leagueId: 'b', name: 'Best Ball Bash', side: 'mine', weight: 4, bestBall: true }]);
  assert.equal(client.calls.filter((call) => call === 'players').length, 1);
});

test("Sleeper's starters list changes nothing in a best ball league, even a settled one", async () => {
  const reportWith = (starters) =>
    load(stubClient({ leagues: { b: bestBall({ id: 'b', name: 'Best Ball Bash', mine: ['1002', '1003'], theirs: ['1004'], starters }) } }), { b: 1 });
  const placeholder = await reportWith(['0', '0']);
  assert.deepEqual(scores(placeholder.players.for), [['1002', 1], ['1003', 1]]);
  assert.deepEqual(await reportWith(['1002', '1006']), placeholder);
  assert.deepEqual(await reportWith([]), placeholder);
});

test('a best ball player counts by every position Sleeper lists for him, not only his main one', async () => {
  const players = { ...PLAYERS, 1007: { full_name: 'Gale Thorne', position: 'DB', fantasy_positions: ['DB', 'WR'], team: 'NYJ' } };
  const client = stubClient({ players, leagues: { b: bestBall({ id: 'b', name: 'Best Ball Bash', mine: ['1007'], theirs: [] }) } });
  const [row] = (await load(client, { b: 1 })).players.for;
  assert.deepEqual([row.playerId, row.position], ['1007', 'DB']);
});

test('best ball reserve and taxi players are left out on both sides', async () => {
  const league = bestBall({
    id: 'b',
    name: 'Best Ball Bash',
    mine: ['1002', '1003', '1004'],
    theirs: ['1005', '1006'],
    myRoster: { reserve: ['1003'], taxi: ['1004'] },
    theirRoster: { reserve: ['1006'] },
  });
  const report = await load(stubClient({ leagues: { b: league } }), { b: 1 });
  assert.deepEqual(scores(report.players.for), [['1002', 1]]);
  assert.deepEqual(scores(report.players.against), [['1005', -1]]);
});

test('a player rostered in best ball and faced in an ordinary league nets out', async () => {
  const client = stubClient({
    leagues: {
      b: bestBall({ id: 'b', name: 'Best Ball Bash', mine: ['1003'], theirs: [] }),
      a: headToHead({ id: 'a', name: 'Quill Cup', mine: ['1001'], theirs: ['1003'] }),
    },
  });
  const report = await load(client, { b: 2, a: 2 });
  assert.deepEqual(scores(report.players.neutral), [['1003', 0]]);
  assert.deepEqual(report.players.neutral[0].leagues, [
    { leagueId: 'b', name: 'Best Ball Bash', side: 'mine', weight: 2, bestBall: true },
    { leagueId: 'a', name: 'Quill Cup', side: 'opponent', weight: 2 },
  ]);
});

test('a best ball league is left out for the reasons any league is, and with nobody usable as no-players', async () => {
  const alone = bestBall({ id: 'o', name: 'Chopped Ball', mine: ['1002'], theirs: ['1003'] });
  alone.matchups[12][1].matchup_id = 2;
  const drafting = bestBall({ id: 'd', name: 'Draft Day Soon', mine: ['1002'], theirs: [] });
  drafting.league.status = 'drafting';
  const past = bestBall({ id: 'p', name: 'Old Bash', mine: ['1002'], theirs: [] });
  past.league.season = '2025';
  const client = stubClient({
    leagues: {
      o: alone,
      d: drafting,
      p: past,
      e: bestBall({ id: 'e', name: 'Empty Bash', mine: [], theirs: ['1003'] }),
      q: bestBall({ id: 'q', name: 'Quarterbacks Only', mine: ['1001'], theirs: ['1003'] }),
      n: bestBall({ id: 'n', name: 'Slots Not Sent', mine: ['1002'], theirs: ['1003'], slots: null }),
      i: bestBall({ id: 'i', name: 'Ignored Bash', mine: ['1002'], theirs: ['1003'] }),
    },
  });
  const report = await load(client, { o: 1, d: 1, p: 1, e: 1, q: 1, n: 1, i: 0 });
  assert.deepEqual(report.leagues, []);
  assert.deepEqual(Object.fromEntries(report.leftOut.map((league) => [league.leagueId, league.code])), {
    o: 'no-opponent',
    d: 'not-started',
    p: 'wrong-season',
    e: 'no-players',
    q: 'no-players',
    n: 'unreadable',
    i: 'ignored',
  });
  assert.deepEqual(report.players, { for: [], against: [], neutral: [] });
});

test('titleRace is read for a best ball league with playoffs too', async () => {
  const league = bestBall({
    id: 'b',
    name: 'Best Ball Bash',
    mine: ['1002'],
    theirs: ['1003'],
    settings: { playoff_week_start: 12, playoff_teams: 2, playoff_round_type: 0 },
  });
  league.winners = [{ r: 1, m: 1, t1: 1, t2: 2, p: 1 }];
  league.losers = [];
  const report = await load(stubClient({ leagues: { b: league } }), { b: 1 });
  assert.deepEqual(report.leagues.map((entry) => [entry.titleRace, entry.bestBall]), [[true, true]]);
});

test('at equal scores a player who starts in an ordinary league comes before one only on best ball rosters', () => {
  const data = input(
    [
      { id: 'a', weight: 3, mine: ['1005'], theirs: ['1006'] },
      { id: 'b', weight: 2, mine: ['1002', '1003'], theirs: ['1004'] },
      { id: 'c', weight: 1, mine: ['1002'], theirs: ['1004'] },
    ],
    {
      1002: { name: 'Abe', position: 'RB', team: 'DET' },
      1003: { name: 'Bo', position: 'WR', team: 'MIA' },
      1004: { name: 'Cy', position: 'TE', team: 'SF' },
      1005: { name: 'Zed', position: 'WR', team: 'BUF' },
      1006: { name: 'Zoe', position: 'RB', team: 'PHI' },
    },
  );
  data.leagues[1].bestBall = true;
  data.leagues[2].bestBall = true;
  const { players } = buildRootingReport(data);
  // Abe and Cy have more leagues and earlier names, but only on best ball rosters.
  assert.deepEqual(scores(players.for), [['1005', 3], ['1002', 3], ['1003', 2]]);
  assert.deepEqual(scores(players.against), [['1006', -3], ['1004', -3]]);
});

test('an account with no best ball league gets the same report, byte for byte, as before they counted', async () => {
  // Printed by the code as it was before best ball leagues counted, over these same leagues.
  const before =
    '{"season":"2026","week":12,"builtAt":"2026-12-20T17:00:00.000Z","leagues":[' +
    '{"leagueId":"a","name":"Quill Cup","weight":3,"team":"Quill Drivers","opponent":"Ron Rockets","titleRace":null},' +
    '{"leagueId":"b","name":"Second Shelf","weight":2,"team":"Quill Drivers","opponent":"Ron Rockets","titleRace":null}],' +
    '"leftOut":[{"leagueId":"e","name":"Empty Bench","reason":"Your lineup for this week is empty.","code":"no-lineup"}],' +
    '"players":{"for":[' +
    '{"playerId":"1002","name":"Bram Ostler","position":"RB","team":"DET","score":3,"leagues":[{"leagueId":"a","name":"Quill Cup","side":"mine","weight":3}]},' +
    '{"playerId":"1001","name":"Avery Quill","position":"QB","team":"KC","score":1,"leagues":[{"leagueId":"a","name":"Quill Cup","side":"mine","weight":3},{"leagueId":"b","name":"Second Shelf","side":"opponent","weight":2}]}],' +
    '"against":[{"playerId":"1003","name":"Cato Wren","position":"WR","team":"MIA","score":-1,"leagues":[{"leagueId":"a","name":"Quill Cup","side":"opponent","weight":3},{"leagueId":"b","name":"Second Shelf","side":"mine","weight":2}]}],' +
    '"neutral":[]}}';
  const benched = headToHead({ id: 'a', name: 'Quill Cup', mine: ['1001', '1002'], theirs: ['1003'] });
  benched.matchups[12][0].players = ['1001', '1002', '1004'];
  const client = stubClient({
    leagues: {
      a: benched,
      b: headToHead({ id: 'b', name: 'Second Shelf', mine: ['1003'], theirs: ['1001', '0'], settings: { best_ball: 0 } }),
      e: headToHead({ id: 'e', name: 'Empty Bench', mine: ['0'], theirs: ['1001'] }),
    },
  });
  assert.equal(JSON.stringify(await load(client, { a: 3, b: 2, e: 1 })), before);
});

test('the report is built from the core entry with no AI call and no prompt', () => {
  for (const name of ['weightsFromOrder', 'buildRootingReport', 'findManagerLeagues', 'leagueTeams', 'loadRootingReport']) {
    assert.equal(typeof core[name], 'function', name);
  }
  assert.equal(core.buildRootingReport, buildRootingReport);
  assert.equal(core.loadRootingReport, loadRootingReport);
});
