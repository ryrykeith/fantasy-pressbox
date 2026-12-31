/**
 * `next-season` on a league folder (commandNextSeason in src/cli.mjs, over
 * src/nextSeasonFolder.mjs).
 *
 * Every league, ID, key and cookie here is invented, every folder is a new
 * temporary one, and fetch is a stand-in, so nothing touches the network.
 */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

import { commandNextSeason } from '../src/cli.mjs';
import { PACKAGE_ROOT, WORKSPACE_ENV_VAR, loadConfig } from '../src/config.mjs';
import { parseEnv, setEnvValue } from '../src/lib/envText.mjs';
import { NEXT_SEASON_ENV_KEYS } from '../src/nextSeasonFolder.mjs';
import { copyLeagueWorkspace } from '../src/workspace.mjs';
import { FIXTURE_COOKIES, PRIVATE_LEAGUE_ID, PUBLIC_LEAGUE_ID, buildLeague } from './fixtures/mock-espn-league.mjs';
import { createFakeEspnFetch } from './fixtures/fake-espn-fetch.mjs';

for (const key of [...NEXT_SEASON_ENV_KEYS, 'ESPN_ROUTE', 'ESPN_S2', 'ESPN_SWID', 'LEAGUE_FORMAT', 'DATA_DIR', 'OUTPUT_DIR', WORKSPACE_ENV_VAR]) {
  delete process.env[key];
}
process.env.FAKE_LAST_SCORED = '3';
const FAKE_SLEEPER = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-next-season-fetch.mjs');
const { NEW_LEAGUE_ID: NEW, OLD_LEAGUE_ID: OLD, UNLINKED_LEAGUE_ID, state } = await import('./fixtures/fake-next-season-fetch.mjs');
const sleeperFetch = globalThis.fetch;
const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const AI_KEY = 'invented-key-000';

const folders = [];
after(() => folders.forEach((root) => rmSync(root, { recursive: true, force: true })));
beforeEach(() => {
  globalThis.fetch = sleeperFetch;
  state.status = 'complete';
  state.asked = [];
});

const snapshot = (season, week, extra = {}) =>
  JSON.stringify({ week, season, savedAt: `${season}-10-01T08:00:00.000Z`, played: true, settled: true, league: { name: 'Invented' }, teams: [], ...extra });

/** A new league folder from `{ path: text }`. */
function folder(files) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-next-season-')));
  folders.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const ENV = [
  '# My league. Keep this comment.',
  'export SLEEPER_LEAGUE_ID = "000000000000000000"',
  '',
  'SLEEPER_SEASON=2026',
  'FANTASY_WEEK=3   # the last week',
  `ANTHROPIC_API_KEY='${AI_KEY}'`,
  'SOMETHING_ELSE=a=b # kept',
  'LEAGUE_FORMAT=redraft',
].join('\r\n');

const weeks = (season, numbers) => Object.fromEntries(numbers.map((week) => [`data/snapshots/${season}/week-${week}.json`, snapshot(season, week)]));

const sleeperFolder = (extra = {}) =>
  folder({ '.env': ENV, ...weeks('2025', [1]), ...weeks('2026', [1, 2, 3]), 'data/cache/players.json': '{}', 'output/old.txt': 'an edition', ...extra });

