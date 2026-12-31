/**
 * Moving a league to its next season (src/nextSeason.mjs), the step the website
 * and the command line share.
 *
 * Every league, team, manager and ID here is invented. Sleeper is a stand-in
 * client, ESPN is saved pages from the made-up fixture league, and fetch is
 * replaced by one that throws, so nothing can touch the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { applyNextSeason, inspectLeague, parseLeagueFile, planNextSeason, serializeLeagueFile } from '../src/core/index.mjs';
import { describeInspection, inspectLeagueFile } from '../src/inspect.mjs';
import { newLeagueFile, validateLeagueFile } from '../src/leagueFile.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { PUBLIC_LEAGUE_ID, SCORED_WEEK, buildLeague } from './fixtures/mock-espn-league.mjs';

globalThis.fetch = async (url) => {
  throw new Error(`a test asked for ${url}`);
};

const OLDER = '000000000000002024';
const OLD = '000000000000002025';
const NEW = '000000000000002026';
const STRANGER = '000000000000009999';

const NAMES = { 1: 'Punt Intended', 2: 'Lowered Expectations', 3: 'Bye Week Blues' };

/** A Sleeper league with a user for each `{ roster id: manager }` (null: no manager). */
function sleeperLeague(id, season, previous, { managers = { 1: 'ada', 2: 'bo', 3: 'cy' }, names = NAMES, status = 'complete', scored = 3, type = 2 } = {}) {
  const owned = Object.entries(managers).filter(([, who]) => who);
  return {
    league: {
      league_id: id,
      season,
      previous_league_id: previous,
      name: 'Mid Table Lounge',
      status,
      roster_positions: ['QB', 'RB', 'BN'],
      settings: { type, last_scored_leg: scored },
    },
    users: owned.map(([rosterId, who]) => ({ user_id: `u-${who}`, display_name: who, metadata: { team_name: names[rosterId] } })),
    rosters: Object.entries(managers).map(([rosterId, who]) => ({ roster_id: Number(rosterId), owner_id: who ? `u-${who}` : null })),
  };
}

/** `clientFor` over `leagues` (sleeperLeague's), with every ID asked for in `asked`. */
function sleeper(...leagues) {
  const byId = new Map(leagues.map((entry) => [entry.league.league_id, entry]));
  const asked = [];
  const clientFor = (id) => ({
    async leagueById(wanted) {
      asked.push(wanted);
      return byId.get(wanted)?.league ?? null;
    },
    users: async () => byId.get(id).users,
    rosters: async () => byId.get(id).rosters,
  });
  return { clientFor, asked };
}

const older = sleeperLeague(OLDER, '2024', null);
const old = sleeperLeague(OLD, '2025', OLDER);
const renewed = (options) => sleeperLeague(NEW, '2026', OLD, { status: 'pre_draft', scored: null, ...options });

const snapshot = (season, week, extra = {}) => ({
  week,
  season,
  savedAt: `${season}-10-01T08:00:00.000Z`,
  played: true,
  settled: true,
  league: { name: 'Mid Table Lounge', detectedFormat: 'dynasty' },
  teams: Object.entries(NAMES).map(([rosterId, name]) => ({ rosterId: Number(rosterId), name })),
  analysis: { week, teamWeeks: [] },
  ...extra,
});
const weeks = (season, numbers, extra) => ({
  snapshots: Object.fromEntries(numbers.map((week) => [`week-${week}`, snapshot(season, week, extra?.[week])])),
});

/** Every setting a league can declare, so a move that dropped one would show. */
const SETTINGS = {
  displayName: 'The Lounge',
  format: 'dynasty',
  season: '2025',
  week: 3,
  firstSeason: null,
  espnRoute: null,
  tone: 'dry',
  roastIntensity: 'mild',
  postFormat: 'imessage',
  maxChars: 700,
  rankEmoji: { mode: 'custom', table: { 1: '👑' } },
  editorial: null,
  rankings: null,
  declared: {
    eliminations: { 1: 'Bye Week Blues' },
    rookieDraft: null,
    prospects: {},
    rivalries: { rivalries: [{ teams: ['Punt Intended', 'Lowered Expectations'], note: 'A private note.' }, { teams: [2, 3] }] },
    storylines: { storylines: { 2025: ['An invented comeback.'] } },
  },
};

