/**
 * --length (docs/plans/image-cards.md): short by default, full on request.
 *
 * tests/fixtures/full-prompts/ holds the instructions (everything above
 * "# LEAGUE CONTEXT") that full rankings built before there was a short layout.
 * A full prompt must equal them byte for byte. A deliberate change to the
 * shared or full text of prompts/system.md or weekly-power-rankings.md changes
 * them too. Rankings are refused in a guillotine league, so it has none.
 *
 * Run through the command line against an invented league; a stand-in Sleeper
 * API answers every request, so nothing touches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT, WORKSPACE_ENV_VAR } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { chosenValue, editionOptions, optionNamed, parseArgs } from '../src/options.mjs';
import { hasShortLayout, taskPromptOnly } from '../src/promptContext.mjs';
import { LENGTHS, hasShortBlock, renderContextBlocks, renderFormatBlocks, renderLengthBlocks } from '../src/promptTemplate.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { assets } from './fixtures/assets.mjs';
import { FAKE_SEASON, FAKE_SEASON_LEAGUE_ID } from './fixtures/fake-season-api-fetch.mjs';

/* ------------------------------------------------------- length blocks */

const BOTH = 'Before.\n\n<!-- length: short -->\nShort.\n<!-- end length -->\n\n<!-- length: full -->\nFull.\n<!-- end length -->\n\nAfter.';

test('a length block is kept, without its markers, only for its length; no length means full', () => {
  assert.equal(renderLengthBlocks(BOTH, 'short'), 'Before.\n\nShort.\n\nAfter.');
  assert.equal(renderLengthBlocks(BOTH, 'full'), 'Before.\n\nFull.\n\nAfter.');
  assert.equal(renderLengthBlocks(BOTH), 'Before.\n\nFull.\n\nAfter.');
  assert.equal(renderLengthBlocks('Plain.\n\n\n\nText.', 'short'), 'Plain.\n\n\n\nText.', 'text with no blocks is untouched');
});

test('malformed length markup is refused', () => {
  const block = (body, name = 'short') => `<!-- length: ${name} -->\n${body}\n<!-- end length -->`;
  assert.throws(() => renderLengthBlocks(block('x', 'shrt'), 'full', 'x.md'), /x\.md line 1: unknown length "shrt".*short, full/);
  assert.throws(() => renderLengthBlocks(block('x', ''), 'full'), /unknown length ""/);
  assert.throws(() => renderLengthBlocks('<!-- length: short -->\nNo end.', 'full'), /never closed/);
  assert.throws(() => renderLengthBlocks(block(block('x')), 'full'), /nested/);
  assert.throws(() => renderLengthBlocks('x\n<!-- end length -->', 'full'), /without a matching/);
  assert.throws(() => renderLengthBlocks(BOTH, 'medium'), /Unknown length "medium"/);
});

test('length blocks sit beside, inside and around format and "if" blocks', () => {
  const text = [
    '<!-- format: dynasty -->', 'D', '<!-- length: short -->', 'D-short', '<!-- end length -->', '<!-- end format -->',
    '<!-- length: full -->', 'F', '<!-- if: weekUnderway -->', 'F-if', '<!-- end if -->', '<!-- end length -->',
  ].join('\n');
  const render = (format, context, length) => renderLengthBlocks(renderContextBlocks(renderFormatBlocks(text, format), context), length);
  assert.equal(render('dynasty', {}, 'short'), 'D\nD-short');
  assert.equal(render('dynasty', { weekUnderway: {} }, 'full'), 'D\nF\nF-if');
  assert.equal(render('redraft', {}, 'full'), 'F');
  assert.equal(render('redraft', {}, 'short'), '');
  assert.equal(hasShortBlock(renderFormatBlocks(text, 'dynasty')), true);
  assert.equal(hasShortBlock(renderFormatBlocks(text, 'redraft')), false);
});

/* ---------------------------------------------------------- the option */

