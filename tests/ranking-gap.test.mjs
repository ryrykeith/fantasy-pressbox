/**
 * Movement measured across weeks with no ranking recorded (src/rankingGap.mjs).
 *
 * store.loadPreviousRankings returns the newest ranking recorded before a
 * week, however old. An operator recorded rankings through week 4, skipped
 * week 5, and built week 6: the arrows measured two weeks, and nothing told
 * the model, the operator or doctor so. These cover a gap, no gap, and the
 * fallback to the preseason edition.
 *
 * Every league here is invented, and nothing touches the network: the
 * editions are built on the fake Sleeper API.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { FAKE_LEAGUE_ID } from './fixtures/fake-sleeper-api-fetch.mjs';
import { loadConfig, loadDiskAssets, PACKAGE_ROOT } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { describeInspection, inspectLeague } from '../src/inspect.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { buildContext } from '../src/promptContext.mjs';
import { describeWeeks, rankedAfterWeek, rankingGap, summarizeSkippedWeeks } from '../src/rankingGap.mjs';
import { deriveScoringProfile } from '../src/sleeper/normalize.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';

const SEASON = '2026';
const weekRanking = (week) => ({ season: SEASON, label: `week-${week}`, week, rankings: [{ rank: 1, team: 'Punt Intended' }] });
const PRESEASON = { season: SEASON, label: 'preseason', week: null, rankings: [{ rank: 1, team: 'Punt Intended' }] };

/* ------------------------------------------------------------- the span */

test('a week 6 ranking measured from week 4 spans 2 weeks and skips week 5', () => {
  assert.deepEqual(rankingGap(weekRanking(4), 6), { from: 4, weeksSpanned: 2, skippedWeeks: [5] });
});

test('a week 6 ranking measured from week 5 spans 1 week and skips nothing', () => {
  assert.deepEqual(rankingGap(weekRanking(5), 6), { from: 5, weeksSpanned: 1, skippedWeeks: [] });
});

test('the preseason edition ranks the league after week 0, so a week 3 ranking from it skips weeks 1 and 2', () => {
  assert.equal(rankedAfterWeek(PRESEASON), 0);
  assert.deepEqual(rankingGap(PRESEASON, 3), { from: 0, weeksSpanned: 3, skippedWeeks: [1, 2] });
  assert.deepEqual(rankingGap(PRESEASON, 1), { from: 0, weeksSpanned: 1, skippedWeeks: [] });
});

test('no previous ranking, or one that cannot be placed, has no span', () => {
  assert.equal(rankingGap(null, 6), null);
  assert.equal(rankingGap({ label: 'final', week: null }, 6), null);
  assert.equal(rankingGap(weekRanking(6), 6), null);
});

test('skipped weeks read as a list', () => {
  assert.equal(describeWeeks([5]), 'week 5');
  assert.equal(describeWeeks([4, 5]), 'weeks 4 and 5');
  assert.equal(describeWeeks([1, 2, 3]), 'weeks 1, 2 and 3');
});

/* ------------------------------------------------------- what the model sees */

function fullRankingContext(
  previousRankings,
  { week = 6, task = 'rankings', maxNormalMovement = 3, skippedWeekSnapshots = null, teams = [] } = {},
) {
  return buildContext({
    task,
    config: {
      leagueDisplayName: null,
      editorial: {
        tone: 'dry',
        roast_intensity: 1,
        ranking_emoji: '',
        output: { sleeper_max_chars: 900, include_emoji: false },
        banned_phrases: [],
        awards: {},
      },
      rankings: { weights: { dynasty: { starting_lineup: 1 } }, weekly: { max_normal_movement: maxNormalMovement } },
    },
    league: {
      name: 'Test League',
      season: SEASON,
      status: 'in_season',
      startingSlots: ['QB', 'RB', 'WR'],
      benchSlots: 2,
      taxiSlots: 0,
      format: {
        type: 'dynasty',
        source: 'detected',
        scoring: deriveScoringProfile({ rec: 1, pass_td: 4 }, { startingSlots: ['QB', 'RB', 'WR'] }),
      },
    },
    teams,
    players: {},
    week,
    previousRankings,
    skippedWeekSnapshots,
  });
}

const rankingContext = (previousRankings, options) => fullRankingContext(previousRankings, options).previousRankings;

/* ------------------------------------------- the weeks the arrows span */