function leagueFile({ provider = 'sleeper', leagueId = OLD, seasonIds = {}, settings = {}, seasons } = {}) {
  const blank = newLeagueFile({ provider, leagueId, surface: 'web' });
  return validateLeagueFile({
    ...blank,
    league: { ...blank.league, seasonIds },
    settings: { ...blank.settings, ...settings },
    seasons: seasons ?? { 2024: weeks('2024', [1, 2]), 2025: weeks('2025', [1, 2, 3]) },
  });
}

const codes = (plan) => plan.notes.map(({ code }) => code);

/* ---------------------------------------------------------- a renewed league */

test('a renewed league plans and applies, with every earlier season as it was', async () => {
  const file = leagueFile({ seasonIds: { 2024: OLDER }, settings: SETTINGS });
  const before = structuredClone(file);
  const plan = await planNextSeason({ file, leagueId: NEW, clientFor: sleeper(older, old, renewed()).clientFor });

  assert.equal(plan.refusal, null);
  assert.deepEqual(plan.from, { leagueId: OLD, season: '2025' });
  assert.deepEqual(plan.to, { leagueId: NEW, season: '2026' });
  assert.equal(plan.link.status, 'linked');
  assert.deepEqual(plan.unfinished, { known: true, lastCompletedWeek: 3, seasonOver: true, weeks: [] });
  assert.deepEqual(plan.managers.changed, []);
  assert.deepEqual(plan.rivalries, []);
  assert.deepEqual(plan.clears, ['season', 'week', 'eliminations']);
  assert.deepEqual(plan.notes, []);
  assert.deepEqual(file, before, 'planning changes nothing');

  const next = applyNextSeason({ file, plan });
  assert.deepEqual(file, before, 'applying leaves the file it was given alone');
  assert.deepEqual(next.seasons, before.seasons);
  assert.deepEqual(next.league, { provider: 'sleeper', leagueId: NEW, seasonIds: { 2024: OLDER, 2025: OLD } });
  assert.deepEqual(next.settings, {
    ...before.settings,
    season: null,
    week: null,
    declared: { ...before.settings.declared, eliminations: null },
  });

  assert.deepEqual(parseLeagueFile(serializeLeagueFile(next)), next, 'it survives being written and read');
  assert.deepEqual(
    inspectLeagueFile(next).seasons.map(({ season, leagueId }) => [season, leagueId]),
    [['2024', OLDER], ['2025', OLD]],
  );
});

test('the season comes from the provider when the file declares none', async () => {
  const file = leagueFile({ seasons: {} });
  const plan = await planNextSeason({ file, leagueId: NEW, clientFor: sleeper(old, renewed()).clientFor });
  assert.equal(plan.from.season, '2025');
  assert.deepEqual(applyNextSeason({ file, plan }).league.seasonIds, { 2025: OLD });
});

test('the chain is followed past a season in between, and no further back than the league on file', async () => {
  const far = sleeperLeague(STRANGER, '2027', NEW, { status: 'pre_draft', scored: null });
  const { clientFor, asked } = sleeper(old, renewed(), far);
  const plan = await planNextSeason({ file: leagueFile(), leagueId: STRANGER, clientFor });
  assert.equal(plan.refusal, null);
  assert.deepEqual(plan.link.skipped, [{ season: 2026, leagueId: NEW }]);
  assert.ok(codes(plan).includes('skipped-seasons'));
  // 2024 is missing here, and that must not make 2027 look unlinked.
  assert.ok(!asked.includes(OLDER));
});

test('a league Sleeper no longer has can still be moved on from, and what was not checked is said', async () => {
  const plan = await planNextSeason({ file: leagueFile({ seasons: { 2025: weeks('2025', [1, 2], { 2: { settled: false } }) } }), leagueId: NEW, clientFor: sleeper(renewed()).clientFor });
  assert.equal(plan.refusal, null);
  assert.deepEqual(plan.unfinished, { known: false, lastCompletedWeek: null, seasonOver: null, weeks: [2] });
  assert.equal(plan.managers.compared, false);
  assert.deepEqual(codes(plan), ['current-not-read', 'unfinished-weeks', 'completed-weeks-unknown', 'managers-not-compared']);
});

/* ------------------------------------------------------------------ refusals */

