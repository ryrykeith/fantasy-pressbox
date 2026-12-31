/**
 * A finished season's summary (src/seasonSummary.mjs), on an invented 12-team
 * season built here: 14 regular weeks, a six-team bracket over weeks 15 to 17,
 * a mid-season rename, a preseason ranking and three weeks of predictions.
 *
 * Every league, team, score and username is invented, and nothing touches the
 * network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { leagueFileFromWorkspace, parseLeagueFile, serializeLeagueFile, storeDataFromLeagueFile, workspaceFromLeagueFile } from '../src/leagueFile.mjs';
import { parseRivalries } from '../src/rivalries.mjs';
import { SeasonSummaryError, buildSeasonSummary, describeSeasonSummary } from '../src/seasonSummary.mjs';
import { normalizeBrackets } from '../src/sleeper/normalize.mjs';
import { createStore } from '../src/store.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';

const SEASON = '2025';
const OLD_NAME = 'Zero Win Watch';
const NEW_NAME = 'Taco Tuesday';
const NAMES = {
  1: 'Rebuild Szn', 2: 'Punt Intended', 3: 'Bench Mob', 4: 'Sunday Scaries', 5: NEW_NAME, 6: 'Bye Week Blues',
  7: 'Pick Six Appeal', 8: 'user4817', 9: 'Lowered Expectations', 10: 'The Waiver Wire', 11: 'Kickoff Kings', 12: 'Hail Mary Heroes',
};
const IDS = Object.keys(NAMES).map(Number);
/** Roster 8 never named its team, so Sleeper shows the manager's username. */
const MANAGERS = Object.fromEntries(IDS.map((id) => [id, id === 8 ? 'user4817' : `invented_gm_${id}`]));
/** Roster 5 took its new name in week 9. */
const nameIn = (id, week) => (id === 5 && week < 9 ? OLD_NAME : NAMES[id]);

/** A round robin of the twelve rosters; the playoff weeks follow the bracket. */
function pairsIn(week) {
  if (week === 15) return [[3, 6], [4, 5], [1, 2], [7, 8], [9, 10], [11, 12]];
  if (week === 16) return [[1, 5], [2, 3], [4, 6], [7, 9], [8, 10], [11, 12]];
  if (week === 17) return [[5, 3], [1, 2], [4, 6], [7, 10], [8, 9], [11, 12]];
  const rest = IDS.slice(1);
  for (let i = 0; i < (week - 1) % 11; i += 1) rest.push(rest.shift());
  const order = [1, ...rest];
  return Array.from({ length: 6 }, (_, i) => [order[i], order[11 - i]]);
}

/** Lower roster IDs score more, but for the games planted here. */
const PLANTED = {
  3: { 7: 201.5 }, // the season's highest score
  6: { 2: 40, 9: 150 }, // set against each other below: the biggest blowout
  10: { 4: 120.02 }, // with its opponent on 120: the closest game
  15: { 5: 130 },
  16: { 5: 140 },
  17: { 5: 135.5, 3: 120.25 },
};
function pairings(week) {
  if (week !== 6) return pairsIn(week);
  // Rosters 2 and 9 meet in week 6.
  const [a, b] = [2, 9].map((id) => pairsIn(6).find((pair) => pair.includes(id)).find((other) => other !== id));
  return [[2, 9], ...(a === 9 ? [] : [[a, b]]), ...pairsIn(6).filter((pair) => !pair.includes(2) && !pair.includes(9))];
}
function pointsIn(week, id) {
  const planted = PLANTED[week]?.[id];
  if (planted !== undefined) return planted;
  if (week === 10 && pairings(10).some((pair) => pair.includes(4) && pair.includes(id))) return 120;
  return 100 + (12 - id) * 2;
}

/** Regular-season records through `week`, counted here on their own. */
function recordsAt(week) {
  const table = new Map(IDS.map((id) => [id, { wins: 0, losses: 0, ties: 0, points: 0 }]));
  for (let each = 1; each <= Math.min(week, 14); each += 1) {
    for (const [a, b] of pairings(each)) {
      const [x, y] = [pointsIn(each, a), pointsIn(each, b)];
      table.get(a).points += x;
      table.get(b).points += y;
      table.get(x > y ? a : b).wins += 1;
      table.get(x > y ? b : a).losses += 1;
    }
  }
  return table;
}

