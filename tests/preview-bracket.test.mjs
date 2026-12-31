import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PACKAGE_ROOT, loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition, previewBracket, recordEdition, teamIdentityFor } from '../src/edition.mjs';
import { captureWeek } from '../src/pipeline.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { buildContext } from '../src/promptContext.mjs';
import { gradePredictions } from '../src/rankingGrades.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { LEAGUE, PLAYOFF_WEEK_START, TEAMS, WEEK_15_SCORES, installFakeSleeper } from './fixtures/playoff-league.mjs';

/**
 * The weekly preview in a playoff week: the bracket in the context, the
 * prompt's playoff section, and the picks recorded and graded like any other
 * week's. The league is made up (tests/fixtures/playoff-league.mjs) and served
 * by a fake Sleeper API; nothing reaches the network.
 */

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function leagueFolder() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-playoffs-')));
  folders.push(root);
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE.id}\nLEAGUE_FORMAT=redraft\n`);
  return root;
}

const log = { say() {}, warn() {} };

const configIn = (root) => loadConfig({ workspaceRoot: root, envPath: join(root, '.env') });

/** The week 15 preview, built end to end through prepareEdition. */
async function preview({ store = createMemoryStore(), week = PLAYOFF_WEEK_START, asked = [] } = {}) {
  installFakeSleeper({ asked });
  const config = configIn(leagueFolder());
  return prepareEdition({
    task: 'preview',
    week,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log,
  });
}

const gameOf = (context, names) =>
  context.upcomingMatchups.find((game) => names.every((name) => game.teams.some((side) => side.team === name)));

test('a playoff-week preview carries the round, the byes and who is out', async () => {
  const { context } = await preview();
  assert.equal(context.bracket.round, 1);
  assert.equal(context.bracket.roundsTotal, 3);
  assert.equal(context.bracket.roundName, 'quarterfinal');
  assert.deepEqual(
    context.bracket.byes.map((bye) => [bye.team, bye.bracket, bye.seed ?? null, bye.waitsFor]),
    [
      ['Rebuild Szn', 'winners', 1, 'the semifinal against the winner of match 2 (Sunday Scaries vs Taco Tuesday)'],
      ['Punt Intended', 'winners', 2, 'the semifinal against the winner of match 1 (Bench Mob vs Bye Week Blues)'],
      [
        'Hail Mary Heroes',
        'losers',
        12,
        'losers-bracket round 2 against one of Pick Six Appeal or The Waiver Wire (from losers match 1)',
      ],
      [
        'Kickoff Kings',
        'losers',
        11,
        'losers-bracket round 2 against one of Sack Lunch or Lowered Expectations (from losers match 2)',
      ],
    ],
  );
  assert.deepEqual(context.bracket.eliminated, []);
});

test('each winners-bracket game carries its stakes, both seeds and who the winner meets next', async () => {
  const { context } = await preview();
  const game = gameOf(context, ['Bench Mob', 'Bye Week Blues']);
  assert.equal(game.bracket, 'winners');
  assert.equal(game.round, 'quarterfinal');
  assert.equal(game.elimination, true);
  assert.deepEqual(
    game.teams.map((side) => [side.team, side.seed]),
    [['Bench Mob', 3], ['Bye Week Blues', 6]],
  );
  assert.equal(game.winnerMeets, 'the semifinal against Punt Intended (seed 2)');
  assert.equal(game.loserMeets, 'the fifth-place game against the loser of match 2 (Sunday Scaries vs Taco Tuesday)');
  assert.match(game.stakes, /^Elimination game: the winner goes on to the semifinal against Punt Intended/);
  assert.match(game.stakes, /the loser is out of the championship race/);
});

test('each losers-bracket game is marked, seeded, and has unknown stakes and no next game', async () => {
  const { context } = await preview();
  const losers = context.upcomingMatchups.filter((game) => game.bracket === 'losers');
  assert.equal(losers.length, 2);
  for (const game of losers) {
    assert.equal(game.stakes, 'unknown');
    assert.equal(game.round, 'losers bracket, round 1');
    assert.equal('winnerMeets' in game, false);
    assert.equal('elimination' in game, false);
    assert.ok(game.teams.every((side) => side.seed > 6));
  }
  const entry = context.unavailable.find((item) => item.field === 'losersBracketStakes');
  assert.match(entry.instruction, /never call the bracket a consolation bracket, a toilet bowl or a playoff/);
});

test('teams without a game are named, each as a bye or out', async () => {
  const { context } = await preview();
  assert.deepEqual(context.unpairedTeams, [
    { team: 'Rebuild Szn', status: 'bye', bracket: 'winners' },
    { team: 'Punt Intended', status: 'bye', bracket: 'winners' },
    { team: 'Hail Mary Heroes', status: 'bye', bracket: 'losers' },
    { team: 'Kickoff Kings', status: 'bye', bracket: 'losers' },
  ]);
});

test('the playoff week fetches both brackets; the regular-season week before it fetches neither', async () => {
  const asked = [];
  await preview({ asked });
  assert.ok(asked.some((url) => url.endsWith('/winners_bracket')));
  assert.ok(asked.some((url) => url.endsWith('/losers_bracket')));
  const store = createMemoryStore();
  await preview({ store });
  const raw14 = store.loadRaw(LEAGUE.season, PLAYOFF_WEEK_START - 1);
  assert.equal('winnersBracket' in raw14, false);
  assert.equal(store.loadRaw(LEAGUE.season, PLAYOFF_WEEK_START).winnersBracket.length, 7);
});

test("the prompt names the byes and the elimination games, and claims nothing about the losers bracket", async () => {
  const { context, prompt } = await preview();
  // Short is the default, and every bracket rule below is in it.
  assert.equal(context.length, 'short');
  assert.match(prompt, /a playoff game's stakes or a rivalry comes first/);
  assert.match(prompt, /They are not\s+playoff games\. Never call them that/);
  assert.match(prompt, /Do not say what winning or losing one earns, avoids or risks/);
  assert.match(prompt, /## Playoff weeks/);
  assert.match(prompt, /Winners-bracket games lead/);
  assert.match(prompt, /Losers-bracket games get their own section/);
  assert.match(prompt, /Rebuild Szn/);
  assert.match(prompt, /the semifinal against the winner of match 2/);
  assert.match(prompt, /Elimination game: the winner goes on to the semifinal/);
  // Every mention of a consolation bracket or a toilet bowl is a prohibition.
  for (const line of prompt.split('\n').filter((text) => /consolation|toilet/i.test(text))) {
    assert.match(line, /never|not|Do not/i, line);
  }
});

test("the prompt's playoff section keeps the losers bracket apart and its stakes unclaimed", () => {
  const text = readFileSync(join(PACKAGE_ROOT, 'prompts', 'weekly-preview.md'), 'utf8');
  const section = text.slice(text.indexOf('## Playoff weeks'), text.indexOf('## Rivalry matchups'));
  assert.match(section, /only when the context has a `bracket` block/);
  assert.match(section, /They are not\s+playoff games\. Never call them that/);
  assert.match(section, /Do not say what winning or losing one earns, avoids or risks/);
  assert.match(section, /Invent no consequence/);
  assert.match(section, /Make a pick for \*\*every\*\* game in\s+`upcomingMatchups`, losers bracket included/);
});

/* ---------------------------------------------------------- outside the bracket */

/** A context for the fixture league, from a capture of `week` through a fake client. */
async function contextFor({ league = LEAGUE, week = PLAYOFF_WEEK_START } = {}) {
  installFakeSleeper();
  const { createClient } = await import('../src/sleeper/client.mjs');
  const client = createClient({ leagueId: LEAGUE.id });
  const store = createMemoryStore();
  const captured = await captureWeek({ client, store, league, teams: TEAMS, players: {}, week });
  const bracket = previewBracket({ league, teams: TEAMS, week, captured });
  return buildContext({
    task: 'preview',
    config: configIn(leagueFolder()),
    league,
    teams: TEAMS,
    players: {},
    week,
    upcomingAnalysis: captured.analysis,
    bracket,
  });
}

test('a regular-season preview is unchanged apart from unpaired teams being names', async () => {
  const context = await contextFor({ week: PLAYOFF_WEEK_START - 1 });
  assert.equal('bracket' in context, false);
  for (const game of context.upcomingMatchups) {
    assert.deepEqual(Object.keys(game).sort(), ['matchupId', 'teams']);
    assert.ok(game.teams.every((side) => !('seed' in side)));
  }
  assert.equal(context.unavailable.some((entry) => ['bracket', 'losersBracketStakes'].includes(entry.field)), false);
});

test('a bye in a regular-season week is listed by its team name', async () => {
  // Week 15's pairings read as if the league's playoffs started later.
  const context = await contextFor({ league: { ...LEAGUE, playoffWeekStart: 16 } });
  assert.equal('bracket' in context, false);
  assert.deepEqual(context.unpairedTeams, ['Rebuild Szn', 'Punt Intended', 'Hail Mary Heroes', 'Kickoff Kings']);
});

test('a playoff week whose bracket cannot be worked out says so, and the games carry no bracket', async () => {
  const context = await contextFor({ league: { ...LEAGUE, playoffRoundType: 1 } });
  assert.equal('bracket' in context, false);
  assert.ok(context.upcomingMatchups.every((game) => !('bracket' in game)));
  const entry = context.unavailable.find((item) => item.field === 'bracket');
  assert.match(entry.why, /playoff_round_type is 1/);
  assert.match(entry.instruction, /name no seed, bye or round/);
});

test('an ESPN league is never asked for a bracket', () => {
  const captured = { analysis: { games: [], unpairedRosterIds: [] }, brackets: { winners: [], losers: [] } };
  const espn = { ...LEAGUE, provider: 'espn' };
  assert.equal(previewBracket({ league: espn, teams: TEAMS, week: PLAYOFF_WEEK_START, captured }), null);
});

/* -------------------------------------------------------------------- grading */

const REPLY_PICKS = [
  { team_a: 'Bench Mob', team_b: 'Bye Week Blues', predicted_winner: 'Bench Mob', predicted_score_a: 120, predicted_score_b: 110 },
  { team_a: 'Sunday Scaries', team_b: 'Taco Tuesday', predicted_winner: 'Taco Tuesday', predicted_score_a: 105, predicted_score_b: 115 },
  { team_a: 'Pick Six Appeal', team_b: 'The Waiver Wire', predicted_winner: 'Pick Six Appeal', predicted_score_a: 112, predicted_score_b: 100 },
  { team_a: 'Sack Lunch', team_b: 'Lowered Expectations', predicted_winner: 'Lowered Expectations', predicted_score_a: 98, predicted_score_b: 101 },
].map((pick) => ({ week: PLAYOFF_WEEK_START, ...pick }));

const REPLY = [
  'WEEK 15 PREVIEW • 1/6\nThe bracket opens.',
  'WEEK 15 PREVIEW • 2/6\nBench Mob vs Bye Week Blues.',
  'WEEK 15 PREVIEW • 3/6\nSunday Scaries vs Taco Tuesday.',
  'WEEK 15 PREVIEW • 4/6\nLosers bracket: Pick Six Appeal vs The Waiver Wire.',
  'WEEK 15 PREVIEW • 5/6\nLosers bracket: Sack Lunch vs Lowered Expectations.',
  'WEEK 15 PREVIEW • 6/6\nPicks.',
  `\`\`\`json\n${JSON.stringify(REPLY_PICKS, null, 2)}\n\`\`\``,
].join('\n%%%\n');