test('an unlinked league is refused unless the operator says it was recreated', async () => {
  const stranger = sleeperLeague(STRANGER, '2026', null);
  const file = leagueFile({ settings: SETTINGS });
  const ask = (options) => planNextSeason({ file, leagueId: STRANGER, clientFor: sleeper(older, old, stranger).clientFor, ...options });

  const refused = await ask();
  assert.equal(refused.refusal.code, 'not-linked');
  assert.match(refused.refusal.message, new RegExp(`does not list league ${OLD}.*made again`));
  assert.throws(() => applyNextSeason({ file, plan: refused }), { name: 'NextSeasonError', code: 'not-linked' });

  const plan = await ask({ recreated: true });
  assert.equal(plan.refusal, null);
  assert.equal(plan.recreated, true);
  assert.deepEqual(plan.firstSeason, { value: 2024, changed: true });
  assert.ok(codes(plan).includes('first-season-set'));
  assert.equal(applyNextSeason({ file, plan }).settings.firstSeason, 2024);
});

test('a recreated league keeps the first season it declares, and else takes the oldest one known', async () => {
  const stranger = sleeperLeague(STRANGER, '2026', null);
  const firstOf = async (file, ...leagues) =>
    (await planNextSeason({ file, leagueId: STRANGER, recreated: true, clientFor: sleeper(stranger, ...leagues).clientFor })).firstSeason;
  assert.deepEqual(await firstOf(leagueFile({ settings: { firstSeason: 2019 } }), old, older), { value: 2019, changed: false });
  // Older on Sleeper than on file, then older on file than Sleeper can say.
  assert.deepEqual(await firstOf(leagueFile({ seasons: { 2025: weeks('2025', [1]) } }), old, older), { value: 2024, changed: true });
  assert.deepEqual(await firstOf(leagueFile({ seasonIds: { 2023: OLDER } }), old), { value: 2023, changed: true });
});

test('a chain that cannot be read is said to be unknown, not a different league', async () => {
  const broken = sleeperLeague(NEW, '2026', STRANGER);
  const plan = await planNextSeason({ file: leagueFile(), leagueId: NEW, clientFor: sleeper(old, older, broken).clientFor });
  assert.equal(plan.link.status, 'unknown');
  assert.equal(plan.refusal.code, 'not-linked');
  assert.match(plan.refusal.message, /could not be checked/);
});

test('an earlier or equal season is refused, recreated or not', async () => {
  const same = sleeperLeague(STRANGER, '2025', null);
  for (const recreated of [false, true]) {
    for (const id of [OLDER, STRANGER]) {
      const plan = await planNextSeason({ file: leagueFile(), leagueId: id, recreated, clientFor: sleeper(older, old, same).clientFor });
      assert.equal(plan.refusal.code, 'not-later', `${id}, recreated ${recreated}`);
      assert.throws(() => applyNextSeason({ file: leagueFile(), plan }), { code: 'not-later' });
    }
  }
});

test('an ID that is not one, the ID on file, an unknown league and a season already declared are refused', async () => {
  const { clientFor, asked } = sleeper(older, old, renewed());
  const codeOf = async (leagueId, file = leagueFile()) => (await planNextSeason({ file, leagueId, clientFor })).refusal?.code;
  assert.equal(await codeOf('../users'), 'bad-id');
  assert.equal(await codeOf(null), 'bad-id');
  assert.equal(await codeOf(OLD), 'same-league');
  assert.equal(await codeOf(NEW, leagueFile({ leagueId: null })), 'no-league');
  assert.deepEqual(asked, [], 'none of these needs a request');
  assert.equal(await codeOf(STRANGER), 'not-found');
  assert.equal(await codeOf(NEW, leagueFile({ seasonIds: { 2026: STRANGER } })), 'season-taken');
  assert.equal(await codeOf(NEW, leagueFile({ seasonIds: { 2025: STRANGER } })), 'season-taken');
});

test('a plan is not applied to a file that has moved on', async () => {
  const file = leagueFile();
  const plan = await planNextSeason({ file, leagueId: NEW, clientFor: sleeper(old, renewed()).clientFor });
  const moved = applyNextSeason({ file, plan });
  assert.throws(() => applyNextSeason({ file: moved, plan }), { name: 'NextSeasonError', code: 'stale-plan' });
});

/* ------------------------------------------------------- what the plan reports */

test('unsettled weeks are reported: one missing, and the last one saved before its games', async () => {
  const seasons = { 2025: weeks('2025', [1, 3], { 3: { settled: false, played: false } }) };
  const plan = await planNextSeason({ file: leagueFile({ seasons }), leagueId: NEW, clientFor: sleeper(old, renewed()).clientFor });
  assert.equal(plan.refusal, null, 'it is reported, not refused');
  assert.deepEqual(plan.unfinished.weeks, [2, 3]);
  assert.match(plan.notes.find(({ code }) => code === 'unfinished-weeks').message, /2025: weeks 2 and 3\. Save them before/);
});

