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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { PACKAGE_ROOT } from '../src/config.mjs';
import { userCacheDir } from '../src/diskPlayerCache.mjs';
import { describeRootingReport, parseOrderAnswer, parseRootingLeagues } from '../src/rootingCommand.mjs';
import {
  LEAGUE_BEST_BALL,
  LEAGUE_BOWL,
  LEAGUE_CUP,
  LEAGUE_DRAFTING,
  LEAGUE_LAST_SEASON,
} from './fixtures/fake-sleeper-account-fetch.mjs';

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const FAKE = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-sleeper-account-fetch.mjs');

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

/**
 * Runs the CLI in a new empty folder (or `cwd`/`home` of an earlier run), with no terminal and
 * the reader in Chicago. → `{ status, stdout, stderr, cwd, home, urls }`.
 */
function run(args, { env = {}, at = null } = {}) {
  const root = at ? dirname(at.cwd) : mkdtempSync(join(tmpdir(), 'pressbox-rooting-'));
  if (!at) folders.push(root);
  const cwd = join(root, 'here');
  const home = join(root, 'home');
  if (!at) {
    mkdirSync(cwd);
    mkdirSync(home);
  }
  const log = join(root, 'urls.log');
  rmSync(log, { force: true });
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
      TZ: 'America/Chicago',
      ...env,
    },
  });
  const urls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) : [];
  return { ...result, cwd, home, urls };
}

const VERDICT_OF_SECTION = { 'Root for': 'for', 'Root against': 'against', Neutral: 'neutral' };

/** The player lines of the report's Root for, Root against and Neutral: `[verdict, name]` in printed order. */
function players(stdout) {
  const found = [];
  let verdict = null;
  for (const line of stdout.split('\n')) {
    const heading = line.match(/^(Root for|Root against|Neutral|[A-Z][A-Za-z ]+) \(\d+\)/);
    if (heading) {
      verdict = VERDICT_OF_SECTION[heading[1]] ?? null;
      continue;
    }
    if (!verdict || !line.trim() || line.trim() === 'nobody') continue;
    if (verdict !== 'neutral' && /^ {2}\S/.test(line)) continue; // a group label: "  Most (1)"
    found.push([verdict, line.trim().split(/ {2,}/)[0]]);
  }
  return found;
}

