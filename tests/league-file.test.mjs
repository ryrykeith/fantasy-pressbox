/**
 * The league file (src/leagueFile.mjs) and the commands that write and read it
 * (export-league, import-league in src/cli.mjs).
 *
 * Every league here is invented: the four-team Sleeper league the fake API
 * serves (tests/fixtures/fake-sleeper-api-fetch.mjs, league
 * 000000000000000000) and the twelve-team ESPN fixture league
 * (tests/fixtures/mock-espn-league.mjs). Every key and cookie is made up.
 * Nothing touches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';

import { PACKAGE_ROOT, WORKSPACE_ENV_VAR, loadConfig } from '../src/config.mjs';
import { espnImportLinks } from '../src/espn/urls.mjs';
import {
  LEAGUE_FILE_HISTORY_KINDS,
  LEAGUE_FILE_KIND,
  LEAGUE_FILE_SCHEMA_VERSION,
  LeagueFileError,
  leagueFileFromWorkspace,
  newLeagueFile,
  parseLeagueFile,
  readsLeagueFolderPath,
  serializeLeagueFile,
  storeDataFromLeagueFile,
  stripEspnPersonalData,
  validateLeagueFile,
  workspaceFromLeagueFile,
} from '../src/leagueFile.mjs';
import { inspectLeagueFile } from '../src/inspect.mjs';
import { LEAGUE_JSON_LIMITS } from '../src/lib/safeInput.mjs';
import { parseYaml, stringifyYaml } from '../src/lib/yaml.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { PACKAGE_NAME, PACKAGE_VERSION } from '../src/version.mjs';
import { createFakeEspnFetch } from './fixtures/fake-espn-fetch.mjs';
import { FAKE_LEAGUE_ID } from './fixtures/fake-sleeper-api-fetch.mjs';
import { FIXTURE_COOKIES, PUBLIC_LEAGUE_ID, SCORED_WEEK, SEASON as ESPN_SEASON } from './fixtures/mock-espn-league.mjs';

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const FAKE_SLEEPER_API = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-sleeper-api-fetch.mjs');
const THROWING_FETCH = join(PACKAGE_ROOT, 'tests', 'fixtures', 'throwing-fetch.mjs');

/** Every key a run could take from this shell instead of the league folder. */
const ENV_KEYS = [
  'SLEEPER_LEAGUE_ID', 'SLEEPER_SEASON', 'SLEEPER_POST_MAX_LENGTH', 'POST_MAX_LENGTH', 'ESPN_LEAGUE_ID',
  'ESPN_S2', 'ESPN_SWID', 'ESPN_ROUTE', 'LEAGUE_PROVIDER', 'LEAGUE_SEASON', 'LEAGUE_FORMAT', 'LEAGUE_DISPLAY_NAME',
  'FANTASY_WEEK', 'DATA_DIR', 'OUTPUT_DIR', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'AI_PROVIDER', 'AI_MODEL',
  'PRESSBOX_TONE', 'INCLUDE_EMOJI', 'DEBUG', WORKSPACE_ENV_VAR,
];

/** Invented secrets: none of these values may ever reach a league file. */
const SECRETS = {
  ANTHROPIC_API_KEY: 'sk-ant-invented-key-not-real-0001',
  OPENAI_API_KEY: 'sk-invented-openai-key-not-real-0002',
  ESPN_S2: 'INVENTED-ESPN-S2-COOKIE-VALUE-0003',
  ESPN_SWID: '{0E5A1F2B-3C4D-4E5F-8A9B-0C1D2E3F4A5B}',
  AI_PROVIDER: 'anthropic',
  AI_MODEL: 'invented-model-name-0004',
};

/** A braced GUID: the shape of an ESPN member ID and of the SWID cookie. */
const BRACED_GUID = /\{[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}/i;

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function tempDir(prefix) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  folders.push(root);
  return root;
}

function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const key of ENV_KEYS) delete env[key];
  return { ...env, ...extra };
}

/**
 * Runs the CLI on the league folder `root` (from inside it, or from its
 * parent when it does not exist yet) with `preload` replacing fetch, taking
 * nothing from this shell.
 */
function runCli(root, args, { preload = THROWING_FETCH, env = {} } = {}) {
  const result = spawnSync(process.execPath, ['--import', preload, CLI, ...args, '--workspace', root], {
    cwd: existsSync(root) ? root : dirname(root),
    env: cleanEnv(env),
    encoding: 'utf8',
  });
  return { ...result, said: `${result.stdout}\n${result.stderr}` };
}

function ok(result) {
  assert.equal(result.status, 0, result.said);
  return result;
}

/** Every file under `dir` as `{ relativePath: text }`, leaving out `skip` folders. */
function filesIn(dir, { skip = [] } = {}) {
  const out = {};
  const walk = (at) => {
    if (!existsSync(at)) return;
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      const rel = relative(dir, path).split(sep).join('/');
      if (entry.isDirectory()) {
        if (!skip.includes(rel)) walk(path);
      } else {
        out[rel] = readFileSync(path, 'utf8');
      }
    }
  };
  walk(dir);
  return out;
}

/** The settings a run of a folder sees: everything loadConfig resolves that a league file carries. */
function settingsOf(root) {
  const config = loadConfig({ workspaceRoot: root });
  return {
    league: { provider: config.league.provider, id: config.league.id, season: config.league.season, route: config.league.route },
    week: config.week,
    leagueDisplayName: config.leagueDisplayName,
    leagueFormat: config.leagueFormat,
    editorial: config.editorial,
    rankings: config.rankings,
    guillotine: config.guillotine,
    rookieDraft: config.rookieDraft,
  };
}

/* --------------------------------------------------------- the package side */

test('the version core names is the one package.json declares', () => {
  const manifest = JSON.parse(readFileSync(join(PACKAGE_ROOT, 'package.json'), 'utf8'));
  assert.equal(PACKAGE_NAME, manifest.name);
  assert.equal(PACKAGE_VERSION, manifest.version);
});

test('stringifyYaml writes what parseYaml reads back as the same value', () => {
  const values = [
    parseYaml(readFileSync(join(PACKAGE_ROOT, 'config', 'prospects.example.yml'), 'utf8')),
    {
      order: [
        { teams: 'non_playoff', sort: 'max_points_for', direction: 'ascending' },
        { teams: 'playoff', sort: 'max_points_for', direction: 'ascending' },
      ],
      rounds: 'linear',
      tank_watch: { start_week: 8 },
    },
    { eliminations: { 1: 'Bye Week Blues', 2: "It's #2: a name", 3: '"Quoted" # name' } },
    {
      'odd key: here': 'yes',
      numbers: [1, -2, 0.35, 12.5],
      flags: { on: true, off: false, none: null },
      banned_phrases: ['no', 'true', '42', 'with # hash', '  padded  '],
      nested: { list: [{ name: 'a', inner: { deep: 'x' }, tags: ['t1', 't2'] }] },
    },
  ];
  for (const value of values) assert.deepEqual(parseYaml(stringifyYaml(value)), value);
  assert.throws(() => stringifyYaml({ text: 'two\nlines' }), /text: a line break/);
  assert.throws(() => stringifyYaml({ text: `It's "both"` }), /text: a text holding both kinds of quote/);
  assert.throws(() => stringifyYaml({ list: [[1]] }), /list\.0: a list inside a list/);
  assert.throws(() => stringifyYaml({ small: 1e-9 }), /small: the number 1e-9/);
});

