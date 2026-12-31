/**
 * LAST_PLACE: how a league says its last place is decided. Read, checked and
 * carried by the league file, next-season and doctor. (Setup keeping it is in
 * tests/init.test.mjs.)
 *
 * Every league here is invented, and nothing touches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { PACKAGE_ROOT, WORKSPACE_ENV_VAR, loadConfig } from '../src/config.mjs';
import { describeLastPlace } from '../src/lastPlace.mjs';
import {
  LeagueFileError,
  leagueFileFromWorkspace,
  newLeagueFile,
  parseLeagueFile,
  serializeLeagueFile,
  validateLeagueFile,
  workspaceFromLeagueFile,
} from '../src/leagueFile.mjs';
import { applyNextSeason } from '../src/nextSeason.mjs';
import { LAST_PLACE_VALUES, parseLastPlace } from '../src/settings.mjs';

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const FAKE_API = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-sleeper-api-fetch.mjs');
const LEAGUE_ID = '000000000000000000';
const [LOWER, HIGHER, TOTAL] = LAST_PLACE_VALUES;
const BAD = 'coin-toss-behind-the-shed';

delete process.env.LAST_PLACE;

const folders = [];
after(() => folders.forEach((root) => rmSync(root, { recursive: true, force: true })));

function tempDir() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-last-place-')));
  folders.push(root);
  return root;
}

const envText = (value) => `SLEEPER_LEAGUE_ID=${LEAGUE_ID}\n${value === null ? '' : `LAST_PLACE=${value}\n`}`;

function folder(value, extra = '') {
  const root = tempDir();
  writeFileSync(join(root, '.env'), envText(value) + extra);
  return root;
}

function runCli(root, args, env = {}) {
  const clean = { ...process.env };
  for (const key of ['SLEEPER_LEAGUE_ID', 'ESPN_LEAGUE_ID', 'LEAGUE_PROVIDER', 'LEAGUE_FORMAT', 'DATA_DIR', 'OUTPUT_DIR', WORKSPACE_ENV_VAR]) {
    delete clean[key];
  }
  const result = spawnSync(process.execPath, ['--import', FAKE_API, CLI, ...args, '--workspace', root], {
    cwd: dirname(root),
    env: { ...clean, ...env },
    encoding: 'utf8',
  });
  return { status: result.status, said: `${result.stdout}\n${result.stderr}` };
}

/** A refusal that names `key` and every valid value, and quotes nothing it was given. */
const refusal = (key) => (error) => {
  assert.ok(error.message.includes(key), error.message);
  for (const value of LAST_PLACE_VALUES) assert.ok(error.message.includes(value), error.message);
  assert.ok(!error.message.includes(BAD), error.message);
  return true;
};

const fileWith = (settings) => {
  const file = newLeagueFile({ surface: 'cli', leagueId: LEAGUE_ID });
  return { ...file, settings: { ...file.settings, ...settings } };
};

test('each of the three values is read, empty and absent are off, and anything else is refused', () => {
  assert.deepEqual(LAST_PLACE_VALUES, [
    'losers-bracket-lower-score-advances',
    'losers-bracket-higher-score-advances',
    'bottom-two-total-points',
  ]);
  for (const value of LAST_PLACE_VALUES) {
    assert.equal(parseLastPlace(` ${value} `), value);
    assert.equal(loadConfig({ workspaceRoot: folder(value) }).lastPlace, value);
  }
  for (const off of [undefined, null, '', '  ']) assert.equal(parseLastPlace(off), null);
  assert.equal(loadConfig({ workspaceRoot: folder(null) }).lastPlace, null);
  assert.equal(loadConfig({ workspaceRoot: folder('') }).lastPlace, null);

  assert.throws(() => loadConfig({ workspaceRoot: folder(BAD) }), refusal('LAST_PLACE'));
  assert.throws(
    () => leagueFileFromWorkspace([{ path: '.env', text: envText(BAD) }], { surface: 'cli' }),
    (error) => error instanceof LeagueFileError && refusal('LAST_PLACE')(error),
  );
  for (const bad of [BAD, 1, true, [LOWER], LOWER.toUpperCase()]) {
    const text = JSON.stringify(fileWith({ lastPlace: bad }));
    assert.throws(() => parseLeagueFile(text), (error) => error instanceof LeagueFileError && refusal('settings.lastPlace')(error));
  }
});

