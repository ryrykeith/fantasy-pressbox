/**
 * Saving the reply of an edition that files no block (recordEdition in
 * src/edition.mjs, `record` and --generate in src/cli.mjs): what is saved, what
 * is refused, and what is said when a saved reply is replaced.
 *
 * The league is invented; a stand-in Sleeper and Anthropic API answer every
 * request (tests/fixtures/fake-season-api-fetch.mjs).
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { missedEditionWeeks } from '../src/catchUp.mjs';
import { PACKAGE_ROOT, WORKSPACE_ENV_VAR } from '../src/config.mjs';
import { recordEdition } from '../src/edition.mjs';
import { describeInspection, inspectLeague } from '../src/inspect.mjs';
import { newLeagueFile, parseLeagueFile, serializeLeagueFile } from '../src/leagueFile.mjs';
import { EDITIONS } from '../src/options.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { FAKE_SEASON, FAKE_SEASON_LEAGUE_ID, FAKE_TEAMS } from './fixtures/fake-season-api-fetch.mjs';

const RECAP = 'Gridiron Gnomes won.\n\nNobody is surprised.\n%%%\nAWARDS\n\nBench Mob left the points on the bench.\n';
const LEAGUE = { season: FAKE_SEASON, lastScoredWeek: 14 };
const TEAMS = FAKE_TEAMS.map((name, index) => ({ rosterId: index + 1, name }));
const SAVED_ONLY = EDITIONS.filter((edition) => !edition.recordable).map((edition) => edition.name);

const withBlock = (block) => `The posts.\n%%%\n\`\`\`json\n${JSON.stringify(block)}\n\`\`\`\n`;
const RANKING = withBlock(FAKE_TEAMS.map((team, index) => ({ rank: index + 1, team })));
const PREDICTIONS = withBlock([{ week: 14, team_a: FAKE_TEAMS[0], team_b: FAKE_TEAMS[1], predicted_winner: FAKE_TEAMS[0] }]);
const CHOP = withBlock([{ week: 14, predicted_chop: FAKE_TEAMS[0], reasoning: 'the lowest floor' }]);

function save({ store = createMemoryStore(), ...rest }) {
  const said = [];
  const log = { say: (line) => said.push(line), warn: (line) => said.push(line) };
  const result = recordEdition({ task: 'recap', week: 14, text: RECAP, league: LEAGUE, store, log, ...rest });
  return { result, store, said: said.join('\n') };
}

/* ------------------------------------------------------------ recordEdition */

test('every edition with no block saves its reply and nothing else, with no team list', () => {
  assert.deepEqual(SAVED_ONLY.sort(), ['chop-recap', 'five-year-plan', 'future-stock', 'recap', 'tank-watch', 'trade-report']);
  for (const task of SAVED_ONLY) {
    const { result, store } = save({ task });
    assert.equal(result, 'saved', task);
    assert.equal(store.loadEdition(FAKE_SEASON, 14, task).text, RECAP);
    assert.deepEqual(Object.keys(store.data).filter((kind) => Object.keys(store.data[kind]).length), ['editions'], task);
  }
});

test('an empty file, the prompt file and another edition\'s reply are refused, and nothing is saved', () => {
  const store = createMemoryStore();
  const refused = [
    ['', /empty, so nothing was saved/],
    [' \n%%%\n\r\n', /empty, so nothing was saved/],
    ['# House style\r\n\r\n# LEAGUE CONTEXT\r\n\r\n```json\r\n{}\r\n```\r\n', /That is the prompt file/],
    [RANKING, /ends with a ranking block[\s\S]*check --task/],
    [PREDICTIONS, /ends with a predictions block[\s\S]*check --task/],
    [CHOP, /ends with a predictions block[\s\S]*check --task/],
  ];
  for (const task of SAVED_ONLY) {
    for (const [text, reason] of refused) assert.throws(() => save({ store, task, text }), reason, `${task}: ${text.slice(0, 20)}`);
  }
  assert.deepEqual(store.data.editions ?? {}, {});
});

test('a reply is never refused for its length, its style or a stray fence', () => {
  for (const text of ['Ok.', 'x'.repeat(50000), 'Post\n%%%\n```json\n{ not json\n```', withBlock({ note: 'mine' }), 'About the LEAGUE CONTEXT.']) {
    assert.equal(save({ text }).result, 'saved');
  }
});

test('a ranking or preview reply with no block is still refused, and one with a block is recorded', () => {
  for (const task of ['rankings', 'preview']) {
    assert.throws(() => save({ task, teams: TEAMS }), /No JSON block found/);
  }
  assert.throws(() => save({ task: 'rankings', text: RANKING }), /needs the `teams` argument/);
  const { result, store } = save({ task: 'rankings', text: RANKING, teams: TEAMS });
  assert.equal(result, 'recorded');
  assert.equal(store.loadEdition(FAKE_SEASON, 14, 'rankings').text, RANKING);
});