test('length is short or full, defaults to short, and belongs to four editions and catch-up', () => {
  const option = optionNamed('length');
  assert.equal(option.flag, '--length');
  assert.deepEqual(option.values, LENGTHS);
  assert.equal(option.default, 'short');
  assert.deepEqual([...option.editions].sort(), ['preview', 'rankings', 'recap', 'trade-report']);
  assert.deepEqual(option.commands, ['catch-up']);
  assert.equal(option.cliOnly, null);

  const args = parseArgs(['rankings', '--length', 'full']);
  for (const task of option.editions) assert.deepEqual(editionOptions(task, args), { length: 'full' }, task);
  assert.deepEqual(editionOptions('survival-rankings', args), {});
  assert.deepEqual(editionOptions('future-stock', args), {});
  assert.equal(chosenValue('length', {}), 'short');
  assert.throws(() => parseArgs(['rankings', '--length']), /--length needs short or full/);
});

test('any other length is refused by name before the league is opened', async () => {
  const settings = { league: { provider: 'sleeper' }, leagueFormat: null };
  await assert.rejects(
    prepareEdition({ task: 'rankings', settings, options: { length: 'medium' }, store: createMemoryStore() }),
    { message: '--length must be "short" or "full", got "medium".' },
  );
});

/* ---------------------------------------------------- the command line */

const CLI = join(PACKAGE_ROOT, 'src', 'cli.mjs');
const PRELOAD = join(PACKAGE_ROOT, 'tests', 'fixtures', 'fake-season-api-fetch.mjs');
const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function leagueFolder({ format = 'redraft', prompt = null, env = [] } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-length-')));
  folders.push(root);
  const lines = [`SLEEPER_LEAGUE_ID=${FAKE_SEASON_LEAGUE_ID}`, `LEAGUE_FORMAT=${format}`, `LEAGUE_FIRST_SEASON=${FAKE_SEASON}`, ...env];
  writeFileSync(join(root, '.env'), `${lines.join('\n')}\n`);
  if (prompt !== null) {
    mkdirSync(join(root, 'prompts'));
    writeFileSync(join(root, 'prompts', 'weekly-power-rankings.md'), prompt);
  }
  return root;
}

