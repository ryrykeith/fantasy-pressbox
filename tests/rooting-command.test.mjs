/**
 * The `rooting` command (src/cli.mjs#commandRooting) and its words
 * (src/rootingCommand.mjs), run against an invented Sleeper account
 * (tests/fixtures/fake-sleeper-account-fetch.mjs). Nothing touches the network.
 *
 * Each run is in an empty folder with HOME pointed at another, so the player
 * cache lands in the OS cache folder under that HOME and never the current one.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT } from '../src/config.mjs';
import { userCacheDir } from '../src/diskPlayerCache.mjs';
import { parseOrderAnswer, parseRootingLeagues } from '../src/rootingCommand.mjs';
import {
  LEAGUE_BEST_BALL,
  LEAGUE_BOWL,
  LEAGUE_CUP,
  LEAGUE_DRAFTING,
} from './fixtures/fake-sleeper-account-fetch.mjs';

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const FAKE = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-sleeper-account-fetch.mjs');

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

/** Runs the CLI in a new empty folder, with no terminal. → `{ status, stdout, stderr, cwd, home, urls }`. */
function run(args, { env = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pressbox-rooting-'));
  folders.push(root);
  const cwd = join(root, 'here');
  const home = join(root, 'home');
  mkdirSync(cwd);
  mkdirSync(home);
  const log = join(root, 'urls.log');
  const result = spawnSync(process.execPath, ['--import', FAKE, CLI, 'rooting', ...args], {
    cwd,
    encoding: 'utf8',
    input: '',
    env: {
      PATH: process.env.PATH,
      HOME: home,
      XDG_CACHE_HOME: join(home, '.cache'),
      LOCALAPPDATA: join(home, 'AppData', 'Local'),
      FAKE_SLEEPER_API_LOG: log,
      ...env,
    },
  });
  const urls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : [];
  return { ...result, cwd, home, urls };
}

/** The player lines of the report: `[score, name]` in printed order. */
const players = (stdout) => [...stdout.matchAll(/^ {2} *([+-]?\d+(?:\.\d+)?) {2}(.+?) \(/gm)].map((m) => [m[1], m[2]]);

/** The repeat command printed at the end, as arguments after `rooting`. */
function repeatArgs(stdout) {
  const line = stdout.trim().split('\n').at(-1).trim();
  const words = line.slice(line.indexOf(' rooting ') + ' rooting '.length).split(' ');
  return words.map((word) => word.replace(/^'(.*)'$/, '$1'));
}

/* ------------------------------------------------------------- the report */

test('rooting runs in an empty folder with no .env, creates nothing there, and caches players in the OS cache folder', () => {
  const result = run(['--username', 'quillfan']);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(result.cwd), []);
  const cache = userCacheDir({ env: { XDG_CACHE_HOME: join(result.home, '.cache'), LOCALAPPDATA: join(result.home, 'AppData', 'Local') }, home: result.home });
  assert.ok(existsSync(join(cache, 'players-nfl.json')), cache);
  assert.ok(!result.urls.some((url) => !url.startsWith('https://api.sleeper.app/')), 'only Sleeper is asked');
});

test('the report lists root for, against and neutral, the leagues counted and left out, and when it was built', () => {
  const { stdout, status, stderr } = run(['--username', 'quillfan']);
  assert.equal(status, 0, stderr);
  // Sleeper's order: Quill Cup 2, Ink Bowl 1.
  assert.match(stdout, /No terminal to ask in, so the leagues count in the order Sleeper returned them/);
  assert.deepEqual(players(stdout), [
    ['+2', 'Bram Ostler'],
    ['+1', 'Avery Quill'],
    ['-2', 'Dace Holloway'],
    ['-1', 'Cato Wren'],
  ]);
  assert.match(stdout, /^Root for \(2\)$/m);
  assert.match(stdout, /^Root against \(2\)$/m);
  assert.match(stdout, /^Neutral \(0\)$/m);
  assert.match(stdout, /^ +\+2 {2}Bram Ostler \(RB, DET\)$/m);
  assert.match(stdout, /Avery Quill \(QB, KC\)\n {8}Quill Cup \(yours, 2\); Ink Bowl \(theirs, 1\)/);
  assert.match(stdout, /^ {2}Quill Cup, weight 2\n {4}Quill Drivers against Ron Rockets$/m);
  assert.match(stdout, /^Leagues left out \(2\)$/m);
  assert.match(stdout, /^ {2}Best Ball Bash: It is a best ball league/m);
  assert.match(stdout, /^ {2}Draft Day Soon: The league has not finished its draft/m);
  assert.match(stdout, /^Built \d{4}-\d\d-\d\dT.*Lineups can change until kickoff/m);
  assert.match(stdout, new RegExp(`rooting --username quillfan --week 12 --leagues ${LEAGUE_CUP}:2,${LEAGUE_BOWL}:1$`, 'm'));
});

test('every league the person has appears as counted or as left out with its reason', () => {
  for (const args of [
    ['--username', 'quillfan'],
    ['--username', 'quillfan', '--leagues', LEAGUE_BOWL],
    ['--username', 'quillfan', '--leagues', `${LEAGUE_CUP}:0,${LEAGUE_BEST_BALL}:2`],
  ]) {
    const { stdout, status, stderr } = run(args);
    assert.equal(status, 0, stderr);
    const counted = stdout.slice(stdout.indexOf('\nLeagues counted'), stdout.indexOf('\nLeagues left out'));
    const leftOut = stdout.slice(stdout.indexOf('\nLeagues left out'), stdout.indexOf('\nBuilt '));
    for (const name of ['Quill Cup', 'Ink Bowl', 'Best Ball Bash', 'Draft Day Soon']) {
      const times = (counted.match(new RegExp(name, 'g')) ?? []).length + (leftOut.match(new RegExp(`${name}: [A-Z]`, 'g')) ?? []).length;
      assert.equal(times, 1, `${args.join(' ')}: ${name}`);
    }
  }
  const { stdout } = run(['--username', 'quillfan', '--leagues', LEAGUE_BOWL]);
  assert.match(stdout, /Quill Cup: It is not in --leagues, so it is not counted\./);
  const ignored = run(['--username', 'quillfan', '--leagues', `${LEAGUE_CUP}:0,${LEAGUE_BOWL}:1`]).stdout;
  assert.match(ignored, /Quill Cup: Its weight is 0, so it is ignored\./);
});

test('the printed repeat command gives the same players and scores when run again', () => {
  for (const args of [
    ['--username', 'quillfan'],
    ['--username', 'quillfan', '--leagues', `${LEAGUE_BOWL},${LEAGUE_CUP}`],
    ['--leagues', `${LEAGUE_CUP}@1:1.5,${LEAGUE_BOWL}@1:4`],
  ]) {
    const first = run(args);
    assert.equal(first.status, 0, first.stderr);
    const again = run(repeatArgs(first.stdout));
    assert.equal(again.status, 0, again.stderr);
    assert.deepEqual(players(again.stdout), players(first.stdout), args.join(' '));
    assert.ok(players(first.stdout).length > 0);
  }
});

test('league and player names are printed through the safe-text rules', () => {
  const { stdout } = run(['--username', 'quillfan']);
  assert.match(stdout, /Dace Holloway/);
  assert.match(stdout, /Ink Bowl/);
  assert.doesNotMatch(stdout, /[\u0000\u0007\u202e]/u);
});

test('--out also saves the report, and nothing else is written to the folder', () => {
  const result = run(['--username', 'quillfan', '--out', 'rooting.txt']);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(result.cwd), ['rooting.txt']);
  const saved = readFileSync(join(result.cwd, 'rooting.txt'), 'utf8');
  assert.match(saved, /^Rooting report for QuillFan: 2026 week 12$/m);
  assert.ok(result.stdout.includes(saved.trim()));
});

