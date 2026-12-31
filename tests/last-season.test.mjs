/**
 * Last season in this season's editions (src/lastSeason.mjs): only from its
 * summary, only when the league wants it, and never as this season's facts.
 *
 * The league is the invented one in fixtures/last-season-league.mjs, and a
 * stand-in Sleeper answers every request.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PACKAGE_ROOT } from '../src/config.mjs';
import { recordEdition } from '../src/edition.mjs';
import { LAST_SEASON_TASKS, readLastSeason } from '../src/lastSeason.mjs';
import { leagueFileFromWorkspace, parseLeagueFile, serializeLeagueFile } from '../src/leagueFile.mjs';
import { TASKS, taskPromptOnly } from '../src/promptContext.mjs';
import { rankedInEarlierSeason } from '../src/rankingGap.mjs';
import { resolveSettings } from '../src/settings.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { assets } from './fixtures/assets.mjs';
import {
  IDS,
  KEPT_PROMPTS,
  LAST,
  OLD_NAME,
  STORYLINES,
  buildEdition,
  guillotineSummary,
  managerNow,
  nameNow,
  nameThen,
  saveRanking,
  saveTeams,
  secondSeasonStore,
  summaryOf,
} from './fixtures/last-season-league.mjs';

const NOTHING_ON_FILE = /Nothing from an earlier season is on file/;
const TEAMS = IDS.map((rosterId) => ({ rosterId, name: nameNow(rosterId), manager: managerNow(rosterId) }));
const size = (value) => Buffer.byteLength(JSON.stringify(value));
const read = (store, { task = 'postseason', teams = TEAMS, season = '2026', pairs = [] } = {}) =>
  readLastSeason({ store, season, teams, task, pairs });
const rankingNote = (context) => context.unavailable.find(({ field }) => field === 'previousRankings');
const OFF = { 'editorial.yml': 'refer_to_last_season: false\n' };

/* ----------------------------------------------------------- the editions */

for (const [name, edition] of Object.entries(KEPT_PROMPTS)) {
  test(`${edition.task} with a summary keeps its whole instructions (${name}.md)`, async () => {
    const { instructions } = await buildEdition(edition);
    assert.equal(instructions, readFileSync(join(PACKAGE_ROOT, 'tests', 'fixtures', 'full-prompts', `${name}.md`), 'utf8'));
  });
}