const WINNERS_BRACKET = [
  { r: 1, m: 1, t1: 3, t2: 6, w: 3, l: 6 },
  { r: 1, m: 2, t1: 4, t2: 5, w: 5, l: 4 },
  { r: 2, m: 3, t1: 1, t2: 5, t2_from: { w: 2 }, w: 5, l: 1 },
  { r: 2, m: 4, t1: 2, t2: 3, t2_from: { w: 1 }, w: 3, l: 2 },
  { r: 2, m: 5, t1: 6, t2: 4, t1_from: { l: 1 }, t2_from: { l: 2 }, w: 4, l: 6, p: 5 },
  { r: 3, m: 6, t1: 5, t2: 3, t1_from: { w: 3 }, t2_from: { w: 4 }, w: 5, l: 3, p: 1 },
  { r: 3, m: 7, t1: 1, t2: 2, t1_from: { l: 3 }, t2_from: { l: 4 }, w: 1, l: 2, p: 3 },
];
const brackets = (rows = WINNERS_BRACKET) => normalizeBrackets({ winnersBracket: rows });

const LEAGUE = {
  id: '111111111111111111', provider: 'sleeper', season: SEASON, status: 'complete', teamCount: 12, lastScoredWeek: 17,
  playoffWeekStart: 15, playoffTeams: 6, playoffRoundType: 0, medianGame: false, format: { type: 'redraft' },
};

function snapshot(week, extra = {}) {
  const records = recordsAt(week);
  const side = (id, other) => {
    const [points, opponentPoints] = [pointsIn(week, id), pointsIn(week, other)];
    return { rosterId: id, team: nameIn(id, week), points, opponentPoints, potentialPoints: points, result: points > opponentPoints ? 'W' : 'L' };
  };
  const games = pairings(week).map(([a, b]) => ({ teams: [side(a, b), side(b, a)] }));
  return {
    week, season: SEASON, played: true, settled: true,
    league: { name: 'Invented Season League', detectedFormat: 'redraft' },
    teams: IDS.map((id) => {
      const { points, ...record } = records.get(id);
      return { rosterId: id, name: nameIn(id, week), manager: MANAGERS[id], record, seasonPointsFor: Number(points.toFixed(2)) };
    }),
    analysis: { week, games, teamWeeks: games.flatMap(({ teams }) => teams) },
    ...extra,
  };
}

const prediction = (week, [a, b], winner, scores = null) => ({
  week, team_a: nameIn(a, week), team_b: nameIn(b, week), predicted_winner: nameIn(winner, week), confidence: 'medium', reason: 'An invented reason.',
  ...(scores ? { predicted_score_a: scores[0], predicted_score_b: scores[1] } : {}),
});

/** The season in `store`. `skip` leaves weeks out, `change(week)` alters a snapshot. */
function fill(store, { skip = [], raw = true, editions = true, change = () => ({}) } = {}) {
  for (let week = 1; week <= 17; week += 1) {
    if (skip.includes(week)) continue;
    store.saveSnapshot(SEASON, week, snapshot(week, change(week)));
    if (raw) {
      store.saveRaw(SEASON, week, {
        provider: 'sleeper', week, transactions: [],
        matchups: pairings(week).flatMap((pair, i) => pair.map((id) => ({ roster_id: id, matchup_id: i + 1, points: pointsIn(week, id), starters: [], players: [] }))),
        ...(week >= 15 ? { winnersBracket: WINNERS_BRACKET, losersBracket: [] } : {}),
      });
    }
  }
  if (editions) {
    // Upside down: the worst team first, under the names of the time.
    const opening = [...IDS].reverse().map((id, i) => ({ rank: i + 1, team: nameIn(id, 1) }));
    store.saveRankings(SEASON, 'preseason', { season: SEASON, label: 'preseason', week: null, rankings: opening });
    const week2 = pairings(2);
    const week5 = pairings(5).find((pair) => pair.includes(5));
    store.savePredictions(SEASON, 2, [prediction(2, week2[0], Math.min(...week2[0]), week2[0].map((id) => pointsIn(2, id) + 10))]);
    // Called under roster 5's old name, and nearly to the point.
    store.savePredictions(SEASON, 5, [prediction(5, week5, Math.min(...week5), week5.map((id) => pointsIn(5, id) + 0.5))]);
    store.savePredictions(SEASON, 6, [prediction(6, [2, 9], 2, [130, 90])]);
  }
  return store;
}
const seasonStore = (options) => fill(createMemoryStore(), options);

