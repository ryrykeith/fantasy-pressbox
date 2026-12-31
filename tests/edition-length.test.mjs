/**
 * --length (docs/plans/image-cards.md): short by default, full on request.
 *
 * tests/fixtures/full-prompts/ holds the instructions (everything above
 * "# LEAGUE CONTEXT") that full editions built before there was a short layout.
 * A full prompt must equal them byte for byte. A deliberate change to the
 * shared or full text of prompts/system.md or the edition's own prompt changes
 * them too. A preview and a recap read the same in dynasty and redraft, so each
 * has one. All three are refused in a guillotine league, so it has none. A
 * trade report reads differently in each format, so it has three.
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
import { buildContext, buildPrompt, hasShortLayout, taskPromptOnly } from '../src/promptContext.mjs';
import { LENGTHS, hasShortBlock, renderContextBlocks, renderFormatBlocks, renderLengthBlocks } from '../src/promptTemplate.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { assets } from './fixtures/assets.mjs';
import { FAKE_SEASON, FAKE_SEASON_LEAGUE_ID } from './fixtures/fake-season-api-fetch.mjs';
import * as reviewed from './fixtures/reviewed-trade.mjs';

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

function run(root, args, { lastScored = 14 } = {}) {
  const env = { ...process.env, FAKE_LAST_SCORED: String(lastScored) };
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
function build(root, args, { task = 'rankings', week = 14, lastScored } = {}) {
  const result = run(root, args, { lastScored });
  assert.equal(result.status, 0, result.all);
  const file = join(root, 'output', `${FAKE_SEASON}-week${String(week).padStart(2, '0')}-${task}-prompt.md`);
  const text = readFileSync(file, 'utf8');
  const at = text.indexOf('# LEAGUE CONTEXT\n');
  const context = JSON.parse(text.slice(text.lastIndexOf('```json\n') + 8, text.lastIndexOf('\n```')));
  delete context.generatedAt;
  return { instructions: text.slice(0, at), context, said: result.all };
}

const savedPrompt = (name) => readFileSync(join(PACKAGE_ROOT, 'tests', 'fixtures', 'full-prompts', `${name}.md`), 'utf8');
const fullFixture = (format) => savedPrompt(`rankings-${format}`);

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

/** The awards post's example: AWARDS alone, one line per award, then the verdict. */
const AWARDS_LAYOUT = /WEEK <n> RECAP • 8\/8\n\nAWARDS\n\n(?:[A-Z ]+: [^\n]+\n)+\nVERDICT: <[^\n]*>\n```/;

// Week 5 is scored and week 6 is next, so neither is a playoff week.
const GAME_EDITIONS = {
  preview: {
    week: 6,
    layout: /🥇 #1 KICKOFF KINGS \(1-0\)\nvs\.\n🔥 #4 BENCH MOB \(0-1\)\n\n<body>\n\nWATCH: <[^\n]*> \/ <[^\n]*>\n\nPREDICTION: <both teams and a projected score>\n```/,
    limits: [
      /\| `HEADLINE:` in the opening \| 60 characters \| 70 characters \|/,
      /\| Body of a matchup post \| 140 characters \| 170 characters \|/,
    ],
    rules: [
      /WEEK <n> PREVIEW • 1\/8\n\nHEADLINE: <one line>\n\n<body>\n```/,
      /A line beginning `HEADLINE:` comes first, then a body/,
      /named only from the two teams' `starters`, in the order the header lists/,
      /exactly as `starters` spells\s+it, and only the name/,
      /A team with no lineup set is left out of `WATCH:`/,
      /Never drop the words that keep a fact true, such as "so far"/,
    ],
    dropped: /KEY QUESTION|What each team did last week|VERDICT:/,
    shared: ['### Naming players', '## Playoff weeks', '## Rivalry matchups', '## Machine-readable predictions'],
  },
  recap: {
    week: 5,
    layout: /👀 USER4817 148\.62\n🥈 BENCH MOB 133\.07\n\nHEADLINE: <[^\n]*>\n\n<body>\n\nVERDICT: <[^\n]*>\n```/,
    limits: [
      /\| `HEADLINE:` in the opening \| 60 characters \| 70 characters \|/,
      /\| `HEADLINE:` in a matchup post \| 25 characters \| 30 characters \|/,
      /\| Body of a matchup post \| 230 characters \| 280 characters \|/,
      /\| `VERDICT:` in a matchup post \| 50 characters \| 60 characters \|/,
      /\| `VERDICT:` in the awards post \| 50 characters \| 60 characters \|/,
    ],
    rules: [
      /WEEK <n> RECAP • 1\/8\n\nHEADLINE: <one line>\n\n<body>\n```/,
      /A line beginning `HEADLINE:` comes first, then a\s+body/,
      AWARDS_LAYOUT,
      /If you picked this game wrong, the body says so first/,
      /unless its `actual_winner` is null/,
      /state the record plainly in the opening/,
      /Use `thisWeek\.awardFacts`/,
      /Give each award one line/,
    ],
    dropped: /Who did not show up|somewhere in the|WATCH:/,
    shared: ['## Playoff weeks', '## Rivalry matchups'],
  },
};

/** One section of a prompt, from its heading to the next of the same level or higher. */
function sectionOf(text, heading) {
  const start = text.indexOf(`${heading}\n`);
  assert.notEqual(start, -1, heading);
  const rest = text.slice(start + heading.length);
  const end = rest.search(/\n#{1,3} |\n---\n/);
  return end === -1 ? rest : rest.slice(0, end);
}

for (const [task, { week, layout, limits, rules, dropped, shared }] of Object.entries(GAME_EDITIONS)) {
  for (const format of ['dynasty', 'redraft']) {
    test(`${format} ${task}: full is byte for byte the old prompt, and short states its labels and limits`, () => {
      const root = leagueFolder({ format });
      const at = { task, week, lastScored: 5 };
      const full = build(root, [task, '--length', 'full'], at);
      assert.equal(full.instructions, savedPrompt(task));
      assert.equal('length' in full.context, false);

      const short = build(root, [task], at);
      const { length, ...rest } = short.context;
      assert.equal(length, 'short', 'short is the default');
      assert.deepEqual(rest, full.context, 'the same facts');
      for (const stated of [layout, ...limits, ...rules]) assert.match(short.instructions, stated);
      assert.match(short.instructions, /Leave a blank line between parts/);
      assert.doesNotMatch(short.instructions, dropped);
      assert.doesNotMatch(short.instructions, /<!--/);
      for (const heading of shared) {
        assert.equal(sectionOf(short.instructions, heading), sectionOf(full.instructions, heading), heading);
      }
      assert.doesNotMatch(short.said + full.said, /full length/);
    });
  }
}

/** An edition's own instructions, with each run of whitespace as one space. */
const taskText = (task, context) => taskPromptOnly(task, 'redraft', { assets, context }).replace(/\s+/g, ' ');

test('a short recap asks for an opening headline, an AWARDS line and one closing verdict, settled or not, best ball or not', () => {
  const HEADLINE_SO_FAR = /The headline goes by the scores so far: who leads, never who won, lost, advanced or is champion\./;
  const VERDICT_SO_FAR = /on what this week still has to settle\. It goes by the scores so far: who leads, never who won, lost, advanced or is champion\./;
  for (const bestBall of [{}, { bestBall: {} }]) {
    for (const state of [{}, { weekNotFinal: {} }]) {
      const context = { ...bestBall, ...state };
      const name = Object.keys(context).join(' and ') || 'ordinary';
      const unfinished = 'weekNotFinal' in context;

      assert.match(taskPromptOnly('recap', 'redraft', { assets, context: { ...context, length: 'short' } }), AWARDS_LAYOUT, name);
      const short = taskText('recap', { ...context, length: 'short' });
      assert.match(short, /`HEADLINE:` in the opening \| 60 characters \| 70 characters/, name);
      assert.match(short, /`VERDICT:` in the awards post \| 50 characters \| 60 characters/, name);
      assert.match(short, /first line after the edition header is `AWARDS` and nothing else/, name);
      assert.match(short, /`VERDICT:` comes last and is the post's one closing sentence/, name);
      assert.match(short, /With no awards to give, the `AWARDS` line and the `VERDICT:` line still stand/, name);
      assert.match(short, /A byes post never has an `AWARDS` line/, name);
      // The awards card shows pointsGained too. Nobody sets a best ball lineup, so there is no such award.
      assert.equal(/bench pain award \(`benchPain`\), the number that earned it is `pointsGained`/.test(short), !('bestBall' in context), name);
      assert.doesNotMatch(short, /Close with one sentence|limits are for matchup posts/, name);
      assert.equal(HEADLINE_SO_FAR.test(short), unfinished, name);
      assert.equal(VERDICT_SO_FAR.test(short), unfinished, name);
      assert.equal(/SO FAR: USER4817/.test(short), unfinished, name);
      assert.equal(/the headline is what names the champion first/.test(short), !unfinished, name);

      assert.doesNotMatch(taskText('recap', context), /HEADLINE:|`AWARDS`|in the awards post|the headline|pointsGained/i, `full, ${name}`);
    }
  }
});

test('a short preview asks for an opening headline that gives no result, whatever is not final', () => {
  for (const bestBall of [{}, { bestBall: {} }]) {
    for (const state of [{}, { weekUnderway: {} }, { previousWeekNotFinal: {} }, { weekUnderway: {}, previousWeekNotFinal: {} }]) {
      const context = { ...bestBall, ...state };
      const name = Object.keys(context).join(' and ') || 'ordinary';
      const short = taskText('preview', { ...context, length: 'short' });
      assert.match(short, /`HEADLINE:` in the opening \| 60 characters \| 70 characters/, name);
      assert.match(short, /The headline names no result for this week's games/, name);
      assert.equal(/headline goes by the points so far: nobody has won or lost/.test(short), 'weekUnderway' in context, name);
      assert.equal(/headline calls its scores "so far" or leaves them out/.test(short), 'previousWeekNotFinal' in context, name);

      assert.doesNotMatch(taskText('preview', context), /headline/i, `full, ${name}`);
    }
  }
});

test('a short preview already begun carries the whole "week has already begun" section', () => {
  const heading = '## The week has already begun';
  const [short, full] = [{ length: 'short' }, {}].map((length) =>
    taskPromptOnly('preview', 'redraft', { assets, context: { ...length, weekUnderway: {} } }),
  );
  assert.match(sectionOf(short, heading), /always as "so far"/);
  assert.equal(sectionOf(short, heading), sectionOf(full, heading));
});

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

test('all four editions have a short layout, a trade report in every format', () => {
  for (const format of ['dynasty', 'redraft']) {
    for (const task of ['rankings', 'preview', 'recap']) assert.equal(hasShortLayout(task, format, { assets }), true, task);
  }
  for (const format of ['dynasty', 'redraft', 'guillotine']) {
    assert.equal(hasShortLayout('trade-report', format, { assets }), true, format);
  }
});

/* ------------------------------------------------------- trade reports */

// The reviewed trade (tests/fixtures/reviewed-trade.mjs, an invented cast), and a third team.
const { TRADE, TEAMS, HAMMERS, REBUILD } = reviewed;
const THIRD = TEAMS[3];
const sideFor = (rosterId) => TRADE.sides.find((side) => side.rosterId === rosterId);
const asThird = (side) => ({ ...side, rosterId: THIRD.rosterId, team: THIRD.name });
const THREE_TEAM_TRADE = { ...TRADE, sides: [...TRADE.sides, asThird(sideFor(REBUILD))] };
const SECOND_TRADE = { ...TRADE, sides: [sideFor(HAMMERS), asThird(sideFor(REBUILD))] };
const UNKNOWN_TRADE = {
  type: 'trade',
  week: reviewed.WEEK,
  completedAt: TRADE.completedAt,
  contentsUnknown: true,
  rosterIds: [REBUILD, THIRD.rosterId],
  sides: [],
  teams: [reviewed.REBUILD_NAME, THIRD.name],
};

function tradeReport({ format = 'dynasty', trades = [TRADE], length }) {
  const context = buildContext({
    task: 'trade-report',
    config: reviewed.CONFIG,
    league: {
      ...reviewed.LEAGUE,
      format: { ...reviewed.LEAGUE.format, type: format, declaredType: format, detectedType: format },
    },
    teams: TEAMS,
    players: reviewed.PLAYERS,
    week: reviewed.WEEK,
    enrichedTransactions: trades,
    marketValues: reviewed.MARKET,
    length,
  });
  const text = buildPrompt({ task: 'trade-report', context, assets });
  delete context.generatedAt;
  // The emoji-off rule names the tier list only on a full edition; tested above.
  delete context.editorial.rankEmoji;
  return { context, instructions: text.slice(0, text.indexOf('# LEAGUE CONTEXT\n')) };
}

const DEAL_LAYOUT = `TRADE REPORT • 1/3
TRADE 1

KICKOFF KINGS GET: <>
BENCH MOB GET: <>

HEADLINE: <>

DECIDED BY: <>

<>

WOULD CHANGE: <>
`;
const SIDE_LAYOUT = `TRADE REPORT • 2/3
TRADE 1

KICKOFF KINGS

GRADE: <>

REASON: <>

<>

VERDICT: <>
`;
const TRADE_LIMITS = [
  '| `HEADLINE:` | 25 characters | 30 characters |',
  '| `DECIDED BY:` | 80 characters | 100 characters |',
  '| Body of the deal post | 100 characters | 130 characters |',
  '| `WOULD CHANGE:` | 70 characters | 90 characters |',
  '| `REASON:` | 120 characters | 150 characters |',
  "| Body of a side's post | 160 characters | 200 characters |",
  '| `VERDICT:` | 50 characters | 60 characters |',
];

for (const format of ['dynasty', 'redraft', 'guillotine']) {
  test(`${format} trade report: full is byte for byte the old prompt, and short is a deal post then one per side`, () => {
    const full = tradeReport({ format, length: 'full' });
    assert.equal(full.instructions, savedPrompt(`trade-report-${format}`));
    assert.equal('length' in full.context, false);

    const short = tradeReport({ format, length: 'short' });
    assert.deepEqual(
      short.context,
      { ...full.context, length: 'short', trades: full.context.trades.map((trade) => ({ trade: 1, ...trade })) },
      'the same facts, and the trade number',
    );
    assert.equal('trade' in full.context.trades[0], false);

    const text = short.instructions;
    const layouts = text.replace(/<[^>\n]*>/g, '<>');
    const deal = layouts.indexOf(DEAL_LAYOUT);
    assert.notEqual(deal, -1, 'the deal post');
    assert.ok(layouts.indexOf(SIDE_LAYOUT) > deal, 'then a post per side');
    for (const limit of TRADE_LIMITS) assert.ok(text.includes(limit), limit);
    assert.match(text, /three posts\s+for a two-team trade/);
    assert.match(text, /decide every side's letter first/);
    assert.match(text, /`marketCredit` line goes last in its post/);
    assert.doesNotMatch(text, /Four posts|1\/4|<!--/);
    // Everything but the structure is shared, the tank signal rules included.
    for (const heading of ['# Trade Report', '## How the facts rank', '## What to weigh', '## Trades between rivals', '## Grades', '## Rules for this edition']) {
      assert.equal(sectionOf(text, heading), sectionOf(full.instructions, heading), heading);
    }
    assert.equal(sectionOf(text, '## What to weigh').includes('**Tank signals.**'), format === 'dynasty');
  });
}

test('a short trade report numbers each trade by its place: one team in two trades, and one of unknown contents', () => {
  const waiver = { type: 'waiver', week: reviewed.WEEK };
  const { context, instructions } = tradeReport({ trades: [TRADE, waiver, SECOND_TRADE, UNKNOWN_TRADE], length: 'short' });
  assert.deepEqual(context.trades.map((trade) => trade.trade), [1, 2, 3]);
  for (const trade of context.trades.slice(0, 2)) {
    assert.ok(trade.sides.some((side) => side.team === reviewed.HAMMERS_NAME));
  }
  assert.equal(context.trades[2].contentsUnknown, true);
  assert.equal('sides' in context.trades[2], false);
  assert.match(instructions, /team can be in two trades: each trade gets its own posts/);
  assert.match(instructions, /`contentsUnknown` gets one\s+post/);
});

test('a short trade of three teams has a deal post and one post per team', () => {
  const { context, instructions } = tradeReport({ trades: [THREE_TEAM_TRADE], length: 'short' });
  assert.equal(context.trades[0].trade, 1);
  assert.equal(context.trades[0].sides.length, 3);
  assert.match(instructions, /more than two teams gets one deal post, with a `GET:` line for\s+every team, and one post per team/);
  assert.match(instructions, /one more than its teams/);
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