test('a new league file is valid, reads back unchanged, and holds every kind of history per season', () => {
  const file = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID, writtenAt: '2026-10-12T18:00:00.000Z' });
  assert.equal(file.schemaVersion, LEAGUE_FILE_SCHEMA_VERSION);
  assert.equal(file.kind, LEAGUE_FILE_KIND);
  assert.deepEqual(file.writtenBy, { package: PACKAGE_NAME, version: PACKAGE_VERSION, surface: 'cli' });
  assert.deepEqual(parseLeagueFile(serializeLeagueFile(file)), file);
  assert.equal(newLeagueFile({ surface: 'web' }).league.leagueId, null);

  const withSeason = { ...file, seasons: { 2026: { rankings: {} } } };
  assert.deepEqual(Object.keys(parseLeagueFile(JSON.stringify(withSeason)).seasons['2026']), LEAGUE_FILE_HISTORY_KINDS);
});

/** A refusal: a LeagueFileError naming `field`, its message matching `pattern`. */
function refused(fn, field, pattern = /./) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof LeagueFileError, `${error.name}: ${error.message}`);
    assert.equal(error.field, field, error.message);
    assert.match(error.message, pattern);
    if (field) assert.ok(error.message.includes(field), `the message names ${field}: ${error.message}`);
    return true;
  });
}

test('parseLeagueFile refuses unknown keys, a newer schemaVersion and malformed history, naming the field', () => {
  const file = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID });
  const read = (value) => () => parseLeagueFile(JSON.stringify(value), { name: 'league.json' });
  const season = (kinds) => ({ ...file, seasons: { 2026: kinds } });
  const ranking = { season: '2026', label: 'week-3', week: 3, rankings: [] };

  refused(read({ ...file, schemaVersion: LEAGUE_FILE_SCHEMA_VERSION + 1 }), 'schemaVersion', /newer version.*Update the package/s);
  refused(read({ ...file, schemaVersion: 0 }), 'schemaVersion', /no version of Fantasy Pressbox wrote/);
  refused(read({ ...file, kind: 'something.else' }), 'kind', /not a Fantasy Pressbox league file/);
  refused(read({ ...file, apiKey: 'x' }), 'apiKey', /not part of a league file/);
  refused(read({ ...file, settings: { ...file.settings, aiModel: 'x' } }), 'settings.aiModel', /not part of a league file/);
  refused(read({ ...file, league: { ...file.league, leagueId: 'abc' } }), 'league.leagueId');
  refused(read({ ...file, settings: { ...file.settings, week: 40 } }), 'settings.week', /0 to 25/);
  refused(read({ ...file, settings: { ...file.settings, format: 'dynsty' } }), 'settings.format', /not a league format/);
  refused(read({ ...file, settings: { ...file.settings, espnRoute: 'import' } }), 'settings.espnRoute', /only for an ESPN league/);
  refused(read({ ...file, settings: { ...file.settings, rankEmoji: { mode: 'sparkly' } } }), 'settings.rankEmoji.mode');
  refused(
    read({ ...file, settings: { ...file.settings, editorial: { output: { include_emoji: false } } } }),
    'settings.editorial.output.include_emoji',
    /its own setting/,
  );
  refused(
    read({ ...file, settings: { ...file.settings, rankings: { weights: { redraft: { starting_lineup: 2 } } } } }),
    'settings',
    /settings are refused/,
  );
  refused(read({ ...file, seasons: { 26: {} } }), 'seasons.26', /not a season/);
  refused(read(season({ scores: {} })), 'seasons.2026.scores', /not part of a league file/);
  refused(read(season({ rankings: { 'week-3': { ...ranking, rankings: 'first' } } })), 'seasons.2026.rankings.week-3.rankings', /must be a list/);
  refused(read(season({ rankings: { 'top-ten': ranking } })), 'seasons.2026.rankings.top-ten', /week-<n>, preseason or final/);
  refused(read(season({ snapshots: { 'week-30': {} } })), 'seasons.2026.snapshots.week-30', /weeks run 0 to 25/);
  refused(read(season({ snapshots: { 'week-3': { week: 4 } } })), 'seasons.2026.snapshots.week-3.week');
  refused(read(season({ predictions: { 'week-3': [] } })), 'seasons.2026.predictions.week-3', /must be a table/);
  refused(read(season({ editions: { 'week-3-rankings': { week: 3, task: 'rankings' } } })), 'seasons.2026.editions.week-3-rankings.text');
  refused(
    read(season({ editions: { 'week-3-limerick': { week: 3, task: 'limerick', text: '' } } })),
    'seasons.2026.editions.week-3-limerick',
    /not an edition/,
  );
  refused(read(season({ import: { league: { provider: 'yahoo', body: {} } } })), 'seasons.2026.import.league.provider');

  // Not JSON, and a prototype key, are refused before any field is looked at.
  assert.throws(() => parseLeagueFile('{ nope', { name: 'league.json' }), /league.json is not JSON/);
  assert.throws(
    () => parseLeagueFile(serializeLeagueFile(file).replace('"settings":{', '"settings":{"__proto__":{},'), { name: 'league.json' }),
    /league\.json.*__proto__/,
  );
});

test('a value shaped like an ESPN member ID is never written, wherever it is', () => {
  const file = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID });
  const holding = { ...file, settings: { ...file.settings, displayName: `League ${SECRETS.ESPN_SWID}` } };
  refused(() => serializeLeagueFile(holding), 'settings.displayName', /ESPN member ID/);
});

test('saved ESPN pages lose their members, owners, first and last names and every braced GUID', () => {
  const guid = '{11111111-2222-4333-8444-555555555555}';
  const page = {
    provider: 'espn',
    body: {
      members: [{ id: guid, displayName: 'someone', firstName: 'Real', lastName: 'Person' }],
      teams: [{ id: 1, name: 'Invented Team', owners: [guid], primaryOwner: guid, owner: { firstName: 'Real', lastName: 'Person' } }],
      transactions: [{ id: 'abc', memberId: guid, items: [{ playerId: 1 }] }],
      status: { creator: guid, notes: ['keep me', guid] },
      players: [{ id: 9, fullName: 'Kept Name' }],
    },
  };
  const stripped = stripEspnPersonalData(page);
  assert.deepEqual(stripped, {
    provider: 'espn',
    body: {
      members: [],
      teams: [{ id: 1, name: 'Invented Team', owners: [] }],
      transactions: [{ id: 'abc', items: [{ playerId: 1 }] }],
      status: { notes: ['keep me'] },
      players: [{ id: 9, fullName: 'Kept Name' }],
    },
  });
  assert.equal(page.body.members.length, 1, 'the page given is not changed');
});

