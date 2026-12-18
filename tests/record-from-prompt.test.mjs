/**
 * `record` decides whether a reply was written after the fact from the
 * edition's own saved prompt (output/<stem>-prompt.md), not from the week the
 * reply is pasted in (src/cli.mjs#commandRecord, promptWrittenAfterTheFact in
 * src/edition.mjs). With no prompt on disk it falls back to the week test and
 * says so.
 *
 * The league is invented; a stand-in Sleeper API answers every request, and
 * FAKE_LAST_SCORED sets how many weeks it has played.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT, WORKSPACE_ENV_VAR } from '../src/config.mjs';
import { promptWrittenAfterTheFact } from '../src/edition.mjs';
import { FAKE_SEASON, FAKE_SEASON_LEAGUE_ID, FAKE_TEAMS } from './fixtures/fake-season-api-fetch.mjs';

const prompt = (context) => `# Instructions\n\n---\n\n# LEAGUE CONTEXT\n\n\`\`\`json\n${JSON.stringify(context, null, 2)}\n\`\`\``;

test('a prompt says it was written after the fact only when its context carries the field', () => {
  assert.equal(promptWrittenAfterTheFact(prompt({ week: 9, writtenAfterTheFact: { week: 9 } })), true);
  assert.equal(promptWrittenAfterTheFact(prompt({ week: 14 })), false);
  assert.equal(promptWrittenAfterTheFact('no context here'), null);
  assert.equal(promptWrittenAfterTheFact('x\n```json\n{ not json\n```'), null);
  assert.equal(promptWrittenAfterTheFact(undefined), null);
});

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const PRELOAD = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-season-api-fetch.mjs');
const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function leagueFolder() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-record-prompt-')));
  folders.push(root);
  writeFileSync(
    join(root, '.env'),
    `SLEEPER_LEAGUE_ID=${FAKE_SEASON_LEAGUE_ID}\nLEAGUE_FORMAT=redraft\nLEAGUE_FIRST_SEASON=${FAKE_SEASON}\n`,
  );
  return root;
}

function run(root, args, lastScored) {
  const env = { ...process.env, FAKE_LAST_SCORED: String(lastScored) };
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

const stem = (week, task) => `${FAKE_SEASON}-week${String(week).padStart(2, '0')}-${task}`;
const saved = (root, week, task) =>
  JSON.parse(readFileSync(join(root, 'data', 'editions', FAKE_SEASON, `week-${week}-${task}.json`), 'utf8'));

function reply(root, task) {
  const file = join(root, `${task}.txt`);
  const block =
    task === 'rankings'
      ? FAKE_TEAMS.map((team, index) => ({ rank: index + 1, team }))
      : FAKE_TEAMS.map((team, index) => ({ matchup: `${team} v ${FAKE_TEAMS[(index + 1) % 4]}`, winner: team }));
  writeFileSync(file, `The posts.\n%%%\n\`\`\`json\n${JSON.stringify(block)}\n\`\`\`\n`);
  return file;
}

test('a current-week ranking recorded after the next week is scored is not backfilled', () => {
  const root = leagueFolder();
  const built = run(root, ['rankings', '--week', '14'], 14);
  assert.equal(built.status, 0, built.all);
  const recorded = run(root, ['record', reply(root, 'rankings'), '--task', 'rankings', '--week', '14'], 15);
  assert.equal(recorded.status, 0, recorded.all);
  assert.equal(saved(root, 14, 'rankings').backfilled, undefined);
  assert.doesNotMatch(recorded.all, /No saved prompt/);
});

test('a reply whose prompt was built for a past week is backfilled, however late', () => {
  const root = leagueFolder();
  const built = run(root, ['rankings', '--week', '9'], 14);
  assert.equal(built.status, 0, built.all);
  assert.match(readFileSync(join(root, 'output', `${stem(9, 'rankings')}-prompt.md`), 'utf8'), /writtenAfterTheFact/);
  const recorded = run(root, ['record', reply(root, 'rankings'), '--task', 'rankings', '--week', '9'], 14);
  assert.equal(recorded.status, 0, recorded.all);
  assert.equal(saved(root, 9, 'rankings').backfilled, true);
});

test('a preview built before its games and recorded after they are scored is not backfilled', () => {
  const root = leagueFolder();
  const built = run(root, ['preview', '--week', '10'], 9);
  assert.equal(built.status, 0, built.all);
  const recorded = run(root, ['record', reply(root, 'preview'), '--task', 'preview', '--week', '10'], 10);
  assert.equal(recorded.status, 0, recorded.all);
  assert.equal(saved(root, 10, 'preview').backfilled, undefined);
});

test('with no prompt on disk, record falls back to the week test and says so', () => {
  const root = leagueFolder();
  const recorded = run(root, ['record', reply(root, 'rankings'), '--task', 'rankings', '--week', '9'], 14);
  assert.equal(recorded.status, 0, recorded.all);
  assert.match(recorded.all, /No saved prompt for this rankings/);
  assert.equal(saved(root, 9, 'rankings').backfilled, true);
  assert.ok(existsSync(join(root, 'data', 'rankings', FAKE_SEASON, 'week-9.json')));
});