test('a file with the setting is version 2; without it the key is absent and the file is version 1', () => {
  for (const value of LAST_PLACE_VALUES) {
    const file = validateLeagueFile(fileWith({ lastPlace: value }));
    const text = serializeLeagueFile(file);
    const written = JSON.parse(text);
    assert.equal(written.schemaVersion, 2);
    assert.equal(written.settings.lastPlace, value);
    assert.deepEqual(parseLeagueFile(text), file);
  }

  const emptyLine = leagueFileFromWorkspace([{ path: '.env', text: envText('') }], { surface: 'cli' }).leagueFile;
  for (const file of [newLeagueFile({ surface: 'cli', leagueId: LEAGUE_ID }), fileWith({ lastPlace: null }), emptyLine]) {
    const written = JSON.parse(serializeLeagueFile(file));
    assert.equal(written.schemaVersion, 1);
    assert.ok(!('lastPlace' in written.settings));
    // Also a file from before the setting existed: it reads, and stays without the key.
    assert.ok(!('lastPlace' in parseLeagueFile(JSON.stringify(written)).settings));
    assert.doesNotMatch(workspaceFromLeagueFile(file).find(({ path }) => path === '.env').text, /LAST_PLACE/);
  }

  const seasons = fileWith({});
  const written = JSON.parse(serializeLeagueFile({ ...seasons, league: { ...seasons.league, seasonIds: { 2025: '111111111111111111' } } }));
  assert.equal(written.schemaVersion, 2);
  assert.ok(!('lastPlace' in written.settings), 'version 2 for another reason has no key either');
});

test('a folder exported and imported again has the same line', () => {
  for (const value of LAST_PLACE_VALUES) {
    const root = folder(value, 'DEBUG=false\n');
    const path = join(root, 'league.json');
    const exported = runCli(root, ['export-league', path]);
    assert.equal(exported.status, 0, exported.said);
    assert.doesNotMatch(exported.said, /Left out[^\n]*LAST_PLACE/);
    const copy = join(tempDir(), 'league');
    const imported = runCli(copy, ['import-league', path]);
    assert.equal(imported.status, 0, imported.said);
    assert.ok(readFileSync(join(copy, '.env'), 'utf8').split('\n').includes(`LAST_PLACE=${value}`));
    assert.equal(loadConfig({ workspaceRoot: copy }).lastPlace, value);
  }
});

test('the next season keeps it, and a league without it gets no key', () => {
  const plan = {
    refusal: null,
    from: { leagueId: LEAGUE_ID, season: '2026' },
    to: { leagueId: '111111111111111111', season: '2027' },
    firstSeason: { value: null, changed: false },
  };
  assert.equal(applyNextSeason({ file: fileWith({ lastPlace: TOTAL }), plan }).settings.lastPlace, TOTAL);
  assert.ok(!('lastPlace' in applyNextSeason({ file: fileWith({}), plan }).settings));
});

test('doctor says in one line what is declared, and nothing when nothing is', () => {
  const lines = (value, env) => {
    const { status, said } = runCli(folder(value, 'LEAGUE_FORMAT=redraft\n'), ['doctor'], env);
    assert.equal(status, 0, said);
    return said.split('\n').filter((line) => /last place|LAST_PLACE/i.test(line));
  };
  assert.deepEqual(lines(LOWER), [
    '  Last place         declared: the losers bracket decides it, and the team that scores less moves on toward last',
  ]);
  assert.deepEqual(lines(null), []);
  const [line, ...more] = lines(TOTAL, { FAKE_SLEEPER_LEAGUE_SETTINGS: '{"playoff_week_start":0}' });
  assert.match(line, /two lowest regular-season teams.*It has no effect: this league has no playoffs$/);
  assert.deepEqual(more, []);
});

test('the line says why it has no effect on ESPN, in a guillotine league and without playoffs', () => {
  const league = { provider: 'sleeper', format: { type: 'dynasty' }, noPlayoffs: false };
  const line = (changes, provider) => describeLastPlace(HIGHER, { league: { ...league, ...changes }, provider });
  assert.match(line({}), /scores more moves on, away from last$/);
  assert.match(line({ provider: 'espn' }, 'ESPN'), /It has no effect: ESPN's playoff brackets are not read$/);
  assert.match(line({ format: { type: 'guillotine' } }), /It has no effect: a guillotine league has no playoffs$/);
  assert.match(line({ noPlayoffs: true }), /It has no effect: this league has no playoffs$/);
  assert.equal(describeLastPlace(null, { league }), null);
});
