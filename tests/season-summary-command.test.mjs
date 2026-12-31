/**
 * `season-summary` on a league folder (commandSeasonSummary in src/cli.mjs).
 *
 * Every league, ID and team is invented, every folder is a new temporary one,
 * and fetch is a stand-in, so nothing touches the network.
 */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { commandSeasonSummary } from '../src/cli.mjs';
import { PACKAGE_ROOT, WORKSPACE_ENV_VAR, loadConfig } from '../src/config.mjs';
import { NEXT_SEASON_ENV_KEYS } from '../src/nextSeasonFolder.mjs';
import { PUBLIC_LEAGUE_ID, buildLeague } from './fixtures/mock-espn-league.mjs';

for (const key of [...NEXT_SEASON_ENV_KEYS, 'ESPN_ROUTE', 'ESPN_S2', 'ESPN_SWID', 'LEAGUE_FORMAT', 'DATA_DIR', 'OUTPUT_DIR', WORKSPACE_ENV_VAR]) {
  delete process.env[key];
}
const FAKE_SLEEPER = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-next-season-fetch.mjs');
const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const { OLD_LEAGUE_ID, state } = await import('./fixtures/fake-next-season-fetch.mjs');
const sleeperFetch = globalThis.fetch;

const folders = [];
after(() => folders.forEach((root) => rmSync(root, { recursive: true, force: true })));
beforeEach(() => {
  globalThis.fetch = sleeperFetch;
  state.status = 'complete';
  state.asked = [];
});

function folder(files) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-season-summary-')));
  folders.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
const ENV = `SLEEPER_LEAGUE_ID=${OLD_LEAGUE_ID}\nLEAGUE_FORMAT=redraft\n`;
const week = (season, n) => ({
  [`data/snapshots/${season}/week-${n}.json`]: JSON.stringify({
    week: n, season, savedAt: `${season}-10-01T08:00:00.000Z`, played: true, settled: true, league: { name: 'Invented' },
    teams: [{ rosterId: 1, name: 'Bench Mob' }, { rosterId: 2, name: 'Punt Intended' }],
    analysis: { week: n, games: [], teamWeeks: [{ rosterId: 1, team: 'Bench Mob', points: 90 + n }, { rosterId: 2, team: 'Punt Intended', points: 80 }] },
  }),
});
const summaryPath = (root, season) => join(root, 'data', 'season-summary', season, 'summary.json');

async function run(root, flags = {}) {
  const lines = [];
  const { log, warn } = console;
  console.log = console.warn = (...parts) => lines.push(parts.join(' '));
  try {
    const code = await commandSeasonSummary(loadConfig({ workspaceRoot: root }), { _: ['season-summary'], ...flags });
    return { code, text: lines.join('\n') };
  } finally {
    Object.assign(console, { log, warn });
  }
}

test('a season saved by catch-up is summarised, printed and saved, and again replaces it', () => {
  const root = folder({ '.env': ENV, 'config/storylines.yml': 'storylines:\n  2026:\n    - An invented comeback.\n' });
  const cli = (...args) => {
    const done = spawnSync(process.execPath, ['--import', FAKE_SLEEPER, CLI, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, FAKE_LAST_SCORED: '14' } });
    assert.equal(done.status, 0, done.stdout + done.stderr);
    return done.stdout;
  };
  cli('catch-up', '--editions', 'none');
  const snapshot = readFileSync(join(root, 'data/snapshots/2026/week-3.json'), 'utf8');
  const said = cli('season-summary');
  assert.match(said, /The 2026 season\n[\s\S]*Champion +Fourth and Forever[\s\S]*Saved in .*summary\.json/);
  const saved = JSON.parse(readFileSync(summaryPath(root, '2026'), 'utf8'));
  assert.deepEqual([saved.champion.rosterId, saved.runnerUp.rosterId], [4, 3]);
  assert.equal(saved.weeks.onFile.length, 14);
  assert.deepEqual(saved.storylines, ['An invented comeback.']);
  assert.ok(saved.extremes.highestScore && saved.extremes.closestGame);

  cli('season-summary', '--season', '2026');
  const again = JSON.parse(readFileSync(summaryPath(root, '2026'), 'utf8'));
  assert.deepEqual({ ...again, savedAt: null }, { ...saved, savedAt: null });
  assert.equal(readFileSync(join(root, 'data/snapshots/2026/week-3.json'), 'utf8'), snapshot, 'saved weeks are untouched');
});

test('a season still under way is refused in plain words, and nothing is saved', async () => {
  state.status = 'in_season';
  const root = folder({ '.env': ENV, ...week('2025', 1), ...week('2026', 1) });
  await assert.rejects(run(root), /The 2026 season is still under way[\s\S]*season-summary --season 2025/);
  await assert.rejects(run(root, { season: '2026' }), /The 2026 season is still under way/);
  assert.ok(!existsSync(join(root, 'data', 'season-summary')));
});

test('an earlier season is read from the folder alone', async () => {
  const root = folder({ '.env': ENV, ...week('2025', 1), ...week('2025', 2), ...week('2026', 1) });
  const { code, text } = await run(root, { season: '2025' });
  assert.equal(code, 0);
  assert.deepEqual(state.asked, []);
  assert.match(text, /Highest score +Bench Mob, 92 in week 2/);
  assert.equal(JSON.parse(readFileSync(summaryPath(root, '2025'), 'utf8')).champion, null);
});

test('a season with nothing on file, or that is not a year, is refused', async () => {
  const root = folder({ '.env': ENV, ...week('2025', 1) });
  await assert.rejects(run(root, { season: '2019' }), /No week of 2019 is saved\. Seasons on file: 2025\./);
  await assert.rejects(run(root, { season: 'last' }), /needs a year/);
  // The league is on 2026, which has no week on file.
  await assert.rejects(run(root), /No week of 2026 is saved/);
  assert.deepEqual(state.asked.filter((address) => /matchups|transactions/.test(address)), []);
});

test('an ESPN import league asks nobody: a season under way is refused, an earlier one is built', async () => {
  globalThis.fetch = async (url) => {
    throw new Error(`fetch was called: ${url}`);
  };
  const { mSettings, mTeam, mRoster, mDraftDetail } = buildLeague().views;
  const teams = mTeam.teams.map((team, index) => ({ ...team, roster: mRoster.teams[index].roster }));
  const page = JSON.stringify({
    provider: 'espn', importedAt: '2026-10-06T12:00:00.000Z', leagueId: PUBLIC_LEAGUE_ID,
    body: { ...mSettings, ...mTeam, ...mDraftDetail, teams },
  });
  const env = (season) => `LEAGUE_PROVIDER=espn\nESPN_LEAGUE_ID=${PUBLIC_LEAGUE_ID}\nLEAGUE_SEASON=${season}\n`;
  const files = { ...week('2026', 1), 'data/import/2026/league.json': page };
  await assert.rejects(run(folder({ '.env': env(2026), ...files })), /The 2026 season is still under way/);

  // Moved on to 2027, its last season is built from what is saved.
  const moved = folder({ '.env': env(2027), ...files });
  await run(moved, { season: '2026' });
  const saved = JSON.parse(readFileSync(summaryPath(moved, '2026'), 'utf8'));
  assert.equal(saved.champion, null);
  assert.match(saved.missing.find(({ fact }) => fact === 'champion').reason, /No playoff bracket/);
});
