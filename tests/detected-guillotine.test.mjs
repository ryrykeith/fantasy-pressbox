/**
 * A league Sleeper runs as Chopped is covered as guillotine with nothing
 * declared (docs/sleeper-data.md, "Chopped leagues"), and a declared format
 * still wins over it.
 *
 * An invented league from the stand-in Sleeper API; nothing touches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT, WORKSPACE_ENV_VAR } from '../src/config.mjs';
import { describeOverriddenGuillotine } from '../src/format.mjs';
import { inspectLeague } from '../src/inspect.mjs';
import { detectFormatType, normalizeLeague } from '../src/sleeper/normalize.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { FAKE_LEAGUE_ID } from './fixtures/fake-sleeper-api-fetch.mjs';

const CHOPPED = { type: 3 };
const OFF = { type: 3, disable_elimination: 1 };
const detect = (settings) => detectFormatType({ settings });
const formatOf = (settings, declaredFormatType = null) =>
  normalizeLeague({ league_id: '123', name: 'Invented League', season: '2026', settings }, { declaredFormatType }).format;

test('a league Sleeper chops teams in is guillotine, before and after its first chop', () => {
  assert.equal(detect(CHOPPED), 'guillotine');
  assert.equal(detect({ ...CHOPPED, last_chopped_leg: 4, disable_elimination: 0 }), 'guillotine');
  assert.equal(detect({ ...CHOPPED, taxi_slots: 2 }), 'guillotine', 'asked before dynasty');
  const { type, source, declaredType, detectedType } = formatOf(CHOPPED);
  assert.deepEqual(
    { type, source, declaredType, detectedType },
    { type: 'guillotine', source: 'detected', declaredType: null, detectedType: 'guillotine' },
  );
});

test('eliminations off, and every other league, are detected as before', () => {
  assert.equal(detect(OFF), 'redraft');
  assert.equal(detect({ type: 0 }), 'redraft');
  assert.equal(detect({ type: 1 }), 'redraft');
  assert.equal(detect({ type: 2 }), 'dynasty');
  assert.equal(detect({ type: 0, taxi_slots: 3 }), 'dynasty');
  assert.equal(detect(undefined), 'redraft');
});

test('a declared format wins, and only a guillotine league declared as another is warned about', () => {
  for (const declared of ['redraft', 'dynasty']) {
    const format = formatOf(CHOPPED, declared);
    assert.equal(format.type, declared);
    assert.equal(format.detectedType, 'guillotine');
    const warning = describeOverriddenGuillotine(format);
    assert.match(warning, new RegExp(`LEAGUE_FORMAT is ${declared}, but Sleeper reports a guillotine league`));
  }
  assert.equal(describeOverriddenGuillotine(formatOf(CHOPPED, 'guillotine')), null);
  assert.equal(describeOverriddenGuillotine(formatOf(CHOPPED)), null);
  assert.equal(describeOverriddenGuillotine(formatOf(OFF, 'redraft')), null);
  assert.equal(describeOverriddenGuillotine(formatOf({ type: 2 }, 'guillotine')), null);
  assert.equal(describeOverriddenGuillotine(formatOf({ type: 2 }, 'redraft')), null);
});

test('the live format is reported over the one an older snapshot saved', () => {
  const store = createMemoryStore();
  store.saveSnapshot('2026', 1, {
    week: 1, season: '2026', played: true, settled: true,
    league: { name: 'Invented League', detectedFormat: 'redraft' }, teams: [], analysis: { week: 1, teamWeeks: [] },
  });
  const live = { league: { id: '123', name: 'Invented League', season: '2026', format: formatOf(CHOPPED) }, week: 2, source: 'Sleeper' };
  const report = inspectLeague({ provider: 'sleeper', leagueId: '123', season: '2026', store, live });
  assert.deepEqual(report.format, { declared: null, detected: 'guillotine', effective: 'guillotine', winner: 'detected' });
});

/* ------------------------------------------------------ the command line */

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const FAKE_API = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-sleeper-api-fetch.mjs');
const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function leagueFolder(declared = '') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-detected-guillotine-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\nLEAGUE_FORMAT=${declared}\n`);
  return root;
}

/** Roster 4 is the one Sleeper says was chopped in week 1. */
function run(root, args, settings = CHOPPED) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(SLEEPER|ESPN|LEAGUE|PRESSBOX|FANTASY)_/.test(key)) delete env[key];
  }
  for (const key of ['DATA_DIR', 'OUTPUT_DIR', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', WORKSPACE_ENV_VAR]) delete env[key];
  env.FAKE_SLEEPER_LEAGUE_SETTINGS = JSON.stringify(settings);
  env.FAKE_SLEEPER_ELIMINATED = settings === CHOPPED ? '{"4":1}' : '{}';
  const result = spawnSync(process.execPath, ['--import', FAKE_API, CLI, ...args, '--workspace', root], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  return { status: result.status, said: `${result.stdout}\n${result.stderr}` };
}

/** The league context of the one prompt whose name holds `task`. */
function contextOf(root, task) {
  const output = join(root, 'output');
  const file = readdirSync(output, { recursive: true }).find((name) => name.endsWith('-prompt.md') && name.includes(task));
  const text = readFileSync(join(output, file), 'utf8');
  const open = text.lastIndexOf('\n```json\n') + '\n```json\n'.length;
  return JSON.parse(text.slice(open, text.lastIndexOf('\n```')));
}