/** A saved week: two teams, one game. */
const savedWeek = (week, a, b, extra = {}) => ({
  week,
  played: true,
  analysis: {
    week,
    games: [{ teams: [{ rosterId: 1, team: 'Old Name' }, { rosterId: 2, team: 'Pick Six Appeal' }] }],
    teamWeeks: [
      { rosterId: 1, team: 'Old Name', points: a, result: a > b ? 'W' : 'L', opponent: 'Pick Six Appeal', opponentPoints: b },
      { rosterId: 2, team: 'Pick Six Appeal', points: b, result: b > a ? 'W' : 'L', opponent: 'Old Name', opponentPoints: a },
    ],
  },
  ...extra,
});
const NOW = [
  { rosterId: 1, name: 'Punt Intended', manager: 'm1', record: { wins: 3, losses: 2, ties: 0 }, playerIds: [] },
  { rosterId: 2, name: 'Pick Six Appeal', manager: 'm2', record: { wins: 2, losses: 3, ties: 0 }, playerIds: [] },
];

test('a week 6 ranking measured against week 4 carries week 5\'s results in sinceLastEdition', () => {
  const asked = [];
  const context = fullRankingContext(weekRanking(4), {
    teams: NOW,
    skippedWeekSnapshots: (week) => {
      asked.push(week);
      return savedWeek(week, 180, 95);
    },
  });
  assert.deepEqual(asked, [5]);
  assert.deepEqual(context.sinceLastEdition, [
    {
      week: 5,
      results: [
        { team: 'Punt Intended', points: 180, result: 'W', opponent: 'Pick Six Appeal', opponentPoints: 95 },
        { team: 'Pick Six Appeal', points: 95, result: 'L', opponent: 'Punt Intended', opponentPoints: 180 },
      ],
      topScorer: { team: 'Punt Intended', points: 180 },
      bottomScorer: { team: 'Pick Six Appeal', points: 95 },
    },
  ]);
});

test('a ranking with no gap carries no sinceLastEdition, and reads no snapshot', () => {
  const context = fullRankingContext(weekRanking(5), {
    teams: NOW,
    skippedWeekSnapshots: () => assert.fail('no week was skipped'),
  });
  assert.equal('sinceLastEdition' in context, false);
});

test('a skipped week missing from disk, or without per-team results, is reported unavailable', () => {
  const context = fullRankingContext(PRESEASON, {
    week: 4,
    teams: NOW,
    skippedWeekSnapshots: (week) =>
      week === 1 ? savedWeek(1, 100, 90) : week === 2 ? null : savedWeek(3, 1, 2, { analysis: undefined }),
  });
  assert.deepEqual(context.sinceLastEdition.map((entry) => entry.week), [1, 2, 3]);
  assert.ok(context.sinceLastEdition[0].results);
  assert.match(context.sinceLastEdition[1].unavailable, /Week 2 was never saved/);
  assert.match(context.sinceLastEdition[2].unavailable, /Week 3 has no per-team results/);
  for (const skipped of context.sinceLastEdition.slice(1)) assert.deepEqual(Object.keys(skipped).sort(), ['unavailable', 'week']);
});

test('a skipped week of a format with no matchups lists points only', () => {
  const snapshot = {
    week: 5,
    played: true,
    analysis: { games: [], teamWeeks: [{ rosterId: 1, team: 'Punt Intended', points: 120 }, { rosterId: 2, team: 'Pick Six Appeal', points: 80 }] },
  };
  const [entry] = summarizeSkippedWeeks([5], () => snapshot);
  assert.deepEqual(entry.results, [{ team: 'Punt Intended', points: 120 }, { team: 'Pick Six Appeal', points: 80 }]);
});

test('both ranking prompts tell the model to use sinceLastEdition to explain the span', () => {
  for (const name of ['weekly-power-rankings.md', 'survival-rankings.md']) {
    const prompt = readFileSync(join(PACKAGE_ROOT, 'prompts', name), 'utf8');
    assert.match(prompt, /`sinceLastEdition`/, name);
    assert.match(prompt, /explain movement across the span/, name);
  }
});

