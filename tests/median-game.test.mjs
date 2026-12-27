/**
 * Leagues that also play the weekly median: each team gets a second result
 * every regular-season week against the median of the week's scores, so a
 * record counts two results a week (docs/sleeper-data.md, "The weekly median").
 *
 * Every league, team, manager and score here is invented, and the Sleeper API
 * is a stand-in: nothing reaches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bracketWeek } from '../src/analysis/bracket.mjs';
import { recordsThrough } from '../src/asOfWeek.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { buildContext } from '../src/promptContext.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { normalizeBrackets, normalizeLeague, normalizeWeekRosters } from '../src/sleeper/normalize.mjs';
import {
  LEAGUE,
  PLAYOFF_WEEK_START,
  TEAMS,
  WEEK_15_SCORES,
  bracketsAfterRound1,
  installFakeSleeper,
  week15Bundle,
  week15Matchups,
} from './fixtures/playoff-league.mjs';

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function configFor(leagueId, format) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-median-')));
  folders.push(root);
  writeFileSync(
    join(root, '.env'),
    `SLEEPER_LEAGUE_ID=${leagueId}\nLEAGUE_FORMAT=${format}\nLEAGUE_FIRST_SEASON=2026\n`,
  );
  return loadConfig({ workspaceRoot: root, envPath: join(root, '.env') });
}

/* ---------------------------------------------------------------- the flag */

test('medianGame is true only when Sleeper says the league plays the median', () => {
  assert.equal(normalizeLeague({ settings: { league_average_match: 1 } }).medianGame, true);
  assert.equal(normalizeLeague({ settings: { league_average_match: 0 } }).medianGame, false);
  assert.equal(normalizeLeague({ settings: {} }).medianGame, false);
});

/* ------------------------------------------------------------- the records */

/** A played week: `games` pairs of [rosterId, points]; `unpaired` rosters had no opponent. */
function playedWeek(week, games, unpaired = []) {
  const teamWeeks = games.flatMap(([a, b]) =>
    [[a, b], [b, a]].map(([[rosterId, mine], [, theirs]]) => ({
      rosterId,
      // As analyzeWeek saves them: a missing score reads as 0.
      points: mine ?? 0,
      opponentPoints: theirs ?? 0,
      result: (mine ?? 0) > (theirs ?? 0) ? 'W' : (mine ?? 0) < (theirs ?? 0) ? 'L' : 'T',
      potentialPoints: 150,
    })),
  );
  return {
    snapshot: { week, played: true, analysis: { teamWeeks, unpairedRosterIds: unpaired.map(([id]) => id) } },
    scores: [...games.flat(), ...unpaired].map(([rosterId, points]) => ({ rosterId, points })),
  };
}

function records(weeks, { raw = true, ...options } = {}) {
  return recordsThrough({
    snapshots: weeks.map((week) => week.snapshot),
    throughWeek: weeks.at(-1).snapshot.week,
    medianGame: true,
    weekScores: raw ? new Map(weeks.map((week) => [week.snapshot.week, week.scores])) : null,
    ...options,
  });
}

const recordOf = (result, rosterId) => {
  const { wins, losses, ties } = result.byRosterId.get(rosterId).record;
  return [wins, losses, ties];
};

const FOUR_TEAMS = [[[1, 120], [2, 110]], [[3, 100], [4, 90]]];

test('with an even team count the median is the mean of the middle two, and points count once', () => {
  // Middle two 100 and 110: median 105.
  const week = playedWeek(1, FOUR_TEAMS);
  const result = records([week]);
  assert.deepEqual([1, 2, 3, 4].map((id) => recordOf(result, id)), [[2, 0, 0], [1, 1, 0], [1, 1, 0], [0, 2, 0]]);
  const { pointsFor, pointsAgainst, potentialPoints } = result.byRosterId.get(1);
  assert.deepEqual([pointsFor, pointsAgainst, potentialPoints], [120, 110, 150]);
  // The snapshot's own scores give the same when the raw week is not on disk.
  assert.deepEqual(records([week], { raw: false }), result);
  // The same week in a league that does not play the median.
  assert.deepEqual(recordOf(records([week], { medianGame: false }), 2), [0, 1, 0]);
});

test('with an odd team count the team with no opponent counts toward the median and gets its result', () => {
  // Median 110, roster 2's own score.
  const week = playedWeek(1, FOUR_TEAMS, [[5, 115]]);
  const result = records([week]);
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((id) => recordOf(result, id)),
    [[2, 0, 0], [0, 1, 1], [1, 1, 0], [0, 2, 0], [1, 0, 0]],
  );
  // Without the raw week that team's score is not known, so neither is the median.
  assert.deepEqual(records([week], { raw: false }).unscoredWeeks, [1]);
});

