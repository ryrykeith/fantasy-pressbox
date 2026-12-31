/**
 * The invented full-season league (full-season-league.mjs) in its second
 * covered season: a finished 2025 on file, with its summary, its last week's
 * snapshot and a ranking the league read.
 *
 * Between the seasons roster 5 changed its name and roster 8 its manager.
 * Every team, manager and number is invented. Not a test file itself.
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadConfig, loadDiskAssets } from '../../src/config.mjs';
import { prepareEdition } from '../../src/edition.mjs';
import { createMemoryPlayerCache } from '../../src/playerCache.mjs';
import { createMemoryStore } from '../../src/storeCore.mjs';
import { LEAGUE_ID, SEASON, installFakeSleeper } from './full-season-league.mjs';
import { TEAMS_AFTER_WEEK_4 } from './mock-dynasty-league.mjs';

export const LAST = '2025';
export const OLD_NAME = 'Zero Win Watch';
export const IDS = Array.from({ length: 12 }, (_, i) => i + 1);
export const nameNow = (id) => TEAMS_AFTER_WEEK_4[id - 1].name;
export const nameThen = (id) => (id === 5 ? OLD_NAME : nameNow(id));
export const managerNow = (id) => `invented_manager_${id}`;
const managerThen = (id) => (id === 8 ? 'someone_who_left' : managerNow(id));
const ref = (rosterId) => ({ rosterId, team: nameThen(rosterId) });

export const STORYLINES = ['An invented comeback from 0-5.', 'The kicker nobody would trade for.'];

/** 2025's summary, in buildSeasonSummary's shape: roster 5 beat roster 8 for the title. */
export const summaryOf = (season = LAST, changes = {}) => ({
  season,
  format: 'dynasty',
  weeks: { onFile: Array.from({ length: 17 }, (_, i) => i + 1), missing: [] },
  champion: ref(5),
  runnerUp: ref(8),
  playoffTeams: [1, 2, 3, 4, 5, 8].map(ref),
  standings: IDS.map((id, i) => ({ place: i + 1, ...ref(id), record: `${13 - i}-${i + 1}`, pointsFor: 1900.5 - i * 10 })),
  extremes: {
    complete: true,
    highestScore: { week: 3, ...ref(7), points: 201.5, opponent: { ...ref(1), points: 99.1 } },
    biggestBlowout: { week: 6, margin: 110.25, teams: [{ ...ref(9), points: 150.25 }, { ...ref(2), points: 40 }] },
    closestGame: { week: 10, margin: 0.02, teams: [{ ...ref(4), points: 120.02 }, { ...ref(6), points: 120 }] },
  },
  publication: {
    opening: {
      label: 'preseason',
      biggestRiser: { ...ref(5), opened: 12, finished: 5 },
      biggestFaller: { ...ref(12), opened: 1, finished: 12 },
    },
    predictions: {
      right: 40,
      wrong: 31,
      bestCall: { week: 5, picked: ref(5), teams: [{ ...ref(5), points: 111.2 }, { ...ref(6), points: 98.4 }], predicted: [111, 98] },
      worstCall: { week: 6, picked: ref(2), teams: [{ ...ref(2), points: 40 }, { ...ref(9), points: 150.25 }] },
    },
  },
  // Rosters 1 and 12 meet in week 1 of 2026 too.
  rivalries: [
    { teams: [ref(1), ref(12)], games: [{ week: 1, points: [101.5, 88.25] }] },
    { teams: [ref(1), ref(2)], games: [{ week: 4, points: [90.5, 91.5] }] },
  ],
  storylines: STORYLINES,
  missing: [{ fact: 'trade values', reason: 'An invented reason.' }],
  ...changes,
});

/** A guillotine season's: roster 5 outlasted everyone. */
export const guillotineSummary = (changes = {}) => {
  const { champion, runnerUp, playoffTeams, standings, rivalries, extremes, publication, ...rest } = summaryOf();
  return {
    ...rest,
    format: 'guillotine',
    lastTeamStanding: ref(5),
    chopOrder: [12, 11, 10, 9, 8, 7, 6, 4, 3, 2, 1].map((id, i) => ({ week: i + 1, ...ref(id) })),
    extremes: { complete: true, highestScore: { week: 3, ...ref(7), points: 201.5 } },
    publication: { opening: null, predictions: { right: 6, wrong: 5, bestCall: null, worstCall: null } },
    ...changes,
  };
};

/** Saves `season`'s last week, with who ran each team then. */
export function saveTeams(store, season = LAST, { names = nameThen, managers = managerThen } = {}) {
  store.saveSnapshot(season, 17, {
    week: 17,
    season,
    played: true,
    settled: true,
    teams: IDS.map((rosterId) => ({ rosterId, name: names(rosterId), manager: managers(rosterId) })),
  });
}

/** A ranking the league read in 2025, upside down. */
export const saveRanking = (store, season = LAST, extra = {}) =>
  store.saveRankings(season, 'week-14', {
    season,
    label: 'week-14',
    week: 14,
    rankings: [...IDS].reverse().map((id, i) => ({ rank: i + 1, team: nameThen(id), rosterId: id })),
    ...extra,
  });

export function secondSeasonStore({ summary = summaryOf(), ranked = true } = {}) {
  const store = createMemoryStore();
  saveTeams(store);
  if (summary) store.saveSeasonSummary(LAST, summary);
  if (ranked) saveRanking(store);
  return store;
}

/** Builds one edition of the 2026 season: `{ prompt, instructions, context, said, prepared }`. */
export async function buildEdition({ task, week = 1, store = secondSeasonStore(), files = {}, env = '', format = 'redraft', length = 'full', options = {} }) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-last-season-')));
  const saved = globalThis.fetch;
  installFakeSleeper();
  // A trade report also asks for player stats and market values. There are none
  // here, and a plain 404 says so at once, where a failed request is retried.
  const sleeper = globalThis.fetch;
  globalThis.fetch = async (url) =>
    String(url).startsWith('https://api.sleeper.app/v1/') ? sleeper(url) : new Response('', { status: 404 });
  try {
    writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE_ID}\nLEAGUE_SEASON=${SEASON}\nLEAGUE_FORMAT=${format}\nLEAGUE_FIRST_SEASON=2024\n${env}`);
    mkdirSync(join(root, 'config'));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, 'config', name), text);
    const config = loadConfig({ workspaceRoot: root });
    const said = [];
    const prepared = await prepareEdition({
      task,
      week,
      settings: { ...config, playerCache: createMemoryPlayerCache() },
      options: { length, ...options },
      store,
      assets: loadDiskAssets({ promptsDir: config.promptsDir }),
      log: { say: (line) => said.push(line), warn() {} },
    });
    const { prompt, context } = prepared;
    return { prompt, instructions: prompt.slice(0, prompt.indexOf('# LEAGUE CONTEXT\n')), context, said, prepared };
  } finally {
    globalThis.fetch = saved;
    rmSync(root, { recursive: true, force: true });
  }
}

/** The editions whose whole instructions are kept in full-prompts/, by file name. */
export const KEPT_PROMPTS = {
  'rankings-last-season': { task: 'rankings', week: 1 },
  'preview-last-season': { task: 'preview', week: 1 },
  'recap-last-season': { task: 'recap', week: 1 },
};