const SURVIVAL = ['survival-preview', 'chop-recap', 'survival-rankings'];

for (const task of SURVIVAL) {
  test(`${task} is built for a Chopped league with LEAGUE_FORMAT empty`, () => {
    const root = leagueFolder();
    const result = run(root, [task]);
    assert.equal(result.status, 0, result.said);
    assert.doesNotMatch(result.said, /LEAGUE_FORMAT/);
    const context = contextOf(root, task);
    assert.equal(context.league.format.type, 'guillotine');
    assert.equal(context.league.format.source, 'detected');
    assert.deepEqual(context.eliminationHistory.map(({ week, team }) => [week, team]), [[1, 'Roster 4']]);
  });

  test(`${task} is refused with eliminations off, without blaming Sleeper`, () => {
    const root = leagueFolder();
    const result = run(root, [task], OFF);
    assert.equal(result.status, 1, result.said);
    assert.match(result.said, /nobody is eliminated/);
    assert.match(result.said, /a guillotine league run by hand looks like an ordinary one, so it has to be declared/);
    assert.doesNotMatch(result.said, /Sleeper cannot/);
    assert.equal(existsSync(join(root, 'output')), false);
  });

  test(`${task} has the same facts when the week was saved as redraft before Sleeper was read as guillotine`, () => {
    const fresh = leagueFolder();
    assert.equal(run(fresh, ['fetch', '--week', '1']).status, 0);
    assert.equal(run(fresh, [task]).status, 0);

    // The week as an older version saved it: settled, as a redraft league's.
    const root = leagueFolder('redraft');
    assert.equal(run(root, ['fetch', '--week', '1']).status, 0);
    const snapshot = join(root, 'data', 'snapshots', '2026', 'week-1.json');
    const saved = readFileSync(snapshot, 'utf8');
    assert.equal(JSON.parse(saved).elimination, undefined);
    writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n`);

    const result = run(root, [task]);
    assert.equal(result.status, 0, result.said);
    assert.equal(readFileSync(snapshot, 'utf8'), saved, 'the settled snapshot is not rewritten');
    // An injury tag is today's, so a week read again from its raw data carries none.
    const timeless = (context) =>
      JSON.parse(JSON.stringify(context).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>').replaceAll(' [Questionable]', ''));
    assert.deepEqual(timeless(contextOf(root, task)), timeless(contextOf(fresh, task)));
  });
}

for (const declared of ['redraft', 'dynasty']) {
  test(`a Chopped league declared ${declared} is built as ${declared}, with one warning naming both`, () => {
    const root = leagueFolder(declared);
    const result = run(root, ['recap']);
    assert.equal(result.status, 0, result.said);
    assert.equal(contextOf(root, 'recap').league.format.type, declared);
    const warnings = result.said.split('\n').filter((line) => /reports a guillotine league/.test(line));
    assert.deepEqual(warnings, [
      `LEAGUE_FORMAT is ${declared}, but Sleeper reports a guillotine league. This edition is written as ${declared}, as declared.`,
    ]);
  });
}

test('declared guillotine on a Chopped league is built with no warning', () => {
  const root = leagueFolder('guillotine');
  const result = run(root, ['chop-recap']);
  assert.equal(result.status, 0, result.said);
  assert.doesNotMatch(result.said, /reports a guillotine league/);
  assert.equal(contextOf(root, 'chop-recap').league.format.source, 'declared');
});

test('doctor says a league run by hand is the one that has to be declared, only where that could be so', () => {
  const ordinary = run(leagueFolder(), ['doctor'], {});
  assert.match(ordinary.said, /Format +Redraft \(detected from Sleeper\)\n +Set LEAGUE_FORMAT in \.env if that is wrong \(a guillotine league run by hand can only be declared\)\n/);
  const chopped = run(leagueFolder(), ['doctor']);
  assert.match(chopped.said, /Format +Guillotine \(detected from Sleeper\)\n +Set LEAGUE_FORMAT in \.env if that is wrong\n +Sleeper runs this league as Chopped\.\n/);
});