test('a score equal to the mean of the middle two is a tie, to the hundredth', () => {
  const result = records([playedWeek(1, [[[1, 120.3], [2, 100.1]], [[3, 100.1], [4, 80.7]]])]);
  assert.deepEqual(recordOf(result, 2), [0, 1, 1]);
  assert.deepEqual(recordOf(result, 3), [1, 0, 1]);
});

test('a week with a missing score is left out whole, never read as 0', () => {
  const result = records([playedWeek(1, FOUR_TEAMS), playedWeek(2, [FOUR_TEAMS[0], [[3, 100], [4, null]]])]);
  assert.deepEqual(result.countedWeeks, [1]);
  assert.deepEqual(result.missingWeeks, [2]);
  assert.deepEqual(result.unscoredWeeks, [2]);
  assert.deepEqual(recordOf(result, 1), [2, 0, 0]);
  assert.equal(result.byRosterId.get(1).pointsFor, 120);
});

test('playoff weeks add no median result', () => {
  const result = records([playedWeek(1, FOUR_TEAMS), playedWeek(2, FOUR_TEAMS)], { playoffWeekStart: 2 });
  assert.deepEqual(recordOf(result, 1), [2, 0, 0]);
});

/* --------------------------------------------------------------- the seeds */

/** Two results a week over the 14 weeks, in the fixture's seed order. */
const medianRecord = (team) => ({ wins: team.record.wins * 2, losses: team.record.losses * 2, ties: 0 });
const MEDIAN_LEAGUE = { ...LEAGUE, medianGame: true };

function week15(recordFor) {
  return bracketWeek({
    brackets: normalizeBrackets(week15Bundle()),
    league: MEDIAN_LEAGUE,
    week: PLAYOFF_WEEK_START,
    teams: TEAMS.map((team) => ({ ...team, record: recordFor(team) })),
    rosters: normalizeWeekRosters(week15Matchups()),
  });
}

test('two results a week keep their seeds; playoff games on top of them still withhold them', () => {
  assert.deepEqual(week15(medianRecord).games[0].teams.map((side) => side.seed), [3, 6]);
  const folded = week15((team) => ({ ...medianRecord(team), wins: team.record.wins * 2 + 1 }));
  assert.ok(folded.games.every((game) => game.teams.every((side) => side.seed === null)));
  assert.ok(folded.unknowns.some((line) => /more than the 28 regular-season results/.test(line)));
});

/* -------------------------------------------------------- through the edition */

const NOTE = /A record counts two results a week/;

async function build(task, week, { store = createMemoryStore(), leagueId = LEAGUE.id, warnings = [] } = {}) {
  const config = configFor(leagueId, 'redraft');
  return prepareEdition({
    task,
    week,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log: { say() {}, warn: (line) => warnings.push(line) },
  });
}

test("a median league's playoff preview and recap carry seeds and say what a record counts", async () => {
  const median = { settings: { league_average_match: 1 }, recordOf: medianRecord };
  installFakeSleeper(median);
  const preview = await build('preview', PLAYOFF_WEEK_START);
  const seeds = preview.context.upcomingMatchups.flatMap((game) => game.teams.map((side) => side.seed));
  assert.ok(seeds.length === 8 && seeds.every(Number.isInteger), JSON.stringify(seeds));
  assert.match(preview.context.league.medianGame, NOTE);
  assert.match(preview.prompt, NOTE);

  const { winners, losers } = bracketsAfterRound1();
  installFakeSleeper({
    ...median,
    lastScoredLeg: PLAYOFF_WEEK_START,
    week15Points: (rosterId) => WEEK_15_SCORES[rosterId],
    winnersBracket: winners,
    losersBracket: losers,
  });
  const recap = await build('recap', PLAYOFF_WEEK_START);
  assert.deepEqual(recap.context.bracket.nextRound.games[0].teams, ['Rebuild Szn (seed 1)', 'Sunday Scaries (seed 4)']);
  assert.match(recap.prompt, NOTE);
});

test('a league that does not play the median gets a prompt with nothing about it', async () => {
  const promptWith = async (settings) => {
    installFakeSleeper({ settings });
    const { context, prompt } = await build('preview', PLAYOFF_WEEK_START);
    assert.equal('medianGame' in context.league, false);
    return prompt.replaceAll(context.generatedAt, 'NOW');
  };
  const off = await promptWith({ league_average_match: 0 });
  assert.doesNotMatch(off, /median/i);
  assert.equal(off, await promptWith({}));
});