test('--week picks the week', () => {
  const { stdout, urls } = run(['--username', 'quillfan', '--week', '3', '--leagues', `${LEAGUE_CUP}:1`]);
  assert.match(stdout, /week 3$/m);
  assert.ok(urls.some((url) => url.endsWith(`/league/${LEAGUE_CUP}/matchups/3`)));
});

/* ---------------------------------------------------------- the refusals */

test('--leagues with an unknown id, a negative weight or a repeated id is refused before the report is built', () => {
  const cases = [
    [['--username', 'quillfan', '--leagues', '799999999999999999'], /league 799999999999999999 is not one of QuillFan's Sleeper leagues/],
    [['--leagues', '799999999999999999@1'], /Sleeper has no league with ID "799999999999999999"/],
    [['--username', 'quillfan', '--leagues', `${LEAGUE_CUP}:-1`], new RegExp(`league ${LEAGUE_CUP}'s weight -1 is below 0`)],
    [['--username', 'quillfan', '--leagues', `${LEAGUE_CUP},${LEAGUE_CUP}`], new RegExp(`league ${LEAGUE_CUP} is listed twice`)],
    [['--username', 'quillfan', '--leagues', `${LEAGUE_CUP}:two`], /weight "two" is not a number/],
    [['--username', 'quillfan', '--leagues', `${LEAGUE_CUP}:1,${LEAGUE_BOWL}`], new RegExp(`league ${LEAGUE_BOWL} has no weight`)],
  ];
  for (const [args, message] of cases) {
    const result = run(args);
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, message, args.join(' '));
    assert.ok(!result.urls.some((url) => /\/matchups\/|\/players\/nfl/.test(url)), `${args.join(' ')} built no report`);
    assert.doesNotMatch(result.stdout, /Rooting report/);
  }
});