const RIVALRIES = parseRivalries(`rivalries:\n  - teams:\n      - ${OLD_NAME}\n      - Bench Mob\n    note: A private invented note.\n`);
const build = (store, options = {}) => buildSeasonSummary({ store, season: SEASON, league: LEAGUE, brackets: brackets(), rivalries: RIVALRIES, ...options });
const missingFacts = (summary) => summary.missing.map(({ fact }) => fact);
const reasonFor = (summary, fact) => summary.missing.find((entry) => entry.fact === fact)?.reason;

/* ------------------------------------------------------------ a whole season */

test('a full season gives its champion, standings, extremes and best and worst calls', () => {
  const summary = build(seasonStore(), { storylines: ['Taco Tuesday changed its name and then won it all.'] });
  assert.deepEqual(summary.missing, []);
  assert.equal(summary.season, SEASON);
  assert.equal(summary.format, 'redraft');
  assert.deepEqual(summary.weeks, { onFile: Array.from({ length: 17 }, (_, i) => i + 1), missing: [] });
  assert.deepEqual(summary.champion, { rosterId: 5, team: NEW_NAME });
  assert.deepEqual(summary.runnerUp, { rosterId: 3, team: 'Bench Mob' });
  assert.deepEqual(summary.playoffTeams.map(({ rosterId }) => rosterId), [1, 2, 3, 4, 5, 6]);

  const final = [...recordsAt(14)].sort(([, a], [, b]) => b.wins - a.wins || b.points - a.points);
  assert.deepEqual(
    summary.standings.map(({ place, rosterId, record, pointsFor }) => [place, rosterId, record, pointsFor]),
    final.map(([id, { wins, losses, points }], i) => [i + 1, id, `${wins}-${losses}`, Number(points.toFixed(2))]),
  );

  const { highestScore, biggestBlowout, closestGame, complete } = summary.extremes;
  assert.equal(complete, true);
  assert.deepEqual([highestScore.week, highestScore.rosterId, highestScore.points], [3, 7, 201.5]);
  assert.ok(highestScore.opponent.rosterId);
  assert.deepEqual([biggestBlowout.week, biggestBlowout.margin, biggestBlowout.teams.map(({ rosterId }) => rosterId)], [6, 110, [9, 2]]);
  assert.deepEqual([closestGame.week, closestGame.margin, closestGame.teams[0].rosterId], [10, 0.02, 4]);

  const { opening, predictions } = summary.publication;
  const placeOf = new Map(final.map(([id], i) => [id, i + 1]));
  const climb = (id) => 13 - id - placeOf.get(id);
  assert.equal(opening.label, 'preseason');
  assert.equal(climb(opening.biggestRiser.rosterId), Math.max(...IDS.map(climb)));
  assert.equal(climb(opening.biggestFaller.rosterId), Math.min(...IDS.map(climb)));
  assert.deepEqual([predictions.right, predictions.wrong], [2, 1]);
  assert.deepEqual([predictions.bestCall.week, predictions.bestCall.teams.some(({ rosterId }) => rosterId === 5)], [5, true]);
  assert.deepEqual([predictions.worstCall.week, predictions.worstCall.picked], [6, { rosterId: 2, team: 'Punt Intended' }]);
  assert.deepEqual(predictions.worstCall.teams.map(({ points }) => points), [40, 150]);

  // Every week the declared rivals met, playoffs included.
  const met = Array.from({ length: 17 }, (_, i) => i + 1).filter((week) => pairings(week).some((pair) => pair.includes(5) && pair.includes(3)));
  assert.deepEqual(summary.rivalries, [
    { teams: [{ rosterId: 3, team: 'Bench Mob' }, { rosterId: 5, team: NEW_NAME }], games: met.map((week) => ({ week, points: [pointsIn(week, 3), pointsIn(week, 5)] })) },
  ]);
  assert.deepEqual(summary.storylines, ['Taco Tuesday changed its name and then won it all.']);
});

