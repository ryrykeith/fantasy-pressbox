/**
 * Best ball leagues: Sleeper picks each team's best lineup after the games
 * (docs/best-ball.md). The league carries it as `bestBall`, beside its format.
 *
 * Every league, team and score here is invented, and the Sleeper API is a
 * stand-in: nothing reaches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { loadConfig, loadDiskAssets, PACKAGE_ROOT, WORKSPACE_ENV_VAR } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { normalizeLeague } from '../src/sleeper/normalize.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { LEAGUE, PLAYOFF_WEEK_START, installFakeSleeper } from './fixtures/playoff-league.mjs';

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const FAKE_SLEEPER_API = pathToFileURL(join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-sleeper-api-fetch.mjs')).href;

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function leagueFolder(env) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-best-ball-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), env);
  return root;
}

test('bestBall is true only when Sleeper says the league is best ball', () => {
  assert.equal(normalizeLeague({ settings: { best_ball: 1 } }).bestBall, true);
  assert.equal(normalizeLeague({ settings: { best_ball: 0 } }).bestBall, false);
  assert.equal(normalizeLeague({ settings: { best_ball: null } }).bestBall, false);
  assert.equal(normalizeLeague({ settings: {} }).bestBall, false);
  assert.equal(normalizeLeague({}).bestBall, false);
});

test('a dynasty best ball league is still dynasty, and its format says nothing of best ball', () => {
  const league = normalizeLeague({ settings: { type: 2, best_ball: 1 } });
  assert.equal(league.bestBall, true);
  assert.equal(league.format.type, 'dynasty');
  assert.deepEqual(league.format, normalizeLeague({ settings: { type: 2 } }).format);
});

/** The Format line `doctor` prints for the invented league with these raw settings. */
function doctorFormatLine(settings, format = '') {
  const root = leagueFolder(`SLEEPER_LEAGUE_ID=000000000000000000\nSLEEPER_SEASON=2026\nLEAGUE_FORMAT=${format}\n`);
  const env = { ...process.env, FAKE_SLEEPER_API_SETTINGS: JSON.stringify(settings) };
  for (const key of ['SLEEPER_LEAGUE_ID', 'SLEEPER_SEASON', 'FANTASY_WEEK', 'LEAGUE_FORMAT', WORKSPACE_ENV_VAR]) {
    delete env[key];
  }
  const result = spawnSync(process.execPath, ['--import', FAKE_SLEEPER_API, CLI, 'doctor', '--workspace', root], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  return result.stdout.split('\n').find((line) => line.startsWith('  Format  '));
}

test('doctor names best ball on its Format line, and prints an ordinary league as before', () => {
  assert.equal(doctorFormatLine({ best_ball: 1 }), '  Format             Redraft, best ball (detected from Sleeper)');
  assert.equal(doctorFormatLine({ best_ball: 1 }, 'dynasty'), '  Format             Dynasty, best ball (declared)');
  assert.equal(doctorFormatLine({}), '  Format             Redraft (detected from Sleeper)');
});

/** A context without the fields and awards that judge a lineup, which a best ball week never has. */
const JUDGEMENTS = new Set(['potentialPoints', 'lineupEfficiency', 'bestPossibleLineup', 'benchPain', 'managerOfTheWeek', 'lineupMalpractice']);
function withoutWeekJudgements(context) {
  const strip = (value) => JSON.parse(JSON.stringify(value, (key, inner) => (JUDGEMENTS.has(key) ? undefined : inner)));
  return { ...context, ...(context.previousWeek ? { previousWeek: strip(context.previousWeek) } : {}), ...(context.thisWeek ? { thisWeek: strip(context.thisWeek) } : {}) };
}

// The words of each prompt are in tests/best-ball-editions.test.mjs and tests/best-ball-preview.test.mjs.
test('best ball leaves the lineup judgements out of a ranking\'s data, says so, and changes nothing else', async () => {
  const realFetch = globalThis.fetch;
  const build = async (task, settings, { store = createMemoryStore(), ...served } = {}) => {
    installFakeSleeper({ settings, ...served });
    const root = leagueFolder(`SLEEPER_LEAGUE_ID=${LEAGUE.id}\nLEAGUE_FORMAT=redraft\nLEAGUE_FIRST_SEASON=2026\n`);
    const config = loadConfig({ workspaceRoot: root, envPath: join(root, '.env') });
    const { context } = await prepareEdition({
      task,
      week: PLAYOFF_WEEK_START,
      settings: { ...config, playerCache: createMemoryPlayerCache() },
      store,
      assets: loadDiskAssets({ promptsDir: config.promptsDir }),
      log: { say() {}, warn() {} },
    });
    // Through JSON, as the prompt carries it: an undefined field is no field.
    return JSON.parse(JSON.stringify({ ...context, generatedAt: 'NOW' }));
  };
  try {
    const { bestBall, weekNotFinal, ...context } = await build('rankings', { best_ball: 1 });
    assert.match(bestBall.note, /Lineups set themselves/);
    // Sleeper has scored week 14 here, not 15.
    assert.match(weekNotFinal.note, /Week 15 is not settled/);

    const ordinary = withoutWeekJudgements(await build('rankings', {}));
    for (const award of ['manager_of_week', 'lineup_malpractice', 'bench_pain']) delete ordinary.editorial.awards[award];
    for (const team of ordinary.teams) delete team.potentialPoints;
    // Nobody has won an unsettled week, so the same facts go by other names.
    const SO_FAR = { winner: 'leader', loser: 'trailer', highestLosingScore: 'highestTrailingScore' };
    ordinary.thisWeek = JSON.parse(
      JSON.stringify(ordinary.thisWeek).replace(/"(winner|loser|highestLosingScore)":/g, (_, key) => `"${SO_FAR[key]}":`),
    );
    assert.deepEqual(context, ordinary);

    // The league switches after week 15 is settled. A recap keeps the rule its
    // week was played under, and a current ranking takes the new one.
    const settled = { store: createMemoryStore(), lastScoredLeg: 15, week15Points: (id) => 100 + id };
    assert.ok(!('weekNotFinal' in (await build('recap', { best_ball: 1 }, settled))));
    assert.ok('bestBall' in (await build('recap', {}, settled)));
    assert.ok(!('bestBall' in (await build('rankings', {}, settled))));

    const other = { ...settled, store: createMemoryStore() };
    assert.ok(!('bestBall' in (await build('recap', {}, other))));
    const ranking = await build('rankings', { best_ball: 1 }, other);
    assert.ok('bestBall' in ranking);
    assert.deepEqual(ranking.thisWeek, withoutWeekJudgements(ranking).thisWeek);
  } finally {
    globalThis.fetch = realFetch;
  }
});
