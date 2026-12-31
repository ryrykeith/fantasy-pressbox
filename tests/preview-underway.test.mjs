import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition, recordEdition, teamIdentityFor } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { gradePredictions } from '../src/rankingGrades.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { createFakeEspnFetch } from './fixtures/fake-espn-fetch.mjs';
import { PUBLIC_LEAGUE_ID, SCORED_WEEK, SEASON } from './fixtures/mock-espn-league.mjs';
import { LEAGUE, PLAYOFF_WEEK_START, WEEK_15_SCORES, installFakeSleeper } from './fixtures/playoff-league.mjs';

/**
 * A preview built after its week's first game: it carries the points so far
 * and says the week is under way, and never gives a result. Sleeper and ESPN
 * both, on invented leagues served by fake APIs; nothing reaches the network.
 */

const SLEEPER_ID = '000000000000000000';
const TEAM_NAMES = ['Sunday Scaries', 'Bench Mob'];
const PLAYERS = {
  q1: { full_name: 'Quill Ashby', position: 'QB', team: 'BUF', injury_status: 'Questionable' },
  r1: { full_name: 'Uri Ellwood', position: 'RB', team: 'BUF' },
  b1: { full_name: 'Benched Barlow', position: 'RB', team: 'BUF' },
  q2: { full_name: 'Rook Bellamy', position: 'QB', team: 'BUF' },
  r2: { full_name: 'Vance Fairleigh', position: 'RB', team: 'BUF' },
};
const STARTERS = { 1: ['q1', 'r1'], 2: ['q2', 'r2'] };
const ROSTERED = { 1: ['q1', 'r1', 'b1'], 2: ['q2', 'r2'] };

/** Thursday's game: one starter has 18.4, one lost 0.6, and a benched back has 9.9. */
const THURSDAY = { q1: 18.4, r2: -0.6, b1: 9.9 };

