import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT, loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { nflTeamsOnBye } from '../src/pipeline.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';

/**
 * The starting lineups a preview names its players from, built end to end on
 * an invented four-team Sleeper league served by a fake API. Week 5 is the
 * current week; in the shipped 2026 table CAR is off in week 5 and BUF is not.
 */

const LEAGUE_ID = '000000000000000000';
const BASE = 'https://api.sleeper.app/v1';
const SLOTS = ['QB', 'RB', 'WR', 'FLEX'];
const TEAM_NAMES = ['Sunday Scaries', 'Bench Mob', 'Punt Intended', 'Sack Lunch'];

const PLAYERS = {
  q1: { full_name: 'Quill Ashby', position: 'QB', team: 'BUF', injury_status: 'Questionable' },
  r1: { full_name: 'Uri Ellwood', position: 'RB', team: 'CAR' },
  w1: { full_name: 'Yarrow Ingle', position: 'WR', team: 'BUF' },
  b1: { full_name: 'Benched Barlow', position: 'WR', team: 'BUF' },
  q2: { full_name: 'Rook Bellamy', position: 'QB', team: 'BUF', injury_status: 'Out' },
  r2: { full_name: 'Vance Fairleigh', position: 'RB', team: 'BUF' },
  w2: { full_name: 'Zeb Jessop', position: 'WR', team: null },
  f2: { full_name: 'Dov Nettle', position: 'WR', team: 'BUF' },
  q3: { full_name: 'Sable Corwin', position: 'QB', team: 'BUF' },
};

/** Roster 3 has emptied every slot, and roster 4 lists no starters at all. */
const STARTERS = { 1: ['q1', 'r1', 'w1', '0'], 2: ['q2', 'r2', 'w2', 'f2'], 3: ['0', '0', '0', '0'], 4: [] };
const ROSTERED = { 1: ['q1', 'r1', 'w1', 'b1'], 2: ['q2', 'r2', 'w2', 'f2'], 3: ['q3'], 4: [] };

