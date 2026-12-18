/**
 * catch-up builds the editions the missed weeks never had (src/catchUp.mjs,
 * src/cli.mjs#catchUpEditions), and every edition built for a past week
 * carries its catch-up label line (catchUpLabel in src/promptContext.mjs).
 *
 * - The plan: which weeks each edition missed, oldest first; rankings chain,
 *   so without --generate only the oldest missing one is built.
 * - The command line, against an invented league covered live through week 7
 *   and caught up after week 14. A stand-in Sleeper and Anthropic API answer
 *   every request (tests/fixtures/fake-season-api-fetch.mjs), so nothing
 *   touches the network. stdin is not a terminal, so nothing is asked.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT, WORKSPACE_ENV_VAR } from '../src/config.mjs';
import {
  describeWeekList,
  missedEditionWeeks,
  parseCatchUpEditions,
  parseCatchUpWeeks,
  planCatchUp,
} from '../src/catchUp.mjs';
import { catchUpLabel, withCatchUpLabel } from '../src/promptContext.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { FAKE_SEASON, FAKE_SEASON_LEAGUE_ID, FAKE_TEAMS } from './fixtures/fake-season-api-fetch.mjs';

/* -------------------------------------------------------------- the plan */

const MISSED_8_14 = { preview: [8, 9, 10, 11, 12, 13, 14], recap: [8, 9, 10, 11, 12, 13, 14], rankings: [8, 9, 10, 11, 12, 13, 14] };

test('rankings alone, without --generate, builds only the oldest missed week', () => {
  const plan = planCatchUp({ missed: MISSED_8_14, editions: ['rankings'] });
  assert.deepEqual(plan.builds, [{ week: 8, task: 'rankings' }]);
  assert.deepEqual(plan.rankingsHeldBack, [9, 10, 11, 12, 13, 14]);
});

test('with --generate the rankings chain continues week by week', () => {
  const plan = planCatchUp({ missed: MISSED_8_14, editions: ['rankings'], generate: true, weeks: { count: 3 } });
  assert.deepEqual(plan.builds.map(({ week }) => week), [8, 9, 10]);
  assert.deepEqual(plan.rankingsHeldBack, []);
});

test('previews and recaps do not chain: every chosen week is built, oldest first', () => {
  const plan = planCatchUp({ missed: MISSED_8_14, editions: parseCatchUpEditions('preview') });
  assert.deepEqual(plan.builds.map(({ week }) => week), [8, 9, 10, 11, 12, 13, 14]);
  const both = planCatchUp({ missed: MISSED_8_14, editions: parseCatchUpEditions('rankings,recap,preview'), weeks: { count: 2 } });
  assert.deepEqual(
    both.builds.map(({ week, task }) => `${week}:${task}`),
    ['8:preview', '8:recap', '8:rankings', '9:preview', '9:recap'],
  );
});

test('--weeks takes a count, a range or all', () => {
  assert.deepEqual(parseCatchUpWeeks('2'), { count: 2 });
  assert.deepEqual(parseCatchUpWeeks('9-11'), { from: 9, to: 11 });
  assert.deepEqual(parseCatchUpWeeks('all'), { all: true });
  assert.throws(() => parseCatchUpWeeks('0'), /--weeks takes/);
  assert.throws(() => parseCatchUpWeeks('11-9'), /--weeks takes/);
  const plan = planCatchUp({ missed: MISSED_8_14, editions: ['recap'], weeks: parseCatchUpWeeks('9-11') });
  assert.deepEqual(plan.builds.map(({ week }) => week), [9, 10, 11]);
});

test('--editions refuses an edition catch-up does not build, and none builds nothing', () => {
  assert.throws(() => parseCatchUpEditions('rankings,trade-report'), /"trade-report" is not one/);
  assert.deepEqual(parseCatchUpEditions('none'), []);
  assert.deepEqual(parseCatchUpEditions('recaps, previews'), ['preview', 'recap']);
});