/** Every file under `root` with its text. */
function filesOf(root) {
  const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
  return Object.fromEntries(files.map((entry) => join(entry.parentPath, entry.name)).sort().map((path) => [relative(root, path), readFileSync(path, 'utf8')]));
}
const changed = (before, now) => [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((path) => before[path] !== now[path]).sort();

/** Runs the command in this process. `answers` are given to its questions in order; without them there is no terminal. */
async function run(root, argv = [NEW], { answers = null, ...flags } = {}) {
  const lines = [];
  const questions = [];
  const ask = answers && (async (question) => {
    questions.push(question);
    assert.ok(answers.length, `an unexpected question: ${question}`);
    return answers.shift();
  });
  const { log, warn } = console;
  console.log = console.warn = (...parts) => lines.push(parts.join(' '));
  try {
    const code = await commandNextSeason(loadConfig({ workspaceRoot: root }), { _: ['next-season', ...argv], ...flags }, { ask });
    return { code, text: lines.join('\n'), questions };
  } finally {
    Object.assign(console, { log, warn });
  }
}

/* ------------------------------------------------------------------ the move */

const SUMMARY = join('data', 'season-summary', '2026', 'summary.json');

test('it changes only .env and config/seasons.yml, and adds the season summary', async () => {
  const root = sleeperFolder({ 'config/guillotine.yml': '# nothing declared\neliminations:\n' });
  chmodSync(join(root, '.env'), 0o600);
  const before = filesOf(root);
  const { code, text, questions } = await run(root, [NEW], { answers: [true] });
  assert.equal(code, 0, text);
  assert.deepEqual(questions, ['Move this league to 2027? [y/N] ']);
  const now = filesOf(root);
  assert.deepEqual(changed(before, now), ['.env', 'config/seasons.yml', SUMMARY]);
  assert.match(text, /data\/season-summary\/2026\/summary\.json: added/);
  assert.match(text, /Nothing else under data\/ or output\//);
  assert.equal(JSON.parse(now[SUMMARY]).champion.rosterId, 4);
  assert.equal(now['config/seasons.yml'], `2026: "${OLD}"\n`);
  assert.equal(
    now['.env'],
    ENV.replace(OLD, NEW).replace('SLEEPER_SEASON=2026', 'SLEEPER_SEASON=').replace('FANTASY_WEEK=3   # the last week', '# the last week\r\nFANTASY_WEEK='),
  );
  if (process.platform !== 'win32') assert.equal(statSync(join(root, '.env')).mode & 0o777, 0o600);
  assert.match(text, /\.env: set SLEEPER_LEAGUE_ID, clear SLEEPER_SEASON, clear FANTASY_WEEK\./);
  assert.ok(!text.includes(AI_KEY) && !text.includes('a=b'));
  const config = loadConfig({ workspaceRoot: root });
  assert.deepEqual([config.leagueId, config.season, config.week, config.seasonIds], [NEW, null, null, { 2026: OLD }]);
});

test('a summary that cannot be built is one line, and the move goes on', async () => {
  const root = sleeperFolder();
  globalThis.fetch = async (url, init) =>
    String(url).endsWith('/winners_bracket') ? new Response('null', { status: 404 }) : sleeperFetch(url, init);
  // The store refuses the write: a file stands where the folder would go.
  writeFileSync(join(root, 'data', 'season-summary'), 'in the way');
  const { code, text } = await run(root, [NEW], { yes: true });
  assert.equal(code, 0, text);
  const said = text.split('\n').filter((line) => line.includes('was not built'));
  assert.equal(said.length, 1);
  assert.match(said[0], /The 2026 season's summary was not built.*season-summary --season 2026/);
  assert.equal(loadConfig({ workspaceRoot: root }).leagueId, NEW);
});

test('LAST_PLACE is a rule of the league, so the move leaves its line as it is', async () => {
  const root = sleeperFolder({ '.env': `${ENV}\r\nLAST_PLACE=losers-bracket-lower-score-advances\r\n` });
  const { code, text } = await run(root, [NEW], { yes: true });
  assert.equal(code, 0, text);
  assert.ok(readFileSync(join(root, '.env'), 'utf8').endsWith('\r\nLAST_PLACE=losers-bracket-lower-score-advances\r\n'));
  const config = loadConfig({ workspaceRoot: root });
  assert.deepEqual([config.leagueId, config.lastPlace], [NEW, 'losers-bracket-lower-score-advances']);
});

test('run twice with the same ID, the second changes nothing and says so', async () => {
  const root = sleeperFolder();
  await run(root, [NEW], { yes: true });
  const before = filesOf(root);
  state.asked = [];
  const { code, text } = await run(root, [NEW], { yes: true });
  assert.equal(code, 0);
  assert.match(text, new RegExp(`already league ${NEW}[\\s\\S]*Nothing was changed`));
  assert.deepEqual(changed(before, filesOf(root)), []);
  assert.deepEqual(state.asked, []);
});

test('an answer of no, or no terminal without --yes, shows the plan and changes nothing', async () => {
  const root = sleeperFolder();
  const before = filesOf(root);
  const refused = await run(root, [NEW], { answers: [false] });
  assert.equal(refused.code, 0);
  const spawned = spawnSync(process.execPath, ['--import', FAKE_SLEEPER, CLI, 'next-season', NEW], { cwd: root, encoding: 'utf8' });
  assert.equal(spawned.status, 1, spawned.stderr);
  assert.match(spawned.stdout, /no terminal to ask in.*--yes/);
  for (const text of [refused.text, spawned.stdout]) {
    assert.match(text, /What changes\n {2}config\/seasons\.yml: add the line for 2026/);
    assert.match(text, /Nothing was changed/);
  }
  assert.deepEqual(changed(before, filesOf(root)), []);
});

test('an existing seasons.yml keeps its comments and lines, at its own indentation', async () => {
  const text = '# where each came from\n  2024: "000000000000000024" # by hand\n  2025: "000000000000000025"';
  const root = sleeperFolder({ 'config/seasons.yml': text });
  await run(root, [NEW], { yes: true });
  assert.equal(readFileSync(join(root, 'config/seasons.yml'), 'utf8'), `${text}\n  2026: "${OLD}"\n`);
});

test('an unlinked league is refused, and --recreated writes the first season down', async () => {
  const root = sleeperFolder();
  const before = filesOf(root);
  await assert.rejects(run(root, [UNLINKED_LEAGUE_ID], { yes: true }), /--recreated\.\nNothing was changed/);
  assert.deepEqual(changed(before, filesOf(root)), []);
  await run(root, [UNLINKED_LEAGUE_ID], { yes: true, recreated: true });
  const env = readFileSync(join(root, '.env'), 'utf8');
  assert.ok(env.endsWith('LEAGUE_FORMAT=redraft\r\nLEAGUE_FIRST_SEASON=2025\r\n'), env);
});

test('a Sleeper league needs an ID, and a key set in the shell is refused', async (t) => {
  const root = sleeperFolder();
  await assert.rejects(run(root, []), /new ID every season/);
  process.env.SLEEPER_LEAGUE_ID = OLD;
  t.after(() => delete process.env.SLEEPER_LEAGUE_ID);
  await assert.rejects(run(root, [NEW], { yes: true }), /SLEEPER_LEAGUE_ID is set in your shell/);
});

/* ---------------------------------------------------- finishing the old season */

test('an unfinished season is caught up through the old ID before anything moves', async () => {
  const root = sleeperFolder();
  rmSync(join(root, 'data/snapshots/2026/week-3.json'));
  const { code, text, questions } = await run(root, [NEW], { answers: [true, true] });
  assert.equal(code, 0, text);
  assert.equal(questions[0], `Run catch-up now, through league ${OLD}? [y/N] `);
  const week = JSON.parse(readFileSync(join(root, 'data/snapshots/2026/week-3.json'), 'utf8'));
  assert.equal(week.settled, true);
  assert.ok(state.asked.some((url) => url.endsWith(`/league/${OLD}/matchups/3`)));
  assert.ok(!state.asked.some((url) => url.includes(`/league/${NEW}/matchups`)));
  assert.equal(loadConfig({ workspaceRoot: root }).leagueId, NEW);
});

test('without catch-up, by choice, with --yes or with no terminal, it stops and names the command', async () => {
  const root = sleeperFolder();
  rmSync(join(root, 'data/snapshots/2026/week-2.json'));
  const before = filesOf(root);
  for (const options of [{ answers: [false] }, { yes: true }, {}]) {
    const { code, text } = await run(root, [NEW], options);
    assert.equal(code, 1);
    assert.match(text, /was not moved: finish the old season first[\s\S]*catch-up --editions none/);
  }
  assert.deepEqual(changed(before, filesOf(root)), []);
});

test('a week that is not scored yet is waited for, not caught up', async () => {
  state.status = 'in_season';
  const root = sleeperFolder({ 'data/snapshots/2026/week-4.json': snapshot('2026', 4, { settled: false, played: false }) });
  const { code, text } = await run(root, [NEW], { answers: [] });
  assert.equal(code, 1);
  assert.match(text, /Not scored yet: week 4\. Run this again once the season is over/);
});

/* ------------------------------------------------------- eliminations, and stops */

const GUILLOTINE = '# my list\neliminations:\n  1: "Bench Mob"\n';

test('declared eliminations are renamed for their season, and a name taken is refused before any write', async () => {
  const root = sleeperFolder({ 'config/guillotine.yml': GUILLOTINE, 'config/guillotine.2026.yml': 'taken' });
  const before = filesOf(root);
  await assert.rejects(run(root, [NEW], { yes: true }), /guillotine\.2026\.yml, but that file is already there/);
  assert.deepEqual(changed(before, filesOf(root)), []);
  rmSync(join(root, 'config/guillotine.2026.yml'));
  const { text } = await run(root, [NEW], { yes: true });
  assert.match(text, /config\/guillotine\.yml: rename to config\/guillotine\.2026\.yml/);
  const now = filesOf(root);
  assert.equal(now['config/guillotine.2026.yml'], GUILLOTINE);
  assert.equal(now['config/guillotine.yml'], undefined);
  const copy = join(folder({}), 'copy');
  copyLeagueWorkspace({ source: root, destination: copy, dataDir: join(root, 'data'), outputDir: join(root, 'output') });
  assert.equal(readFileSync(join(copy, 'config/guillotine.2026.yml'), 'utf8'), GUILLOTINE);
});

test('a move stopped after either step before .env is finished by running it again', async () => {
  const whole = sleeperFolder({ 'config/guillotine.yml': GUILLOTINE });
  await run(whole, [NEW], { yes: true });
  const line = `2026: "${OLD}"\n`;
  for (const guillotine of ['config/guillotine.yml', 'config/guillotine.2026.yml']) {
    const root = sleeperFolder({ [guillotine]: GUILLOTINE, 'config/seasons.yml': line });
    const { code, text } = await run(root, [NEW], { yes: true });
    assert.equal(code, 0);
    assert.match(text, /earlier move of this folder was not finished/);
    // The summary is built again, so only the time it was saved may differ.
    const [finished, expected] = [root, whole].map((each) => {
      const files = filesOf(each);
      return { ...files, [SUMMARY]: { ...JSON.parse(files[SUMMARY]), savedAt: null } };
    });
    assert.deepEqual(finished, expected);
  }
  const wrong = sleeperFolder({ 'config/seasons.yml': `2025: "${OLD}"\n` });
  await assert.rejects(run(wrong, [NEW], { yes: true }), /says 2025 came from the league this folder is on now/);
});

/* -------------------------------------------------------------------- doctor */

test('doctor says how to move on once Sleeper reports the season complete, and not before', () => {
  const root = sleeperFolder();
  const doctor = (...preload) => spawnSync(process.execPath, [...preload, CLI, 'doctor'], { cwd: root, encoding: 'utf8' }).stdout;
  assert.match(doctor('--import', FAKE_SLEEPER), /Season over +2026 is complete[^\n]*\n +\S.* next-season <new league ID>/);
  assert.doesNotMatch(doctor('--import', join(PACKAGE_ROOT, 'tests/fixtures/fake-season-api-fetch.mjs')), /Season over/);
});

/* ---------------------------------------------------------------------- ESPN */

const noFetch = async (url) => {
  throw new Error(`fetch was called: ${url}`);
};

/** The fixture league's saved page, members and owners included, as import-espn saves it. */
function espnPage() {
  const { mSettings, mTeam, mRoster, mDraftDetail } = buildLeague().views;
  const teams = mTeam.teams.map((team, index) => ({ ...team, roster: mRoster.teams[index].roster }));
  return JSON.stringify({
    provider: 'espn',
    importedAt: '2026-10-06T12:00:00.000Z',
    leagueId: PUBLIC_LEAGUE_ID,
    body: { ...mSettings, ...mTeam, ...mDraftDetail, teams },
  });
}

test('an ESPN import league moves its season alone, and is not moved again', async () => {
  globalThis.fetch = noFetch;
  const env = `LEAGUE_PROVIDER=espn\nESPN_LEAGUE_ID=${PUBLIC_LEAGUE_ID}\nLEAGUE_SEASON=2026 # now\n`;
  const root = folder({ '.env': env, ...weeks('2026', [1, 2, 3, 4]), 'data/import/2026/league.json': espnPage() });
  const before = filesOf(root);
  const { code, text } = await run(root, [], { yes: true });
  assert.equal(code, 0, text);
  assert.match(text, /Import the 2027 league page/);
  assert.doesNotMatch(text, /\{[0-9A-F-]{36}\}/i);
  const now = filesOf(root);
  assert.deepEqual(changed(before, now), ['.env']);
  assert.equal(now['.env'], env.replace('2026', '2027'));
  const again = await run(root, [], { yes: true });
  assert.equal(again.code, 0);
  assert.match(again.text, /already on the 2027 season[\s\S]*Nothing was changed/);
  assert.deepEqual(filesOf(root), now);
});

test('an ESPN import league with weeks missing is told which pages to save', async () => {
  globalThis.fetch = noFetch;
  const env = `LEAGUE_PROVIDER=espn\nESPN_LEAGUE_ID=${PUBLIC_LEAGUE_ID}\nLEAGUE_SEASON=2026\n`;
  const root = folder({ '.env': env, ...weeks('2026', [1, 2, 3]), 'data/import/2026/league.json': espnPage() });
  const { code, text } = await run(root, [], { answers: [] });
  assert.equal(code, 1);
  assert.match(text, /week 4 matchups[\s\S]*import-espn --week <n>/);
});

test('an ESPN fetch league is opened with its cookies, which are never printed, and saves nothing', async () => {
  globalThis.fetch = createFakeEspnFetch();
  const cookies = Object.values(FIXTURE_COOKIES);
  const lines = (s2) => `LEAGUE_PROVIDER=espn\nESPN_LEAGUE_ID=${PRIVATE_LEAGUE_ID}\nLEAGUE_SEASON=2026\nESPN_ROUTE=fetch\nESPN_S2=${s2}\nESPN_SWID=${FIXTURE_COOKIES.SWID}\n`;
  const root = folder({ '.env': lines(FIXTURE_COOKIES.espn_s2), ...weeks('2026', [1, 2, 3, 4]) });
  const before = filesOf(root);
  const { code, text } = await run(root, [], { yes: true });
  assert.equal(code, 0, text);
  assert.deepEqual(changed(before, filesOf(root)), ['.env']);
  const refused = folder({ '.env': lines('expired-invented'), ...weeks('2026', [1]) });
  await assert.rejects(run(refused, [], { yes: true }), (error) => {
    assert.match(error.message, /private league/);
    for (const cookie of [...cookies, 'expired-invented']) assert.ok(!`${text}${error.message}`.includes(cookie));
    return true;
  });
});

/* ----------------------------------------------------------------- .env lines */

test('setEnvValue changes the line that is read and nothing else', () => {
  assert.equal(setEnvValue('A=1\nB=2', 'C', '3'), 'A=1\nB=2\nC=3\n');
  assert.equal(setEnvValue('A=1\n', 'C', ''), 'A=1\n');
  assert.equal(setEnvValue('#A=0\nA=1\nA=2 # why\nAA=3\n', 'A', '9'), '#A=0\nA=1\nA=9 # why\nAA=3\n');
  assert.equal(setEnvValue('  export A = \'x y\'  \n', 'A', '9'), "  export A = '9'  \n");
  assert.equal(setEnvValue('A=\n', 'A', '9'), 'A=9\n');
  assert.equal(parseEnv(setEnvValue('A=1 # why\n', 'A', '')).A, '');
});