function run(root, args) {
  const env = { ...process.env, FAKE_LAST_SCORED: '14' };
  for (const key of ['SLEEPER_LEAGUE_ID', 'LEAGUE_FORMAT', 'FANTASY_WEEK', 'INCLUDE_EMOJI', 'AI_PROVIDER', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'AI_MODEL', WORKSPACE_ENV_VAR]) {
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

/** Runs an edition and reads back its prompt: the instructions, and the context as data. */
function build(root, args, { task = 'rankings', week = 14 } = {}) {
  const result = run(root, args);
  assert.equal(result.status, 0, result.all);
  const file = join(root, 'output', `${FAKE_SEASON}-week${String(week).padStart(2, '0')}-${task}-prompt.md`);
  const text = readFileSync(file, 'utf8');
  const at = text.indexOf('# LEAGUE CONTEXT\n');
  const context = JSON.parse(text.slice(text.lastIndexOf('```json\n') + 8, text.lastIndexOf('\n```')));
  delete context.generatedAt;
  return { instructions: text.slice(0, at), context, said: result.all };
}

const fullFixture = (format) =>
  readFileSync(join(PACKAGE_ROOT, 'tests', 'fixtures', 'full-prompts', `rankings-${format}.md`), 'utf8');

const SHORT_LIMITS = [
  /\| `HEADLINE:` in the opening \| 60 characters \| 70 characters \|/,
  /\| Body of a team's post \| 160 characters \| 200 characters \|/,
  /\| `VERDICT:` in a team's post \| 50 characters \| 60 characters \|/,
];

for (const format of ['dynasty', 'redraft']) {
  test(`${format} rankings: full is byte for byte the old prompt, and short differs only in layout`, () => {
    const root = leagueFolder({ format });
    const full = build(root, ['rankings', '--length', 'full']);
    assert.equal(full.instructions, fullFixture(format));
    assert.equal('length' in full.context, false);

    const short = build(root, ['rankings']);
    assert.equal(short.context.length, 'short');
    const { length, ...rest } = short.context;
    assert.deepEqual(rest, full.context, 'the same facts');
    for (const limit of SHORT_LIMITS) assert.match(short.instructions, limit);
    assert.match(short.instructions, /POWER RANKINGS • 1\/13/);
    assert.doesNotMatch(short.instructions, /\btiers?\b|\/14|core of the roster|case against|<!--/i);
    for (const kept of ['## Movement', '`sinceLastEdition`', '`previousRankings.weeksSpanned`', 'first Fantasy Pressbox', '## Machine-readable rankings', '{ "rank": 1, "team": "Kickoff Kings" }']) {
      assert.ok(short.instructions.includes(kept), kept);
    }
    assert.equal(short.instructions.includes('## Draft capital'), format === 'dynasty');
    assert.deepEqual(build(root, ['rankings', '--length', 'short']).context, short.context, 'short is the default');
    assert.doesNotMatch(short.said + full.said, /full length/);
  });
}

test('with rank emoji off, a short edition is not told about a tier list', () => {
  const root = leagueFolder();
  const short = build(root, ['rankings', '--emoji', 'none']);
  assert.match(short.context.editorial.rankEmoji.rule, /^Print no rank emoji anywhere: not beside a team in a ranking, and not/);
  const full = build(root, ['rankings', '--emoji', 'none', '--length', 'full']);
  assert.match(full.context.editorial.rankEmoji.rule, /not in a tier list, and not/);
});

test('an imessage edition is full whatever the length, and says nothing about it', () => {
  const root = leagueFolder();
  for (const length of [[], ['--length', 'short']]) {
    const built = build(root, ['rankings', '--format', 'imessage', ...length]);
    assert.equal(built.instructions, fullFixture('redraft'));
    assert.equal('length' in built.context, false);
    assert.doesNotMatch(built.said, /full length/);
  }
});

test("a league folder's own prompt with no short layout builds full, and the command says why in one line", () => {
  const root = leagueFolder({ prompt: '# Our rankings\n\nRank them like a pirate.\n' });
  const built = build(root, ['rankings']);
  assert.match(built.instructions, /like a pirate/);
  assert.equal('length' in built.context, false);
  assert.match(built.said, /^Built full length: your league folder's own prompts\/weekly-power-rankings\.md has no short layout\.$/m);
  assert.doesNotMatch(build(root, ['rankings', '--length', 'full']).said, /Built full length/, 'asked for full: nothing to explain');
});

test("a league folder's own prompt with a short layout builds short", () => {
  const root = leagueFolder({ prompt: BOTH });
  const built = build(root, ['rankings']);
  assert.equal(built.context.length, 'short');
  assert.match(built.instructions, /\nShort\.\n/);
  assert.doesNotMatch(built.said, /Built full length/);
});

test('an edition with no short layout yet builds full, and never claims to be short', () => {
  const root = leagueFolder();
  for (const task of ['preview', 'recap', 'trade-report'].filter((name) => !hasShortLayout(name, 'redraft', { assets }))) {
    assert.equal(taskPromptOnly(task, 'redraft', { assets, context: { length: 'short' } }), taskPromptOnly(task, 'redraft', { assets }), task);
    if (task !== 'recap') continue;
    const asked = build(root, ['recap', '--length', 'short'], { task });
    assert.equal('length' in asked.context, false);
    assert.deepEqual(asked.context, build(root, ['recap', '--length', 'full'], { task }).context);
  }
});

test('catch-up builds each length, keeps its label, and refuses any other before saving a week', () => {
  for (const [flags, length] of [[[], 'short'], [['--length', 'short'], 'short'], [['--length', 'full'], undefined]]) {
    const built = build(leagueFolder(), ['catch-up', ...flags], { week: 1 });
    assert.equal(built.context.length, length, flags.join(' '));
    assert.match(built.instructions, /> Week 1 power rankings \(catch-up edition\)/);
    assert.match(built.instructions, /## Written after the fact/);
  }
  const root = leagueFolder();
  const refused = run(root, ['catch-up', '--length', 'medium']);
  assert.equal(refused.status, 1);
  assert.match(refused.all, /--length must be "short" or "full", got "medium"\./);
  assert.equal(existsSync(join(root, 'data')), false);
});

test('--generate sends the short instructions too, and the league file is left alone', () => {
  const root = leagueFolder({ env: ['AI_PROVIDER=anthropic', 'ANTHROPIC_API_KEY=sk-ant-invented', 'AI_MODEL=claude-invented'] });
  const before = readFileSync(join(root, '.env'), 'utf8');
  assert.equal(build(root, ['rankings', '--generate', '--length', 'short']).context.length, 'short');
  assert.equal(readFileSync(join(root, '.env'), 'utf8'), before);
  assert.match(taskPromptOnly('rankings', 'redraft', { assets, context: { length: 'short' } }), /200 characters/);
  assert.doesNotMatch(taskPromptOnly('rankings', 'redraft', { assets }), /200 characters/);
});