test('without a username and without a terminal, league IDs need their teams named', () => {
  const result = run(['--leagues', `${LEAGUE_CUP},${LEAGUE_BOWL}`]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /A Sleeper username is needed/);
  const bare = run([]);
  assert.equal(bare.status, 1);
  assert.match(bare.stderr, /rooting needs a Sleeper username/);
});

test('--generate is not accepted, and no .env or AI setting is read', () => {
  const result = run(['--username', 'quillfan', '--generate']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /rooting does not take --generate/);
  for (const flag of [['--workspace', '.'], ['--format', 'imessage'], ['--task', 'preview']]) {
    assert.match(run(['--username', 'quillfan', ...flag]).stderr, new RegExp(`rooting does not take ${flag[0]}`));
  }
  // A key in the environment is never looked at: the report is the same, and only Sleeper is asked.
  const withKey = run(['--username', 'quillfan'], { env: { ANTHROPIC_API_KEY: 'not-a-real-key', AI_PROVIDER: 'claude' } });
  assert.equal(withKey.status, 0, withKey.stderr);
  assert.ok(withKey.urls.every((url) => url.startsWith('https://api.sleeper.app/')));
  const source = readFileSync(join(PACKAGE_ROOT, 'src', 'rootingCommand.mjs'), 'utf8');
  assert.doesNotMatch(source, /generate|providers|config\.mjs|process\.env/);
});

/* -------------------------------------------------------------- the words */

test('parseRootingLeagues reads order, weights and teams, and names the bad part', () => {
  assert.deepEqual(parseRootingLeagues('111, 222'), {
    weighted: false,
    leagues: [
      { leagueId: '111', weight: null, rosterId: null },
      { leagueId: '222', weight: null, rosterId: null },
    ],
  });
  assert.deepEqual(parseRootingLeagues('111@3:2.5,222:0').leagues, [
    { leagueId: '111', weight: 2.5, rosterId: 3 },
    { leagueId: '222', weight: 0, rosterId: null },
  ]);
  assert.throws(() => parseRootingLeagues('111,,222'), /part 2 is empty/);
  assert.throws(() => parseRootingLeagues('abc'), /"abc" is not a Sleeper league ID/);
  assert.throws(() => parseRootingLeagues('111:Infinity'), /is not a number/);
  assert.throws(() => parseRootingLeagues('111@x'), /is not a roster id/);
});

test('parseOrderAnswer keeps the order shown on Enter, and puts numbers left out after the ones given', () => {
  assert.deepEqual(parseOrderAnswer('', 3), [0, 1, 2]);
  assert.deepEqual(parseOrderAnswer('3,1', 3), [2, 0, 1]);
  assert.deepEqual(parseOrderAnswer('2 3 1', 3), [1, 2, 0]);
  assert.throws(() => parseOrderAnswer('4', 3), /not one of the numbers shown/);
  assert.throws(() => parseOrderAnswer('1,1', 3), /given twice/);
});

test('userCacheDir is the OS cache folder, never the current one', () => {
  assert.equal(userCacheDir({ platform: 'darwin', env: {}, home: '/h' }), join('/h', 'Library', 'Caches', 'fantasy-pressbox'));
  assert.equal(userCacheDir({ platform: 'linux', env: {}, home: '/h' }), join('/h', '.cache', 'fantasy-pressbox'));
  assert.equal(userCacheDir({ platform: 'linux', env: { XDG_CACHE_HOME: '/x' }, home: '/h' }), join('/x', 'fantasy-pressbox'));
  assert.equal(userCacheDir({ platform: 'linux', env: { XDG_CACHE_HOME: 'relative' }, home: '/h' }), join('/h', '.cache', 'fantasy-pressbox'));
});

test('the drafting league is left out before anything about it is read beyond its listing', () => {
  const { urls } = run(['--username', 'quillfan']);
  assert.ok(!urls.some((url) => url.includes(`/league/${LEAGUE_DRAFTING}/matchups`)));
});
