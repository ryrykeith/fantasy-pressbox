import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT, WORKSPACE_ENV_VAR } from '../src/config.mjs';
import { describeProviderChops } from '../src/eliminationReport.mjs';
import { normalizeLeague, normalizeTeams } from '../src/sleeper/normalize.mjs';
import { FAKE_LEAGUE_ID } from './fixtures/fake-sleeper-api-fetch.mjs';

// What Sleeper says about a league it runs as Chopped (docs/sleeper-data.md,
// "Chopped leagues"): read, shown in doctor, and used by the elimination ledger
// of a league declared guillotine (tests/reported-chops.test.mjs).
// Invented league only; nothing touches the network.

const leagueWith = (settings, options) =>
  normalizeLeague({ league_id: '123', name: 'Invented League', season: '2026', settings }, options);

test('a type 3 league is chopped by Sleeper, before and after its first chop', () => {
  assert.equal(leagueWith({ type: 3 }).providerChops, 'reported');
  assert.equal(leagueWith({ type: 3, last_chopped_leg: 4 }).providerChops, 'reported');
  assert.equal(leagueWith({ type: 3, disable_elimination: 0 }).providerChops, 'reported');
});

test('a type 3 league with eliminations disabled is off', () => {
  assert.equal(leagueWith({ type: 3, disable_elimination: 1 }).providerChops, 'off');
  assert.equal(leagueWith({ type: 3, disable_elimination: 1, last_chopped_leg: 4 }).providerChops, 'off');
});

test('every other league is neither', () => {
  for (const settings of [{ type: 0 }, { type: 1 }, { type: 2 }, {}, undefined, { type: 0, disable_elimination: 1 }]) {
    assert.equal(leagueWith(settings).providerChops, null, JSON.stringify(settings));
  }
});

test('a declared format differs only in what was detected, and does not carry the field', () => {
  for (const declaredFormatType of ['redraft', 'dynasty', 'guillotine']) {
    assert.deepEqual(leagueWith({ type: 3 }, { declaredFormatType }).format, {
      ...leagueWith({ type: 0 }, { declaredFormatType }).format,
      detectedType: 'guillotine',
    });
  }
});

test('a team carries the week Sleeper says it was chopped, or null', () => {
  const chopped = (settings) => normalizeTeams({ rosters: [{ roster_id: 1, settings }], users: [] })[0].choppedWeek;
  assert.equal(chopped({ eliminated: 5 }), 5);
  for (const settings of [{ eliminated: 0 }, {}, undefined, { eliminated: '5' }, { eliminated: null }, { eliminated: 1.5 }]) {
    assert.equal(chopped(settings), null, JSON.stringify(settings));
  }
});

test('an ordinary league gets no line', () => {
  assert.equal(describeProviderChops({ providerChops: null, format: { type: 'guillotine' } }), null);
  assert.equal(describeProviderChops({ format: { type: 'redraft' } }), null);
});

/* ------------------------------------------------------ the command line */

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const FAKE_API = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-sleeper-api-fetch.mjs');
const REPORTED = { type: 3, last_chopped_leg: 1 };
const OFF = { type: 3, disable_elimination: 1 };

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function run(args, { format = null, settings = {}, eliminated = {} } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-chopped-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n${format ? `LEAGUE_FORMAT=${format}\n` : ''}`);
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^(SLEEPER|ESPN|LEAGUE|PRESSBOX|FANTASY)_/.test(key)) delete env[key];
  }
  for (const key of ['DATA_DIR', 'OUTPUT_DIR', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', WORKSPACE_ENV_VAR]) delete env[key];
  env.FAKE_SLEEPER_LEAGUE_SETTINGS = JSON.stringify(settings);
  env.FAKE_SLEEPER_ELIMINATED = JSON.stringify(eliminated);
  const result = spawnSync(process.execPath, ['--import', FAKE_API, CLI, ...args, '--workspace', root], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  const said = `${result.stdout}\n${result.stderr}`.replaceAll(root, '<folder>');
  return { root, status: result.status, said };
}

const RUNS = 'Sleeper runs this league as Chopped';
const EMPTY = 'Sleeper calls this league Chopped but eliminates nobody. If it chops by hand, ';
// With nothing declared and eliminations on, the format itself changes:
// tests/detected-guillotine.test.mjs.
const DOCTOR_LINES = [
  ['guillotine', REPORTED, `${RUNS}.`],
  ['redraft', REPORTED, `${RUNS}: LEAGUE_FORMAT in .env should be guillotine.`],
  ['redraft', OFF, `${EMPTY}declare LEAGUE_FORMAT=guillotine and write each week in config/guillotine.yml.`],
  ['guillotine', OFF, `${EMPTY}write each week in config/guillotine.yml.`],
];

for (const [format, settings, line] of DOCTOR_LINES) {
  const name = `${settings === OFF ? 'eliminations off' : 'chopped by Sleeper'}, ${format ? `declared ${format}` : 'nothing declared'}`;
  test(`doctor adds one line and nothing else: ${name}`, () => {
    const ordinary = run(['doctor'], { format });
    const chopped = run(['doctor'], { format, settings, eliminated: { 4: 1 } });
    assert.equal(chopped.status, ordinary.status, chopped.said);
    assert.doesNotMatch(ordinary.said, /Sleeper (runs|calls) this league/);

    const lines = chopped.said.split('\n');
    const at = lines.indexOf(`${' '.repeat(21)}${line}`);
    assert.notEqual(at, -1, chopped.said);
    // Under Format, and before the next heading.
    assert.match(lines.slice(0, at).filter((text) => /^ {2}\S/.test(text)).at(-1), /^ {2}Format /);
    lines.splice(at, 1);
    // A guillotine league's ledger, printed last, takes its chops from Sleeper.
    const ledgerApart = format === 'guillotine' && settings === REPORTED;
    const compared = (text) => (ledgerApart ? text.split('  Survivors ')[0] : text);
    assert.equal(compared(lines.join('\n')), compared(ordinary.said));
    if (ledgerApart) {
      assert.match(chopped.said, /week 1 {2}Roster 4 \(reported by Sleeper\)/);
      assert.doesNotMatch(chopped.said, /No declared ledger/);
    }
  });
}

for (const [format, task, settings] of [
  ['redraft', 'preview', REPORTED],
  ['redraft', 'recap', REPORTED],
  ['redraft', 'rankings', REPORTED],
  ['dynasty', 'rankings', REPORTED],
  ['guillotine', 'survival-preview', OFF],
  ['guillotine', 'chop-recap', OFF],
  ['guillotine', 'survival-rankings', OFF],
]) {
  const name = settings === OFF ? 'the same with eliminations off' : 'the same in a Chopped league but for detectedType';
  test(`the ${format} ${task} prompt is ${name}`, () => {
    // Roster 2 scored the most in week 1, so a ledger that read the field would change.
    const prompts = [{}, { settings, eliminated: { 2: 1 } }].map((sleeper) => {
      const result = run([task], { format, ...sleeper });
      assert.equal(result.status, 0, result.said);
      const output = join(result.root, 'output');
      const file = readdirSync(output, { recursive: true }).find((name) => name.endsWith('-prompt.md'));
      assert.ok(file, result.said);
      return readFileSync(join(output, file), 'utf8').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '<time>');
    });
    const detected = (type) => `"detectedType": "${type}"`;
    assert.ok(prompts[1].includes(detected(settings === OFF ? 'redraft' : 'guillotine')));
    assert.equal(prompts[1].replace(detected('guillotine'), detected('redraft')), prompts[0]);
    assert.doesNotMatch(prompts[1], /providerChops|choppedWeek/);
  });
}