test('a week is missed per edition: no ranking, no predictions, no recap on file', () => {
  const store = createMemoryStore();
  const league = { season: FAKE_SEASON };
  store.saveRankings(FAKE_SEASON, 'week-1', { rankings: [] });
  store.savePredictions(FAKE_SEASON, 2, []);
  store.saveEdition(FAKE_SEASON, 3, 'recap', { text: 'x', from: 'generated' });
  const missed = missedEditionWeeks({ store, league, throughWeek: 4, hasRecap: (week) => week === 1 });
  assert.deepEqual(missed, { preview: [1, 3, 4], recap: [2, 4], rankings: [2, 3, 4] });
  assert.equal(describeWeekList([1, 2, 3, 4, 6, 8, 9]), '1-4, 6, 8, 9');
});

/* ------------------------------------------------------------- the label */

test('the label names the week and the edition, and only for a past week', () => {
  const past = { week: 9, writtenAfterTheFact: { week: 9, builtAfterWeek: 14 } };
  assert.equal(catchUpLabel('rankings', past), 'Week 9 power rankings (catch-up edition)');
  assert.equal(catchUpLabel('preview', past), 'Week 9 preview (catch-up edition)');
  assert.equal(catchUpLabel('recap', past), 'Week 9 recap (catch-up edition)');
  assert.equal(catchUpLabel('rankings', { week: 14 }), null);
  assert.equal(withCatchUpLabel('Posts.', 'rankings', { week: 14 }), 'Posts.');
  const labelled = withCatchUpLabel('Posts.', 'recap', past);
  assert.equal(labelled, 'Week 9 recap (catch-up edition)\n\nPosts.');
  assert.equal(withCatchUpLabel(labelled, 'recap', past), labelled, 'a label already there is kept once');
});

/* -------------------------------------------------------- the command line */

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const PRELOAD = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-season-api-fetch.mjs');
const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

/** A league folder with weeks 1-7 ranked live, and `extraEnv` lines in its .env. */
function leagueFolder(extraEnv = []) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-catch-up-editions-')));
  folders.push(root);
  writeFileSync(
    join(root, '.env'),
    `${[`SLEEPER_LEAGUE_ID=${FAKE_SEASON_LEAGUE_ID}`, 'LEAGUE_FORMAT=redraft', `LEAGUE_FIRST_SEASON=${FAKE_SEASON}`, ...extraEnv].join('\n')}\n`,
  );
  const rankings = join(root, 'data', 'rankings', FAKE_SEASON);
  mkdirSync(rankings, { recursive: true });
  for (let week = 1; week <= 7; week += 1) {
    writeFileSync(
      join(rankings, `week-${week}.json`),
      JSON.stringify({
        season: FAKE_SEASON,
        label: `week-${week}`,
        week,
        publishedAt: '2026-10-01T00:00:00.000Z',
        rankings: FAKE_TEAMS.map((team, index) => ({ rank: index + 1, team, rosterId: index + 1 })),
      }),
    );
  }
  return root;
}

const AI_ENV = ['AI_PROVIDER=anthropic', 'ANTHROPIC_API_KEY=sk-ant-invented', 'AI_MODEL=claude-invented'];

function run(root, args) {
  const env = { ...process.env, FAKE_LAST_SCORED: '14' };
  for (const key of ['SLEEPER_LEAGUE_ID', 'LEAGUE_FORMAT', 'FANTASY_WEEK', 'AI_PROVIDER', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'AI_MODEL', WORKSPACE_ENV_VAR]) {
    delete env[key];
  }
  const result = spawnSync(process.execPath, ['--import', PRELOAD, CLI, ...args, '--workspace', root], {
    cwd: root,
    env,
    encoding: 'utf8',
    input: '',
  });
  return { ...result, all: result.stdout + result.stderr };
}

const outputs = (root) => (existsSync(join(root, 'output')) ? readdirSync(join(root, 'output')).sort() : []);
const stem = (week, task) => `${FAKE_SEASON}-week${String(week).padStart(2, '0')}-${task}`;

test('catch-up lists the missed weeks and, by default, builds only the oldest missing ranking', () => {
  const root = leagueFolder();
  const result = run(root, ['catch-up']);
  assert.equal(result.status, 0, result.all);
  assert.match(result.stdout, /Missed editions through week 14:/);
  assert.match(result.stdout, /rankings +weeks 8-14/);
  assert.match(result.stdout, /preview +weeks 1-14/);
  assert.deepEqual(outputs(root), [`${stem(8, 'rankings')}-prompt.md`]);
  const prompt = readFileSync(join(root, 'output', `${stem(8, 'rankings')}-prompt.md`), 'utf8');
  assert.match(prompt, /post this line first[\s\S]*> Week 8 power rankings \(catch-up edition\)/);
  assert.match(result.stdout, /record <file> --task rankings --week 8\), then run catch-up again for week 9/);
});