test('a different reply replaces the saved one and names its date; the same text again changes nothing', () => {
  const { store, said } = save({});
  assert.doesNotMatch(said, /replaced|already/);
  store.data.editions[FAKE_SEASON]['week-14-recap.json'].savedAt = '2026-12-15T09:00:00.000Z';
  const before = structuredClone(store.data);

  const again = save({ store });
  assert.equal(again.result, 'saved');
  assert.match(again.said, /already saved for week 14/);
  assert.deepEqual(store.data, before);

  const other = save({ store, text: `${RECAP}One more line.` });
  assert.match(other.said, /^It replaced the week 14 recap reply saved on 2026-12-15\.$/m);
  assert.match(store.loadEdition(FAKE_SEASON, 14, 'recap').text, /One more line/);
});

test('a second five-year plan in a week says one is kept, whichever team it is for', () => {
  const { store } = save({ task: 'five-year-plan', text: 'Bench Mob, to 2030.' });
  const { said } = save({ store, task: 'five-year-plan', text: 'Gridiron Gnomes, to 2030.' });
  assert.match(said, /It replaced .*One five-year plan is kept a week, whichever team it is for\./);
});

test('rankings and previews say so too, and the same text again leaves what they filed as it is', () => {
  for (const [task, text, kind, key] of [
    ['rankings', RANKING, 'rankings', 'publishedAt'],
    ['preview', PREDICTIONS, 'predictions', 'savedAt'],
  ]) {
    const { store } = save({ task, text, teams: TEAMS });
    store.data[kind][FAKE_SEASON]['week-14.json'][key] = '2026-12-15T09:00:00.000Z';
    const before = structuredClone(store.data);
    const again = save({ store, task, text, teams: TEAMS });
    assert.equal(again.result, 'recorded');
    assert.match(again.said, /already saved for week 14/);
    assert.deepEqual(store.data, before);
    assert.match(save({ store, task, text: `Hello. ${text}`, teams: TEAMS }).said, new RegExp(`It replaced the week 14 ${task} reply`));
  }
});

test('the same ranking recorded again takes its arrows from a week recorded since', () => {
  const { store } = save({ task: 'rankings', text: RANKING, teams: TEAMS });
  assert.equal(store.loadRankings(FAKE_SEASON, 'week-14').rankings[0].movement, null);
  const reversed = withBlock([...FAKE_TEAMS].reverse().map((team, index) => ({ rank: index + 1, team })));
  save({ store, task: 'rankings', week: 13, text: reversed, teams: TEAMS });
  save({ store, task: 'rankings', text: RANKING, teams: TEAMS });
  assert.equal(store.loadRankings(FAKE_SEASON, 'week-14').rankings[0].movement, 3);
});

test('a generated reply is saved whatever its tail, and an empty one is reported, not refused', () => {
  const generated = save({ text: RANKING, from: 'generated' });
  assert.equal(generated.result, 'saved');
  assert.equal(generated.store.loadEdition(FAKE_SEASON, 14, 'recap').from, 'generated');
  const empty = save({ text: ' \n', from: 'generated' });
  assert.equal(empty.result, false);
  assert.match(empty.said, /is empty, so it was not saved/);
  assert.equal(empty.store.loadEdition(FAKE_SEASON, 14, 'recap'), null);
});

test('a recap of a past week is saved as written after the fact', () => {
  assert.equal(save({ week: 9 }).store.loadEdition(FAKE_SEASON, 9, 'recap').backfilled, true);
  assert.equal(save({ week: 9, writtenAfterTheFact: false }).store.loadEdition(FAKE_SEASON, 9, 'recap').backfilled, undefined);
  assert.equal(save({}).store.loadEdition(FAKE_SEASON, 14, 'recap').backfilled, undefined);
});

/* ------------------------------------------------------ what reads the reply */

test('catch-up no longer lists a week whose recap is saved', () => {
  const store = createMemoryStore();
  const missed = () => missedEditionWeeks({ store, league: LEAGUE, throughWeek: 14 }).recap;
  assert.ok(missed().includes(14));
  save({ store });
  assert.ok(!missed().includes(14));
});

test('inspectLeague lists the saved recaps, apart from what was recorded', () => {
  const report = (store, formatType = 'redraft') =>
    inspectLeague({ store, leagueId: FAKE_SEASON_LEAGUE_ID, season: FAKE_SEASON, declaredFormat: formatType, weekOverride: 15 });
  const empty = createMemoryStore();
  const { store } = save({ writtenBy: { package: 'fantasy-pressbox', version: '0.0.0', surface: 'cli' } });
  save({ store, week: 2 });
  save({ store, week: 10 });
  save({ store, task: 'chop-recap', week: 5 });

  const found = report(store);
  assert.equal(found.recaps.task, 'recap');
  assert.deepEqual(found.recaps.saved.map((recap) => recap.week), [2, 10, 14]);
  assert.equal(found.recaps.saved[2].writtenBy.surface, 'cli');
  assert.equal(found.recaps.saved[2].from, 'pasted');
  assert.deepEqual(report(store, 'guillotine').recaps.saved.map((recap) => recap.week), [5]);
  for (const key of ['coverage', 'thisWeek', 'seasonLong']) assert.deepEqual(found[key], report(empty)[key], key);
  assert.match(describeInspection(found).recaps.join('\n'), /Saved recaps +weeks 2, 10 and 14/);
  assert.match(describeInspection(report(empty)).recaps.join('\n'), /none yet; .*record <file> --task recap/);
});

