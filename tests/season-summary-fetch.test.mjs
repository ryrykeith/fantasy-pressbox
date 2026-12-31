/**
 * `season-summary --season <year> --fetch` (fetchEarlierSeason in src/cli.mjs):
 * an earlier season filled in through the league ID it had.
 *
 * Every league, ID and team is invented, every folder is a new temporary one,
 * and fetch is a stand-in, so nothing touches the network.
 */
import test, { after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';

import { headToHead, readSavedSeasons } from '../src/analysis/rivalry.mjs';
import { commandSeasonSummary } from '../src/cli.mjs';
import { WORKSPACE_ENV_VAR, loadConfig } from '../src/config.mjs';
import { parseSeasonIds } from '../src/leagueFile.mjs';
import { NEXT_SEASON_ENV_KEYS } from '../src/nextSeasonFolder.mjs';
import { createStore } from '../src/store.mjs';

for (const key of [...NEXT_SEASON_ENV_KEYS, 'ESPN_ROUTE', 'ESPN_S2', 'ESPN_SWID', 'LEAGUE_FORMAT', 'DATA_DIR', 'OUTPUT_DIR', WORKSPACE_ENV_VAR]) {
  delete process.env[key];
}
// Weeks 1-14 are the regular season and week 15 the title game.
process.env.FAKE_LAST_SCORED = '15';
const { FAKE_SEASON_LEAGUE_ID: BASE_ID } = await import('./fixtures/fake-season-api-fetch.mjs');
const seasonFetch = globalThis.fetch;

const NOW = '000000000000002026';
const LAST = '000000000000002025';
const FIRST = '000000000000002024';
const BROKEN = '000000000000002020';

let leagues;
let asked;
beforeEach(() => {
  asked = [];
  leagues = {
    [NOW]: { season: '2026', previous_league_id: LAST, status: 'in_season' },
    [LAST]: { season: '2025', previous_league_id: FIRST, status: 'complete' },
    [FIRST]: { season: '2024', previous_league_id: null, status: 'complete' },
  };
});

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (url) => {
  const address = String(url);
  asked.push(address.replace(/^.*\/v1/, ''));
  const id = /\/league\/(\d+)/.exec(address)?.[1];
  if (id && !leagues[id]) return new Response('', { status: 404 });
  if (address.endsWith('/losers_bracket')) return json([]);
  const response = await seasonFetch(address.replace(/\/league\/\d+/, `/league/${BASE_ID}`));
  if (!id || !address.endsWith(`/league/${id}`)) return response;
  const league = await response.json();
  const { settings = {}, ...own } = leagues[id];
  return json({ ...league, ...own, league_id: id, settings: { ...league.settings, ...settings } });
};

const folders = [];
after(() => folders.forEach((root) => rmSync(root, { recursive: true, force: true })));

function folder(files = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-fetch-season-')));
  folders.push(root);
  for (const [path, text] of Object.entries({ '.env': `SLEEPER_LEAGUE_ID=${NOW}\n`, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const read = (root, path) => readFileSync(join(root, path), 'utf8');
const readJson = (root, path) => JSON.parse(read(root, path));
const summaryOf = (root, season) => readJson(root, `data/season-summary/${season}/summary.json`);
const reasons = (summary) => Object.fromEntries(summary.missing.map(({ fact, reason }) => [fact, reason]));
const weekFetches = () => asked.filter((path) => /\/matchups\//.test(path));

/** Every file under `root`, as `{ path: contents }`. */
function filesIn(root, dir = root) {
  return Object.assign(
    {},
    ...readdirSync(dir).map((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? filesIn(root, path) : { [relative(root, path)]: readFileSync(path, 'utf8') };
    }),
  );
}

async function run(root, flags) {
  const lines = [];
  const { log, warn } = console;
  console.log = console.warn = (...parts) => lines.push(parts.join(' '));
  try {
    const code = await commandSeasonSummary(loadConfig({ workspaceRoot: root }), { _: ['season-summary'], ...flags });
    return { code, text: lines.join('\n') };
  } finally {
    Object.assign(console, { log, warn });
  }
}
const fetchSeason = (root, season) => run(root, { season, fetch: true });

const savedWeek = (season, week, extra = {}) =>
  JSON.stringify({
    week, season, savedAt: `${season}-10-01T08:00:00.000Z`, played: true, settled: true, league: { name: 'Invented' },
    teams: [{ rosterId: 1, name: 'Name Of The Time' }],
    analysis: { week, games: [], teamWeeks: [{ rosterId: 1, team: 'Name Of The Time', points: 91 }] },
    ...extra,
  });

test('an earlier season is fetched through its own ID and saved only under its own year', async () => {
  const root = folder({
    'data/snapshots/2026/week-1.json': savedWeek('2026', 1),
    'data/raw/2026/week-1.json': '{"week":1}',
    'data/rankings/2026/week-1.json': '{"rankings":[]}',
  });
  const before = filesIn(root);
  const { code, text } = await fetchSeason(root, '2025');
  assert.equal(code, 0);

  const now = filesIn(root);
  for (const [path, contents] of Object.entries(before)) assert.equal(now[path], contents, `${path} is as it was`);
  const added = Object.keys(now).filter((path) => !(path in before));
  const allowed = /^(data\/(raw|snapshots|season-summary)\/2025\/|data\/cache\/|config\/seasons\.yml$)/;
  assert.deepEqual(added.filter((path) => !allowed.test(path)), []);
  assert.equal(added.filter((path) => path.startsWith('data/snapshots/2025/')).length, 15);

  assert.equal(weekFetches().length, 15);
  assert.ok(weekFetches().every((path) => path.startsWith(`/league/${LAST}/`)));
  assert.ok(!asked.some((path) => path.includes(FIRST)), 'the chain is walked no further than the season asked for');
  for (let week = 1; week <= 15; week += 1) {
    const { backfilled, fetchedAfterSeason, settled, season } = readJson(root, `data/snapshots/2025/week-${week}.json`);
    assert.deepEqual([backfilled, fetchedAfterSeason, settled, season], [true, true, true, '2025']);
  }
  assert.equal(readJson(root, 'data/raw/2025/week-1.json').leagueId, LAST);
  assert.deepEqual(parseSeasonIds(read(root, 'config/seasons.yml')), { 2025: LAST });
  assert.match(text, /Week 1 saved\.[\s\S]*seasons\.yml now says 2025 was league[\s\S]*Champion +Fourth and Forever/);
});

test('the summary has the results, and names what fetching cannot bring back', async () => {
  const root = folder();
  await fetchSeason(root, '2025');
  const summary = summaryOf(root, '2025');
  assert.deepEqual([summary.champion.rosterId, summary.runnerUp.rosterId], [4, 3]);
  assert.equal(summary.standings.length, 4);
  assert.deepEqual(summary.weeks, { onFile: Array.from({ length: 15 }, (_, i) => i + 1), missing: [] });
  const why = reasons(summary);
  assert.deepEqual(Object.keys(why).sort(), ['predictions', 'rankings', 'team names during the season', 'trade values']);
  assert.equal(summary.publication.predictions, null);

  // Built again from the folder alone, it still says so.
  await run(root, { season: '2025' });
  const again = reasons(summaryOf(root, '2025'));
  for (const fact of Object.keys(why)) assert.equal(again[fact], why[fact]);
});

test('a season covered live names none of them', async () => {
  const root = folder({ 'data/snapshots/2025/week-1.json': savedWeek('2025', 1), 'data/snapshots/2025/week-2.json': savedWeek('2025', 2, { backfilled: true }) });
  await run(root, { season: '2025' });
  const why = reasons(summaryOf(root, '2025'));
  assert.ok(why['opening ranking'] && why.predictions);
  for (const fact of ['rankings', 'trade values', 'team names during the season']) assert.equal(why[fact], undefined, fact);
});

test('rivalry records then count the fetched season’s meetings', async () => {
  const root = folder();
  const store = createStore({ dataDir: join(root, 'data') });
  const record = () => headToHead(readSavedSeasons(store, { through: { season: '2026', week: 1 } }), [1, 2], { season: '2026', lastScoredWeek: 1 });
  assert.equal(record().unavailable, 'no meeting saved');
  await fetchSeason(root, '2025');
  const { meetings, covered, lastMeeting } = record();
  assert.deepEqual([meetings, lastMeeting.season], [5, '2025']);
  assert.deepEqual(covered.map(({ season, weeks }) => [season, weeks.length]), [['2025', 15]]);
});

test('a settled week is neither fetched nor changed; an unsettled one is caught up', async () => {
  const settled = savedWeek('2025', 2);
  const root = folder({
    'data/snapshots/2025/week-2.json': settled,
    'data/snapshots/2025/week-3.json': savedWeek('2025', 3, { settled: false }),
  });
  await fetchSeason(root, '2025');
  assert.equal(read(root, 'data/snapshots/2025/week-2.json'), settled);
  assert.ok(!existsSync(join(root, 'data/raw/2025/week-2.json')));
  assert.ok(!weekFetches().includes(`/league/${LAST}/matchups/2`));
  assert.equal(readJson(root, 'data/snapshots/2025/week-3.json').settled, true);

  asked = [];
  const before = filesIn(join(root, 'data', 'snapshots'));
  await fetchSeason(root, '2025');
  assert.deepEqual(weekFetches(), []);
  assert.deepEqual(filesIn(join(root, 'data', 'snapshots')), before);
});

test('a fetch cut short keeps what it saved, and the next run saves only the rest', async () => {
  const root = folder();
  const works = globalThis.fetch;
  globalThis.fetch = async (url) => {
    // An answer nothing can read: the run stops there, with no retry to wait for.
    if (String(url).endsWith('/matchups/4')) return json({ not: 'a list' });
    return works(url);
  };
  try {
    await assert.rejects(fetchSeason(root, '2025'), /not all saved[\s\S]*run the same command again/);
  } finally {
    globalThis.fetch = works;
  }
  assert.ok(!existsSync(join(root, 'config/seasons.yml')), 'the ID is written once the weeks are saved');
  assert.ok(!existsSync(join(root, 'data/season-summary')));
  assert.equal(readdirSync(join(root, 'data/snapshots/2025')).length, 3);
  asked = [];
  await fetchSeason(root, '2025');
  assert.equal(weekFetches().length, 12);
  assert.equal(readdirSync(join(root, 'data/snapshots/2025')).length, 15);
});

test('config/seasons.yml is read first, and gains one line with the rest as it was', async () => {
  const text = `# Where each season came from.\n2025: "${LAST}"   # renewed\n`;
  const root = folder({ 'config/seasons.yml': text });
  await fetchSeason(root, '2025');
  assert.equal(read(root, 'config/seasons.yml'), text);
  assert.ok(!asked.some((path) => path.includes(FIRST)));

  await fetchSeason(root, '2024');
  assert.equal(read(root, 'config/seasons.yml'), `${text}2024: "${FIRST}"\n`);

  // An ID the chain does not reach works from the file alone.
  leagues[NOW].previous_league_id = null;
  asked = [];
  await fetchSeason(root, '2025');
  assert.deepEqual(weekFetches(), []);
});

test('an ID on file that is another season, or no league at all, is refused', async () => {
  await assert.rejects(fetchSeason(folder({ 'config/seasons.yml': `2025: "${FIRST}"\n` }), '2025'), /seasons\.yml says 2025 was league .*2024 season/);
  await assert.rejects(fetchSeason(folder({ 'config/seasons.yml': `2025: "${BROKEN}"\n` }), '2025'), /no league with that ID/);
  assert.deepEqual(weekFetches(), []);
});

test('the current season, a later one, one the chain does not reach, and no year are refused', async () => {
  const root = folder();
  await assert.rejects(run(root, { fetch: true }), /--fetch needs the season/);
  await assert.rejects(fetchSeason(root, 'last'), /needs a year/);
  await assert.rejects(fetchSeason(root, '2026'), /season this league is on[\s\S]*catch-up/);
  await assert.rejects(fetchSeason(root, '2027'), /on its 2026 season/);
  await assert.rejects(fetchSeason(root, '2019'), /no 2019 season[\s\S]*The seasons it has: 2024, 2025, 2026\./);
  leagues[FIRST].previous_league_id = BROKEN;
  await assert.rejects(fetchSeason(root, '2019'), /was not found\..*no league with that ID/);
  leagues[LAST].status = 'in_season';
  await assert.rejects(fetchSeason(root, '2025'), /does not say that the 2025 season/);
  assert.deepEqual(Object.keys(filesIn(root)), ['.env']);
});

test('the old season is read as Sleeper has it, not by this season’s settings', async () => {
  leagues[LAST].settings = { type: 2 };
  const root = folder({
    '.env': `SLEEPER_LEAGUE_ID=${NOW}\nLEAGUE_FORMAT=guillotine\nFANTASY_WEEK=3\nLEAGUE_SEASON=2026\nLEAGUE_FIRST_SEASON=2026\n`,
    'config/guillotine.yml': 'eliminations:\n  1: Bench Mob\n',
    'config/rookie-draft.yml': 'order:\n  - teams: all\n    sort: record\n    direction: ascending\n',
  });
  const env = read(root, '.env');
  const { text } = await fetchSeason(root, '2025');
  assert.equal(text.split('\n').filter((line) => /LEAGUE_FORMAT/.test(line)).length, 1);
  assert.match(text, /2025 as a dynasty league, not guillotine/);
  const { elimination, draftOrder, league } = readJson(root, 'data/snapshots/2025/week-5.json');
  assert.deepEqual([elimination, draftOrder, league.detectedFormat], [undefined, undefined, 'dynasty']);
  assert.equal(summaryOf(root, '2025').format, 'dynasty');
  assert.equal(read(root, '.env'), env);
});

test('a Chopped season with no bye-week table on file is fetched too', async () => {
  leagues[FIRST].settings = { type: 3, last_chopped_leg: 3 };
  // This season's declared chop is not that one's.
  const root = folder({ 'config/guillotine.yml': 'eliminations:\n  1: Fourth and Forever\n' });
  await fetchSeason(root, '2024');
  const { elimination, byeExposure } = readJson(root, 'data/snapshots/2024/week-3.json');
  assert.ok(elimination);
  assert.ok(!elimination.history.some(({ rosterId, week }) => rosterId === 4 && week === 1));
  assert.equal(byeExposure, undefined);
  assert.equal(summaryOf(root, '2024').format, 'guillotine');
});

test('an ESPN league is refused in plain words, and nothing is asked', async () => {
  const root = folder({ '.env': 'LEAGUE_PROVIDER=espn\nESPN_LEAGUE_ID=1234567\nLEAGUE_SEASON=2026\n' });
  await assert.rejects(fetchSeason(root, '2025'), /not available for an ESPN league/);
  assert.deepEqual(asked, []);
});