// Week 15 as scored (WEEK_15_SCORES): one pick in each bracket right, one wrong.

test('a recorded playoff-week preview is graded like any other week, both brackets', async () => {
  const store = createMemoryStore();
  const built = await preview({ store });
  const recorded = recordEdition({
    task: 'preview',
    week: PLAYOFF_WEEK_START,
    text: REPLY,
    store,
    league: built.league,
    teams: built.teams,
  });
  assert.equal(recorded, 'recorded');

  // Monday night: Sleeper has scored week 15. The recap reads it as it reads any week.
  installFakeSleeper({ week15Points: (rosterId) => WEEK_15_SCORES[rosterId] });
  const { createClient } = await import('../src/sleeper/client.mjs');
  const league = { ...built.league, lastScoredWeek: PLAYOFF_WEEK_START };
  const captured = await captureWeek({
    client: createClient({ leagueId: LEAGUE.id }),
    store,
    league,
    teams: built.teams,
    players: {},
    week: PLAYOFF_WEEK_START,
  });
  const saved = store.loadPredictions(league.season, PLAYOFF_WEEK_START);
  const graded = gradePredictions(saved.predictions, captured.analysis, {
    identity: teamIdentityFor({ teams: built.teams, store, league }),
  });
  assert.equal(graded.total, 4);
  assert.equal(graded.correct, 2);
  assert.deepEqual(
    graded.results.map((result) => [result.team_a, result.graded, result.correct, result.actual_winner]),
    [
      ['Bench Mob', true, true, 'Bench Mob'],
      ['Sunday Scaries', true, false, 'Sunday Scaries'],
      ['Pick Six Appeal', true, true, 'Pick Six Appeal'],
      ['Sack Lunch', true, false, 'Sack Lunch'],
    ],
  );
  assert.equal(graded.results[0].total_score_error, Number((Math.abs(120 - 131.4) + Math.abs(110 - 102.2)).toFixed(2)));
});

test('the recap of a played playoff week grades its picks through prepareEdition', async () => {
  const store = createMemoryStore();
  const built = await preview({ store });
  recordEdition({ task: 'preview', week: PLAYOFF_WEEK_START, text: REPLY, store, league: built.league, teams: built.teams });
  installFakeSleeper({ week15Points: (rosterId) => WEEK_15_SCORES[rosterId] });
  const config = configIn(leagueFolder());
  const recap = await prepareEdition({
    task: 'recap',
    week: PLAYOFF_WEEK_START,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log,
  });
  assert.equal(recap.context.previousPredictions.correct, 2);
  assert.equal(recap.context.previousPredictions.total, 4);
});