/** An invented two-team Sleeper league whose weeks before `week` are scored; `points` are that week's, by player. */
function installSleeper({ week = 5, points = {}, lastScored = week - 1 } = {}) {
  const league = `/league/${SLEEPER_ID}`;
  const scoreOf = (asked, player) => (asked === week ? (points[player] ?? 0) : 7.77);
  const matchups = (asked) =>
    [1, 2].map((id) => ({
      roster_id: id,
      matchup_id: 1,
      points: STARTERS[id].reduce((sum, player) => sum + scoreOf(asked, player), 0),
      starters: STARTERS[id],
      starters_points: STARTERS[id].map((player) => scoreOf(asked, player)),
      players: ROSTERED[id],
      players_points: Object.fromEntries(ROSTERED[id].map((player) => [player, scoreOf(asked, player)])),
    }));
  const answers = {
    '/state/nfl': { season: '2026', season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': PLAYERS,
    [league]: {
      league_id: SLEEPER_ID,
      name: 'Invented Thursday League',
      season: '2026',
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: ['QB', 'RB', 'BN'],
      scoring_settings: { rec: 1, pass_td: 4 },
      settings: { num_teams: 2, leg: lastScored + 1, last_scored_leg: lastScored, playoff_teams: 2, playoff_week_start: 15, draft_rounds: 3 },
    },
    [`${league}/users`]: TEAM_NAMES.map((team_name, i) => ({ user_id: `u${i + 1}`, display_name: `gm${i + 1}`, metadata: { team_name } })),
    [`${league}/rosters`]: [1, 2].map((id) => ({
      roster_id: id,
      owner_id: `u${id}`,
      players: ROSTERED[id],
      starters: STARTERS[id],
      settings: { wins: 2, losses: 2, ties: 0, fpts: 400, fpts_decimal: 0 },
    })),
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
  };
  const base = 'https://api.sleeper.app/v1';
  globalThis.fetch = async (url) => {
    const path = String(url).startsWith(base) ? String(url).slice(base.length) : '';
    const asked = /\/matchups\/(\d+)$/.exec(path);
    const body = asked ? matchups(Number(asked[1])) : /\/transactions\/\d+$/.test(path) ? [] : answers[path];
    if (body === undefined) throw new Error(`the fake Sleeper API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

/** Week 5's page once `scores` (`{ [playerId]: points }` per side) are in: ESPN's shapes, invented numbers. */
function installEspn(scoresFor) {
  const served = createFakeEspnFetch();
  globalThis.fetch = async (url, init) => {
    const response = await served(url, init);
    if (new URL(String(url)).searchParams.get('scoringPeriodId') !== String(SCORED_WEEK + 1)) return response;
    const body = await response.json();
    (body.schedule ?? []).forEach((matchup, index) => {
      if (matchup.matchupPeriodId !== SCORED_WEEK + 1) return;
      for (const name of ['home', 'away']) scoresFor?.(matchup[name], { index, name, week: SCORED_WEEK + 1 });
    });
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

/** The preview for `week`, end to end through prepareEdition. */
async function build({ env, week, task = 'preview', store = createMemoryStore() }) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-underway-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `${env.join('\n')}\n`);
  const config = loadConfig({ workspaceRoot: root });
  const warnings = [];
  const built = await prepareEdition({
    task,
    week,
    surface: 'cli',
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log: { say() {}, warn: (line) => warnings.push(line) },
  });
  const sides = (built.context.upcomingMatchups ?? []).flatMap((game) => game.teams);
  return { ...built, store, warnings, sides, side: (name) => sides.find((entry) => entry.team === name) };
}

const SLEEPER_ENV = [`SLEEPER_LEAGUE_ID=${SLEEPER_ID}`, 'LEAGUE_FORMAT=redraft', 'LEAGUE_FIRST_SEASON=2026'];
const ESPN_ENV = [
  'LEAGUE_PROVIDER=espn',
  `ESPN_LEAGUE_ID=${PUBLIC_LEAGUE_ID}`,
  'ESPN_ROUTE=fetch',
  `LEAGUE_SEASON=${SEASON}`,
  'LEAGUE_FORMAT=redraft',
];

const sleeper = ({ week = 5, store, task, ...served } = {}) => {
  installSleeper({ week, ...served });
  return build({ env: SLEEPER_ENV, week, store, task });
};
const espn = (scoresFor) => {
  installEspn(scoresFor);
  return build({ env: ESPN_ENV, week: SCORED_WEEK + 1 });
};

/** No result of the week, under any name the analysis gives one. */
function assertNoResult(context) {
  assert.equal('thisWeek' in context, false);
  assert.doesNotMatch(
    JSON.stringify([context.upcomingMatchups, context.weekUnderway]),
    /"(winner|loser|margin|result|opponentPoints|combinedPoints|points|potentialPoints|awardFacts|scoringOrder|benchHighlights)"/,
  );
}

/** The context and the prompt of a preview whose week has not begun, as far as it may say. */
function assertNotUnderway({ context, prompt, sides }) {
  assert.equal('weekUnderway' in context, false);
  assert.ok(sides.length > 0);
  for (const side of sides) assert.equal('pointsSoFar' in side, false, side.team);
  assert.doesNotMatch(JSON.stringify(context), /so far/);
  assert.doesNotMatch(prompt, /## The week has already begun|pointsSoFar|<!--/);
}

test('sleeper: a week that has begun gives each team its points so far, and points only to starters who have some', async () => {
  const { context, side } = await sleeper({ points: THURSDAY });
  assert.deepEqual(side('Sunday Scaries').starters, ['QB Quill Ashby (BUF) [Questionable] 18.4 so far', 'RB Uri Ellwood (BUF)']);
  assert.deepEqual(side('Bench Mob').starters, ['QB Rook Bellamy (BUF)', 'RB Vance Fairleigh (BUF) -0.6 so far']);
  assert.equal(side('Sunday Scaries').pointsSoFar, 18.4);
  assert.equal(side('Bench Mob').pointsSoFar, -0.6);
  assert.ok(!Number.isNaN(Date.parse(context.weekUnderway.scoresReadAt)));
  assert.match(context.weekUnderway.note, /^Week 5 has begun\..*partial/);
  assert.doesNotMatch(JSON.stringify(context.upcomingMatchups), /\b0 so far|Benched Barlow|9\.9/);
  assertNoResult(context);
});

test('the prompt says the week has begun, and the command says how to get a clean preview', async () => {
  const { context, prompt, warnings } = await sleeper({ points: THURSDAY });
  assert.equal(context.length, 'short', 'the default length keeps the section');
  assert.match(prompt, /Never drop the words that keep a fact true, such as "so far"/);
  assert.match(prompt, /## The week has already begun/);
  assert.match(prompt, /always as "so far"/);
  assert.match(prompt, /Do not say he has yet to play, and do not say he was shut out/);
  assert.match(prompt, /predicted score is never below its `pointsSoFar`/);
  assert.doesNotMatch(prompt, /These games have \*\*not\*\* been played|<!--/);
  const [warning] = warnings.filter((line) => /has begun/.test(line));
  assert.match(warning, /^Week 5 has begun, so this preview gives the points so far\./);
  assert.match(warning, /before the first kickoff/);
  assert.match(warning, /build a recap instead once the week is scored/);
});

test('sleeper: before kickoff a preview carries no points of its week and no section about them', async () => {
  const built = await sleeper();
  assertNotUnderway(built);
  assert.match(built.prompt, /no game has been played and there are no points to quote/);
  assert.ok(!built.warnings.some((line) => /has begun/.test(line)));
});

test("a past week's preview carries no points of its week, though they are on file", async () => {
  const built = await sleeper({ points: THURSDAY, lastScored: 5 });
  assert.ok(built.context.writtenAfterTheFact);
  assertNotUnderway(built);
  assert.doesNotMatch(JSON.stringify(built.context.upcomingMatchups), /18\.4|-0\.6/);
  assert.ok(!built.warnings.some((line) => /has begun/.test(line)));
});

test('week 1 under way: the missing last week is not explained by saying no game has been played', async () => {
  const entryOf = ({ context }) => context.unavailable.find((item) => item.field === 'previousWeek');
  const begun = await sleeper({ week: 1, points: THURSDAY });
  assert.doesNotMatch(JSON.stringify(begun.context.unavailable), /no games have been played/);
  assert.match(entryOf(begun).instruction, /except this week's points so far/);
  const before = await sleeper({ week: 1 });
  assert.match(entryOf(before).why, /no games have been played/);
  assert.match(entryOf(before).instruction, /do not cite any score\. /);
});

test('espn: a week that has begun gives points so far, and a starter at 0 or with no points entry gets no number', async () => {
  const scored = [];
  const { context, prompt, sides } = await espn((side, { index, name, week }) => {
    if (index !== 0 || name !== 'home') return;
    const starters = side.rosterForCurrentScoringPeriod.entries;
    [12.34, 0].forEach((appliedTotal, at) => {
      const { player } = starters[at].playerPoolEntry;
      player.stats.push({ scoringPeriodId: week, statSourceId: 0, appliedTotal, proTeamId: player.proTeamId });
      scored.push(player.fullName);
    });
    side.totalPoints = 12.34;
  });
  assert.equal(scored.length, 2, 'the fixture has no week 5 side to score');
  const lines = sides.flatMap((side) => side.starters);
  const lineOf = (name) => lines.find((line) => line.includes(name));
  assert.match(lineOf(scored[0]), / 12\.34 so far$/);
  assert.doesNotMatch(lineOf(scored[1]), /\d/);
  assert.equal(lines.filter((line) => /so far/.test(line)).length, 1);
  assert.deepEqual(sides.map((side) => side.pointsSoFar), [12.34, ...Array(sides.length - 1).fill(0)]);
  assert.ok(!Number.isNaN(Date.parse(context.weekUnderway.scoresReadAt)));
  assert.match(prompt, /## The week has already begun/);
  assertNoResult(context);
});

test('espn: before kickoff a preview carries no points of its week', async () => {
  assertNotUnderway(await espn());
});

test('a playoff week under way keeps its bracket stakes, and its recorded picks grade as before', async () => {
  const env = [`SLEEPER_LEAGUE_ID=${LEAGUE.id}`, 'LEAGUE_FORMAT=redraft'];
  const week = PLAYOFF_WEEK_START;
  installFakeSleeper();
  const before = await build({ env, week });
  installFakeSleeper({ week15Points: (rosterId) => (rosterId === 9 ? 20.5 : 0) });
  const begun = await build({ env, week });
  assert.ok(begun.context.weekUnderway);
  assert.deepEqual(begun.context.bracket, before.context.bracket);
  const withoutPoints = begun.context.upcomingMatchups.map((game) => ({
    ...game,
    teams: game.teams.map(({ pointsSoFar, ...side }) => side),
  }));
  assert.deepEqual(withoutPoints, before.context.upcomingMatchups);
  assertNoResult(begun.context);

  const picks = begun.context.upcomingMatchups.map(({ teams: [a, b] }) => ({
    week,
    team_a: a.team,
    team_b: b.team,
    predicted_winner: a.team,
    predicted_score_a: 120,
    predicted_score_b: 110,
  }));
  const { store, league, teams } = begun;
  const text = `The picks.\n%%%\n\`\`\`json\n${JSON.stringify(picks)}\n\`\`\``;
  assert.equal(recordEdition({ task: 'preview', week, text, store, league, teams }), 'recorded');

  installFakeSleeper({ week15Points: (rosterId) => WEEK_15_SCORES[rosterId], lastScoredLeg: week });
  const recap = await build({ env, week, task: 'recap', store });
  const graded = recap.context.previousPredictions;
  assert.equal(graded.total, picks.length);
  const wins = recap.context.thisWeek.games.filter((game) => picks.some((pick) => pick.predicted_winner === game.winner)).length;
  assert.equal(graded.correct, wins);
  assert.deepEqual(
    gradePredictions(store.loadPredictions(league.season, week).predictions, store.loadSnapshot(league.season, week).analysis, {
      identity: teamIdentityFor({ teams, store, league }),
    }).correct,
    wins,
  );
});