/* ---------------------------------------------------------- folder mapping */

test('a folder is read through its allowlist: other .env lines are dropped, other files are skipped unread', () => {
  const env = [
    `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}`,
    ...Object.entries(SECRETS).map(([key, value]) => `${key}=${value}`),
    'DATA_DIR=elsewhere',
    'OUTPUT_DIR=posts',
    'DEBUG=true',
    'LEAGUE_DISPLAY_NAME="Taco Tuesday League"',
    'POST_MAX_LENGTH=700',
    'INCLUDE_EMOJI=false',
  ].join('\n');
  const { leagueFile, skipped, ignoredEnvKeys } = leagueFileFromWorkspace(
    [
      { path: '.env', text: env },
      { path: 'config/guillotine.yml', text: 'eliminations:\n  1: "Bye Week Blues"\n' },
      { path: 'data/rankings/2026/week-3.json', text: JSON.stringify({ week: 3, rankings: [] }) },
      { path: 'data/cache/players-nfl.json', text: '{ "not": "read" }' },
      { path: 'data/raw/2026/notes.json', text: '{}' },
      { path: 'output/2026-week03-rankings-prompt.md', text: 'prompt' },
      { path: '../outside/.env', text: 'x' },
      { path: '/etc/passwd', text: 'x' },
      { path: 'data\\raw\\2026\\week-1.json', text: '{}' },
    ],
    { surface: 'web' },
  );
  assert.deepEqual(ignoredEnvKeys, [...Object.keys(SECRETS), 'DATA_DIR', 'OUTPUT_DIR', 'DEBUG']);
  assert.deepEqual(skipped, [
    '../outside/.env',
    '/etc/passwd',
    'data/cache/players-nfl.json',
    'data/raw/2026/notes.json',
    'data\\raw\\2026\\week-1.json',
    'output/2026-week03-rankings-prompt.md',
  ]);
  const text = serializeLeagueFile(leagueFile);
  for (const value of Object.values(SECRETS)) assert.ok(!text.includes(value), value);
  for (const key of ['DATA_DIR', 'OUTPUT_DIR', 'DEBUG', 'elsewhere', 'posts']) assert.ok(!text.includes(key), key);
  assert.equal(leagueFile.settings.displayName, 'Taco Tuesday League');
  assert.equal(leagueFile.settings.maxChars, 700);
  assert.deepEqual(leagueFile.settings.rankEmoji, { mode: 'none' });
  assert.deepEqual(leagueFile.settings.declared.eliminations, { 1: 'Bye Week Blues' });
  assert.deepEqual(Object.keys(leagueFile.seasons['2026'].rankings), ['week-3']);

  assert.ok(readsLeagueFolderPath('data/tank-watch/2026/week-9.json'));
  assert.ok(readsLeagueFolderPath('data/editions/2026/week-3-rankings.json'));
  assert.ok(!readsLeagueFolderPath('data/cache/players-nfl.json'));
  assert.ok(!readsLeagueFolderPath('config/prospects.example.yml'));
});

test('a folder with a file that cannot be read is refused whole, naming the file and the field', () => {
  const env = { path: '.env', text: `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n` };
  const from = (...entries) => () => leagueFileFromWorkspace([env, ...entries], { surface: 'cli' });
  assert.throws(from({ path: 'data/rankings/2026/week-3.json', text: '{ "rankings": 3 }' }), (error) => {
    assert.equal(error.message, 'Could not read data/rankings/2026/week-3.json: rankings must be a list');
    return true;
  });
  assert.throws(from({ path: 'data/snapshots/2026/week-2.json', text: '{ broken' }), /data\/snapshots\/2026\/week-2\.json: it is not JSON/);
  assert.throws(from({ path: 'data/raw/2026/week-2.json', text: '{ "__proto__": {} }' }), /data\/raw\/2026\/week-2\.json.*__proto__/);
  assert.throws(from({ path: 'config/rookie-draft.yml', text: 'order:\n  - teams: everyone\n' }), /rookie-draft/);
  assert.throws(() => leagueFileFromWorkspace([{ path: 'config/rankings.yml', text: '' }], { surface: 'cli' }), /no \.env/);
});

test('config/rivalries.yml travels in the league file and comes back as the same file content', () => {
  const rivalries = [
    'rivalries:',
    '  - teams:',
    '      - Bye Week Blues',
    '      - Punt Intended',
    '    name: The Invented Cup',
    '    note: Started over an invented waiver claim.',
    '  - teams:',
    '      - Lowered Expectations',
    '      - 1',
    '',
  ].join('\n');
  const env = { path: '.env', text: `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n` };
  assert.ok(readsLeagueFolderPath('config/rivalries.yml'));
  const { leagueFile, skipped } = leagueFileFromWorkspace([env, { path: 'config/rivalries.yml', text: rivalries }], { surface: 'cli' });
  assert.deepEqual(skipped, []);
  assert.deepEqual(leagueFile.settings.declared.rivalries, {
    rivalries: [
      { teams: ['Bye Week Blues', 'Punt Intended'], name: 'The Invented Cup', note: 'Started over an invented waiver claim.' },
      { teams: ['Lowered Expectations', 1] },
    ],
  });
  // Through the serialized file and back to a folder.
  const written = workspaceFromLeagueFile(parseLeagueFile(serializeLeagueFile(leagueFile)));
  const entry = written.find((file) => file.path === 'config/rivalries.yml');
  assert.ok(entry, 'config/rivalries.yml is written');
  assert.deepEqual(parseYaml(entry.text), parseYaml(rivalries));
  const again = leagueFileFromWorkspace(written, { surface: 'cli' }).leagueFile;
  assert.deepEqual(again.settings.declared.rivalries, leagueFile.settings.declared.rivalries);
});

test('a league that declares no rivalries writes no config/rivalries.yml, and the shipped example declares none', () => {
  const env = { path: '.env', text: `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n` };
  const example = readFileSync(join(PACKAGE_ROOT, 'config', 'rivalries.yml'), 'utf8');
  const { leagueFile } = leagueFileFromWorkspace([env, { path: 'config/rivalries.yml', text: example }], { surface: 'cli' });
  assert.equal(leagueFile.settings.declared.rivalries, null);
  assert.ok(!workspaceFromLeagueFile(leagueFile).some((file) => file.path === 'config/rivalries.yml'));
  assert.equal(newLeagueFile({ provider: 'sleeper', leagueId: FAKE_LEAGUE_ID, surface: 'web' }).settings.declared.rivalries, null);
});

/* ------------------------------------------- the league ID of each season */