test('the saved weeks alone give the same summary, for a season nobody can be asked about', () => {
  const asked = build(seasonStore());
  const offline = buildSeasonSummary({ store: seasonStore(), season: SEASON, over: true, formatType: 'redraft', rivalries: RIVALRIES });
  // Only that no more weeks came after the last one saved cannot be checked.
  assert.deepEqual(missingFacts(offline), ['last week']);
  assert.deepEqual({ ...offline, missing: [] }, asked);
});

test('a rename mid-season splits no team, and no username is written', () => {
  const text = JSON.stringify(build(seasonStore()));
  assert.ok(text.includes(NEW_NAME) && !text.includes(OLD_NAME));
  assert.ok(text.includes('Roster 8') && !/user4817|invented_gm/.test(text));
  assert.ok(!text.includes('private invented note'));
});

test('a 12-team summary is under 6 KB, storylines and all', () => {
  const storylines = Array.from({ length: 8 }, () => 'An invented storyline that runs on. '.repeat(3).trim());
  const size = Buffer.byteLength(JSON.stringify(build(seasonStore(), { storylines })));
  assert.ok(size < 6 * 1024, `${size} bytes`);
});

/* ---------------------------------------------------------- what is not known */

test('missing weeks are named, and nothing is counted across them', () => {
  const summary = build(seasonStore({ skip: [3, 14] }));
  assert.deepEqual(summary.weeks.missing, [3, 14]);
  assert.match(reasonFor(summary, 'weeks'), /^Weeks 3 and 14 have no settled result/);
  assert.equal(summary.extremes.complete, false);
  assert.notEqual(summary.extremes.highestScore.week, 3);
  assert.equal(summary.standings, null);
  assert.match(reasonFor(summary, 'standings'), /weeks 3 and 14 cannot be counted/);
  assert.equal(summary.publication.opening.biggestRiser, null);
  assert.ok(missingFacts(summary).includes('biggest riser and faller'));
  assert.equal(summary.champion.rosterId, 5);
});

test('a missing middle week leaves the standings to the last week’s own records', () => {
  const full = build(seasonStore());
  assert.deepEqual(build(seasonStore({ skip: [3] })).standings, full.standings);
  // Without records in the snapshots every week is counted instead.
  const noRecords = (week) => ({ teams: snapshot(week).teams.map(({ record, seasonPointsFor, ...team }) => team) });
  assert.deepEqual(build(seasonStore({ change: noRecords })).standings, full.standings);
  assert.equal(build(seasonStore({ change: noRecords, skip: [3] })).standings, null);
});

test('no bracket gives no champion and no playoff teams, and never a guess', () => {
  const summary = build(seasonStore({ raw: false }), { brackets: null });
  for (const key of ['champion', 'runnerUp', 'playoffTeams']) assert.equal(summary[key], null, key);
  assert.match(reasonFor(summary, 'champion'), /No playoff bracket is on file/);
  assert.match(reasonFor(summary, 'playoff teams'), /No playoff bracket is on file/);
  assert.equal(summary.standings.length, 12);
});

test('a bracket with no result is decided by its week’s scores, or not at all', () => {
  const open = WINNERS_BRACKET.map((row) => (row.m === 6 ? { ...row, w: null, l: null } : row));
  assert.equal(build(seasonStore(), { brackets: brackets(open) }).champion.rosterId, 5);
  const longRounds = build(seasonStore(), { brackets: brackets(open), league: { ...LEAGUE, playoffRoundType: 1 } });
  assert.equal(longRounds.champion, null);
  assert.match(reasonFor(longRounds, 'champion'), /no result for the title game/);
  // A place that contradicts the shape leaves it unknown.
  const swapped = WINNERS_BRACKET.map((row) => (row.r === 3 ? { ...row, p: row.p === 1 ? 3 : 1 } : row));
  assert.match(reasonFor(build(seasonStore(), { brackets: brackets(swapped) }), 'champion'), /does not show which game/);
});