/** The players of a saved page, by its sections: `[verdict, name]` in page order. */
function pagePlayers(html) {
  const found = [];
  for (const [verdict, pattern] of [
    ['for', /<section class="column for">([\s\S]*?)<\/section>/],
    ['against', /<section class="column against">([\s\S]*?)<\/section>/],
    ['neutral', /<section class="neutral">([\s\S]*?)<\/section>/],
  ]) {
    const section = html.match(pattern)?.[1] ?? '';
    for (const m of section.matchAll(/<li class="player"><span class="name">(.*?)<\/span>/g)) found.push([verdict, m[1]]);
  }
  return found;
}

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
  // Sleeper's order: Quill Cup 3, Ink Bowl 2, Best Ball Bash 1.
  assert.match(stdout, /No terminal to ask in, so the leagues count in the order Sleeper returned them/);
  assert.deepEqual(players(stdout), [
    ['for', 'Bram Ostler'],
    ['for', 'Avery Quill'],
    ['against', 'Dace Holloway'],
    ['against', 'Cato Wren'],
  ]);
  // The key comes first, then both sides, then the groups.
  const order = ['Leagues counted', 'On both sides', 'Root for', 'Root against', 'Neutral', 'Leagues left out', 'Built '];
  const at = order.map((heading) => stdout.indexOf(`\n${heading}`));
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'sections in order');
  assert.ok(at.every((index) => index >= 0));
  assert.match(stdout, /^Leagues counted \(3\), most important first\n {2}A {2}Quill Cup \(weight 3\): Quill Drivers vs Ron Rockets\n {2}B {2}Ink Bowl \(weight 2\): Quill Drivers vs Ron Rockets\n {2}C {2}Best Ball Bash \(weight 1, best ball\): Quill Drivers vs Ron Rockets\n {2}Best ball: his points count only if he makes the best lineup\.$/m);
  assert.match(stdout, /^On both sides \(2\)\n {2}Avery Quill +QB KC +root for +yours A +theirs B\n {2}Cato Wren +WR MIA +root against +yours B +theirs A$/m);
  assert.match(stdout, /^Root for \(2\)\n {2}Most \(1\)\n {4}Bram Ostler +RB DET +yours A, C\n {2}A little \(1\)\n {4}Avery Quill +QB KC +yours A +theirs B$/m);
  assert.match(stdout, /^Root against \(2\)\n {2}Most \(1\)\n {4}Dace Holloway +TE SF +theirs A, C$/m);
  assert.match(stdout, /^Neutral \(0\)\n {2}nobody$/m);
  assert.match(stdout, /^Leagues left out \(1\)$/m);
  assert.match(stdout, /^ {2}Draft Day Soon: The league has not finished its draft/m);
  // The reader's own time zone (TZ in run()), as a person writes a time.
  assert.match(stdout, /^Built [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d\d [AP]M C[SD]T\.\nLineups can change until kickoff, so run it again before the games\.$/m);
  assert.match(stdout, new RegExp(`rooting --username quillfan --week 12 --leagues ${LEAGUE_CUP}:3,${LEAGUE_BOWL}:2,${LEAGUE_BEST_BALL}:1$`, 'm'));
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
  assert.match(stdout, /Quill Cup: You did not name it in --leagues, so it is not counted\./);
  const ignored = run(['--username', 'quillfan', '--leagues', `${LEAGUE_CUP}:0,${LEAGUE_BOWL}:1`]).stdout;
  assert.match(ignored, /Quill Cup: You gave it a weight of 0, so it is ignored\./);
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

test('every player line is one line of aligned columns, with leagues only as letters, no score, no colour and none over 100 columns', () => {
  for (const args of [['--username', 'quillfan'], ['--leagues', `${LEAGUE_CUP}@1:1.5,${LEAGUE_BOWL}@1:4`]]) {
    const { stdout, status, stderr } = run(args);
    assert.equal(status, 0, stderr);
    assert.doesNotMatch(stdout, /\u001b\[/, 'no colour codes');
    for (const line of stdout.split('\n')) {
      // Only the repeat command may run long: it holds the full path of the CLI.
      if (!line.includes(' rooting ')) assert.ok(line.length <= 100, `${line.length}: ${line}`);
    }
    const sections = stdout.slice(stdout.indexOf('\nOn both sides'), stdout.indexOf('\nLeagues left out'));
    const lines = sections.split('\n').filter((line) => /^ {2,4}[A-Z][a-z]+ [A-Z]/.test(line) && !/^ {2}(Most|Some|A little) \(/.test(line));
    assert.ok(lines.length >= 6, sections);
    for (const line of lines) {
      assert.match(line, /^ +[A-Z][a-z]+ [A-Z][a-z]+ +[A-Z]{1,3} [A-Z]{2,3}( +root (for|against))? +(yours [A-Z](, [A-Z])*)?( +theirs [A-Z](, [A-Z])*)?$/, line);
      assert.doesNotMatch(line, /Quill Cup|Ink Bowl|[+-]\d/, line);
    }
    // Columns line up: every "theirs" in the groups starts at the same place.
    const starts = new Set(lines.filter((line) => /^ {4}/.test(line) && line.includes('theirs')).map((line) => line.indexOf('theirs')));
    assert.equal(starts.size, 1, sections);
  }
});

test('the built time and the lineup note fit 100 columns at the longest date and time', () => {
  // A two-digit day and hour and a four-letter zone, fixed so the clock does not decide.
  const report = { season: '2026', week: 12, builtAt: '2026-09-26T20:44:00Z', leagues: [], players: [], leftOut: [] };
  const lines = describeRootingReport(report, { timeZone: 'America/Anchorage' }).split('\n');
  const built = lines.indexOf('Built Sep 26, 2026, 12:44 PM AKDT.');
  assert.ok(built >= 0, lines.join('\n'));
  assert.equal(lines[built + 1], 'Lineups can change until kickoff, so run it again before the games.');
  for (const line of lines) assert.ok(line.length <= 100, `${line.length}: ${line}`);
});

test('--html saves one page, prints its path and the repeat command, and not the report', () => {
  const result = run(['--username', 'quillfan', '--html']);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(result.cwd), ['rooting-week-12.html']);
  const path = join(realpathSync(result.cwd), 'rooting-week-12.html');
  assert.ok(result.stdout.split('\n').some((line) => line.trim() === path), result.stdout);
  assert.equal((result.stdout.match(/think before sharing it/g) ?? []).length, 1);
  assert.match(result.stdout, /The page shows your Sleeper username and your league and team names/);
  assert.doesNotMatch(result.stdout, /Root for|Root against|Leagues left out|yours A/);
  assert.match(result.stdout, new RegExp(`rooting --username quillfan --week 12 --leagues ${LEAGUE_CUP}:3,${LEAGUE_BOWL}:2,${LEAGUE_BEST_BALL}:1 --html$`, 'm'));

  // The page's players and verdicts are the terminal report's for the same input.
  const page = readFileSync(path, 'utf8');
  const text = run(['--username', 'quillfan']);
  assert.deepEqual(pagePlayers(page), players(text.stdout));
  assert.ok(pagePlayers(page).length > 0);
  assert.match(page, /Built [A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d\d [AP]M C[SD]T\./);
});

test('--html with --out saves the page there, and its repeat command saves the same page again', () => {
  const first = run(['--username', 'quillfan', '--html', '--out', 'week.html']);
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(readdirSync(first.cwd), ['week.html']);
  const repeat = repeatArgs(first.stdout);
  assert.deepEqual(repeat.slice(-3), ['--html', '--out', 'week.html']);
  const before = readFileSync(join(first.cwd, 'week.html'), 'utf8');
  const again = run(repeat, { at: first });
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(readdirSync(first.cwd), ['week.html']);
  const after = readFileSync(join(first.cwd, 'week.html'), 'utf8');
  const withoutTime = (html) => html.replace(/Built [^<]*/, 'Built');
  assert.equal(withoutTime(after), withoutTime(before));
  assert.equal(repeatArgs(again.stdout).join(' '), repeat.join(' '));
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

test('--leagues with a past season\'s league ID asks for no team in it and lists it as left out', () => {
  const result = run(['--leagues', `${LEAGUE_LAST_SEASON}:3,${LEAGUE_CUP}@1:1`]);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /Which team is yours/);
  assert.match(result.stdout, /Quill Cup 2025: This league ID is for another season: use this season's league ID\./);
  const counted = result.stdout.slice(result.stdout.indexOf('\nLeagues counted'), result.stdout.indexOf('\nLeagues left out'));
  assert.match(counted, /Quill Cup/);
  assert.doesNotMatch(counted, /Quill Cup 2025/);
  assert.ok(!result.urls.some((url) => url.includes(`/league/${LEAGUE_LAST_SEASON}/matchups/`)), 'no matchup read for it');

  const only = run(['--leagues', LEAGUE_LAST_SEASON]);
  assert.equal(only.status, 0, only.stderr);
  assert.match(only.stdout, /^Rooting report: 2026 week 12$/m);
  assert.match(only.stdout, /Quill Cup 2025: This league ID is for another season/);
  assert.ok(!only.urls.some((url) => /\/matchups\/|\/players\/nfl/.test(url)));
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