const OLD_ID = '111111111111111111';
const OLDER_ID = '222222222222222222';

/** A current file without the two keys version 3 added, as versions 1 and 2 hold it. */
function beforeVersion3(file) {
  const { storylines, ...declared } = file.settings.declared;
  const seasons = Object.entries(file.seasons).map(([season, { summary, ...kinds }]) => [season, kinds]);
  return { ...file, settings: { ...file.settings, declared }, seasons: Object.fromEntries(seasons) };
}

test('a version 1 file reads with no season IDs and is written back as version 1, its history unchanged', () => {
  const { seasonIds, ...league } = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID }).league;
  assert.deepEqual(seasonIds, {});
  const rankings = { 'week-3': { season: '2025', label: 'week-3', week: 3, rankings: [] } };
  const v1 = {
    ...beforeVersion3(newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID })),
    schemaVersion: 1,
    league,
    seasons: { 2025: { rankings }, 2026: { rankings: {} } },
  };
  const read = parseLeagueFile(JSON.stringify(v1));
  assert.deepEqual(read.league, { ...league, seasonIds: {} });
  assert.deepEqual(read.seasons['2025'].rankings, rankings);
  const written = JSON.parse(serializeLeagueFile(read));
  assert.equal(written.schemaVersion, 1);
  assert.deepEqual(written.league, league);
  assert.deepEqual(written.seasons['2025'].rankings, rankings);

  refused(() => validateLeagueFile({ ...v1, league: { ...league, seasonIds: { 2025: OLD_ID } } }), 'league.seasonIds', /version 1/);
  refused(() => validateLeagueFile({ ...v1, league: 'none' }), 'league', /must be a table/);
});

/** A file with a week of history in each of two seasons. */
function twoSeasonFile(seasonIds) {
  const file = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID, writtenAt: '2026-10-12T18:00:00.000Z' });
  const rankings = (season) => ({ rankings: { 'week-3': { season, label: 'week-3', week: 3, rankings: [] } } });
  return validateLeagueFile({
    ...file,
    league: { ...file.league, seasonIds },
    seasons: { 2025: rankings('2025'), 2026: rankings('2026') },
  });
}

test('a file with no earlier season IDs is written as version 1, with exactly the keys version 1 allows', () => {
  const file = twoSeasonFile({});
  assert.equal(file.schemaVersion, LEAGUE_FILE_SCHEMA_VERSION);
  const text = serializeLeagueFile(file);
  const written = JSON.parse(text);
  assert.equal(written.schemaVersion, 1);
  assert.deepEqual(Object.keys(written), ['schemaVersion', 'kind', 'writtenBy', 'writtenAt', 'league', 'settings', 'seasons']);
  assert.deepEqual(Object.keys(written.league), ['provider', 'leagueId']);
  assert.deepEqual(written.seasons, beforeVersion3(file).seasons);
  assert.doesNotMatch(text, /"summary"|"storylines"/);
  assert.deepEqual(parseLeagueFile(text), file);
  assert.deepEqual(file.league.seasonIds, {}, 'the file in memory is not changed');
});

/** The least a season summary holds, as the league file checks it. */
const summaryOf = (season, extra = {}) => ({ summary: { season, storylines: [], missing: [], ...extra } });

test('a file with a season summary or storylines is written as version 3, and neither key is in an older one', () => {
  for (const seasonIds of [{}, { 2025: OLD_ID }]) {
    const plain = twoSeasonFile(seasonIds);
    const older = JSON.parse(serializeLeagueFile(plain));
    assert.equal(older.schemaVersion, Object.keys(seasonIds).length ? 2 : 1);
    assert.doesNotMatch(JSON.stringify(older), /"summary"|"storylines"/);

    const withSummary = structuredClone(plain);
    withSummary.seasons['2025'].summary = summaryOf('2025');
    const withStorylines = structuredClone(plain);
    withStorylines.settings.declared.storylines = { storylines: { 2025: ['An invented comeback.'] } };
    for (const file of [withSummary, withStorylines]) {
      const text = serializeLeagueFile(file);
      assert.equal(JSON.parse(text).schemaVersion, 3);
      assert.deepEqual(parseLeagueFile(text), file);
    }

    // The same keys in a file that says it is older are refused, even empty.
    const lying = (change) => () => {
      const file = structuredClone(older);
      change(file);
      return validateLeagueFile(file);
    };
    refused(lying((file) => (file.seasons['2025'].summary = summaryOf('2025'))), 'seasons.2025.summary', /before version 3/);
    refused(lying((file) => (file.seasons['2025'].summary = {})), 'seasons.2025.summary', /before version 3/);
    refused(lying((file) => (file.settings.declared.storylines = null)), 'settings.declared.storylines', /before version 3/);
  }
});

test('storylines with no line declare none, and a bad summary or storyline is refused', () => {
  const file = twoSeasonFile({});
  const declaring = (storylines) => {
    const changed = structuredClone(file);
    changed.settings.declared.storylines = storylines;
    return changed;
  };
  const empty = validateLeagueFile(declaring({ storylines: { 2025: [] } }));
  assert.equal(empty.settings.declared.storylines, null);
  assert.equal(JSON.parse(serializeLeagueFile(empty)).schemaVersion, 1);
  const secret = 'x'.repeat(201);
  assert.throws(
    () => validateLeagueFile(declaring({ storylines: { 2025: [secret] } })),
    (error) => /settings\.declared\.storylines.*2025, storyline 1 is longer/.test(error.message) && !error.message.includes('xxxx'),
  );

  const summarised = (summary) => () => {
    const changed = structuredClone(file);
    changed.seasons['2025'].summary = summary;
    return validateLeagueFile(changed);
  };
  refused(summarised(summaryOf('2024')), 'seasons.2025.summary.summary.season', /must be "2025"/);
  refused(summarised({ 'week-1': summaryOf('2025').summary }), 'seasons.2025.summary.week-1', /expected summary/);
  refused(summarised({ summary: { season: '2025', storylines: [] } }), 'seasons.2025.summary.summary.missing', /list/);
});