function installLeague({ season = '2026', lastScored = 4, points = () => 0 } = {}) {
  const league = `/league/${LEAGUE_ID}`;
  const matchups = (week) =>
    [1, 2, 3, 4].map((id) => ({
      roster_id: id,
      matchup_id: id <= 2 ? 1 : 2,
      points: week <= 4 ? 100 + id : STARTERS[id].reduce((sum, player) => sum + points(player), 0),
      starters: STARTERS[id],
      starters_points: STARTERS[id].map((player) => (week <= 4 ? 1.11 : points(player))),
      players: ROSTERED[id],
      players_points: Object.fromEntries(ROSTERED[id].map((player) => [player, week <= 4 ? 1.11 : points(player)])),
    }));
  const answers = {
    '/state/nfl': { season, season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': PLAYERS,
    [league]: {
      league_id: LEAGUE_ID,
      name: 'Invented Lineup League',
      season,
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: [...SLOTS, 'BN'],
      scoring_settings: { rec: 1, pass_td: 4 },
      settings: { num_teams: 4, leg: lastScored + 1, last_scored_leg: lastScored, playoff_teams: 2, playoff_week_start: 15, draft_rounds: 3 },
    },
    [`${league}/users`]: TEAM_NAMES.map((team_name, i) => ({ user_id: `u${i + 1}`, display_name: `gm${i + 1}`, metadata: { team_name } })),
    [`${league}/rosters`]: TEAM_NAMES.map((_, i) => ({
      roster_id: i + 1,
      owner_id: `u${i + 1}`,
      players: ROSTERED[i + 1],
      starters: STARTERS[i + 1],
      settings: { wins: 2, losses: 2, ties: 0, fpts: 400, fpts_decimal: 0 },
    })),
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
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
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

async function preview({ store = createMemoryStore(), assetsFrom = (assets) => assets, ...served } = {}) {
  installLeague(served);
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-lineups-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE_ID}\nLEAGUE_FORMAT=redraft\nLEAGUE_FIRST_SEASON=2026\n`);
  const config = loadConfig({ workspaceRoot: root });
  const { context, prompt } = await prepareEdition({
    task: 'preview',
    week: 5,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: assetsFrom(loadDiskAssets({ promptsDir: config.promptsDir })),
    log: { say() {}, warn() {} },
  });
  const side = (name) => context.upcomingMatchups.flatMap((game) => game.teams).find((entry) => entry.team === name);
  return { context, prompt, side };
}

test('each team lists its starters in slot order, with tags, byes and empty slots, and no bench', async () => {
  const { context, side } = await preview();
  assert.deepEqual(side('Sunday Scaries').starters, [
    'QB Quill Ashby (BUF) [Questionable]',
    'RB Uri Ellwood (CAR) on bye',
    'WR Yarrow Ingle (BUF)',
    'FLEX empty',
  ]);
  assert.deepEqual(side('Bench Mob').starters, [
    'QB Rook Bellamy (BUF) [Out]',
    'RB Vance Fairleigh (BUF)',
    'WR Zeb Jessop',
    'FLEX Dov Nettle (BUF)',
  ]);
  assert.doesNotMatch(JSON.stringify(context.upcomingMatchups), /Benched Barlow|Unknown player/);
});

test('a team with no lineup set has no starters and is named in unavailable', async () => {
  const { context, side } = await preview();
  for (const name of ['Punt Intended', 'Sack Lunch']) assert.equal('starters' in side(name), false, name);
  const entry = context.unavailable.find((item) => item.field === 'startingLineups');
  assert.equal(entry.why, 'No starting lineup is set for: Punt Intended, Sack Lunch.');
  assert.match(entry.instruction, /Name none of the players on these teams/);
});

test('no points of the previewed week reach the lineups, even once it has some', async () => {
  const { context, side } = await preview({ points: (player) => (player === 'w1' ? 23.45 : 0) });
  assert.equal(side('Sunday Scaries').starters[2], 'WR Yarrow Ingle (BUF)');
  assert.doesNotMatch(JSON.stringify(context.upcomingMatchups), /23\.45|points/);
});

test('with no bye-week table for the season nobody is marked, and the preview is built', async () => {
  const assetsFrom = (assets) => ({
    ...assets,
    text: (path) => (path.startsWith('config/bye-weeks.') ? null : assets.text(path)),
    byeWeekTable: () => {
      throw new Error('there is no bye-week table');
    },
  });
  const { side } = await preview({ assetsFrom });
  assert.equal(side('Sunday Scaries').starters[1], 'RB Uri Ellwood (CAR)');
  assert.deepEqual(nflTeamsOnBye({ assets: assetsFrom({}), season: '2026', week: 5 }), new Set());
});

test("a past week's preview has that week's lineup and no injury tag, though its live snapshot saved some", async () => {
  const store = createMemoryStore();
  // Week 5 scored and saved live, tags and all; its preview is then a past week's.
  // The CAR back scored, so he was not on a bye that week, whatever his team now.
  const { context, side } = await preview({ store, lastScored: 5, points: (player) => (player === 'r1' ? 12.34 : 7) });
  const saved = store.loadSnapshot('2026', 5);
  assert.equal(saved.backfilled, undefined);
  assert.ok(JSON.stringify(saved.analysis).includes('Questionable'));
  assert.ok(context.writtenAfterTheFact);
  assert.deepEqual(side('Sunday Scaries').starters, [
    'QB Quill Ashby (BUF)',
    'RB Uri Ellwood (CAR)',
    'WR Yarrow Ingle (BUF)',
    'FLEX empty',
  ]);
  assert.doesNotMatch(JSON.stringify(context.upcomingMatchups), /\[(Out|Questionable)\]|12\.34/);
});

test('the prompt names players from `starters` only, never from rosters it does not have', async () => {
  const { prompt } = await preview();
  const shipped = readFileSync(join(PACKAGE_ROOT, 'prompts', 'weekly-preview.md'), 'utf8');
  for (const text of [shipped, prompt]) {
    assert.match(text, /named only from the two teams'\s+`starters`/);
    assert.match(text, /Name a player only from his team's `starters`/);
    assert.match(text, /can change\s+before kickoff/);
    assert.doesNotMatch(text, /named from the rosters|from rosters/);
  }
});
