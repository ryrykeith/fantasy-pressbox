/**
 * cardFacts: what prepareEdition returns beside `context` for the image cards
 * (docs/plans/image-cards.md). Built end to end on an invented Sleeper league
 * served by a stand-in API, on the made-up playoff league, and on the ESPN
 * fixture league.
 *
 * Every league, team, manager, player and score here is invented, and nothing
 * reaches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { analyzeWeek, withAwardRosterIds } from '../src/analysis/week.mjs';
import { analysisAsOf } from '../src/asOfWeek.mjs';
import { buildCardFacts } from '../src/cardFacts.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { buildPrompt } from '../src/promptContext.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { createFakeEspnFetch } from './fixtures/fake-espn-fetch.mjs';
import { PUBLIC_LEAGUE_ID, SCORED_WEEK, SEASON as ESPN_SEASON } from './fixtures/mock-espn-league.mjs';
import {
  LEAGUE as PLAYOFF_LEAGUE,
  PLAYOFF_WEEK_START,
  WEEK_15_SCORES,
  bracketsAfterRound1,
  installFakeSleeper as installPlayoffLeague,
} from './fixtures/playoff-league.mjs';

const LEAGUE_ID = '9000000000000000003';
const SEASON = '2026';
const NAMES = ['Kickoff Kings', 'Taco Tuesday', 'Sunday Scaries', 'Bench Mob', 'Bye Week Blues'];

const PLAYERS = {
  q1: { full_name: 'Sam Example', position: 'QB', team: 'BUF' },
  w1: { full_name: 'Al Placeholder', position: 'WR', team: 'NYJ' },
  q2: { full_name: 'Jo Specimen', position: 'QB', team: 'MIA' },
  w2: { full_name: 'Lee Sample', position: 'WR', team: 'DEN' },
  q3: { full_name: 'Pat Mockup', position: 'QB', team: 'KC' },
};
const ROSTERED = { 1: ['q1', 'w1'], 2: ['q2', 'w2'], 3: ['q3'], 4: [], 5: [] };

/** Four weeks: rosters 1 and 2 meet, and 3 and 4; a fifth team, if any, has no opponent. */
const SCORES = [
  [120, 110, 100, 90, 70],
  [95, 130, 85, 105, 80],
  [101, 99, 140, 88, 90],
  [70, 115, 112, 111, 100],
];

/** A Sleeper record through `week` for the scores above: a tie counts, and so does the median when it is played. */
function recordAfter(index, week, { scores, teamCount, median }) {
  const record = { wins: 0, losses: 0, ties: 0 };
  const add = (difference) => {
    record[difference > 0 ? 'wins' : difference < 0 ? 'losses' : 'ties'] += 1;
  };
  for (const all of scores.slice(0, week)) {
    const own = all.slice(0, teamCount);
    if (index < 4) add(own[index] - own[index ^ 1]);
    if (median) {
      const sorted = [...own].sort((a, b) => a - b);
      add(own[index] - (sorted[Math.floor((teamCount - 1) / 2)] + sorted[Math.floor(teamCount / 2)]) / 2);
    }
  }
  return record;
}

/**
 * Replaces the global fetch with this league's Sleeper API. `recordsThrough`
 * is the last week Sleeper's records count (default: the last scored week).
 */
