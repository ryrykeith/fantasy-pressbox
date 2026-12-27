/**
 * The guillotine refusals read the league's resolved format, not only the
 * declared one (src/edition.mjs, src/cli.mjs#catchUpEditions).
 *
 * - Nothing declared, resolved guillotine: every head-to-head edition is
 *   refused once the league is open, before a week is read or a file written.
 * - A declared format is refused with no request at all.
 *
 * An invented league from the stand-in Sleeper API; nothing touches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// First: it changes src/sleeper/normalize.mjs as it loads, so everything from
// src/ is imported after it.
import './fixtures/detected-format.mjs';

const { FAKE_LEAGUE_ID } = await import('./fixtures/fake-sleeper-api-fetch.mjs');
const { loadConfig, loadDiskAssets, PACKAGE_ROOT, WORKSPACE_ENV_VAR } = await import('../src/config.mjs');
const { prepareEdition } = await import('../src/edition.mjs');
const { createMemoryPlayerCache } = await import('../src/playerCache.mjs');
const { createStore } = await import('../src/store.mjs');

const HEAD_TO_HEAD = ['preview', 'recap', 'rankings', 'preseason-rankings', 'postseason'];
const SURVIVAL = ['survival-preview', 'chop-recap', 'survival-rankings'];

const sleeperFetch = globalThis.fetch;
const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function leagueFolder(declared) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-resolved-guillotine-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\n${declared ? `LEAGUE_FORMAT=${declared}\n` : ''}`);
  return root;
}

/** One edition built on disk. → `{ prepared, error, requests, files }` */
async function build(task, { declared = null, detected = null } = {}) {
  const root = leagueFolder(declared);
  const config = loadConfig({ workspaceRoot: root });
  assert.equal(config.leagueFormat, declared);
  const requests = [];
  globalThis.FAKE_DETECTED_FORMAT = detected;
  globalThis.fetch = (url, init) => {
    requests.push(String(url));
    return sleeperFetch(url, init);
  };
  let prepared = null;
  let error = null;
  try {
    prepared = await prepareEdition({
      task,
      week: task === 'survival-preview' ? 2 : 1,
      settings: { ...config, playerCache: createMemoryPlayerCache() },
      store: createStore({ dataDir: config.dataDir }),
      assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    });
  } catch (caught) {
    error = caught;
  } finally {
    globalThis.fetch = sleeperFetch;
    globalThis.FAKE_DETECTED_FORMAT = null;
  }
  return { prepared, error, requests, files: readdirSync(root) };
}

const weekReads = (requests) => requests.filter((url) => /\/(matchups|transactions)\//.test(url));

test('nothing declared, resolved guillotine: every head-to-head edition is refused before anything is written', async () => {
  for (const task of HEAD_TO_HEAD) {
    const { error, requests, files } = await build(task, { detected: 'guillotine' });
    assert.match(error?.message ?? 'built', /^This is a guillotine league/, task);
    assert.ok(requests.length > 0, `${task}: the league was opened to find out`);
    assert.deepEqual(weekReads(requests), [], `${task}: no week was read`);
    assert.deepEqual(files, ['.env'], `${task}: nothing was written`);
  }
});

test('nothing declared, resolved guillotine: the survival editions are built', async () => {
  for (const task of SURVIVAL) {
    const { prepared, error } = await build(task, { detected: 'guillotine' });
    assert.equal(error, null, `${task}: ${error?.stack}`);
    assert.equal(prepared.built, true, task);
    assert.equal(prepared.context.league.format.type, 'guillotine');
  }
});

test('nothing declared, not guillotine: a survival edition is refused once the league is open', async () => {
  for (const detected of [null, 'dynasty']) {
    for (const task of SURVIVAL) {
      const { error, requests, files } = await build(task, { detected });
      assert.match(error?.message ?? 'built', /nobody is eliminated/, task);
      assert.ok(requests.length > 0, task);
      assert.deepEqual(weekReads(requests), [], task);
      assert.deepEqual(files, ['.env'], task);
    }
  }
});

test('a declared format is refused with no request, whatever detection would say', async () => {
  const cases = [
    ...HEAD_TO_HEAD.map((task) => ({ task, declared: 'guillotine', detected: null, message: /^This is a guillotine league/ })),
    ...SURVIVAL.map((task) => ({ task, declared: 'redraft', detected: 'guillotine', message: /nobody is eliminated/ })),
    ...SURVIVAL.map((task) => ({ task, declared: 'dynasty', detected: 'guillotine', message: /nobody is eliminated/ })),
  ];
  for (const { task, declared, detected, message } of cases) {
    const { error, requests, files } = await build(task, { declared, detected });
    assert.match(error?.message ?? 'built', message, `${task}, declared ${declared}`);
    assert.deepEqual(requests, [], `${task}, declared ${declared}: nothing was asked for`);
    assert.deepEqual(files, ['.env'], `${task}, declared ${declared}`);
  }
});

test('a declared format wins over the detected one', async () => {
  const { prepared, error } = await build('recap', { declared: 'redraft', detected: 'guillotine' });
  assert.equal(error, null, error?.stack);
  assert.equal(prepared.built, true);
});

/* ------------------------------------------------------ the command line */

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const fixture = (name) => join(PACKAGE_ROOT, 'tests', 'fixtures', name);

function runCli(args, { detected = null } = {}) {
  const root = leagueFolder(null);
  const env = { ...process.env, FAKE_SLEEPER_API_LOG: join(root, 'network.log') };
  for (const key of ['SLEEPER_LEAGUE_ID', 'LEAGUE_FORMAT', 'LEAGUE_PROVIDER', 'FANTASY_WEEK', 'DATA_DIR', 'OUTPUT_DIR', WORKSPACE_ENV_VAR]) {
    delete env[key];
  }
  if (detected) env.FAKE_DETECTED_FORMAT = detected;
  const result = spawnSync(
    process.execPath,
    ['--import', fixture('detected-format.mjs'), '--import', fixture('fake-sleeper-api-fetch.mjs'), CLI, ...args, '--workspace', root],
    { cwd: root, env, encoding: 'utf8', input: '' },
  );
  return { ...result, root, said: `${result.stdout}\n${result.stderr}` };
}

test('catch-up builds no edition for a league resolved as guillotine with nothing declared', () => {
  const args = ['catch-up', '--editions', 'preview,recap,rankings'];
  const guillotine = runCli(args, { detected: 'guillotine' });
  assert.equal(guillotine.status, 0, guillotine.said);
  assert.match(guillotine.stdout, /No missed editions are built for a guillotine league/);
  assert.ok(!readdirSync(guillotine.root).includes('output'), guillotine.said);

  // The same league, detected as it really is, gets its missed editions.
  const redraft = runCli(args);
  assert.equal(redraft.status, 0, redraft.said);
  assert.ok(readdirSync(join(redraft.root, 'output')).length > 0, redraft.said);
});

test('the command line names its own command in the refusal, and reads no week', () => {
  const result = runCli(['recap', '--week', '1'], { detected: 'guillotine' });
  assert.equal(result.status, 1, result.said);
  assert.match(result.said, /This is a guillotine league/);
  assert.match(result.said, /Run `chop-recap` instead: .+ chop-recap/);
  assert.doesNotMatch(readFileSync(join(result.root, 'network.log'), 'utf8'), /\/matchups\//);
  assert.ok(!readdirSync(result.root).includes('output'));
});