test('a format with no matchups is told nothing about the median', () => {
  const context = buildContext({
    task: 'survival-preview',
    config: configFor(LEAGUE.id, 'guillotine'),
    league: { ...MEDIAN_LEAGUE, format: { ...LEAGUE.format, type: 'guillotine' } },
    teams: TEAMS,
    players: {},
    week: 5,
  });
  assert.equal('medianGame' in context.league, false);
});

/* A four-team season with fixed scores; Sleeper's records count both results. */

const SEASON_ID = '9000000000000000002';
const NAMES = ['Gridiron Gnomes', 'Waiver Wire Wizards', 'Bench Mob', 'Fourth and Forever'];
const SCORES = [
  [120, 110, 100, 90],
  [95, 130, 85, 105],
  [101, 99, 140, 88],
  [70, 115, 112, 111],
];

/** Sleeper's record after `week`: rosters 1 and 2, and 3 and 4, meet every week. */
function sleeperRecord(index, week) {
  let wins = 0;
  for (const scores of SCORES.slice(0, week)) {
    const [, low, high] = [...scores].sort((a, b) => a - b);
    if (scores[index] > scores[index ^ 1]) wins += 1;
    if (scores[index] > (low + high) / 2) wins += 1;
  }
  return { wins, losses: week * 2 - wins, ties: 0 };
}

const shown = (index, week) => {
  const { wins, losses } = sleeperRecord(index, week);
  return `${wins}-${losses}`;
};
const recordsAfter = (week) => Object.fromEntries(NAMES.map((name, index) => [name, shown(index, week)]));

function installSeason(lastScored, { missing = null } = {}) {
  const league = `/league/${SEASON_ID}`;
  const answers = {
    '/state/nfl': { season: '2026', season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': {},
    [league]: {
      league_id: SEASON_ID,
      name: 'Invented Median League',
      season: '2026',
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: ['QB', 'BN'],
      scoring_settings: { rec: 1 },
      settings: {
        num_teams: 4,
        leg: lastScored + 1,
        last_scored_leg: lastScored,
        playoff_teams: 2,
        playoff_week_start: 15,
        league_average_match: 1,
      },
    },
    [`${league}/users`]: NAMES.map((name, i) => ({
      user_id: `u${i}`,
      display_name: `gm${i}`,
      metadata: { team_name: name },
    })),
    [`${league}/rosters`]: NAMES.map((_, i) => ({
      roster_id: i + 1,
      owner_id: `u${i}`,
      players: [],
      starters: [],
      settings: { ...sleeperRecord(i, lastScored), fpts: 100 * lastScored, fpts_decimal: 0 },
    })),
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
  };
  const matchups = (week) =>
    (SCORES[week - 1] ?? []).map((points, i) => ({
      roster_id: i + 1,
      matchup_id: Math.floor(i / 2) + 1,
      points: missing?.week === week && missing.rosterId === i + 1 ? null : points,
      starters: [],
      starters_points: [],
      players: [],
      players_points: {},
    }));
  globalThis.fetch = async (url) => {
    const path = String(url).replace('https://api.sleeper.app/v1', '');
    const week = Number(/\/matchups\/(\d+)$/.exec(path)?.[1]);
    const body = week ? matchups(week) : /\/transactions\/\d+$/.test(path) ? [] : answers[path];
    if (body === undefined) throw new Error(`the stand-in Sleeper API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

test("a past week's ranking, recap and preview show the records Sleeper showed then", async () => {
  installSeason(4);
  const options = { store: createMemoryStore(), leagueId: SEASON_ID };
  const recordsIn = (sides) => Object.fromEntries(sides.map((side) => [side.team, side.record]));

  // The current week's records are Sleeper's own, untouched.
  const now = await build('rankings', 4, options);
  assert.deepEqual(recordsIn(now.context.teams), recordsAfter(4));

  const ranking = await build('rankings', 3, options);
  assert.deepEqual(recordsIn(ranking.context.teams), recordsAfter(3));
  assert.match(ranking.prompt, NOTE);
  const recap = await build('recap', 3, options);
  assert.deepEqual(recordsIn(recap.context.thisWeek.games.flatMap((game) => game.teams)), recordsAfter(3));
  // A preview is written before its week's games.
  const preview = await build('preview', 3, options);
  assert.deepEqual(recordsIn(preview.context.upcomingMatchups.flatMap((game) => game.teams)), recordsAfter(2));
});

test('a past-week edition warns which week it left out for a missing score', async () => {
  installSeason(4, { missing: { week: 2, rosterId: 3 } });
  const warnings = [];
  await build('rankings', 3, { leagueId: SEASON_ID, warnings });
  assert.ok(warnings.some((line) => /leave out week 2: a team's score is missing/.test(line)), warnings.join('\n'));
  assert.equal(warnings.some((line) => /no results are on disk/.test(line)), false);
});