function installLeague({
  lastScored = 4,
  recordsThrough = lastScored,
  teamCount = 4,
  median = false,
  scores = SCORES,
  names = NAMES,
  starterPoints = {},
  transactions = {},
  settings = {},
} = {}) {
  const league = `/league/${LEAGUE_ID}`;
  const ids = NAMES.slice(0, teamCount).map((_, index) => index + 1);
  const answers = {
    '/state/nfl': { season: SEASON, season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': PLAYERS,
    [league]: {
      league_id: LEAGUE_ID,
      name: 'The Example League',
      season: SEASON,
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: ['QB', 'WR', 'BN'],
      scoring_settings: { rec: 1, pass_td: 4 },
      settings: {
        num_teams: teamCount,
        leg: lastScored + 1,
        last_scored_leg: lastScored,
        playoff_teams: 2,
        playoff_week_start: 15,
        draft_rounds: 3,
        waiver_budget: 100,
        ...(median ? { league_average_match: 1 } : {}),
        ...settings,
      },
    },
    [`${league}/users`]: ids.map((id) => ({
      user_id: `u${id}`,
      display_name: `invented_gm_${id}`,
      metadata: { team_name: names[id - 1] },
    })),
    [`${league}/rosters`]: ids.map((id) => ({
      roster_id: id,
      owner_id: `u${id}`,
      players: ROSTERED[id],
      starters: ROSTERED[id],
      settings: {
        ...recordAfter(id - 1, recordsThrough, { scores, teamCount, median }),
        fpts: scores.slice(0, recordsThrough).reduce((sum, week) => sum + week[id - 1], 0),
        fpts_decimal: 0,
      },
    })),
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
  };
  const matchups = (week) =>
    ids.map((id) => {
      const starters = ROSTERED[id].length === 1 ? [...ROSTERED[id], '0'] : ROSTERED[id];
      const pointsOf = (player) => starterPoints[player] ?? 0;
      return {
        roster_id: id,
        matchup_id: id === 5 ? null : Math.ceil(id / 2),
        points: scores[week - 1] ? scores[week - 1][id - 1] : 0,
        starters,
        starters_points: starters.map(pointsOf),
        players: ROSTERED[id],
        players_points: Object.fromEntries(ROSTERED[id].map((player) => [player, pointsOf(player)])),
      };
    });
  // A player's weeks, for the stats and projections a trade report reads.
  const playerWeeks = (player) =>
    Object.fromEntries(
      [1, 2, 3, 4].map((week) => [week, { stats: { gp: 1, gs: 1, pts_ppr: starterPoints[player] ?? 0 }, team: PLAYERS[player].team }]),
    );
  globalThis.fetch = async (url) => {
    const path = String(url).replace('https://api.sleeper.app/v1', '');
    const [, kind, week] = /\/(matchups|transactions)\/(\d+)$/.exec(path) ?? [];
    const [, player] = /\/(?:stats|projections)\/nfl\/player\/(\w+)/.exec(path) ?? [];
    const body =
      kind === 'matchups'
        ? matchups(Number(week))
        : kind
          ? (transactions[week] ?? [])
          : player
            ? playerWeeks(player)
            : answers[path];
    if (body === undefined) throw new Error(`the stand-in Sleeper API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

/** Builds an edition in a fresh folder, and checks what holds for every one: the facts are JSON and not in the prompt. */
async function build(
  task,
  week,
  { store = createMemoryStore(), format = 'redraft', env = [`SLEEPER_LEAGUE_ID=${LEAGUE_ID}`], rivalries = null, editorial = null } = {},
) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-cards-')));
  folders.push(root);
  mkdirSync(join(root, 'config'));
  writeFileSync(join(root, '.env'), `${[...env, `LEAGUE_FORMAT=${format}`, 'LEAGUE_FIRST_SEASON=2026'].join('\n')}\n`);
  if (rivalries) writeFileSync(join(root, 'config', 'rivalries.yml'), rivalries);
  if (editorial) writeFileSync(join(root, 'config', 'editorial.yml'), editorial);
  const config = loadConfig({ workspaceRoot: root, envPath: join(root, '.env') });
  const assets = loadDiskAssets({ promptsDir: config.promptsDir });
  const built = await prepareEdition({
    task,
    week,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets,
    surface: 'cli',
    log: { say() {}, warn() {} },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(built.cardFacts)), built.cardFacts, 'survives a JSON round trip');
  assert.equal(built.prompt, buildPrompt({ task, context: built.context, assets }), 'the prompt is the context alone');
  assert.doesNotMatch(built.prompt, /cardFacts|rosterId/i);
  return built;
}

const sideIn = (cardFacts, rosterId) =>
  cardFacts.games.flatMap((game) => game.teams).find((side) => side.rosterId === rosterId);
const gameOf = (cardFacts, rosterId) =>
  cardFacts.games.find((game) => game.teams.some((side) => side.rosterId === rosterId));

function saveRankings(store, week, order, extra = {}) {
  store.saveRankings(SEASON, `week-${week}`, {
    season: SEASON,
    label: `week-${week}`,
    week,
    rankings: order.map(([rosterId, team], index) => ({ rank: index + 1, team, rosterId })),
    ...extra,
  });
}

/* ---------------------------------------------------------------- rankings */

test('rankings: each team by roster id, and nothing to measure from in a first edition', async () => {
  installLeague();
  const { cardFacts } = await build('rankings', 4);
  assert.equal(cardFacts.leagueName, 'The Example League');
  assert.equal(cardFacts.week, 4);
  assert.deepEqual(cardFacts.teams[0], { rosterId: 1, team: 'Kickoff Kings', record: '2-2' });
  assert.equal(cardFacts.lastRanking, null);
  assert.equal(cardFacts.movementBasis, null);
});

test('rankings: the last ranking keeps its order through a rename, and says how many weeks the arrows span', async () => {
  installLeague();
  const store = createMemoryStore();
  saveRankings(store, 2, [[2, 'Taco Tuesday'], [1, 'Old Kings Name'], [3, 'Sunday Scaries'], [4, 'Bench Mob']]);
  const { cardFacts } = await build('rankings', 4, { store });
  assert.equal(cardFacts.lastRanking.week, 2);
  assert.deepEqual(cardFacts.lastRanking.order[1], { rosterId: 1, team: 'Kickoff Kings', rank: 2 });
  assert.equal(cardFacts.movementBasis.weeksSpanned, 2);
  assert.deepEqual(cardFacts.movementBasis.ranks[0], { rosterId: 2, rank: 1 });
});

test('a ranking written after the fact sets the arrows but gives no rank', async () => {
  installLeague();
  const store = createMemoryStore();
  saveRankings(store, 3, [[2, 'Taco Tuesday'], [1, 'Kickoff Kings'], [3, 'Sunday Scaries'], [4, 'Bench Mob']], { backfilled: true });
  const { cardFacts } = await build('rankings', 4, { store });
  assert.equal(cardFacts.lastRanking.quotable, false);
  assert.ok(cardFacts.lastRanking.order.every((entry) => entry.rank === null));
  assert.deepEqual(cardFacts.movementBasis.ranks.map((entry) => entry.rank), [1, 2, 3, 4]);
});

test('an edition with no cards has null cardFacts', async () => {
  installLeague();
  assert.equal((await build('preseason-rankings', 1)).cardFacts, null);
});

/* ---------------------------------------------------------------- previews */

test('preview: a game with its rivalry, points per game, last week and starters', async () => {
  installLeague();
  const { cardFacts, context } = await build('preview', 5, {
    rivalries: 'rivalries:\n  - teams:\n      - Kickoff Kings\n      - Taco Tuesday\n    name: The Invented Cup\n',
  });
  assert.equal(cardFacts.underway, false);
  const game = gameOf(cardFacts, 1);
  assert.equal(game.rivalry, 'The Invented Cup');
  assert.equal(gameOf(cardFacts, 3).rivalry, null);
  assert.equal(game.bracket, null);
  assert.deepEqual(game.teams[0], {
    rosterId: 1,
    team: 'Kickoff Kings',
    record: '2-2',
    seed: null,
    pointsPerGame: 96.5,
    lastWeek: 70,
    pointsSoFar: null,
    starters: [
      { slot: 'QB', name: 'Sam Example', position: 'QB', nflTeam: 'BUF' },
      { slot: 'WR', name: 'Al Placeholder', position: 'WR', nflTeam: 'NYJ' },
    ],
  });
  // An empty slot is left out, and a team with no lineup set has none.
  assert.deepEqual(sideIn(cardFacts, 3).starters.map((starter) => starter.name), ['Pat Mockup']);
  assert.equal(sideIn(cardFacts, 4).starters, null);
  // The games are the context's, in its order.
  assert.deepEqual(
    cardFacts.games.map((entry) => entry.teams.map((side) => side.team)),
    context.upcomingMatchups.map((entry) => entry.teams.map((side) => side.team)),
  );
});

test("a median league's points per game divides by weeks, not by results", async () => {
  installLeague({ median: true });
  const now = await build('preview', 5);
  const side = sideIn(now.cardFacts, 1);
  assert.equal(side.record.split('-').reduce((sum, count) => sum + Number(count), 0), 8);
  assert.equal(side.pointsPerGame, 96.5);
  // A past week's preview: the two weeks before it.
  const past = await build('preview', 3);
  assert.equal(sideIn(past.cardFacts, 1).pointsPerGame, 107.5);
});

test('preview: a week that has begun gives points so far, and week 1 has no average or last week', async () => {
  const started = [...SCORES, [12.5, 0, 0, 0, 0]];
  installLeague({ scores: started });
  const { cardFacts } = await build('preview', 5);
  assert.equal(cardFacts.underway, true);
  assert.equal(sideIn(cardFacts, 1).pointsSoFar, 12.5);
  assert.equal(sideIn(cardFacts, 2).pointsSoFar, 0);
  assert.equal(sideIn(cardFacts, 1).pointsPerGame, 96.5);

  installLeague({ lastScored: 0, scores: [] });
  const first = sideIn((await build('preview', 1)).cardFacts, 1);
  assert.equal(first.pointsPerGame, null);
  assert.equal(first.lastWeek, null);
});

test('odd team count: the team with no opponent is listed, and its average waits for every week to be on file', async () => {
  installLeague({ teamCount: 5 });
  const { cardFacts } = await build('recap', 4);
  assert.equal(cardFacts.games.length, 2);
  assert.deepEqual(cardFacts.withoutGame, [{ rosterId: 5, team: 'Bye Week Blues' }]);
  assert.equal(sideIn(cardFacts, 1).recordIncludesGame, true);

  // Roster 1 sat out a week, so its season total cannot be placed without every week.
  const input = (earlierWeeks) => ({
    task: 'preview',
    league: { format: { type: 'redraft' }, lastScoredWeek: 2, playoffWeekStart: 15 },
    teams: [
      { rosterId: 1, name: 'Kickoff Kings', record: { wins: 1, losses: 0, ties: 0 }, seasonPointsFor: 190 },
      { rosterId: 2, name: 'Taco Tuesday', record: { wins: 2, losses: 0, ties: 0 }, seasonPointsFor: 240 },
    ],
    week: 3,
    upcomingAnalysis: { games: [{ matchupId: 1, teams: [{ rosterId: 1, team: 'Kickoff Kings' }, { rosterId: 2, team: 'Taco Tuesday' }] }] },
    earlierWeeks,
  });
  const week = (number, points) => ({
    week: number,
    rosters: [{ rosterId: 1, pairingKey: null, points }, { rosterId: 2, pairingKey: null, points: 120 }],
  });
  const averageOf = (rosterId, weeks) => sideIn(buildCardFacts(input(weeks)), rosterId).pointsPerGame;
  assert.equal(averageOf(1, [week(1, 100), week(2, 90)]), 95);
  assert.equal(averageOf(1, [week(2, 90)]), null);
  assert.equal(averageOf(1, [week(1, null), week(2, 90)]), null);
  assert.equal(averageOf(2, []), 120);
});

/* ------------------------------------------------------------------ recaps */

test('recap: scores, winner, margin, and every starter level on the most points', async () => {
  installLeague({ starterPoints: { q1: 21.5, w1: 38.2, q2: 38.2, w2: 9 } });
  const { cardFacts } = await build('recap', 4);
  const game = gameOf(cardFacts, 1);
  assert.equal(game.tie, false);
  assert.equal(game.winnerRosterId, 2);
  assert.equal(game.margin, 45);
  assert.deepEqual(game.teams.map((side) => side.score), [70, 115]);
  assert.deepEqual(game.topScorers, [
    { rosterId: 1, player: 'Al Placeholder', position: 'WR', points: 38.2 },
    { rosterId: 2, player: 'Jo Specimen', position: 'QB', points: 38.2 },
  ]);
  assert.equal(game.pick, null);
});

test('a starter with null points is not a top scorer, and a week with no scores is not a tie', () => {
  const starter = (name, points) => ({ slot: 'QB', name, position: 'QB', nflTeam: 'BUF', points });
  const facts = (extra = {}) =>
    buildCardFacts({
      task: 'recap',
      league: { format: { type: 'redraft' } },
      teams: [],
      week: 1,
      weekAnalysis: {
        games: [
          {
            matchupId: 1,
            margin: 0,
            teams: [
              { rosterId: 1, team: 'Kickoff Kings', points: 0, starters: [starter('Sam Example', null), starter('Al Placeholder', -1)] },
              { rosterId: 2, team: 'Taco Tuesday', points: 0, starters: [starter('Jo Specimen', -2)] },
            ],
          },
        ],
      },
      ...extra,
    }).games[0];
  assert.deepEqual(facts().topScorers.map((entry) => entry.player), ['Al Placeholder']);

  const notPlayed = facts({ played: false });
  assert.deepEqual([notPlayed.tie, notPlayed.winnerRosterId, notPlayed.margin, notPlayed.teams[0].score], [null, null, null, null]);
  assert.deepEqual(notPlayed.topScorers, []);
  // One score the provider did not report: the analysis reads it as 0, the card must not.
  const unreported = facts({ savedWeek: { week: 1, rosters: [{ rosterId: 1, points: null }, { rosterId: 2, points: 0 }] } });
  assert.deepEqual([unreported.tie, unreported.teams[0].score, unreported.teams[1].score], [null, null, 0]);
});

test('recap: a pick follows its teams through a rename, and a tied game was not called right or wrong', async () => {
  const tied = SCORES.map((week, index) => (index === 3 ? [70, 115, 112, 112, 100] : week));
  const store = createMemoryStore();
  store.savePredictions(SEASON, 4, [
    { team_a: 'Old Kings Name', roster_a: 1, team_b: 'Taco Tuesday', roster_b: 2, predicted_winner: 'Old Kings Name', predicted_winner_roster: 1 },
    // Recorded before roster ids were.
    { team_a: 'Bench Mob', team_b: 'Sunday Scaries', predicted_winner: 'Bench Mob' },
  ]);
  installLeague({ scores: tied });
  const { cardFacts } = await build('recap', 4, { store });
  assert.deepEqual(gameOf(cardFacts, 1).pick, { winnerRosterId: 1, winner: 'Kickoff Kings', correct: false });

  const tie = gameOf(cardFacts, 3);
  assert.deepEqual([tie.tie, tie.winnerRosterId, tie.margin], [true, null, 0]);
  assert.deepEqual(tie.pick, { winnerRosterId: 4, winner: 'Bench Mob', correct: null });
  assert.equal(sideIn(cardFacts, 3).record, '2-1-1');
});

test("recap: says whether each record counts this game, by the provider's own count of results", async () => {
  for (const median of [false, true]) {
    installLeague({ median });
    assert.equal(sideIn((await build('recap', 4)).cardFacts, 1).recordIncludesGame, true);
    installLeague({ median, recordsThrough: 3 });
    assert.equal(sideIn((await build('recap', 4)).cardFacts, 1).recordIncludesGame, false);
  }
  // A record that fits neither count is not explained.
  installLeague({ recordsThrough: 2 });
  assert.equal(sideIn((await build('recap', 4)).cardFacts, 1).recordIncludesGame, null);
});

test("a catch-up week gives that week's names and records", async () => {
  const store = createMemoryStore();
  installLeague({ lastScored: 2, names: ['Old Kings Name', ...NAMES.slice(1)] });
  await build('recap', 2, { store });
  installLeague();
  const { cardFacts, context } = await build('recap', 2, { store });
  assert.ok(context.writtenAfterTheFact);
  assert.deepEqual(cardFacts.teams[0], { rosterId: 1, team: 'Old Kings Name', record: '1-1' });
  assert.equal(sideIn(cardFacts, 1).team, 'Old Kings Name');
  assert.equal(sideIn(cardFacts, 1).recordIncludesGame, true);
});

/* ---------------------------------------------------------------- playoffs */

test('playoffs: each game says its bracket and seeds, and a bye is a team without a game', async () => {
  const env = [`SLEEPER_LEAGUE_ID=${PLAYOFF_LEAGUE.id}`];
  installPlayoffLeague();
  const preview = (await build('preview', PLAYOFF_WEEK_START, { env })).cardFacts;
  assert.equal(gameOf(preview, 9).bracket, 'winners');
  assert.equal(gameOf(preview, 5).bracket, 'losers');
  assert.equal(sideIn(preview, 9).seed, 3);
  assert.equal(sideIn(preview, 1).seed, 6);
  // 14 regular-season weeks.
  assert.equal(sideIn(preview, 9).pointsPerGame, Number((1790.7 / 14).toFixed(2)));
  assert.deepEqual(preview.withoutGame.map((entry) => entry.team).sort(), [
    'Hail Mary Heroes', 'Kickoff Kings', 'Punt Intended', 'Rebuild Szn',
  ]);

  const { winners, losers } = bracketsAfterRound1();
  installPlayoffLeague({
    lastScoredLeg: PLAYOFF_WEEK_START,
    week15Points: (rosterId) => WEEK_15_SCORES[rosterId],
    winnersBracket: winners,
    losersBracket: losers,
  });
  const recap = (await build('recap', PLAYOFF_WEEK_START, { env })).cardFacts;
  assert.equal(gameOf(recap, 9).bracket, 'winners');
  assert.equal(gameOf(recap, 9).winnerRosterId, 9);
  assert.equal(gameOf(recap, 5).bracket, 'losers');
  // A playoff game is not in a regular-season record.
  assert.equal(sideIn(recap, 9).recordIncludesGame, false);
});

/* ----------------------------------------------------------------- covers */

const PLAYOFF_ENV = [`SLEEPER_LEAGUE_ID=${PLAYOFF_LEAGUE.id}`];

/** The playoff league once week 15 is scored; `filled` as in bracketsAfterRound1. */
function installAfterRound1({ filled = true, ...options } = {}) {
  const { winners, losers } = bracketsAfterRound1({ filled });
  installPlayoffLeague({
    lastScoredLeg: PLAYOFF_WEEK_START,
    week15Points: (rosterId) => WEEK_15_SCORES[rosterId],
    winnersBracket: winners,
    losersBracket: losers,
    ...options,
  });
}

/** Serves a later playoff week: `games` are `[matchupId, [rosterId, points], [rosterId, points]]`. */
function installPlayoffWeek(week, { games, winners, losers }) {
  installPlayoffLeague({ lastScoredLeg: week, winnersBracket: winners, losersBracket: losers });
  const served = globalThis.fetch;
  const matchups = games.flatMap(([matchupId, ...sides]) =>
    sides.map(([rosterId, points]) => ({
      roster_id: rosterId, matchup_id: matchupId, points, starters: [], starters_points: [], players: [], players_points: {},
    })),
  );
  globalThis.fetch = async (url) =>
    String(url).endsWith(`/matchups/${week}`) ? new Response(JSON.stringify(matchups), { status: 200 }) : served(url);
}

/** Both brackets after round 2: Rebuild Szn (7) and Bench Mob (9) reach the final. `final` is that row's w and l. */
function bracketsAfterRound2(final = {}) {
  const { winners, losers } = bracketsAfterRound1();
  Object.assign(winners[2], { w: 7, l: 4 });
  Object.assign(winners[3], { w: 9, l: 2 });
  Object.assign(winners[4], { w: 11, l: 1 });
  Object.assign(winners[5], { t1: 7, t2: 9 }, final);
  Object.assign(winners[6], { t1: 4, t2: 2 });
  Object.assign(losers[5], { t1: 5, t2: 12 });
  Object.assign(losers[6], { t1: 10, t2: 6 });
  return { winners, losers };
}
const FINAL_WEEK = 17;
const FINAL_GAMES = [[1, [5, 99.72], [12, 110.1]], [2, [7, 121.9], [9, 128.46]], [3, [6, 84.3], [10, 84.3]], [4, [2, 117.84], [4, 104.2]]];

test('covers outside the playoffs: no round, no byes, nothing next, and the keys are still there', async () => {
  installLeague();
  const recap = (await build('recap', 4)).cardFacts;
  const { roundName, lastRound, gameLabels, byes, notFinal, picks, placings, nextRound } = recap;
  assert.deepEqual(
    { roundName, lastRound, gameLabels, byes, notFinal, picks, placings, nextRound },
    { roundName: null, lastRound: null, gameLabels: [], byes: [], notFinal: false, picks: null, placings: [], nextRound: null },
  );
  const preview = (await build('preview', 5)).cardFacts;
  assert.deepEqual([preview.roundName, preview.lastRound, preview.gameLabels, preview.byes], [null, null, [], []]);
  assert.deepEqual([recap.lastPlaceBattle, preview.lastPlaceBattle], [null, null]);
  // The other two editions have no cover of this kind.
  assert.ok(!('roundName' in (await build('rankings', 4)).cardFacts));
});

test('preview cover: the round, what each winners game decides, and the byes of both brackets', async () => {
  installPlayoffLeague();
  const { cardFacts } = await build('preview', PLAYOFF_WEEK_START, { env: PLAYOFF_ENV });
  assert.equal(cardFacts.roundName, 'quarterfinal');
  assert.equal(cardFacts.lastRound, false);
  assert.deepEqual(cardFacts.gameLabels, [{ matchupId: 3, label: 'quarterfinal' }, { matchupId: 1, label: 'quarterfinal' }]);
  assert.deepEqual(cardFacts.byes, [
    { rosterId: 7, team: 'Rebuild Szn', seed: 1, bracket: 'winners' },
    { rosterId: 2, team: 'Punt Intended', seed: 2, bracket: 'winners' },
    { rosterId: 10, team: 'Hail Mary Heroes', seed: 12, bracket: 'losers' },
    { rosterId: 6, team: 'Kickoff Kings', seed: 11, bracket: 'losers' },
  ]);
});

test("recap: next round's games, a losers-bracket one only once Sleeper has filled it", async () => {
  installAfterRound1();
  const filled = (await build('recap', PLAYOFF_WEEK_START, { env: PLAYOFF_ENV })).cardFacts;
  assert.equal(filled.notFinal, false);
  assert.deepEqual(filled.placings, []);
  assert.equal(filled.nextRound.week, 16);
  assert.equal(filled.nextRound.roundName, 'semifinal');
  assert.deepEqual(filled.nextRound.games.map((game) => [game.bracket, game.label, ...game.teams.map((team) => team.rosterId)]), [
    ['winners', 'semifinal', 7, 4],
    ['winners', 'semifinal', 2, 9],
    ['winners', 'fifth place', 1, 11],
    ['losers', null, 10, 5],
    ['losers', null, 6, 12],
    ['losers', null, 8, 3],
  ]);
  assert.deepEqual(filled.nextRound.games[0].teams[0], { rosterId: 7, team: 'Rebuild Szn', seed: 1 });

  installAfterRound1({ filled: false });
  const unfilled = (await build('recap', PLAYOFF_WEEK_START, { env: PLAYOFF_ENV })).cardFacts;
  assert.deepEqual(unfilled.nextRound.games, filled.nextRound.games.filter((game) => game.bracket === 'winners'));
});

test('recap: a semifinal labels each game, and a winner not known yet leaves its next side null', async () => {
  const { winners, losers } = bracketsAfterRound1();
  // Rebuild Szn and Sunday Scaries end level, and Sleeper has not said who advances.
  installPlayoffWeek(16, { winners, losers, games: [[1, [7, 100], [4, 100]], [2, [2, 90], [9, 120]], [3, [1, 80], [11, 95]]] });
  const { cardFacts } = await build('recap', 16, { env: PLAYOFF_ENV });
  assert.equal(cardFacts.roundName, 'semifinal');
  assert.deepEqual(cardFacts.gameLabels, [
    { matchupId: 1, label: 'semifinal' },
    { matchupId: 2, label: 'semifinal' },
    { matchupId: 3, label: 'fifth place' },
  ]);
  const unknown = { rosterId: null, team: null, seed: null };
  assert.deepEqual(cardFacts.nextRound.games, [
    { bracket: 'winners', label: 'championship', teams: [unknown, { rosterId: 9, team: 'Bench Mob', seed: 3 }] },
    { bracket: 'winners', label: 'third place', teams: [unknown, { rosterId: 2, team: 'Punt Intended', seed: 2 }] },
  ]);
});

test('recap: the last round has placings by roster id and no next round, and picks are counted by game', async () => {
  installPlayoffWeek(FINAL_WEEK, { games: FINAL_GAMES, ...bracketsAfterRound2() });
  const store = createMemoryStore();
  const call = (a, b, winner) => ({ team_a: `t${a}`, roster_a: a, team_b: `t${b}`, roster_b: b, predicted_winner: `t${winner}`, predicted_winner_roster: winner });
  store.savePredictions(SEASON, FINAL_WEEK, [call(7, 9, 9), call(2, 4, 4), call(5, 12, 12), call(6, 10, 6)]);
  const { cardFacts } = await build('recap', FINAL_WEEK, { store, env: PLAYOFF_ENV });
  assert.deepEqual([cardFacts.roundName, cardFacts.lastRound, cardFacts.notFinal], ['final', true, false]);
  assert.deepEqual(cardFacts.gameLabels, [{ matchupId: 2, label: 'championship' }, { matchupId: 4, label: 'third place' }]);
  assert.deepEqual(cardFacts.placings, [
    { place: 1, label: 'champion', rosterId: 9, team: 'Bench Mob' },
    { place: 2, label: 'runner-up', rosterId: 7, team: 'Rebuild Szn' },
    { place: 3, label: '3rd place', rosterId: 2, team: 'Punt Intended' },
    { place: 4, label: '4th place', rosterId: 4, team: 'Sunday Scaries' },
    { place: 5, label: '5th place', rosterId: 11, team: 'Taco Tuesday' },
    { place: 6, label: '6th place', rosterId: 1, team: 'Bye Week Blues' },
  ]);
  assert.equal(cardFacts.nextRound, null);
  assert.deepEqual(cardFacts.byes, []);
  // The tied game's pick was not called either way.
  assert.deepEqual(cardFacts.picks, { right: 2, wrong: 1, ungraded: 1 });
});

test("a level final settled by Sleeper's w has a champion in placings and no winner in the game", async () => {
  const games = FINAL_GAMES.map((game) => (game[0] === 2 ? [2, [7, 120], [9, 120]] : game));
  installPlayoffWeek(FINAL_WEEK, { games, ...bracketsAfterRound2({ w: 9, l: 7 }) });
  const { cardFacts } = await build('recap', FINAL_WEEK, { env: PLAYOFF_ENV });
  assert.deepEqual([gameOf(cardFacts, 9).tie, gameOf(cardFacts, 9).winnerRosterId], [true, null]);
  assert.deepEqual(cardFacts.placings.slice(0, 2).map((entry) => entry.rosterId), [9, 7]);
});

test('an unfinished week, in an ordinary league: not final, a trailer and not a loser, and nobody has advanced', async () => {
  installPlayoffLeague({ week15Points: (rosterId) => WEEK_15_SCORES[rosterId] });
  const { cardFacts, context } = await build('recap', PLAYOFF_WEEK_START, { env: PLAYOFF_ENV });
  assert.equal(cardFacts.notFinal, true);
  assert.equal(cardFacts.roundName, 'quarterfinal');
  assert.equal(cardFacts.nextRound, null);
  assert.deepEqual(cardFacts.placings, []);
  const keys = cardFacts.awards.map((award) => award.key);
  assert.ok(keys.includes('highestTrailingScore') && !keys.includes('highestLosingScore'));
  // The prompt says what it said: only a best ball week is called "so far" there.
  assert.ok('highestLosingScore' in context.thisWeek.awardFacts && !('weekNotFinal' in context));
});

test('a bracket that cannot be read gives no round, byes, placings or next round', async () => {
  installAfterRound1({ settings: { playoff_round_type: 1 } });
  for (const task of ['recap', 'preview']) {
    const { cardFacts } = await build(task, PLAYOFF_WEEK_START, { env: PLAYOFF_ENV });
    assert.deepEqual([cardFacts.roundName, cardFacts.lastRound, cardFacts.gameLabels, cardFacts.byes], [null, null, [], []]);
    if (task === 'recap') assert.deepEqual([cardFacts.placings, cardFacts.nextRound, cardFacts.notFinal], [[], null, false]);
  }
});

/* ----------------------------------------------------------------- awards */

const awardOf = (cardFacts, key) => cardFacts.awards.find((award) => award.key === key);
const idsOf = (award) => [award.rosterId, award.otherRosterId];

/** A recap's card facts from invented scores alone, two rosters a game; `analysis` is changed by `edit` first. */
function recapOf(points, { names = points.map((_, index) => `Team ${index + 1}`), edit = (analysis) => analysis, ...extra } = {}) {
  const teams = points.map((_, index) => ({ rosterId: index + 1, name: names[index], record: { wins: 0, losses: 0, ties: 0 } }));
  const league = { season: SEASON, startingSlots: ['QB'], format: { type: 'redraft' }, lastScoredWeek: 1, playoffWeekStart: 15 };
  const rosters = points.map((score, index) => ({
    rosterId: index + 1,
    pairingKey: Math.floor(index / 2) + 1,
    playerIds: [`p${index}`, `b${index}`],
    starterIds: [`p${index}`],
    starterPoints: [score],
    playerPoints: { [`p${index}`]: score, [`b${index}`]: score + index },
    points: score,
  }));
  const players = Object.fromEntries(
    points.flatMap((_, index) => ['p', 'b'].map((kind) => [`${kind}${index}`, { name: `Invented ${kind}${index}`, position: 'QB', team: 'BUF' }])),
  );
  const weekAnalysis = edit(analyzeWeek({ league, teams, rosters, players, week: 1 }));
  const { editorial } = loadConfig({ envPath: '/no/such/.env' });
  return buildCardFacts({ task: 'recap', config: { editorial }, league, teams, players, week: 1, weekAnalysis, ...extra });
}

/** An analysis as it was saved before award roster ids were. */
const withoutIds = ({ awardRosterIds, ...analysis }) => analysis;

test('awards: every one in order, each with its team, value and unit', async () => {
  const names = ['Kickoff Kings', 'Taco Tuesday', 'Sunday Scaries', 'Bench Mob'];
  const award = (key, rosterId, value, unit, extra = {}) => ({
    key, rosterId, team: names[rosterId - 1], otherRosterId: null, otherTeam: null, player: null, position: null, value, unit, ...extra,
  });
  assert.deepEqual(recapOf([100, 80, 95, 90], { names }).awards, [
    award('teamOfTheWeek', 1, 100, 'points'),
    award('managerOfTheWeek', 1, 100, 'efficiency'),
    award('playerOfTheWeek', 1, 100, 'points', { player: 'Invented p0', position: 'QB' }),
    award('biggestBlowout', 1, 20, 'margin', { otherRosterId: 2, otherTeam: 'Taco Tuesday' }),
    award('closestGame', 3, 5, 'margin', { otherRosterId: 4, otherTeam: 'Bench Mob' }),
    award('highestLosingScore', 4, 90, 'points'),
    award('lowestScore', 2, 80, 'points'),
    award('lineupMalpractice', 4, 96.8, 'efficiency'),
    award('benchPain', 4, 3, 'points', { player: 'Invented b3', position: 'QB' }),
  ]);
  // The facts the prompt gets are as they were: no roster id beside a name.
  installLeague();
  const { context } = await build('recap', 4);
  assert.deepEqual(context.thisWeek.awardFacts.teamOfTheWeek, { team: 'Taco Tuesday', points: 115 });
  assert.deepEqual(context.thisWeek.awardFacts.closestGame, { winner: 'Sunday Scaries', loser: 'Bench Mob', margin: 1 });
});

test('two teams with one name each get their own award, by roster id', async () => {
  installLeague({ names: ['Same Name', 'Same Name', 'Sunday Scaries', 'Bench Mob'] });
  const { cardFacts } = await build('recap', 4);
  assert.deepEqual(idsOf(awardOf(cardFacts, 'teamOfTheWeek')), [2, null]);
  assert.deepEqual(idsOf(awardOf(cardFacts, 'lowestScore')), [1, null]);
  assert.deepEqual(idsOf(awardOf(cardFacts, 'biggestBlowout')), [2, 1]);
});

test('a tied closest game names both teams and no winner, also in a week saved without ids', () => {
  for (const edit of [(analysis) => analysis, (analysis) => withAwardRosterIds(withoutIds(analysis))]) {
    const closest = awardOf(recapOf([100, 80, 95, 95], { edit }), 'closestGame');
    assert.deepEqual([...idsOf(closest), closest.team, closest.otherTeam, closest.value], [3, 4, 'Team 3', 'Team 4', 0]);
    // Every game level: the blowout is a tie too, and is the first of them.
    const all = recapOf([90, 90, 95, 95], { edit });
    assert.deepEqual([idsOf(awardOf(all, 'biggestBlowout')), idsOf(awardOf(all, 'closestGame'))], [[1, 2], [3, 4]]);
  }
});

test('a week saved without ids gets them from names only one team has, and null for a shared one', () => {
  const edit = (analysis) => withAwardRosterIds(withoutIds(analysis));
  assert.deepEqual(recapOf([100, 80, 95, 90], { edit }).awards, recapOf([100, 80, 95, 90]).awards);

  const shared = recapOf([100, 80, 95, 90], { edit, names: ['Same Name', 'Same Name', 'Sunday Scaries', 'Bench Mob'] });
  const top = awardOf(shared, 'teamOfTheWeek');
  assert.deepEqual([top.rosterId, top.team], [null, 'Same Name']);
  assert.deepEqual(idsOf(awardOf(shared, 'closestGame')), [3, 4]);

  // Once one of the two is renamed, the name alone would point at the wrong
  // team: the ids are worked out before that, so it stays not known.
  const teams = new Map(['New Name', 'Same Name', 'Sunday Scaries', 'Bench Mob'].map((name, index) => [index + 1, { rosterId: index + 1, name }]));
  const renamed = recapOf([100, 80, 95, 90], {
    names: ['Same Name', 'Same Name', 'Sunday Scaries', 'Bench Mob'],
    edit: (analysis) => analysisAsOf(edit(analysis), teams),
  });
  assert.equal(awardOf(renamed, 'teamOfTheWeek').rosterId, null);
});

test('a catch-up recap of a week saved without ids names each award by roster id, under that week\'s name', async () => {
  const store = createMemoryStore();
  installLeague({ lastScored: 2, names: ['Old Kings Name', ...NAMES.slice(1)] });
  await build('recap', 2, { store });
  const saved = store.loadSnapshot(SEASON, 2);
  store.saveSnapshot(SEASON, 2, { ...saved, analysis: withoutIds(saved.analysis) });
  installLeague();
  const { cardFacts } = await build('recap', 2, { store });
  // Week 2: 95 to 130, and 85 to 105.
  const blowout = awardOf(cardFacts, 'biggestBlowout');
  assert.deepEqual([...idsOf(blowout), blowout.otherTeam], [2, 1, 'Old Kings Name']);
  assert.equal(awardOf(cardFacts, 'highestLosingScore').rosterId, 1);
  assert.ok(cardFacts.awards.every((award) => Number.isInteger(award.rosterId)));
});

test('an award switched off is left out, and so is every one in a week with a score not reported', async () => {
  installLeague();
  const { cardFacts } = await build('recap', 4, { editorial: 'awards:\n  team_of_week: false\n  closest_game: true\n' });
  assert.deepEqual(cardFacts.awards.map((award) => award.key), ['closestGame']);

  const savedWeek = { week: 1, rosters: [100, null, 95, 90].map((points, index) => ({ rosterId: index + 1, points })) };
  assert.deepEqual(recapOf([100, 0, 95, 90], { savedWeek }).awards, []);
  assert.deepEqual(recapOf([0, 0, 0, 0], { played: false }).awards, []);
});

test('best ball: no award judges a lineup, and an unfinished week is not final', async () => {
  const starterPoints = { q1: 21.5, w1: 10, q2: 30, w2: 9, q3: 18 };
  installLeague({ settings: { best_ball: 1 }, scores: [...SCORES, [31.5, 39, 18, 0, 0]], starterPoints });
  const settled = (await build('recap', 4)).cardFacts;
  assert.equal(settled.notFinal, false);
  const KEYS = ['teamOfTheWeek', 'playerOfTheWeek', 'biggestBlowout', 'closestGame', 'highestLosingScore', 'lowestScore'];
  assert.deepEqual(settled.awards.map((award) => award.key), KEYS);
  const unsettled = (await build('recap', 5)).cardFacts;
  assert.equal(unsettled.notFinal, true);
  assert.deepEqual(
    unsettled.awards.map((award) => award.key),
    KEYS.map((key) => (key === 'highestLosingScore' ? 'highestTrailingScore' : key)),
  );
  assert.deepEqual(idsOf(awardOf(unsettled, 'closestGame')), [2, 1]);
});

test('a 14-team league gets every award by roster id, and a league that names no last scored week no notFinal', () => {
  const points = Array.from({ length: 14 }, (_, index) => 80 + index * index);
  const cardFacts = recapOf(points);
  assert.equal(cardFacts.games.length, 7);
  assert.deepEqual(idsOf(awardOf(cardFacts, 'teamOfTheWeek')), [14, null]);
  assert.deepEqual(idsOf(awardOf(cardFacts, 'biggestBlowout')), [14, 13]);
  assert.deepEqual(idsOf(awardOf(cardFacts, 'closestGame')), [2, 1]);
  assert.equal(cardFacts.awards.length, 9);

  const unsaid = recapOf(points, { league: { season: SEASON, format: { type: 'redraft' } } });
  assert.equal(unsaid.notFinal, null);
  assert.ok(awardOf(unsaid, 'highestLosingScore'));

  // Unless the week is a best ball one the analysis calls unsettled: its prompt says "so far", so the card does too.
  const unsettled = recapOf(points, {
    league: { season: SEASON, format: { type: 'redraft' }, bestBall: true },
    edit: (analysis) => ({ ...analysis, notFinal: true }),
  });
  assert.equal(unsettled.notFinal, true);
  assert.ok(awardOf(unsettled, 'highestTrailingScore') && !awardOf(unsettled, 'highestLosingScore'));
});

/* ------------------------------------------------------------------ trades */

const trade = (id, rosterIds, moves) => ({
  transaction_id: id,
  type: 'trade',
  status: 'complete',
  leg: 4,
  roster_ids: rosterIds,
  adds: null,
  drops: null,
  settings: null,
  draft_picks: [],
  waiver_budget: [],
  status_updated: Date.UTC(2026, 9, 1),
  ...moves,
});
const TRADES = {
  4: [
    trade('t1', [1, 2], {
      adds: { q2: 1, q1: 2 },
      drops: { q2: 2, q1: 1 },
      draft_picks: [{ season: '2028', round: 1, roster_id: 3, previous_owner_id: 1, owner_id: 2 }],
      waiver_budget: [{ sender: 1, receiver: 2, amount: 25 }],
    }),
    trade('t2', [1, 3, 4], { adds: { w1: 3, q3: 4 }, drops: { w1: 1, q3: 3 } }),
  ],
};

test('trade report: numbered trades with structured items, three teams, records and ranks', async () => {
  installLeague({ transactions: TRADES, starterPoints: { q1: 20, w1: 10, q2: 15, w2: 12, q3: 18 } });
  const store = createMemoryStore();
  saveRankings(store, 3, [[2, 'Taco Tuesday'], [1, 'Kickoff Kings'], [3, 'Sunday Scaries'], [4, 'Bench Mob']]);
  // The weeks before the trade are what a lineup is projected from.
  await build('recap', 4, { store, format: 'dynasty' });
  const { cardFacts, context, previousRankings } = await build('trade-report', 4, { store, format: 'dynasty' });

  assert.equal(cardFacts.trades.length, context.trades.length);
  assert.deepEqual(cardFacts.trades.map((entry) => entry.trade), [1, 2]);
  const [first, second] = cardFacts.trades;
  assert.deepEqual(first.sides[1].gets, [
    { type: 'player', name: 'Sam Example', position: 'QB', nflTeam: 'BUF' },
    { type: 'pick', season: '2028', round: 1, originalTeam: 'Sunday Scaries' },
    { type: 'faab', amount: 25 },
  ]);
  assert.deepEqual(first.sides.map((side) => [side.rosterId, side.record]), [[1, '2-2'], [2, '2-2']]);
  assert.deepEqual(second.sides.map((side) => side.rosterId), [1, 3, 4]);
  assert.deepEqual(second.sides[0].gets, []);

  // The projected lineup is the context's own, or null when a starter in it has no score to add.
  cardFacts.trades.forEach((entry, t) =>
    entry.sides.forEach((side, s) => {
      const { note, ...points } = context.trades[t].sides[s].roster.startingLineupPoints;
      assert.deepEqual(side.projectedLineup, note ? null : points);
    }),
  );
  assert.ok(first.sides[0].projectedLineup);

  // The rank is for the cards: the prompt still carries no ranking.
  assert.equal(cardFacts.lastRanking.week, 3);
  assert.equal(cardFacts.lastRanking.order[0].rosterId, 2);
  assert.equal(previousRankings, null);
  assert.equal('previousRankings' in context, false);
});

test('trade report: unknown contents have no sides, unknown names are null, and an unscored lineup has no total', () => {
  const shape = (lineupPoints, unscoredStarters) => ({ lineupPoints, unscoredStarters });
  const side = {
    rosterId: 1,
    received: { players: [{ id: 'x9', name: 'Unknown player x9' }], picks: [], faab: 0 },
    roster: { before: shape(100, 1), after: shape(104, 0) },
  };
  const facts = buildCardFacts({
    task: 'trade-report',
    league: { format: { type: 'redraft' } },
    teams: [{ rosterId: 1, name: 'Kickoff Kings', record: null }],
    week: 4,
    enrichedTransactions: [
      { type: 'waiver' },
      { type: 'trade', contentsUnknown: true, rosterIds: [1], sides: [] },
      { type: 'trade', sides: [side] },
    ],
  });
  assert.deepEqual(facts.trades[0], {
    trade: 1,
    contentsUnknown: true,
    teams: [{ rosterId: 1, team: 'Kickoff Kings' }],
    sides: null,
  });
  assert.equal(facts.trades[1].trade, 2);
  const [known] = facts.trades[1].sides;
  assert.deepEqual(known.gets, [{ type: 'player', name: null, position: null, nflTeam: null }]);
  assert.equal(known.projectedLineup, null);
  assert.equal(known.record, null);
});

/* -------------------------------------------------------------------- ESPN */

test('ESPN: all four editions return card facts', async () => {
  globalThis.fetch = createFakeEspnFetch();
  const env = ['LEAGUE_PROVIDER=espn', `ESPN_LEAGUE_ID=${PUBLIC_LEAGUE_ID}`, `LEAGUE_SEASON=${ESPN_SEASON}`, 'ESPN_ROUTE=fetch'];
  const store = createMemoryStore();
  const options = { env, store };

  const recap = (await build('recap', SCORED_WEEK, options)).cardFacts;
  assert.ok(recap.games.length > 0);
  for (const game of recap.games) {
    assert.ok(game.tie || Number.isInteger(game.winnerRosterId));
    assert.ok(game.topScorers.length > 0 && game.topScorers.every((entry) => typeof entry.points === 'number'));
    assert.equal(game.bracket, null);
  }
  assert.deepEqual([recap.roundName, recap.nextRound, recap.notFinal, recap.placings], [null, null, false, []]);
  assert.ok(recap.awards.length > 0 && recap.awards.every((award) => Number.isInteger(award.rosterId)));
  const preview = (await build('preview', SCORED_WEEK + 1, options)).cardFacts;
  assert.ok(preview.games.every((game) => game.teams.every((side) => side.starters.length > 0 && side.lastWeek > 0)));
  assert.equal((await build('rankings', SCORED_WEEK, options)).cardFacts.teams.length, recap.teams.length);
  const report = (await build('trade-report', SCORED_WEEK, options)).cardFacts;
  assert.equal(report.trades.length, 1);
  assert.ok(report.trades[0].sides.every((side) => side.gets.length === 1 && side.gets[0].type === 'player'));
  // No platform player ID reaches an image.
  assert.doesNotMatch(JSON.stringify([recap, preview, report]), /\b9\d{6}\b|Unknown player/);
});