test('a league with no playoffs says so, and its standings run to the last week', () => {
  const league = { ...LEAGUE, noPlayoffs: true, playoffWeekStart: null, lastScoredWeek: 14 };
  const summary = build(seasonStore({ skip: [15, 16, 17] }), { league, brackets: null });
  assert.equal(reasonFor(summary, 'champion'), 'This league has no playoffs.');
  assert.equal(summary.standings.length, 12);
});

test('no recorded edition gives no opening ranking and no predictions, not zeros', () => {
  const summary = build(seasonStore({ editions: false }));
  assert.deepEqual(summary.publication, { opening: null, predictions: null });
  assert.match(reasonFor(summary, 'opening ranking'), /No ranking was recorded/);
  assert.match(reasonFor(summary, 'predictions'), /No prediction was recorded/);
});

test('a ranking written after the fact is not the opening one', () => {
  const store = seasonStore({ editions: false });
  const ranking = (week, extra) => ({ season: SEASON, label: `week-${week}`, week, rankings: IDS.map((id, i) => ({ rank: i + 1, team: nameIn(id, week) })), ...extra });
  store.saveRankings(SEASON, 'week-1', ranking(1, { backfilled: true }));
  assert.match(reasonFor(build(store), 'opening ranking'), /after the fact/);
  store.saveRankings(SEASON, 'week-4', ranking(4));
  assert.equal(build(store).publication.opening.label, 'week-4');
});

test('a prediction for a week with no result is said to be uncounted', () => {
  const summary = build(seasonStore({ skip: [6] }));
  assert.deepEqual([summary.publication.predictions.right, summary.publication.predictions.wrong], [2, 0]);
  assert.match(reasonFor(summary, 'predictions'), /week 6 are not counted/);
  assert.match(reasonFor(summary, 'worst call'), /No pick lost/);
});

test('a rivalry that names no team of the season is listed by its place, never quoted', () => {
  const rivalries = parseRivalries('rivalries:\n  - teams:\n      - Somebody Private\n      - Bench Mob\n');
  const summary = build(seasonStore(), { rivalries });
  assert.deepEqual(summary.rivalries, []);
  assert.match(reasonFor(summary, 'rivalries'), /^Rivalry 1 /);
  assert.ok(!JSON.stringify(summary).includes('Somebody Private'));
});

/* ------------------------------------------------------------------ refusals */

test('a season still under way, one nothing says is over, and one never saved are refused', () => {
  const refusal = (options, code, pattern) =>
    assert.throws(() => build(options.store ?? seasonStore(), options), (error) => {
      assert.ok(error instanceof SeasonSummaryError);
      assert.equal(error.code, code);
      assert.match(error.message, pattern);
      return true;
    });
  refusal({ league: { ...LEAGUE, status: 'in_season' } }, 'under-way', /2025 season is still under way/);
  refusal({ league: { ...LEAGUE, status: 'post_season' }, over: true }, 'under-way', /still under way/);
  refusal({ league: null }, 'season-end-unknown', /not known/);
  refusal({ store: createMemoryStore() }, 'nothing-saved', /No week of 2025 is saved/);
});

/* ----------------------------------------------------------------- guillotine */

