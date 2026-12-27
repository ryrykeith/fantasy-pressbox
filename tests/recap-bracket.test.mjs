import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bracketResults } from '../src/analysis/bracket.mjs';
import { analyzeWeek } from '../src/analysis/week.mjs';
import { PACKAGE_ROOT, loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { buildContext } from '../src/promptContext.mjs';
import { normalizeBrackets, normalizeWeekRosters } from '../src/sleeper/normalize.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import {
  LEAGUE,
  LOSERS_BRACKET,
  PLAYOFF_WEEK_START,
  TEAMS,
  WEEK_15_SCORES,
  WINNERS_BRACKET,
  bracketsAfterRound1,
  installFakeSleeper,
  week15Matchups,
} from './fixtures/playoff-league.mjs';

/**
 * The weekly recap in a playoff week: who won each bracket game, who is out,
 * whom the byes now meet, the next round, and in the last round the champion
 * and the places. The league is made up (tests/fixtures/playoff-league.mjs);
 * nothing reaches the network.
 */

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function leagueFolder() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-recap-playoffs-')));
  folders.push(root);
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE.id}\nLEAGUE_FORMAT=redraft\n`);
  return root;
}

const log = { say() {}, warn() {} };
const configIn = (root) => loadConfig({ workspaceRoot: root, envPath: join(root, '.env') });
const names = (list) => list.map((team) => team.name);

/* ----------------------------------------------------------- bracketResults */

/** bracketResults for week 15, from raw Sleeper bracket rows and scores. */
function week15Results({ winners, losers, points = WEEK_15_SCORES, lastScoredWeek = PLAYOFF_WEEK_START } = {}) {
  return bracketResults({
    brackets: normalizeBrackets({ winnersBracket: winners, losersBracket: losers }),
    league: { ...LEAGUE, lastScoredWeek },
    week: PLAYOFF_WEEK_START,
    teams: TEAMS,
    rosters: normalizeWeekRosters(week15Matchups()),
    points,
  });
}

const winnersGame = (results, match) => results.games.find((game) => game.bracket === 'winners' && game.match === match);
const nextGames = (results, bracket) =>
  results.next.games
    .filter((game) => game.bracket === bracket)
    .map((game) => [game.match, game.teams.map((side) => side.name ?? side.text)]);

test('a scored round 1: each winners game has a winner, from the bracket, and the losers are out of the race', () => {
  const results = week15Results(bracketsAfterRound1({ filled: true }));
  assert.equal(results.round, 1);
  assert.equal(results.last, false);
  const match1 = winnersGame(results, 1);
  assert.equal(match1.result.winner.name, 'Bench Mob');
  assert.equal(match1.result.loser.name, 'Bye Week Blues');
  assert.equal(match1.result.decidedBy, 'sleeper');
  assert.equal(match1.teams[0].points, 131.4);
  assert.deepEqual(names(results.outOfTitleRace), ['Bye Week Blues', 'Taco Tuesday']);
  assert.deepEqual(results.seasonOver, []);
  assert.deepEqual(results.alreadyOut, []);
});

test("the next round's games are filled the same whether Sleeper has filled them or not", () => {
  const expected = [
    [3, ['Rebuild Szn', 'Sunday Scaries']],
    [4, ['Punt Intended', 'Bench Mob']],
    [5, ['Bye Week Blues', 'Taco Tuesday']],
  ];
  const filled = week15Results(bracketsAfterRound1({ filled: true }));
  const unfilled = week15Results(bracketsAfterRound1({ filled: false }));
  assert.deepEqual(nextGames(filled, 'winners'), expected);
  assert.deepEqual(nextGames(unfilled, 'winners'), expected);
  assert.equal(filled.next.roundName, 'semifinal');
  assert.ok(filled.next.games.every((game) => !('matchupId' in game)));
});

test('the byes now meet the teams that won their way to them', () => {
  const results = week15Results(bracketsAfterRound1({ filled: false }));
  const winners = results.byes.filter((bye) => bye.bracket === 'winners');
  assert.deepEqual(
    winners.map((bye) => [bye.name, bye.label, bye.opponent.name]),
    [
      ['Rebuild Szn', 'semifinal', 'Sunday Scaries'],
      ['Punt Intended', 'semifinal', 'Bench Mob'],
    ],
  );
});

test("the losers bracket's next pairings are named only once Sleeper fills them, and its w is never a result", () => {
  const unfilled = week15Results(bracketsAfterRound1({ filled: false }));
  for (const game of unfilled.games.filter((entry) => entry.bracket === 'losers')) {
    assert.equal('result' in game, false);
  }
  // Sleeper has recorded a w in each losers game, but nothing fills a slot from it.
  assert.ok(nextGames(unfilled, 'losers').every(([, teams]) => teams.some((text) => /^one of|^a team from/.test(text))));
  assert.deepEqual(names(unfilled.undecided), ['Lowered Expectations', 'Pick Six Appeal', 'The Waiver Wire', 'Sack Lunch']);
  assert.ok(unfilled.unknowns.some((line) => /has not filled the next game for .*Pick Six Appeal/.test(line)));
  const filled = week15Results(bracketsAfterRound1({ filled: true }));
  assert.deepEqual(nextGames(filled, 'losers'), [
    [3, ['Hail Mary Heroes', 'Pick Six Appeal']],
    [4, ['Kickoff Kings', 'Sack Lunch']],
    [5, ['The Waiver Wire', 'Lowered Expectations']],
  ]);
  assert.deepEqual(filled.undecided, []);
});

test('a tie with no w in the bracket has no result, and its next slot stays unfilled', () => {
  const points = { ...WEEK_15_SCORES, 9: 110.5, 1: 110.5 };
  const results = week15Results({ winners: WINNERS_BRACKET, losers: LOSERS_BRACKET, points });
  const match1 = winnersGame(results, 1);
  assert.equal(match1.result.winner, null);
  assert.equal(match1.result.decidedBy, null);
  assert.ok(results.unknowns.some((line) => /match 1 \(Bench Mob vs Bye Week Blues\) ended tied at 110\.5/.test(line)));
  // Match 2 has no w either, so the scores decide it.
  assert.equal(winnersGame(results, 2).result.decidedBy, 'scores');
  assert.deepEqual(names(results.outOfTitleRace), ['Taco Tuesday']);
  const match4 = results.next.games.find((game) => game.bracket === 'winners' && game.match === 4);
  assert.equal(match4.teams[1].text, 'the winner of match 1 (Bench Mob vs Bye Week Blues)');
});

test("a tie that Sleeper's w settles is decided by the bracket", () => {
  const points = { ...WEEK_15_SCORES, 9: 110.5, 1: 110.5 };
  const results = week15Results({ ...bracketsAfterRound1({ filled: false }), points });
  assert.equal(winnersGame(results, 1).result.winner.name, 'Bench Mob');
  assert.equal(winnersGame(results, 1).result.decidedBy, 'sleeper');
});

test("Sleeper's w disagreeing with the scores is used, and the disagreement is reported", () => {
  const brackets = bracketsAfterRound1({ filled: false });
  Object.assign(brackets.winners[0], { w: 1, l: 9 });
  const results = week15Results(brackets);
  const match1 = winnersGame(results, 1);
  assert.equal(match1.result.winner.name, 'Bye Week Blues');
  assert.equal(match1.result.byScores.name, 'Bench Mob');
  const line = results.unknowns.find((entry) => /records Bye Week Blues as the winner/.test(entry));
  assert.match(line, /the scores have Bench Mob ahead \(131\.4 to 102\.2\)/);
  assert.deepEqual(nextGames(results, 'winners')[1], [4, ['Punt Intended', 'Bye Week Blues']]);
});

test('before the week is final no game is decided from the scores, and each says so', () => {
  const results = week15Results({ winners: WINNERS_BRACKET, losers: LOSERS_BRACKET, points: {}, lastScoredWeek: 14 });
  for (const match of [1, 2]) {
    const game = winnersGame(results, match);
    assert.equal(game.result.winner, null);
    assert.equal(game.result.decidedBy, null);
  }
  assert.deepEqual(results.outOfTitleRace, []);
  assert.equal(results.unknowns.filter((line) => /the week is not final yet/.test(line)).length, 2);
  assert.ok(!results.unknowns.some((line) => /ended tied/.test(line)));
});

test("partial scores do not decide a game, and the next round's slots stay open", () => {
  const results = week15Results({ winners: WINNERS_BRACKET, losers: LOSERS_BRACKET, lastScoredWeek: 14 });
  assert.equal(winnersGame(results, 1).result.winner, null);
  assert.deepEqual(results.outOfTitleRace, []);
  const match4 = results.next.games.find((game) => game.bracket === 'winners' && game.match === 4);
  assert.equal(match4.teams[1].text, 'the winner of match 1 (Bench Mob vs Bye Week Blues)');
});

test("Sleeper's w decides a game before the week is final, with no disagreement reported", () => {
  const brackets = bracketsAfterRound1({ filled: false });
  Object.assign(brackets.winners[0], { w: 1, l: 9 });
  const results = week15Results({ ...brackets, lastScoredWeek: 14 });
  assert.equal(winnersGame(results, 1).result.winner.name, 'Bye Week Blues');
  assert.equal(winnersGame(results, 1).result.decidedBy, 'sleeper');
  assert.ok(!results.unknowns.some((line) => /records Bye Week Blues as the winner/.test(line)));
});

/* -------------------------------------------------------------- the last round */

/** Both brackets after round 2, round 3 filled: the final week's morning. */
function bracketsAfterRound2() {
  const { winners, losers } = bracketsAfterRound1({ filled: true });
  Object.assign(winners[2], { w: 7, l: 4 });
  Object.assign(winners[3], { w: 2, l: 9 });
  Object.assign(winners[4], { w: 1, l: 11 });
  Object.assign(winners[5], { t1: 7, t2: 2 });
  Object.assign(winners[6], { t1: 4, t2: 9 });
  Object.assign(losers[2], { w: 10, l: 5 });
  Object.assign(losers[3], { w: 6, l: 12 });
  Object.assign(losers[4], { w: 8, l: 3 });
  Object.assign(losers[5], { t1: 10, t2: 6 });
  Object.assign(losers[6], { t1: 5, t2: 12 });
  return { winners, losers };
}

const FINAL_WEEK = PLAYOFF_WEEK_START + 2;
const FINAL_PAIRINGS = [
  [1, [7, 2]],
  [2, [4, 9]],
  [3, [10, 6]],
  [4, [5, 12]],
];
const FINAL_SCORES = { 7: 140.2, 2: 120.1, 4: 110.0, 9: 115.3, 10: 90.0, 6: 95.5, 5: 101.1, 12: 99.0 };

function finalMatchups() {
  return FINAL_PAIRINGS.flatMap(([matchupId, ids]) =>
    ids.map((id) => ({
      roster_id: id,
      matchup_id: matchupId,
      points: FINAL_SCORES[id],
      starters: [],
      starters_points: [],
      players: [],
      players_points: {},
    })),
  );
}

function finalResults(brackets = bracketsAfterRound2()) {
  return bracketResults({
    brackets: normalizeBrackets({ winnersBracket: brackets.winners, losersBracket: brackets.losers }),
    league: { ...LEAGUE, lastScoredWeek: FINAL_WEEK },
    week: FINAL_WEEK,
    teams: TEAMS,
    rosters: normalizeWeekRosters(finalMatchups()),
    points: FINAL_SCORES,
  });
}

test("the last round names the champion and every place, earlier rounds' from Sleeper's w and l", () => {
  const results = finalResults();
  assert.equal(results.last, true);
  assert.equal(results.next, null);
  assert.deepEqual(
    results.placings.map((entry) => [entry.place, entry.name, entry.round]),
    [
      [1, 'Rebuild Szn', 3],
      [2, 'Punt Intended', 3],
      [3, 'Bench Mob', 3],
      [4, 'Sunday Scaries', 3],
      [5, 'Bye Week Blues', 2],
      [6, 'Taco Tuesday', 2],
    ],
  );
  assert.deepEqual(names(results.seasonOver).sort(), [
    'Bench Mob', 'Hail Mary Heroes', 'Kickoff Kings', 'Pick Six Appeal', 'Punt Intended', 'Rebuild Szn', 'Sack Lunch', 'Sunday Scaries',
  ]);
  assert.deepEqual(results.outOfTitleRace, []);
});

test('a place game with no recorded result is reported, not guessed at', () => {
  const brackets = bracketsAfterRound2();
  Object.assign(brackets.winners[4], { w: null, l: null });
  const results = finalResults(brackets);
  assert.deepEqual(results.placings.map((entry) => entry.place), [1, 2, 3, 4]);
  assert.ok(results.unknowns.some((line) => /fifth place game \(winners match 5, round 2\) has no result recorded/.test(line)));
});

test("the final round's context opens on the champion and names every place", () => {
  const brackets = bracketsAfterRound2();
  const rosters = normalizeWeekRosters(finalMatchups());
  const league = { ...LEAGUE, currentWeek: FINAL_WEEK, lastScoredWeek: FINAL_WEEK };
  const context = buildContext({
    task: 'recap',
    config: configIn(leagueFolder()),
    league,
    teams: TEAMS,
    players: {},
    week: FINAL_WEEK,
    weekAnalysis: analyzeWeek({ league, teams: TEAMS, rosters, players: {}, week: FINAL_WEEK }),
    bracket: finalResults(brackets),
  });
  assert.equal(context.bracket.lastRound, true);
  assert.equal('nextRound' in context.bracket, false);
  assert.deepEqual(context.bracket.placings.slice(0, 3), [
    { place: 1, label: 'champion', team: 'Rebuild Szn' },
    { place: 2, label: 'runner-up', team: 'Punt Intended' },
    { place: 3, label: '3rd place', team: 'Bench Mob' },
  ]);
  const final = context.thisWeek.games.find((game) => game.round === 'championship game');
  assert.equal(final.result, 'Rebuild Szn won the championship; Punt Intended finished second.');
  const third = context.thisWeek.games.find((game) => game.round === 'third-place game');
  assert.equal(third.result, 'Bench Mob finished 3rd; Sunday Scaries finished 4th.');
});

/* --------------------------------------------------------- through the edition */

async function recap({
  week = PLAYOFF_WEEK_START,
  filled = true,
  brackets = bracketsAfterRound1({ filled }),
  lastScoredLeg = PLAYOFF_WEEK_START,
} = {}) {
  installFakeSleeper({
    lastScoredLeg,
    week15Points: (rosterId) => WEEK_15_SCORES[rosterId],
    winnersBracket: brackets.winners,
    losersBracket: brackets.losers,
  });
  const config = configIn(leagueFolder());
  return prepareEdition({
    task: 'recap',
    week,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store: createMemoryStore(),
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log,
  });
}

const playedGame = (context, team) =>
  context.thisWeek.games.find((game) => game.teams.some((side) => side.team === team));

test('a week 15 recap says who advanced, who is out and whom they meet next', async () => {
  const { context } = await recap();
  const game = playedGame(context, 'Bench Mob');
  assert.equal(game.bracket, 'winners');
  assert.equal(game.round, 'quarterfinal');
  assert.equal(game.elimination, true);
  assert.equal(
    game.result,
    'Bench Mob advances to the semifinal against Punt Intended (seed 2). Bye Week Blues is out of the championship ' +
      'race and plays the fifth-place game against Taco Tuesday (seed 5) next.',
  );
  assert.equal(game.winner, 'Bench Mob');
  assert.deepEqual(context.bracket.outOfChampionshipRace, ['Bye Week Blues', 'Taco Tuesday']);
  assert.deepEqual(context.bracket.seasonOver, []);
  assert.equal(context.bracket.lastRound, false);
  assert.equal('placings' in context.bracket, false);
});

test("a week 15 recap names the next round's games and whom the byes now meet", async () => {
  const { context } = await recap({ filled: false });
  assert.equal(context.bracket.nextRound.roundName, 'semifinal');
  assert.deepEqual(
    context.bracket.nextRound.games.map((game) => [game.round, game.teams]),
    [
      ['semifinal', ['Rebuild Szn (seed 1)', 'Sunday Scaries (seed 4)']],
      ['semifinal', ['Punt Intended (seed 2)', 'Bench Mob (seed 3)']],
      ['fifth-place game', ['Bye Week Blues (seed 6)', 'Taco Tuesday (seed 5)']],
    ],
  );
  assert.deepEqual(
    context.bracket.byes.map((bye) => [bye.team, bye.meets]),
    [
      ['Rebuild Szn', 'the semifinal against Sunday Scaries (seed 4)'],
      ['Punt Intended', 'the semifinal against Bench Mob (seed 3)'],
      ['Hail Mary Heroes', 'losers-bracket round 2 against an opponent the bracket has not named yet'],
      ['Kickoff Kings', 'losers-bracket round 2 against an opponent the bracket has not named yet'],
    ],
  );
  assert.deepEqual(context.bracket.undecided, ['Lowered Expectations', 'Pick Six Appeal', 'The Waiver Wire', 'Sack Lunch']);
});

test('losers-bracket games in a recap carry their scores and no result or stakes', async () => {
  const { context } = await recap();
  const losers = context.thisWeek.games.filter((game) => game.bracket === 'losers');
  assert.equal(losers.length, 2);
  for (const game of losers) {
    assert.equal('result' in game, false);
    assert.equal('elimination' in game, false);
    assert.equal(game.stakes, 'unknown');
    assert.ok(game.teams.every((side) => typeof side.points === 'number'));
  }
  assert.ok(context.unavailable.some((entry) => entry.field === 'losersBracketStakes'));
  assert.doesNotMatch(JSON.stringify(context.bracket), /consolation|toilet/i);
});

test("a disagreement between Sleeper's w and the scores reaches the game's result", async () => {
  const brackets = bracketsAfterRound1({ filled: false });
  Object.assign(brackets.winners[0], { w: 1, l: 9 });
  const { context } = await recap({ brackets });
  const game = playedGame(context, 'Bench Mob');
  assert.match(game.result, /^Bye Week Blues advances to the semifinal/);
  assert.match(game.result, /The scores had Bench Mob ahead, but Sleeper's bracket records Bye Week Blues as the winner/);
  assert.ok(context.bracket.unknowns.some((line) => /records Bye Week Blues as the winner/.test(line)));
});

test("the recap prompt's playoff section leads with the winners bracket and keeps the losers bracket to scores", async () => {
  const { context, prompt } = await recap();
  // Short is the default, and the bracket rules are in it.
  assert.equal(context.length, 'short');
  assert.match(prompt, /who advanced and who is out, or a rivalry,\s+goes in ahead of the players/);
  assert.match(prompt, /They are not playoff\s+games; never call them that/);
  assert.match(prompt, /## Playoff weeks/);
  assert.match(prompt, /Bench Mob advances to the semifinal/);
  const text = readFileSync(join(PACKAGE_ROOT, 'prompts', 'weekly-recap.md'), 'utf8');
  const section = text.slice(text.indexOf('## Playoff weeks'), text.indexOf('## Rivalry matchups'));
  assert.match(section, /only when the context has a `bracket` block/);
  assert.match(section, /Winners-bracket games lead/);
  assert.match(section, /The final week opens with the champion/);
  assert.match(section, /Report them by score\s+only/);
  assert.match(section, /follows\s+the games played/);
  for (const line of section.split('\n').filter((entry) => /consolation|toilet/i.test(entry))) {
    assert.match(line, /never|not/i, line);
  }
});

test("a regular-season recap's context is unchanged: no bracket, plain games", async () => {
  const { context } = await recap({ week: PLAYOFF_WEEK_START - 1 });
  assert.equal('bracket' in context, false);
  for (const game of context.thisWeek.games) {
    assert.deepEqual(Object.keys(game).sort(), ['loser', 'margin', 'teams', 'winner']);
  }
  assert.equal(context.unavailable.some((entry) => ['bracket', 'losersBracketStakes'].includes(entry.field)), false);
});

test('a playoff-week recap whose bracket cannot be worked out says so in recap terms', () => {
  const league = { ...LEAGUE, playoffRoundType: 1 };
  const rosters = normalizeWeekRosters(week15Matchups({ points: (id) => WEEK_15_SCORES[id] }));
  const context = buildContext({
    task: 'recap',
    config: configIn(leagueFolder()),
    league,
    teams: TEAMS,
    players: {},
    week: PLAYOFF_WEEK_START,
    weekAnalysis: analyzeWeek({ league, teams: TEAMS, rosters, players: {}, week: PLAYOFF_WEEK_START }),
    bracket: bracketResults({ brackets: null, league, week: PLAYOFF_WEEK_START, teams: TEAMS }),
  });
  assert.equal('bracket' in context, false);
  const entry = context.unavailable.find((item) => item.field === 'bracket');
  assert.match(entry.instruction, /^Recap the games as games/);
  assert.match(entry.instruction, /name no team as advancing, eliminated or finishing in a place/);
});