test('config/storylines.yml survives export-league, import-league and migrate, and a bad one is refused without its text', () => {
  const root = tempDir('pressbox-storylines-');
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n`);
  writeFileSync(
    join(root, 'config', 'storylines.yml'),
    'storylines:\n  2025:\n    - "Punt Intended: 0-5, then won it all."\n    - The invented trade that sank a season.\n',
  );
  const declared = { 2025: ['Punt Intended: 0-5, then won it all.', 'The invented trade that sank a season.'] };
  assert.deepEqual(loadConfig({ workspaceRoot: root }).storylines, declared);
  assert.ok(readsLeagueFolderPath('config/storylines.yml'));

  const exportPath = join(tempDir('pressbox-storylines-out-'), 'league.json');
  ok(runCli(root, ['export-league', exportPath]));
  assert.equal(JSON.parse(readFileSync(exportPath, 'utf8')).schemaVersion, 3);
  const imported = join(tempDir('pressbox-storylines-in-'), 'league');
  ok(runCli(imported, ['import-league', exportPath]));
  assert.deepEqual(loadConfig({ workspaceRoot: imported }).storylines, declared);
  const moved = join(tempDir('pressbox-storylines-moved-'), 'league');
  ok(runCli(root, ['migrate', moved]));
  assert.deepEqual(loadConfig({ workspaceRoot: moved }).storylines, declared);

  const entry = { path: 'config/storylines.yml', text: `storylines:\n  2025:\n    - ${'private '.repeat(30)}\n` };
  assert.throws(
    () => leagueFileFromWorkspace([{ path: '.env', text: `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n` }, entry], { surface: 'cli' }),
    (error) => error.message.includes('storyline 1') && !error.message.includes('private'),
  );
});

test('a file with an earlier season ID is written as version 2 and keeps it', () => {
  const file = twoSeasonFile({ 2025: OLD_ID });
  const text = serializeLeagueFile(file);
  const written = JSON.parse(text);
  assert.equal(written.schemaVersion, 2);
  assert.deepEqual(written.league.seasonIds, { 2025: OLD_ID });
  assert.deepEqual(parseLeagueFile(text), file);
});

test('a bad season, a bad ID and one ID under two seasons are refused, naming the field', () => {
  const file = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID });
  const read = (seasonIds, settings = {}) => () =>
    parseLeagueFile(
      JSON.stringify({ ...file, league: { ...file.league, seasonIds }, settings: { ...file.settings, ...settings } }),
    );
  refused(read([OLD_ID]), 'league.seasonIds', /must be a table/);
  refused(read({ 25: OLD_ID }), 'league.seasonIds.25', /not a season/);
  refused(read({ 2025: 'abc' }), 'league.seasonIds.2025', /1 to 20 digits/);
  refused(read({ 2025: '1'.repeat(21) }), 'league.seasonIds.2025', /1 to 20 digits/);
  refused(read({ 2025: null }), 'league.seasonIds.2025', /1 to 20 digits/);
  refused(read({ 2024: OLD_ID, 2025: OLD_ID }), 'league.seasonIds.2025', /same league ID as 2024/);
  refused(read({ 2025: FAKE_LEAGUE_ID }), 'league.seasonIds.2025', /current league ID/);
  refused(read({ 2026: OLD_ID }, { season: '2026' }), 'league.seasonIds.2026', /current season/);
  assert.deepEqual(read({ 2024: OLDER_ID, 2025: OLD_ID })().league.seasonIds, { 2024: OLDER_ID, 2025: OLD_ID });
});

test('config/seasons.yml is refused by its file name, and an ID without quotes is never read as a number', () => {
  const env = { path: '.env', text: `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n` };
  const from = (text) => () => leagueFileFromWorkspace([env, { path: 'config/seasons.yml', text }], { surface: 'cli' });
  const said = (message) => (error) => {
    assert.equal(error.message, message);
    return true;
  };
  const unquoted = 'Could not read config/seasons.yml: 2025 must be a league ID of 1 to 20 digits, in quotes';
  assert.throws(from(`2025: ${OLD_ID}\n`), said(unquoted));
  assert.throws(from(`- "${OLD_ID}"\n`), said('Could not read config/seasons.yml: must be a table of season to league ID'));
  assert.deepEqual(from('# nothing yet\n')().leagueFile.league.seasonIds, {});

  // A command reading the folder refuses it the same way.
  const root = tempDir('pressbox-seasons-');
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, '.env'), env.text);
  writeFileSync(join(root, 'config', 'seasons.yml'), `2025: ${OLD_ID}\n`);
  assert.throws(() => loadConfig({ workspaceRoot: root }), said(unquoted));
});

test('config/seasons.yml and a two-season history survive export-league and import-league', () => {
  const root = tempDir('pressbox-seasons-');
  const ranking = (season) => `${JSON.stringify({ season, label: 'week-3', week: 3, rankings: [] }, null, 2)}\n`;
  const files = {
    '.env': `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n`,
    'config/seasons.yml': `2024: "${OLDER_ID}"\n2025: "${OLD_ID}"\n`,
    'data/rankings/2025/week-3.json': ranking('2025'),
    'data/rankings/2026/week-3.json': ranking('2026'),
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  const exportPath = join(tempDir('pressbox-seasons-out-'), 'league.json');
  const exported = ok(runCli(root, ['export-league', exportPath]));
  assert.doesNotMatch(exported.said, /Not read/);
  assert.deepEqual(parseLeagueFile(readFileSync(exportPath, 'utf8')).league.seasonIds, { 2024: OLDER_ID, 2025: OLD_ID });

  const copy = join(tempDir('pressbox-seasons-copy-'), 'league');
  ok(runCli(copy, ['import-league', exportPath]));
  assert.equal(readFileSync(join(copy, 'config', 'seasons.yml'), 'utf8'), files['config/seasons.yml']);
  assert.deepEqual(filesIn(join(copy, 'data')), filesIn(join(root, 'data')));
  assert.deepEqual(loadConfig({ workspaceRoot: copy }).seasonIds, { 2024: OLDER_ID, 2025: OLD_ID });

  // A league that declares none writes no file.
  const none = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID });
  assert.ok(!workspaceFromLeagueFile(none).some((file) => file.path === 'config/seasons.yml'));
});

test('a league file with a bad rivalry is refused, naming the field and never echoing the note', () => {
  const file = (rivalries) => {
    const base = newLeagueFile({ provider: 'sleeper', leagueId: FAKE_LEAGUE_ID, surface: 'web' });
    return { ...base, settings: { ...base.settings, declared: { ...base.settings.declared, rivalries } } };
  };
  assert.throws(() => validateLeagueFile(file({ rivalries: [{ teams: ['Only One'] }] })), /settings\.declared\.rivalries.*rivalry 1: teams must list exactly two/);
  const note = 'private '.repeat(40);
  assert.throws(
    () => validateLeagueFile(file({ rivalries: [{ teams: ['A', 'B'], note }] })),
    (error) => /note longer than 200 characters/.test(error.message) && !error.message.includes('private'),
  );
  assert.throws(() => validateLeagueFile(file('nope')), /settings\.declared\.rivalries must be a table/);
});

/* ------------------------------------------------ LEAGUE_FIRST_SEASON in the file */

test('settings.firstSeason: absent in an earlier file reads as null, and a value that is not a year is refused', () => {
  const file = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID });
  const { firstSeason, ...earlier } = file.settings;
  assert.equal(firstSeason, null);
  const read = (settings) => () => parseLeagueFile(JSON.stringify({ ...file, settings }), { name: 'league.json' });

  assert.equal(read(earlier)().settings.firstSeason, null, 'a file written before the field existed still validates');
  assert.equal(read({ ...earlier, firstSeason: 2021 })().settings.firstSeason, 2021);
  assert.equal(read({ ...earlier, firstSeason: null })().settings.firstSeason, null);
  for (const bad of ['2021', 1999, 2101, 2021.5, true]) {
    refused(read({ ...earlier, firstSeason: bad }), 'settings.firstSeason', /not a season/);
  }
});

test('LEAGUE_FIRST_SEASON is read from a folder, refused when it is not a year, and written back on import', () => {
  const folder = (value) => [{ path: '.env', text: `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\nLEAGUE_FIRST_SEASON=${value}\n` }];
  const { leagueFile, ignoredEnvKeys } = leagueFileFromWorkspace(folder('2021'), { surface: 'cli' });
  assert.equal(leagueFile.settings.firstSeason, 2021);
  assert.ok(!ignoredEnvKeys.includes('LEAGUE_FIRST_SEASON'));
  const env = workspaceFromLeagueFile(leagueFile).find((entry) => entry.path === '.env').text;
  assert.match(env, /^LEAGUE_FIRST_SEASON=2021$/m);

  assert.equal(leagueFileFromWorkspace(folder(''), { surface: 'cli' }).leagueFile.settings.firstSeason, null);
  const absent = leagueFileFromWorkspace([folder('')[0]], { surface: 'cli' }).leagueFile;
  assert.doesNotMatch(workspaceFromLeagueFile(absent).find((entry) => entry.path === '.env').text, /LEAGUE_FIRST_SEASON/);

  assert.throws(
    () => leagueFileFromWorkspace(folder('soon'), { surface: 'cli' }),
    (error) => error instanceof LeagueFileError && /LEAGUE_FIRST_SEASON in \.env is "soon"/.test(error.message),
  );
});

test('a folder with LEAGUE_FIRST_SEASON exported and imported again keeps it, and export does not list it as left out', () => {
  const root = tempDir('pressbox-league-file-first-season-');
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\nLEAGUE_FIRST_SEASON=2021\nDEBUG=false\n`);
  const exportPath = join(root, 'league.json');
  const exported = ok(runCli(root, ['export-league', exportPath]));
  assert.match(exported.said, /Left out of the file from \.env: DEBUG\./);
  assert.doesNotMatch(exported.said, /Left out[^\n]*LEAGUE_FIRST_SEASON/);

  const copy = join(tempDir('pressbox-league-file-first-season-import-'), 'rebuilt');
  ok(runCli(copy, ['import-league', exportPath]));
  assert.match(readFileSync(join(copy, '.env'), 'utf8'), /^LEAGUE_FIRST_SEASON=2021$/m);
  assert.equal(loadConfig({ workspaceRoot: copy }).leagueFirstSeason, 2021);
});