test('a league file with every saved reply is still written as version 1', () => {
  const { store } = save({});
  for (const task of SAVED_ONLY) save({ store, task });
  const editions = Object.fromEntries(
    Object.entries(store.data.editions[FAKE_SEASON]).map(([file, entry]) => [file.replace(/\.json$/, ''), entry]),
  );
  const file = newLeagueFile({ surface: 'cli', leagueId: FAKE_SEASON_LEAGUE_ID });
  const text = serializeLeagueFile({ ...file, seasons: { [FAKE_SEASON]: { editions } } });
  assert.equal(JSON.parse(text).schemaVersion, 1);
  assert.equal(parseLeagueFile(text).seasons[FAKE_SEASON].editions['week-14-recap'].text, RECAP);
});

/* --------------------------------------------------------- the command line */

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const PRELOAD = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-season-api-fetch.mjs');
const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function leagueFolder(extraEnv = [], format = 'redraft') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-save-reply-')));
  folders.push(root);
  const lines = [`SLEEPER_LEAGUE_ID=${FAKE_SEASON_LEAGUE_ID}`, `LEAGUE_FORMAT=${format}`, `LEAGUE_FIRST_SEASON=${FAKE_SEASON}`];
  writeFileSync(join(root, '.env'), `${[...lines, ...extraEnv].join('\n')}\n`);
  writeFileSync(join(root, 'reply.txt'), RECAP);
  return root;
}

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

const editionsIn = (root) => {
  const dir = join(root, 'data', 'editions', FAKE_SEASON);
  return existsSync(dir) ? readdirSync(dir).sort() : [];
};

test('record --task recap saves the reply, names the week it chose, and files nothing else', () => {
  const root = leagueFolder();
  const result = run(root, ['record', 'reply.txt', '--task', 'recap']);
  assert.equal(result.status, 0, result.all);
  assert.match(result.stdout, /No --week given: this recap is filed under week 14 \(from Sleeper/);
  assert.deepEqual(editionsIn(root), ['week-14-recap.json']);
  assert.ok(!existsSync(join(root, 'data', 'rankings')));
  assert.ok(!existsSync(join(root, 'data', 'predictions')));

  const given = run(root, ['record', 'reply.txt', '--task', 'trade-report', '--week', '13']);
  assert.equal(given.status, 0, given.all);
  assert.doesNotMatch(given.all, /No --week given|No saved prompt/);
  assert.match(run(root, ['doctor']).stdout, /Saved recaps +week 14/);
  assert.match(run(root, ['catch-up', '--editions', 'recap', '--weeks', '1']).stdout, /recap +weeks 1-13/);
});

test('record names every edition it takes when --task or the file is missing', () => {
  const root = leagueFolder();
  for (const args of [['record'], ['record', 'reply.txt'], ['record', 'reply.txt', '--task', 'waiver-report']]) {
    const result = run(root, args);
    assert.notEqual(result.status, 0);
    for (const { name } of EDITIONS) assert.ok(result.all.includes(name), `${args}: ${name}`);
  }
});

test('--generate saves the reply as the model wrote it, without the catch-up label', () => {
  const root = leagueFolder(['AI_PROVIDER=anthropic', 'ANTHROPIC_API_KEY=sk-ant-invented', 'AI_MODEL=claude-invented']);
  const result = run(root, ['recap', '--week', '10', '--generate']);
  assert.equal(result.status, 0, result.all);
  const saved = JSON.parse(readFileSync(join(root, 'data', 'editions', FAKE_SEASON, 'week-10-recap.json'), 'utf8'));
  assert.equal(saved.from, 'generated');
  assert.equal(saved.backfilled, true);
  assert.match(saved.text, /^The week, in one post\./);
  assert.ok(!existsSync(join(root, 'data', 'rankings')));
});

test('an edition outside the weekly routine says how to save its reply', () => {
  const root = leagueFolder([], 'dynasty');
  const outside = run(root, ['preseason-rankings', '--week', '1']);
  assert.equal(outside.status, 0, outside.all);
  assert.match(outside.stdout, /Then save the reply: .*record <reply file> --task preseason-rankings --week 1/);
  assert.doesNotMatch(run(root, ['recap']).stdout, /Then save the reply/);
});