test('a guillotine league has its chop order and last team standing from the ledger, and no champion', () => {
  const store = createMemoryStore();
  const teams = [1, 2, 3, 4].map((id) => ({ rosterId: id, name: NAMES[id], manager: MANAGERS[id] }));
  const chopped = [[1, 4], [2, 2], [3, 3]];
  const save = (through) => {
    for (let week = 1; week <= through; week += 1) {
      const history = chopped.filter(([each]) => each <= week).map(([each, id]) => ({ week: each, rosterId: id, team: NAMES[id], source: 'sleeper' }));
      const out = history.map(({ rosterId }) => rosterId);
      store.saveSnapshot(SEASON, week, {
        week, season: SEASON, played: true, settled: true, league: { name: 'Invented Chop', detectedFormat: 'guillotine' }, teams,
        // Roster 4 is out after week 1, but its roster goes on scoring.
        analysis: { week, games: [], teamWeeks: teams.map(({ rosterId, name }) => ({ rosterId, team: name, points: rosterId === 4 && week > 1 ? 300 : 100 + rosterId + week })) },
        elimination: { throughWeek: week, teams, history, survivors: teams.filter(({ rosterId }) => !out.includes(rosterId)), survivorCount: 4 - out.length, unresolvedWeeks: [] },
      });
    }
  };
  save(2);
  const league = { ...LEAGUE, lastScoredWeek: 3, noPlayoffs: true, playoffWeekStart: null, format: { type: 'guillotine' } };
  const early = buildSeasonSummary({ store, season: SEASON, league });
  assert.equal(early.lastTeamStanding, null);
  assert.match(reasonFor(early, 'last team standing'), /through week 2, still has 2 teams/);

  save(3);
  store.savePredictions(SEASON, 2, [{ week: 2, predicted_chop: NAMES[2], confidence: 'high', reason: 'Invented.' }]);
  const summary = buildSeasonSummary({ store, season: SEASON, league, rivalries: RIVALRIES });
  assert.equal(summary.format, 'guillotine');
  assert.deepEqual(summary.lastTeamStanding, { rosterId: 1, team: NAMES[1] });
  assert.deepEqual(summary.chopOrder.map(({ week, rosterId }) => [week, rosterId]), chopped);
  for (const key of ['champion', 'runnerUp', 'standings', 'playoffTeams', 'rivalries']) assert.ok(!(key in summary), key);
  assert.deepEqual([summary.extremes.highestScore.week, summary.extremes.highestScore.rosterId], [3, 3]);
  assert.ok(!('closestGame' in summary.extremes));
  assert.deepEqual([summary.publication.predictions.right, summary.publication.predictions.bestCall], [1, null]);
  assert.match(reasonFor(summary, 'best call'), /called chop/);
  assert.match(describeSeasonSummary(summary).join('\n'), /Last standing +Rebuild Szn[\s\S]*Chopped\n {2}week 1: Sunday Scaries/);
});

/* ------------------------------------------------- saving, and the league file */

const dirs = [];
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

test('it round-trips through a league folder and the league file, which builds the same one', () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'pressbox-season-summary-'));
  dirs.push(dataDir);
  const store = fill(createStore({ dataDir }));
  const summary = build(store);
  store.saveSeasonSummary(SEASON, { season: SEASON, stale: true, storylines: [], missing: [] });
  store.saveSeasonSummary(SEASON, summary);
  const { savedAt, ...saved } = store.loadSeasonSummary(SEASON);
  assert.deepEqual(saved, summary, 'building again replaces it');
  assert.ok(!Number.isNaN(Date.parse(savedAt)));

  const text = (value) => JSON.stringify(value);
  const entries = [{ path: '.env', text: `SLEEPER_LEAGUE_ID=${LEAGUE.id}\n` }];
  for (let week = 1; week <= 17; week += 1) entries.push({ path: `data/snapshots/${SEASON}/week-${week}.json`, text: text(store.loadSnapshot(SEASON, week)) });
  entries.push({ path: `data/season-summary/${SEASON}/summary.json`, text: text(store.loadSeasonSummary(SEASON)) });
  const { leagueFile, skipped } = leagueFileFromWorkspace(entries, { surface: 'cli' });
  assert.deepEqual(skipped, []);
  const read = parseLeagueFile(serializeLeagueFile(leagueFile));
  assert.deepEqual(read.seasons[SEASON].summary.summary, { ...summary, savedAt });
  const written = workspaceFromLeagueFile(read).find(({ path }) => path === `data/season-summary/${SEASON}/summary.json`);
  assert.deepEqual(JSON.parse(written.text), { ...summary, savedAt });

  // The website's way: the same builder over a league file's store.
  const memory = createMemoryStore(storeDataFromLeagueFile(read));
  assert.deepEqual(memory.loadSeasonSummary(SEASON), { ...summary, savedAt });
  assert.deepEqual(build(memory).standings, summary.standings);
});

test('the printed summary names what is known and what is not', () => {
  const text = describeSeasonSummary(build(seasonStore({ skip: [3, 14] }))).join('\n');
  assert.match(text, /Champion +Taco Tuesday/);
  assert.match(text, /Not known\n {2}- Weeks: Weeks 3 and 14/);
  assert.doesNotMatch(text, /undefined|null|NaN/);
  assert.doesNotMatch(describeSeasonSummary(build(seasonStore())).join('\n'), /undefined|null|NaN|Not known/);
});