test('a week 6 ranking whose last recorded ranking is week 4 carries weeksSpanned 2 and a note', () => {
  const previous = rankingContext(weekRanking(4));
  assert.equal(previous.publishedFor, 4);
  assert.equal(previous.weeksSpanned, 2);
  assert.match(previous.spanNote, /2 weeks of movement, from the week 4 rankings/);
  assert.match(previous.spanNote, /No ranking was recorded for week 5\./);
  assert.match(previous.spanNote, /never call it last week's/);
  assert.match(previous.spanNote, /normally keep movement within 6 spots/, 'the one-week cap of 3, scaled by 2');
});

test('a week 6 ranking with week 5 recorded carries neither', () => {
  const previous = rankingContext(weekRanking(5));
  assert.equal(previous.publishedFor, 5);
  assert.equal('weeksSpanned' in previous, false);
  assert.equal('spanNote' in previous, false);
});

test('a week 3 ranking falling back to the preseason edition spans 3 weeks', () => {
  const previous = rankingContext(PRESEASON, { week: 3 });
  assert.equal(previous.publishedFor, null);
  assert.equal(previous.weeksSpanned, 3);
  assert.match(previous.spanNote, /from the preseason rankings\. No ranking was recorded for weeks 1 and 2\./);
  assert.match(previous.spanNote, /within 9 spots/);
});

test('a survival ranking across a gap carries the same span', () => {
  const previous = rankingContext(weekRanking(3), { task: 'survival-rankings' });
  assert.equal(previous.weeksSpanned, 3);
  assert.match(previous.spanNote, /No ranking was recorded for weeks 4 and 5\./);
});

test('both ranking prompts name the span, forbid "last week" and scale the movement cap', () => {
  for (const name of ['weekly-power-rankings.md', 'survival-rankings.md']) {
    const text = readFileSync(join(PACKAGE_ROOT, 'prompts', name), 'utf8');
    assert.match(text, /`previousRankings\.weeksSpanned`/, name);
    assert.match(text, /Name the edition they measure from/, name);
    assert.match(text, /never call\s+it last week's ranking/, name);
    assert.match(text, /multiply it by `previousRankings\.weeksSpanned`/, name);
    assert.doesNotMatch(text, /last edition's order/, name);
    assert.doesNotMatch(text, /what you got wrong last time/i, name);
  }
});

/* ---------------------------------------------------------------- the CLI */

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

async function buildRankings(week, store, extra = {}) {
  await import('./fixtures/fake-sleeper-api-fetch.mjs');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-gap-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${FAKE_LEAGUE_ID}\nLEAGUE_FORMAT=redraft\nLEAGUE_FIRST_SEASON=2026\n`);
  const config = loadConfig({ workspaceRoot: root });
  const said = [];
  const warnings = [];
  const prepared = await prepareEdition({
    task: 'rankings',
    week,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log: { say: (line) => said.push(line), warn: (line) => warnings.push(line) },
    ...extra,
  });
  return { ...prepared, said, warnings };
}

test('the CLI names the skipped weeks when it measures movement across a gap', async () => {
  const store = createMemoryStore();
  store.saveRankings(SEASON, 'week-1', weekRanking(1));
  const { said, warnings, context } = await buildRankings(3, store);
  assert.ok(said.includes('Measuring movement against "week-1" rankings.'));
  assert.deepEqual(warnings.filter((line) => /No ranking was recorded/.test(line)), [
    'No ranking was recorded for week 2, so the arrows measure 2 weeks of movement from the week 1 rankings.',
  ]);
  assert.equal(context.previousRankings.weeksSpanned, 2);
});

test('the CLI says nothing about a gap when last week was recorded', async () => {
  const store = createMemoryStore();
  store.saveRankings(SEASON, 'week-2', weekRanking(2));
  const { warnings, context } = await buildRankings(3, store);
  assert.deepEqual(warnings.filter((line) => /No ranking was recorded/.test(line)), []);
  assert.equal('weeksSpanned' in context.previousRankings, false);
});

test('the CLI names the weeks since the preseason edition when that is all there is', async () => {
  const store = createMemoryStore();
  store.saveRankings(SEASON, 'preseason', PRESEASON);
  const { said, warnings } = await buildRankings(3, store);
  assert.ok(said.includes('Measuring movement against "preseason" rankings.'));
  assert.deepEqual(warnings.filter((line) => /No ranking was recorded/.test(line)), [
    'No ranking was recorded for weeks 1 and 2, so the arrows measure 3 weeks of movement from the preseason rankings.',
  ]);
});

/* ------------------------------------------------------- the catch-up offer */

test('a gap names catch-up with the command and how many weeks are missing', async () => {
  const one = createMemoryStore();
  one.saveRankings(SEASON, 'preseason', PRESEASON);
  const { said } = await buildRankings(2, one);
  assert.ok(said.some((line) => /1 week is missing a ranking\. Run `catch-up` to build it\./.test(line)), said.join('\n'));
  const two = createMemoryStore();
  two.saveRankings(SEASON, 'preseason', PRESEASON);
  assert.ok((await buildRankings(3, two)).said.some((line) => /2 weeks are missing a ranking\. Run `catch-up` to build them\./.test(line)));
});

test('no catch-up line when no week is missing, and none inside catch-up itself', async () => {
  const store = createMemoryStore();
  store.saveRankings(SEASON, 'week-2', weekRanking(2));
  assert.equal((await buildRankings(3, store)).said.some((line) => /missing a ranking/.test(line)), false);
  const gap = createMemoryStore();
  gap.saveRankings(SEASON, 'week-1', weekRanking(1));
  const { said } = await buildRankings(3, gap, { weekSource: 'catch-up' });
  assert.equal(said.some((line) => /missing a ranking/.test(line)), false);
  assert.ok(said.includes('Building rankings for week 3 (week chosen from catch-up).'));
});

test('the offer is made only for a gap', async () => {
  const asked = [];
  const offerCatchUp = async ({ weeks }) => (asked.push(weeks), false);
  const gap = createMemoryStore();
  gap.saveRankings(SEASON, 'week-1', weekRanking(1));
  await buildRankings(3, gap, { offerCatchUp });
  assert.deepEqual(asked, [[2]]);
  const none = createMemoryStore();
  none.saveRankings(SEASON, 'week-2', weekRanking(2));
  await buildRankings(3, none, { offerCatchUp });
  assert.deepEqual(asked, [[2]]);
});

test('catchUpOfferFor makes no offer with --generate or without a terminal', async () => {
  const { catchUpOfferFor } = await import('../src/cli.mjs');
  const ask = async () => assert.fail('must not prompt');
  assert.equal(catchUpOfferFor({}, { generate: true }, { isTTY: true, ask }), null);
  assert.equal(catchUpOfferFor({}, {}, { isTTY: false, ask }), null);
  const offer = catchUpOfferFor({}, {}, { isTTY: true, ask: async () => false });
  assert.equal(await offer({ weeks: [2] }), false);
});

/* ------------------------------------------------------------------ doctor */

/** A store with the weeks captured through `through` and the given rankings. */
function doctorStore({ through, rankingWeeks = [], preseason = false }) {
  const store = createMemoryStore();
  for (let week = 1; week <= through; week += 1) {
    store.saveSnapshot(SEASON, week, { week, season: SEASON, played: true, settled: true, league: { detectedFormat: 'redraft' }, teams: [], analysis: { week, teamWeeks: [] } });
  }
  for (const week of rankingWeeks) store.saveRankings(SEASON, `week-${week}`, weekRanking(week));
  if (preseason) store.saveRankings(SEASON, 'preseason', PRESEASON);
  return store;
}

const doctor = (store) => inspectLeague({ store, provider: 'sleeper', leagueId: '000000000000000000', season: SEASON });

test('doctor lists every week since the last recorded ranking that has none', () => {
  // Week 7 is the current week: rankings through week 6 could be on file.
  const report = doctor(doctorStore({ through: 7, rankingWeeks: [2, 4] }));
  assert.deepEqual(report.rankings, { task: 'rankings', newest: { label: 'week-4', week: 4 }, missingWeeks: [5, 6] });
  assert.match(
    describeInspection(report).coverage.join('\n'),
    /Rankings\s+newest recorded is the week 4 rankings; ✗ none recorded for weeks 5 and 6/,
  );
});

test('doctor reports no missing ranking when last week was recorded', () => {
  const report = doctor(doctorStore({ through: 7, rankingWeeks: [6] }));
  assert.deepEqual(report.rankings.missingWeeks, []);
  assert.match(describeInspection(report).coverage.join('\n'), /newest recorded is the week 6 rankings; none missing since/);
});

test('doctor counts from the preseason edition when that is all there is, and from week 1 with nothing', () => {
  const fromPreseason = doctor(doctorStore({ through: 4, preseason: true }));
  assert.deepEqual(fromPreseason.rankings, { task: 'rankings', newest: { label: 'preseason', week: 0 }, missingWeeks: [1, 2, 3] });
  assert.match(describeInspection(fromPreseason).coverage.join('\n'), /newest recorded is the preseason rankings; ✗ none recorded for weeks 1, 2 and 3/);

  const nothing = doctor(doctorStore({ through: 3 }));
  assert.deepEqual(nothing.rankings, { task: 'rankings', newest: null, missingWeeks: [1, 2] });
  assert.match(describeInspection(nothing).coverage.join('\n'), /Rankings\s+none recorded yet; ✗ none recorded for weeks 1 and 2/);
});