test('--editions preview builds every chosen week, and --weeks 2 stops after two', () => {
  const root = leagueFolder();
  const result = run(root, ['catch-up', '--editions', 'preview', '--weeks', '2']);
  assert.equal(result.status, 0, result.all);
  assert.deepEqual(outputs(root), [`${stem(1, 'preview')}-prompt.md`, `${stem(2, 'preview')}-prompt.md`]);
  assert.doesNotMatch(result.all, /A preview may read strangely/);
  assert.match(result.stdout, /this preview is built as of before its games/);
  assert.match(readFileSync(join(root, 'output', `${stem(2, 'preview')}-prompt.md`), 'utf8'), /> Week 2 preview \(catch-up edition\)/);

  const range = run(root, ['catch-up', '--editions', 'preview,recap', '--weeks', '13-14']);
  assert.equal(range.status, 0, range.all);
  for (const week of [13, 14]) {
    for (const task of ['preview', 'recap']) assert.ok(outputs(root).includes(`${stem(week, task)}-prompt.md`), `${week} ${task}`);
  }
});

test('after week 8 is recorded, with its label line pasted too, a second run builds week 9', () => {
  const root = leagueFolder();
  assert.equal(run(root, ['catch-up']).status, 0);
  const reply = join(root, 'week8.txt');
  const block = FAKE_TEAMS.map((team, index) => ({ rank: index + 1, team }));
  writeFileSync(
    reply,
    `Week 8 power rankings (catch-up edition)\n\nThe week, in one post.\n%%%\n\`\`\`json\n${JSON.stringify(block)}\n\`\`\`\n`,
  );
  const recorded = run(root, ['record', reply, '--task', 'rankings', '--week', '8']);
  assert.equal(recorded.status, 0, recorded.all);
  assert.ok(existsSync(join(root, 'data', 'rankings', FAKE_SEASON, 'week-8.json')));

  const again = run(root, ['catch-up']);
  assert.equal(again.status, 0, again.all);
  assert.match(again.stdout, /rankings +weeks 9-14/);
  assert.ok(outputs(root).includes(`${stem(9, 'rankings')}-prompt.md`));
  assert.ok(!outputs(root).includes(`${stem(10, 'rankings')}-prompt.md`));
});

test('with --generate the chain writes, records and labels each week, and stops at --weeks', () => {
  const root = leagueFolder(AI_ENV);
  const result = run(root, ['catch-up', '--generate', '--weeks', '2']);
  assert.equal(result.status, 0, result.all);
  for (const week of [8, 9]) {
    assert.ok(existsSync(join(root, 'data', 'rankings', FAKE_SEASON, `week-${week}.json`)), `week ${week} recorded`);
    const posts = readFileSync(join(root, 'output', `${stem(week, 'rankings')}-sleeper.txt`), 'utf8');
    assert.ok(posts.startsWith(`Week ${week} power rankings (catch-up edition)\n\n`), posts);
  }
  assert.ok(!existsSync(join(root, 'data', 'rankings', FAKE_SEASON, 'week-10.json')));
});

test("a current week's edition carries no label, in its prompt or its generated posts", () => {
  const root = leagueFolder(AI_ENV);
  const result = run(root, ['rankings', '--generate']);
  assert.equal(result.status, 0, result.all);
  const prompt = readFileSync(join(root, 'output', `${stem(14, 'rankings')}-prompt.md`), 'utf8');
  const posts = readFileSync(join(root, 'output', `${stem(14, 'rankings')}-sleeper.txt`), 'utf8');
  assert.doesNotMatch(prompt + posts, /catch-up edition/);

  const past = run(root, ['recap', '--week', '10', '--generate']);
  assert.equal(past.status, 0, past.all);
  assert.ok(readFileSync(join(root, 'output', `${stem(10, 'recap')}-sleeper.txt`), 'utf8').startsWith('Week 10 recap (catch-up edition)'));
});