test('every head-to-head edition carries last season, cut to what it can use, and says so in one line', async () => {
  const extras = {
    'preseason-rankings': ['openingRanking', 'predictions'],
    rankings: [],
    postseason: ['extremes', 'openingRanking', 'predictions'],
    preview: ['predictions', 'rivalries'],
    recap: ['extremes', 'predictions', 'rivalries'],
  };
  for (const [task, wanted] of Object.entries(extras)) {
    const { context, instructions, said } = await buildEdition({ task });
    const { lastSeason } = context;
    assert.equal(lastSeason.season, LAST, task);
    assert.deepEqual(lastSeason.champion, { team: nameNow(5), formerly: OLD_NAME }, task);
    assert.deepEqual(lastSeason.standings[4], { place: 5, team: nameNow(5), formerly: OLD_NAME, record: '9-5', madePlayoffs: true }, task);
    assert.deepEqual(lastSeason.storylines, STORYLINES, task);
    const optional = ['extremes', 'openingRanking', 'predictions', 'rivalries'].filter((key) => key in lastSeason);
    assert.deepEqual(optional, wanted, task);
    assert.equal('missing' in lastSeason, false, task);
    assert.ok(size(lastSeason) < 3000, `${task}: ${size(lastSeason)}`);
    assert.doesNotMatch(instructions, NOTHING_ON_FILE, task);
    assert.match(instructions, /## Last season\n/, task);
    assert.match(instructions, /at most twice in the whole edition/, task);
    assert.equal(said.filter((line) => line.includes(LAST)).length, 1, said.join('\n'));
    if (wanted.includes('rivalries')) assert.equal(lastSeason.rivalries.length, 1, 'only the rivals who meet this week');
  }
});

test('the guillotine editions get the last team standing and the chop order, and no champion', async () => {
  for (const task of ['survival-rankings', 'survival-preview', 'chop-recap']) {
    const store = secondSeasonStore({ summary: guillotineSummary() });
    const { context, instructions } = await buildEdition({ task, store, format: 'guillotine' });
    assert.deepEqual(context.lastSeason.lastTeamStanding, { team: nameNow(5), formerly: OLD_NAME }, task);
    assert.equal(context.lastSeason.chopOrder.length, 11, task);
    assert.equal('champion' in context.lastSeason || 'standings' in context.lastSeason, false, task);
    assert.doesNotMatch(instructions, NOTHING_ON_FILE, task);
  }
});

test('no other edition refers to last season', () => {
  const others = ['trade-report', 'waiver-report', 'tank-watch', 'future-stock', 'five-year-plan'];
  assert.deepEqual([...LAST_SEASON_TASKS].sort(), TASKS.filter((task) => !others.includes(task)).sort());
  for (const task of others) assert.equal(read(secondSeasonStore(), { task }), null, task);
});

test('refer_to_last_season: false removes it, keeps the rule against earlier seasons, and prints nothing', async () => {
  const { context, instructions, said } = await buildEdition({ task: 'rankings', files: OFF });
  assert.equal('lastSeason' in context, false);
  assert.match(instructions, NOTHING_ON_FILE);
  assert.doesNotMatch(instructions, /## Last season/);
  assert.doesNotMatch(said.join('\n'), /2025/);
  // Still not the publication's first edition.
  assert.match(rankingNote(context).why, /No ranking has been published yet this season/);
});

test('a week is only ever given the season directly before it', async () => {
  const store = secondSeasonStore({ summary: null, ranked: false });
  store.saveSeasonSummary('2024', summaryOf('2024'));
  const { context, instructions } = await buildEdition({ task: 'recap', store });
  assert.equal('lastSeason' in context, false);
  assert.match(instructions, NOTHING_ON_FILE);

  store.saveSeasonSummary(LAST, summaryOf());
  store.saveSeasonSummary('2026', summaryOf('2026'));
  store.saveSeasonSummary('2023', guillotineSummary({ season: '2023' }));
  saveTeams(store, '2024');
  const { lastSeason } = read(store);
  assert.equal(lastSeason.season, LAST);
  assert.deepEqual(lastSeason.earlierChampions, [
    { season: '2024', champion: nameNow(5), formerly: OLD_NAME },
    // No week of 2023 is on file, so who ran the team then is not known.
    { season: '2023', lastTeamStanding: nameNow(5), formerly: OLD_NAME, managerNotConfirmed: true },
  ]);
});

/* ------------------------------------------------------ the first edition */

test('the first ranking of a second covered season is not the first Fantasy Pressbox edition', async () => {
  for (const [task, format] of [['rankings', 'redraft'], ['survival-rankings', 'guillotine'], ['preseason-rankings', 'redraft']]) {
    for (const summary of [summaryOf(), null]) {
      const { prompt, context } = await buildEdition({ task, format, week: 3, store: secondSeasonStore({ summary }) });
      assert.doesNotMatch(prompt, /the first Fantasy Pressbox/, task);
      assert.match(rankingNote(context).instruction, /first ranking of the 2026 season.*nothing to move from yet/, task);
      assert.match(rankingNote(context).instruction, /Print no movement arrows/, task);
      assert.doesNotMatch(rankingNote(context).why, /none of it is on file/, task);
    }
  }
});

test('a season fetched after it was over, or ranked only after the fact, leaves the first edition the first', async () => {
  const { context, instructions } = await buildEdition({ task: 'rankings', store: secondSeasonStore({ ranked: false }) });
  assert.equal(context.lastSeason.season, LAST);
  assert.match(rankingNote(context).why, /this is the first Fantasy Pressbox edition for this league/);
  assert.match(rankingNote(context).instruction, /beyond `lastSeason`/);
  assert.match(instructions, /this is the first Fantasy Pressbox/);

  const store = secondSeasonStore({ ranked: false });
  saveRanking(store, LAST, { backfilled: true });
  assert.equal(rankedInEarlierSeason({ store, season: '2026' }), null);
  store.savePredictions(LAST, 14, []);
  assert.equal(rankedInEarlierSeason({ store, season: '2026' }), LAST, 'its preview was recorded too, so it counts');
  assert.equal(rankedInEarlierSeason({ store, season: LAST }), null, 'a season does not come before itself');
});

test('no arrow is measured against another season', async () => {
  const store = secondSeasonStore();
  const { context, prepared } = await buildEdition({ task: 'rankings', store });
  assert.equal('previousRankings' in context, false);
  const block = IDS.map((id, i) => ({ rank: i + 1, team: nameNow(id) }));
  const { league, teams, previousRankings } = prepared;
  recordEdition({
    task: 'rankings', week: 1, store, league, teams, previousRankings,
    text: `A post.\n%%%\n\`\`\`json\n${JSON.stringify(block)}\n\`\`\`\n`,
  });
  assert.ok(store.loadRankings('2026', 'week-1').rankings.every(({ movement }) => movement === null || movement === undefined));

  // From then on the arrows measure this season's own ranking.
  const next = await buildEdition({ task: 'rankings', week: 2, store });
  assert.equal(next.context.previousRankings.label, 'week-1');
  assert.equal('rankedBefore' in next.context, false);
  assert.equal(next.context.lastSeason.season, LAST);
});

/* ------------------------------------------------------ names and managers */

test('a renamed team and a team whose manager is not the same are both marked, and no manager is named', () => {
  const { lastSeason } = read(secondSeasonStore());
  assert.deepEqual(lastSeason.champion, { team: nameNow(5), formerly: OLD_NAME });
  assert.deepEqual(lastSeason.runnerUp, { team: nameNow(8) });
  assert.deepEqual(lastSeason.managerNotConfirmed.teams, [nameNow(8)]);
  assert.match(lastSeason.managerNotConfirmed.note, /never a person.*never say that a manager changed/);
  assert.equal('notJoined' in lastSeason, false);
  assert.doesNotMatch(JSON.stringify(lastSeason), /invented_manager|someone_who_left|rosterId/);
});

test('managers are compared trimmed and ignoring case; one missing or unknown is not confirmed', () => {
  const store = secondSeasonStore();
  const then = { 1: '  INVENTED_Manager_1 ', 2: undefined, 3: 'unknown' };
  saveTeams(store, LAST, { managers: (id) => (id in then ? then[id] : managerNow(id)) });
  const teams = TEAMS.map((team) => (team.rosterId === 3 ? { ...team, manager: 'unknown' } : team));
  assert.deepEqual(read(store, { teams }).lastSeason.managerNotConfirmed.teams, [nameNow(2), nameNow(3)]);
});

test('a manager found on another roster leaves both rosters unjoined, under their old names', () => {
  const store = secondSeasonStore();
  // The managers of rosters 5 and 6 changed places when the league was made again.
  const swapped = { 5: 6, 6: 5 };
  const teams = TEAMS.map((team) => ({ ...team, manager: managerNow(swapped[team.rosterId] ?? team.rosterId) }));
  const { lastSeason } = read(store, { teams });
  assert.deepEqual(lastSeason.champion, { team: OLD_NAME });
  assert.deepEqual(lastSeason.notJoined.teams, [OLD_NAME, nameThen(6)]);
  assert.match(lastSeason.notJoined.note, /Never link one to a team of today/);
  assert.deepEqual(lastSeason.managerNotConfirmed.teams, [nameNow(8)]);

  // A roster that is not in the league now is no team of today either.
  const smaller = read(store, { teams: TEAMS.filter(({ rosterId }) => rosterId !== 12) }).lastSeason;
  assert.deepEqual(smaller.notJoined.teams, [nameThen(12)]);
});

test('a team that never took a name is not said to have been called "Roster 7"', () => {
  const summary = summaryOf(LAST, { champion: { rosterId: 7, team: 'Roster 7' } });
  assert.deepEqual(read(secondSeasonStore({ summary })).lastSeason.champion, { team: nameNow(7) });
});

/* ------------------------------------------------------------- the trimming */

test('a fact that is not known is absent, and an incomplete one says so', () => {
  const summary = summaryOf(LAST, {
    champion: null, runnerUp: null, standings: null, publication: { opening: null, predictions: null },
    extremes: { complete: false, highestScore: null, biggestBlowout: null, closestGame: null }, storylines: [],
  });
  const bare = read(secondSeasonStore({ summary })).lastSeason;
  assert.deepEqual(Object.keys(bare), ['season', 'format', 'playoffTeams', 'managerNotConfirmed']);

  const partly = summaryOf(LAST, { missing: [{ fact: 'predictions', reason: 'x' }] });
  partly.extremes.complete = false;
  const { lastSeason } = read(secondSeasonStore({ summary: partly }));
  assert.equal(lastSeason.extremes.complete, false);
  assert.equal(lastSeason.predictions.complete, false);

  const chops = guillotineSummary({ missing: [{ fact: 'chop order', reason: 'x' }] });
  assert.equal(read(secondSeasonStore({ summary: chops }), { task: 'chop-recap' }).lastSeason.chopOrderComplete, false);
});

test('a 12-team lastSeason stays under 3 KB whatever is in it, and the log says what was left out', async () => {
  const long = (id) => `${'An Invented Team Name '.repeat(2)}${id}`;
  const storylines = Array.from({ length: 8 }, (_, i) => `${i} ${'é'.repeat(198)}`);
  const store = secondSeasonStore({ summary: summaryOf(LAST, { storylines }) });
  for (const season of ['2020', '2021', '2022', '2023', '2024']) store.saveSeasonSummary(season, summaryOf(season));
  const teams = TEAMS.map((team) => ({ ...team, name: long(team.rosterId), manager: 'unknown' }));
  for (const task of LAST_SEASON_TASKS) {
    const { lastSeason, storylinesLeftOut } = read(store, { task, teams, pairs: [[1, 12]] });
    assert.ok(size(lastSeason) < 3000, `${task}: ${size(lastSeason)}`);
    assert.equal(lastSeason.standings.length, 12);
    assert.equal((lastSeason.storylines?.length ?? 0) + storylinesLeftOut, 8);
    assert.ok(storylinesLeftOut > 0);
  }
  const { said } = await buildEdition({ task: 'rankings', store });
  assert.match(said.join('\n'), /2025 season, from its summary \(\d of its storylines did not fit\)\./);
});

/* -------------------------------------------------- the prompts and setting */

test('the prompt keeps last season out of the lines the image cards read', async () => {
  const { instructions } = await buildEdition({ task: 'recap', length: 'short' });
  assert.match(instructions, /Game lines, rank lines, award\s+lines, picks, the JSON block and every labelled line/);
  assert.match(instructions, /are about this season only/);
  assert.match(instructions, /Add no labelled line,\s+heading or post for it/);
  const preseason = (context) => taskPromptOnly('preseason-rankings', 'redraft', { assets, context });
  assert.match(preseason({ lastSeason: {} }), /`lastSeason` is the one exception/);
  assert.doesNotMatch(preseason({}), /lastSeason/);
});

test('refer_to_last_season is true or false, true by default, and anything else is refused by name', () => {
  const resolve = (editorial) => resolveSettings({ league: { editorial }, sources: { league: { editorial: 'editorial.yml' } } });
  assert.equal(resolveSettings().editorial.refer_to_last_season, true);
  assert.equal(resolve({ refer_to_last_season: false }).editorial.refer_to_last_season, false);
  for (const value of ['false', 'yes please', 0, null, {}]) {
    assert.throws(() => resolve({ refer_to_last_season: value }), { message: 'refer_to_last_season in editorial.yml must be true or false.' });
  }
});

test('the setting travels in a league file and does not raise its version', () => {
  const { leagueFile } = leagueFileFromWorkspace(
    [
      { path: '.env', text: 'SLEEPER_LEAGUE_ID=000000000000000000\n' },
      { path: 'config/editorial.yml', text: 'refer_to_last_season: false\n' },
    ],
    { surface: 'cli' },
  );
  const text = serializeLeagueFile(leagueFile);
  assert.equal(JSON.parse(text).schemaVersion, 1);
  assert.deepEqual(parseLeagueFile(text).settings.editorial, { refer_to_last_season: false });
  const store = createMemoryStore();
  assert.equal(read(store), null, 'and without a summary it does nothing');
});