/* -------------------------------------------- the round trip, through the CLI */

/** A reply pasted back from a chat: posts, then the JSON block. */
const reply = (posts, block) => [...posts.flatMap((post) => [post, '%%%']).slice(0, -1), '```json', JSON.stringify(block, null, 2), '```', ''].join('\n');

test('a Sleeper league folder exported and imported again has identical data/ files and the same settings', () => {
  const root = tempDir('pressbox-league-file-sleeper-');
  writeFileSync(
    join(root, '.env'),
    [
      `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}`,
      'LEAGUE_FORMAT=redraft',
      'LEAGUE_DISPLAY_NAME="Invented Week Data League"',
      'PRESSBOX_TONE=deadpan',
      'SLEEPER_POST_MAX_LENGTH=800',
      ...Object.entries(SECRETS).map(([key, value]) => `${key}=${value}`),
      'DATA_DIR=./history',
      'OUTPUT_DIR=./posts',
      'DEBUG=false',
      '',
    ].join('\n'),
  );
  mkdirSync(join(root, 'config'));
  writeFileSync(
    join(root, 'config', 'editorial.yml'),
    'roast_intensity: high\nranking_emoji:\n  1: "👑"\n  2: "🍌"\nbanned_phrases:\n  - "it is what it is"\n',
  );
  writeFileSync(
    join(root, 'config', 'rookie-draft.yml'),
    'order:\n  - teams: non_playoff\n    sort: max_points_for\n    direction: ascending\n  - teams: playoff\n    sort: max_points_for\n    direction: ascending\nrounds: linear\ntank_watch:\n  start_week: 8\n',
  );
  writeFileSync(join(root, 'config', 'prospects.2027.yml'), readFileSync(join(PACKAGE_ROOT, 'config', 'prospects.example.yml'), 'utf8'));

  // Two weeks of history: the weeks captured, a ranking and a preview recorded from pasted replies.
  const sleeper = { preload: FAKE_SLEEPER_API };
  ok(runCli(root, ['rankings', '--week', '1'], sleeper));
  const teams = JSON.parse(readFileSync(join(root, 'history', 'snapshots', '2026', 'week-1.json'), 'utf8')).teams.map((t) => t.name);
  const rankingsReply = reply(['Week 1 rankings, post one.', 'Post two.'], teams.map((team, i) => ({ rank: i + 1, team })));
  writeFileSync(join(root, 'rankings-reply.txt'), rankingsReply);
  ok(runCli(root, ['record', join(root, 'rankings-reply.txt'), '--task', 'rankings', '--week', '1'], sleeper));
  ok(runCli(root, ['preview', '--week', '2'], sleeper));
  const previewReply = reply(['Week 2 preview.'], [
    { week: 2, team_a: teams[0], team_b: teams[1], predicted_winner: teams[0] },
    { week: 2, team_a: teams[2], team_b: teams[3], predicted_winner: teams[3] },
  ]);
  writeFileSync(join(root, 'preview-reply.txt'), previewReply);
  ok(runCli(root, ['record', join(root, 'preview-reply.txt'), '--task', 'preview', '--week', '2'], sleeper));

  // record keeps the whole reply beside what its block filed.
  const edition = JSON.parse(readFileSync(join(root, 'history', 'editions', '2026', 'week-1-rankings.json'), 'utf8'));
  assert.equal(edition.text, rankingsReply);
  assert.deepEqual([edition.season, edition.week, edition.task, edition.from], ['2026', 1, 'rankings', 'pasted']);
  assert.ok(existsSync(join(root, 'history', 'rankings', '2026', 'week-1.json')));
  assert.equal(JSON.parse(readFileSync(join(root, 'history', 'editions', '2026', 'week-2-preview.json'), 'utf8')).text, previewReply);
  assert.ok(existsSync(join(root, 'history', 'predictions', '2026', 'week-2.json')));

  const exportPath = join(root, 'league.json');
  const exported = ok(runCli(root, ['export-league', exportPath]));
  assert.match(exported.said, /League file written to/);
  assert.match(exported.said, /Left out of the file from \.env: ANTHROPIC_API_KEY, OPENAI_API_KEY, ESPN_S2, ESPN_SWID, AI_PROVIDER, AI_MODEL, DATA_DIR, OUTPUT_DIR, DEBUG/);
  assert.match(exported.said, /Not read: .*data\/cache\//);

  // No secret, and no setting a league file never holds.
  const text = readFileSync(exportPath, 'utf8');
  for (const [key, value] of Object.entries(SECRETS)) assert.ok(!text.includes(value), `${key}'s value reached the file`);
  for (const key of [...Object.keys(SECRETS), 'DATA_DIR', 'OUTPUT_DIR', 'DEBUG', './history', './posts']) {
    assert.ok(!text.includes(key), `${key} reached the file`);
  }
  const file = parseLeagueFile(text);
  assert.deepEqual(file.writtenBy, { package: PACKAGE_NAME, version: PACKAGE_VERSION, surface: 'cli' });
  assert.deepEqual(file.settings.rankEmoji, { mode: 'custom', table: { 1: '👑', 2: '🍌' } });
  assert.equal(file.settings.roastIntensity, 'high');
  assert.equal(file.settings.tone, 'deadpan');

  // Imported into a new folder: the same data/ files, byte for byte, and the same settings.
  const copy = join(tempDir('pressbox-league-file-import-'), 'rebuilt');
  const imported = ok(runCli(copy, ['import-league', exportPath]));
  assert.match(imported.said, /Imported the Sleeper league 000000000000000000/);
  // league-history is a cache like cache/: read from Sleeper again, never carried in the file.
  assert.deepEqual(filesIn(join(copy, 'data')), filesIn(join(root, 'history'), { skip: ['cache', 'league-history'] }));
  assert.match(exported.said, /Not read: .*data\/league-history\//);
  assert.deepEqual(settingsOf(copy), settingsOf(root));
  assert.ok(!readFileSync(join(copy, '.env'), 'utf8').includes('API_KEY'));

  // Exported again, the rebuilt folder writes the same file but for when it was written.
  ok(runCli(copy, ['export-league', join(copy, 'again.json')]));
  const undated = (json) => ({ ...JSON.parse(json), writtenAt: null });
  assert.deepEqual(undated(readFileSync(join(copy, 'again.json'), 'utf8')), undated(text));

  // The history reads the same from a memory store built from the file.
  const store = createMemoryStore(storeDataFromLeagueFile(file));
  assert.deepEqual(store.loadPreviousRankings('2026', 2).rankings.map((entry) => entry.team), teams);
  assert.equal(store.loadEdition('2026', 2, 'preview').text, previewReply);

  // An import never writes over a league.
  const again = runCli(copy, ['import-league', exportPath]);
  assert.notEqual(again.status, 0);
  assert.match(again.said, /already a league folder/);
  const partial = tempDir('pressbox-league-file-partial-');
  mkdirSync(join(partial, 'data', 'rankings', '2026'), { recursive: true });
  writeFileSync(join(partial, 'data', 'rankings', '2026', 'week-1.json'), '{}\n');
  const over = runCli(partial, ['import-league', exportPath]);
  assert.notEqual(over.status, 0);
  assert.match(over.said, /already holds data\/rankings\/2026\/week-1\.json/);
  assert.equal(readFileSync(join(partial, 'data', 'rankings', '2026', 'week-1.json'), 'utf8'), '{}\n');
  assert.ok(!existsSync(join(partial, '.env')));
});

test('a Chopped league with no declared format is exported and imported undeclared, and detected when opened', () => {
  const chopped = {
    preload: FAKE_SLEEPER_API,
    env: { FAKE_SLEEPER_LEAGUE_SETTINGS: '{"type":3}', FAKE_SLEEPER_ELIMINATED: '{"4":1}' },
  };
  const root = tempDir('pressbox-league-file-chopped-');
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n`);
  ok(runCli(root, ['fetch', '--week', '1'], chopped));

  const exportPath = join(root, 'league.json');
  ok(runCli(root, ['export-league', exportPath]));
  const file = parseLeagueFile(readFileSync(exportPath, 'utf8'));
  assert.equal(file.settings.format, null);
  const report = inspectLeagueFile(file);
  assert.deepEqual(report.format, { declared: null, detected: 'guillotine', effective: 'guillotine', winner: 'detected' });
  assert.deepEqual(report.thisWeek.missing.map((m) => m.task), ['survival-preview', 'survival-rankings']);

  const copy = join(tempDir('pressbox-league-file-import-'), 'rebuilt');
  ok(runCli(copy, ['import-league', exportPath]));
  assert.equal(loadConfig({ workspaceRoot: copy }).leagueFormat, null);
  assert.deepEqual(filesIn(join(copy, 'data')), filesIn(join(root, 'data'), { skip: ['cache', 'league-history'] }));

  const doctor = ok(runCli(copy, ['doctor'], chopped));
  assert.match(doctor.said, /Format +Guillotine \(detected from Sleeper\)/);
  ok(runCli(copy, ['chop-recap', '--week', '1'], chopped));
});

test('a league file says whether its league is best ball, and an older one without that still imports', () => {
  const bestBall = { preload: FAKE_SLEEPER_API, env: { FAKE_SLEEPER_API_SETTINGS: '{"best_ball":1}' } };
  const root = tempDir('pressbox-league-file-best-ball-');
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n`);
  ok(runCli(root, ['fetch', '--week', '1'], bestBall));

  const exportPath = join(root, 'league.json');
  ok(runCli(root, ['export-league', exportPath]));
  const file = parseLeagueFile(readFileSync(exportPath, 'utf8'));
  assert.equal(inspectLeagueFile(file).league.bestBall, true);

  // Imported with no network, and exported again: still best ball.
  const copy = join(tempDir('pressbox-league-file-import-'), 'rebuilt');
  ok(runCli(copy, ['import-league', exportPath]));
  const again = join(copy, 'again.json');
  ok(runCli(copy, ['export-league', again]));
  const returned = parseLeagueFile(readFileSync(again, 'utf8'));
  assert.deepEqual(returned.seasons, file.seasons);
  assert.equal(inspectLeagueFile(returned).league.bestBall, true);

  // A file whose weeks were saved before the setting was read.
  const older = structuredClone(file);
  for (const { snapshots } of Object.values(older.seasons)) {
    for (const saved of Object.values(snapshots)) delete saved.league.bestBall;
  }
  const olderPath = join(root, 'older.json');
  writeFileSync(olderPath, JSON.stringify(older));
  assert.equal(inspectLeagueFile(parseLeagueFile(readFileSync(olderPath, 'utf8'))).league.bestBall, null);
  const olderCopy = join(tempDir('pressbox-league-file-import-'), 'rebuilt');
  ok(runCli(olderCopy, ['import-league', olderPath]));
  // Sleeper's setting is read as soon as the league is opened.
  assert.match(ok(runCli(olderCopy, ['doctor'], bestBall)).said, /Format +Redraft, best ball \(detected from Sleeper\)/);
});

test('an ESPN league file holds no member ID, owner or real name, and the rebuilt folder builds the same recap', async () => {
  const root = tempDir('pressbox-league-file-espn-');
  writeFileSync(
    join(root, '.env'),
    [
      'LEAGUE_PROVIDER=espn',
      `ESPN_LEAGUE_ID=${PUBLIC_LEAGUE_ID}`,
      `LEAGUE_SEASON=${ESPN_SEASON}`,
      'LEAGUE_FORMAT=redraft',
      `ESPN_S2=${SECRETS.ESPN_S2}`,
      `ESPN_SWID=${SECRETS.ESPN_SWID}`,
      `ANTHROPIC_API_KEY=${SECRETS.ANTHROPIC_API_KEY}`,
      '',
    ].join('\n'),
  );

  // The pages a person would save, with the fixture's member IDs in ESPN's braced
  // GUID form, a primaryOwner on each team, and each member's real name.
  const memberGuid = (n) => `{000000${n}-AAAA-4BBB-8CCC-DDDDEEEEFFFF}`;
  const people = (text) =>
    text
      .replace(/\{FIXTURE-MEMBER-(\d+)\}/g, (_, n) => memberGuid(n))
      .replace(/"owners":\["(\{[^"]+\})"\]/g, '"owners":["$1"],"primaryOwner":"$1"');
  const fetch = createFakeEspnFetch();
  const links = espnImportLinks({ leagueId: PUBLIC_LEAGUE_ID, season: ESPN_SEASON, weeks: [SCORED_WEEK] });
  const saved = [];
  for (const [kind, url] of [['league', links.league], ['matchups', links.weeks[0].matchups], ['transactions', links.weeks[0].transactions]]) {
    const path = join(root, `saved-${kind}.json`);
    writeFileSync(path, people(await (await fetch(url)).text()));
    saved.push(path);
  }
  const page = readFileSync(saved[0], 'utf8');
  assert.match(page, BRACED_GUID, 'the saved page holds member IDs');
  assert.match(page, /"primaryOwner"/);
  assert.match(page, /Firstname1/);
  ok(runCli(root, ['import-espn', '--week', String(SCORED_WEEK), ...saved]));
  ok(runCli(root, ['recap', '--week', String(SCORED_WEEK)]));
  const recap = `${ESPN_SEASON}-week0${SCORED_WEEK}-recap-prompt.md`;
  assert.match(readFileSync(join(root, 'data', 'import', String(ESPN_SEASON), 'league.json'), 'utf8'), BRACED_GUID);

  const exportPath = join(root, 'espn-league.json');
  ok(runCli(root, ['export-league', exportPath]));
  const text = readFileSync(exportPath, 'utf8');
  assert.doesNotMatch(text, BRACED_GUID);
  assert.doesNotMatch(text, /Firstname|Lastname|"firstName"|"lastName"|"primaryOwner"|"memberId"|FIXTURE-MEMBER/);
  for (const value of [SECRETS.ESPN_S2, SECRETS.ESPN_SWID, SECRETS.ANTHROPIC_API_KEY, ...Object.values(FIXTURE_COOKIES)]) {
    assert.ok(!text.includes(value), `${value} reached the file`);
  }
  const file = parseLeagueFile(text);
  const league = file.seasons[String(ESPN_SEASON)].import.league;
  assert.deepEqual(league.body.members, []);
  assert.ok(league.body.teams.every((team) => Array.isArray(team.owners) && team.owners.length === 0));

  const copy = tempDir('pressbox-league-file-espn-import-');
  ok(runCli(copy, ['import-league', exportPath]));
  ok(runCli(copy, ['recap', '--week', String(SCORED_WEEK)]));
  const undated = (prompt) => prompt.replace(/"generatedAt": "[^"]+"/g, '"generatedAt": "…"');
  assert.equal(undated(readFileSync(join(copy, 'output', recap), 'utf8')), undated(readFileSync(join(root, 'output', recap), 'utf8')));
});