test('a saved week past the last scored one counts until the season is complete', async () => {
  const seasons = { 2025: weeks('2025', [1, 2, 3, 4], { 4: { settled: false } }) };
  const planWith = (status) =>
    planNextSeason({
      file: leagueFile({ seasons }),
      leagueId: NEW,
      clientFor: sleeper(sleeperLeague(OLD, '2025', null, { status }), renewed()).clientFor,
    });
  const playing = await planWith('in_season');
  assert.deepEqual(playing.unfinished.weeks, [4]);
  assert.ok(codes(playing).includes('season-not-over'));
  // Sleeper will never score a week after the league's last, so it is not waited for.
  assert.deepEqual((await planWith('complete')).unfinished.weeks, []);
});

test('a roster whose manager changed is reported, with the rivalries it is in', async () => {
  const managers = { 1: 'ada', 2: 'dee', 3: null };
  const plan = await planNextSeason({
    file: leagueFile({ settings: { ...SETTINGS, declared: { ...SETTINGS.declared, rivalries: { rivalries: [
      { teams: ['Punt Intended', 'Lowered Expectations'], note: 'A private note.' },
      { teams: [1, 3] },
      { teams: ['Punt Intended', 'Bye Week Blues'] },
    ] } } } }),
    leagueId: NEW,
    clientFor: sleeper(older, old, renewed({ managers })).clientFor,
  });
  assert.deepEqual(plan.managers.changed, [
    { rosterId: 2, from: { team: 'Lowered Expectations', manager: 'bo' }, to: { team: 'Lowered Expectations', manager: 'dee' } },
    { rosterId: 3, from: { team: 'Bye Week Blues', manager: 'cy' }, to: null },
  ]);
  assert.equal(plan.managers.mayBeReassigned, false);
  assert.deepEqual(plan.rivalries, [
    { index: 0, teams: ['Punt Intended', 'Lowered Expectations'], reasons: ['manager-changed'] },
    { index: 1, teams: [1, 3], reasons: ['manager-changed'] },
    { index: 2, teams: ['Punt Intended', 'Bye Week Blues'], reasons: ['manager-changed', 'not-in-new-league'] },
  ]);
  assert.doesNotMatch(JSON.stringify(plan), /private note/);
});

test('a new username or team name is not a new manager', async () => {
  const next = renewed({ names: { ...NAMES, 1: 'Punt Extended' } });
  next.users[1].display_name = 'bo-renamed';
  const plan = await planNextSeason({ file: leagueFile({ settings: SETTINGS }), leagueId: NEW, clientFor: sleeper(old, next).clientFor });
  assert.deepEqual(plan.managers.changed, []);
  // The rivalry names a team by a name the new season has never heard of.
  assert.deepEqual(plan.rivalries.map(({ index, reasons }) => [index, reasons]), [[0, ['not-in-new-league']]]);
});

test('a redraft league is told its rosters may be reassigned, and a rivalry that moved is listed', async () => {
  const settings = { format: 'redraft', declared: { ...SETTINGS.declared, eliminations: null } };
  const next = renewed({ managers: { 1: 'bo', 2: 'ada', 3: 'cy' }, names: { 1: NAMES[3], 2: NAMES[1], 3: NAMES[2] }, type: 0 });
  const plan = await planNextSeason({ file: leagueFile({ settings }), leagueId: NEW, clientFor: sleeper(old, next).clientFor });
  assert.equal(plan.managers.mayBeReassigned, true);
  assert.ok(codes(plan).includes('rosters-may-be-reassigned'));
  assert.deepEqual(plan.managers.changed.map(({ rosterId }) => rosterId), [1, 2]);
  assert.deepEqual(plan.rivalries[0].reasons, ['manager-changed', 'different-teams']);
});

/* --------------------------------------------------------------------- ESPN */

/** The ESPN fixture league's saved page, with its people already taken out as a league file holds it. */
function espnPage(season) {
  const { mSettings, mTeam, mRoster, mDraftDetail } = buildLeague().views;
  const teams = mTeam.teams.map((team, index) => ({ ...team, owners: [], roster: mRoster.teams[index].roster }));
  return {
    provider: 'espn',
    importedAt: `${season}-10-06T12:00:00.000Z`,
    leagueId: PUBLIC_LEAGUE_ID,
    body: { ...mSettings, ...mDraftDetail, teams, members: [], seasonId: Number(season) },
  };
}

const espnFile = ({ settings = {}, seasons, ...rest } = {}) =>
  leagueFile({
    provider: 'espn',
    leagueId: PUBLIC_LEAGUE_ID,
    settings: { season: '2026', week: 4, ...settings },
    seasons: seasons ?? { 2025: weeks('2025', [1]), 2026: { ...weeks('2026', [1, 2, 3]), import: { league: espnPage('2026') } } },
    ...rest,
  });

test('an ESPN league moves to its next season with the same ID, and is told to import the new page', async () => {
  const file = espnFile();
  const plan = await planNextSeason({ file });
  assert.equal(plan.refusal, null);
  assert.deepEqual(plan.to, { leagueId: PUBLIC_LEAGUE_ID, season: '2027' });
  assert.deepEqual(plan.unfinished.weeks, [SCORED_WEEK]);
  assert.equal(plan.managers.compared, false);
  assert.match(plan.managers.reason, /ESPN's managers are not read/);
  const page = plan.notes.find(({ code }) => code === 'import-new-season');
  assert.match(page.message, /Import the 2027 league page[\s\S]*2027/);

  const next = applyNextSeason({ file, plan });
  assert.deepEqual(next.league, file.league);
  assert.deepEqual(next.seasons, file.seasons);
  assert.deepEqual(next.settings, { ...file.settings, season: '2027', week: null });
  await assert.rejects(async () => applyNextSeason({ file: next, plan }), { code: 'stale-plan' });
});

test('an ESPN season can be named, and an earlier or equal one is refused', async () => {
  assert.equal((await planNextSeason({ file: espnFile(), season: 2028 })).to.season, '2028');
  for (const season of ['2025', '2026']) {
    assert.equal((await planNextSeason({ file: espnFile(), season, recreated: true })).refusal.code, 'not-later');
  }
});

test('an ESPN page already imported for the new season is not asked for again', async () => {
  const seasons = { 2026: { import: { league: espnPage('2026') } }, 2027: { import: { league: espnPage('2027') } } };
  assert.ok(!codes(await planNextSeason({ file: espnFile({ seasons }) })).includes('import-new-season'));
});

test('ESPN on the fetch route is never asked, and an opened league stands in for the saved page', async () => {
  const file = espnFile({ settings: { espnRoute: 'fetch' }, seasons: { 2026: weeks('2026', [1]) } });
  const plan = await planNextSeason({ file });
  assert.ok(codes(plan).includes('new-season-not-checked'));
  assert.ok(codes(plan).includes('completed-weeks-unknown'));

  const opened = { league: { season: '2026', status: null, lastScoredWeek: 2, format: { type: 'redraft' } }, teams: [] };
  assert.deepEqual((await planNextSeason({ file, opened })).unfinished.weeks, [2]);
});

test('an ESPN league made again under another ID needs recreated, and its old seasons keep the old ID', async () => {
  const file = espnFile();
  assert.equal((await planNextSeason({ file, leagueId: '1000009' })).refusal.code, 'not-linked');
  const plan = await planNextSeason({ file, leagueId: '1000009', recreated: true });
  const next = applyNextSeason({ file, plan });
  assert.deepEqual(next.league, { provider: 'espn', leagueId: '1000009', seasonIds: { 2026: PUBLIC_LEAGUE_ID } });
  assert.equal(next.settings.firstSeason, 2025);
  assert.deepEqual(
    inspectLeagueFile(next).seasons.map(({ season, leagueId }) => [season, leagueId]),
    [['2025', PUBLIC_LEAGUE_ID], ['2026', PUBLIC_LEAGUE_ID]],
  );
});

test('every season of an ESPN league came from its one ID, and the report says so', () => {
  const store = createMemoryStore();
  for (const season of ['2024', '2025', '2026']) store.saveSnapshot(season, 1, snapshot(season, 1));
  const report = inspectLeague({ store, provider: 'espn', leagueId: PUBLIC_LEAGUE_ID, season: '2026', espnRoute: 'fetch' });
  assert.deepEqual(report.seasons, [
    { season: '2024', leagueId: PUBLIC_LEAGUE_ID, from: 'kept' },
    { season: '2025', leagueId: PUBLIC_LEAGUE_ID, from: 'kept' },
    { season: '2026', leagueId: PUBLIC_LEAGUE_ID, from: 'current' },
  ]);
  assert.match(describeInspection(report).seasons[0], new RegExp(`2024: league ${PUBLIC_LEAGUE_ID} \\(ESPN keeps one ID\\)$`));
});