/** A league file whose serialized text is exactly `bytes` long, padded through rankings entries of ordinary-sized strings. */
function leagueFileOfSize(bytes) {
  const file = newLeagueFile({ surface: 'cli', leagueId: FAKE_LEAGUE_ID });
  const rankings = {};
  file.seasons = { 2026: { rankings } };
  const entries = 10;
  for (let week = 1; week <= entries; week += 1) {
    rankings[`week-${week}`] = { season: '2026', label: `week-${week}`, week, rankings: [] };
  }
  // Serializing fills in defaults, so the written text is longer than the object stringified.
  const written = Buffer.byteLength(serializeLeagueFile(file));
  const need = bytes - written;
  // m strings cost their characters, two quotes each and a comma between neighbours in a list.
  const overhead = (m) => 3 * m - Math.min(m, entries);
  let count = 1;
  while (need - overhead(count) > 90_000 * count) count += 1;
  let chars = need - overhead(count);
  for (let i = 0; i < count; i += 1) {
    const length = Math.min(90_000, chars);
    chars -= length;
    rankings[`week-${(i % entries) + 1}`].rankings.push('x'.repeat(length));
  }
  return file;
}

const LIMIT = LEAGUE_JSON_LIMITS.maxBytes;

test('serializeLeagueFile reads back text at the byte limit and refuses text over it, naming size and limit', () => {
  const atLimit = serializeLeagueFile(leagueFileOfSize(LIMIT));
  assert.equal(Buffer.byteLength(atLimit), LIMIT);
  assert.equal(parseLeagueFile(atLimit, { name: 'league.json' }).seasons['2026'].rankings['week-1'].week, 1);

  refused(() => serializeLeagueFile(leagueFileOfSize(LIMIT + 1)), '', /would be 20\.0 MB, over the 20\.0 MB a league file may be\. It was not written/);
  refused(() => serializeLeagueFile(leagueFileOfSize(LIMIT + 5 * 1024 * 1024)), '', /would be 25\.0 MB, over the 20\.0 MB/);
});

test('export-league exits non-zero and writes no file when the league file would be over the limit', () => {
  const root = tempDir('export-over-limit');
  mkdirSync(join(root, 'data', 'rankings', '2026'), { recursive: true });
  writeFileSync(join(root, '.env'), `LEAGUE_PROVIDER=sleeper\nSLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n`);
  // Each file is under the 20 MB a single file is read at; together they are not.
  const chunk = 'x'.repeat(90_000);
  for (let week = 1; week <= 9; week += 1) {
    const entry = { season: '2026', label: `week-${week}`, week, rankings: Array.from({ length: 30 }, () => chunk) };
    writeFileSync(join(root, 'data', 'rankings', '2026', `week-${week}.json`), JSON.stringify(entry));
  }
  const target = join(root, 'league.json');
  const result = runCli(root, ['export-league', target]);
  assert.notEqual(result.status, 0, result.said);
  assert.match(result.said, /would be \d+\.\d MB, over the 20\.0 MB a league file may be/);
  assert.ok(!existsSync(target));
});
