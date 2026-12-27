/**
 * A Sleeper league that plays no playoffs (`playoff_week_start` 0).
 *
 * The bug this pins: 0 was read as a week, so every week was "at or after the
 * first playoff week" and a past week's edition counted no records. The three
 * cases are kept apart: a start week, no playoffs (0), and not known (missing).
 * Every name, id and score here is invented, and nothing touches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { recordsThrough } from '../src/asOfWeek.mjs';
import { bracketWeek } from '../src/analysis/bracket.mjs';
import { projectDraftOrder } from '../src/analysis/draftOrder.mjs';
import { isRegularSeasonOver, projectPlayoffField } from '../src/analysis/playoffField.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { readDraftOrder } from '../src/pipeline.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { buildContext } from '../src/promptContext.mjs';
import { describeDraftOrder } from '../src/rookieDraft.mjs';
import { normalizeLeague } from '../src/sleeper/normalize.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { refuseTankWatch, resolveTankWatchStartWeek } from '../src/tankWatch.mjs';
import { draftOrderUnprojectedReason, sideDraftPosition } from '../src/tradeDraftPosition.mjs';
import { LEAGUE, RULE, TEAMS_AFTER_WEEK_4 } from './fixtures/mock-dynasty-league.mjs';

const NO_PLAYOFFS = { ...LEAGUE, playoffWeekStart: null, noPlayoffs: true };
const ALL_RULE = { groups: [{ teams: 'all', sort: 'max_points_for', direction: 'ascending' }] };

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function emptyFolder() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-no-playoffs-')));
  folders.push(root);
  return root;
}

/* ------------------------------------------------------------ the league */

test('normalizeLeague tells a start week, no playoffs and not known apart', () => {
  const read = (settings) => {
    const { playoffWeekStart, noPlayoffs, playoffTeams } = normalizeLeague({ settings: { playoff_teams: 6, ...settings } });
    return { playoffWeekStart, noPlayoffs, playoffTeams };
  };
  assert.deepEqual(read({ playoff_week_start: 15 }), { playoffWeekStart: 15, noPlayoffs: false, playoffTeams: 6 });
  assert.deepEqual(read({ playoff_week_start: 0 }), { playoffWeekStart: null, noPlayoffs: true, playoffTeams: 6 });
  assert.deepEqual(read({}), { playoffWeekStart: null, noPlayoffs: false, playoffTeams: 6 });
});

test('records count every week with no playoffs, and stop at the start week with them', () => {
  const snapshots = Array.from({ length: 16 }, (_, index) => ({
    week: index + 1,
    played: true,
    analysis: { teamWeeks: [{ rosterId: 1, result: 'W', points: 100, opponentPoints: 90, potentialPoints: 110 }] },
  }));
  const winsWith = (settings) => {
    const { playoffWeekStart } = normalizeLeague({ settings });
    return recordsThrough({ snapshots, throughWeek: 15, playoffWeekStart }).byRosterId.get(1).record.wins;
  };
  assert.equal(winsWith({ playoff_week_start: 0 }), 15);
  assert.equal(winsWith({}), 15);
  assert.equal(winsWith({ playoff_week_start: 15 }), 14);
});

/* ----------------------------------------------- the field and the bracket */

test('no playoff field or bracket is worked out, whatever playoffTeams says', () => {
  assert.throws(() => projectPlayoffField({ league: NO_PLAYOFFS, teams: TEAMS_AFTER_WEEK_4 }), /has no playoffs/);
  assert.match(bracketWeek({ brackets: null, league: NO_PLAYOFFS, week: 15 }).unavailable, /has no playoffs/);
});

test('its season is over only once Sleeper calls it complete', () => {
  assert.equal(isRegularSeasonOver({ ...NO_PLAYOFFS, status: 'in_season', lastScoredWeek: 17 }), false);
  assert.equal(isRegularSeasonOver({ ...NO_PLAYOFFS, status: 'complete', lastScoredWeek: 18 }), true);
});

/* -------------------------------------------------- the rookie draft order */

test('a draft order that splits teams on the playoffs is refused, saying the league has none', () => {
  const league = NO_PLAYOFFS;
  assert.throws(() => projectDraftOrder({ league, teams: TEAMS_AFTER_WEEK_4, rule: RULE }), /has no playoffs/);
  assert.equal(readDraftOrder({ league, teams: TEAMS_AFTER_WEEK_4, config: { rookieDraft: { order: RULE } } }), null);
  assert.match(draftOrderUnprojectedReason({ rule: RULE, league }), /has no playoffs/);

  const doctor = describeDraftOrder(RULE, { teamCount: 12, playoffTeams: 6, noPlayoffs: true }).join('\n');
  assert.match(doctor, /has no playoffs/);
  assert.doesNotMatch(doctor, /picks 1-6/);
});

test('a draft order over every team works with no playoff line, and names no side of one', () => {
  const order = readDraftOrder({
    league: NO_PLAYOFFS,
    teams: TEAMS_AFTER_WEEK_4,
    config: { rookieDraft: { order: ALL_RULE } },
  });
  assert.equal(order.slots.length, TEAMS_AFTER_WEEK_4.length);
  assert.equal(order.noPlayoffs, true);
  assert.equal(order.status, 'projected');
  assert.deepEqual(order.cliff, []);
  assert.ok(order.slots.every((slot) => slot.inPlayoffField === null));

  const { draftPosition, tankSignal } = sideDraftPosition({
    side: { rosterId: order.slots[0].originalRosterId, received: { picks: [] }, gaveUp: { picks: [] } },
    lineup: null,
    draftOrder: order,
    rule: ALL_RULE,
    nameOf: String,
  });
  assert.equal(draftPosition.belowPlayoffLine, null);
  assert.match(draftPosition.playoffLine, /no playoffs/);
  assert.equal(tankSignal, undefined);
});

test('an order projected for a league with playoffs carries no noPlayoffs flag', () => {
  const order = projectDraftOrder({ league: LEAGUE, teams: TEAMS_AFTER_WEEK_4, rule: ALL_RULE });
  assert.equal('noPlayoffs' in order, false);
  assert.ok(order.slots.every((slot) => typeof slot.inPlayoffField === 'boolean'));
});

/* --------------------------------------------------------- the tank watch */

test('the tank watch says the league has no playoffs, not that their start is unknown', () => {
  assert.throws(
    () => resolveTankWatchStartWeek({ declared: null, league: NO_PLAYOFFS }),
    (error) => /has no playoffs/.test(error.message) && /start_week/.test(error.message),
  );
  assert.deepEqual(resolveTankWatchStartWeek({ declared: 9, league: NO_PLAYOFFS }), { week: 9, source: 'declared' });
  assert.throws(
    () => resolveTankWatchStartWeek({ declared: null, league: { ...LEAGUE, playoffWeekStart: null, noPlayoffs: false } }),
    /does not report when its playoffs start/,
  );
  assert.throws(() => refuseTankWatch({ formatType: 'dynasty', rule: RULE, league: NO_PLAYOFFS }), /has no playoffs/);
  assert.doesNotThrow(() => refuseTankWatch({ formatType: 'dynasty', rule: ALL_RULE, league: NO_PLAYOFFS }));
});

/* ----------------------------------------------------- the postseason edition */

test('the postseason edition is built without a playoff field, and says there is none', () => {
  const config = loadConfig({ workspaceRoot: emptyFolder() });
  const contextOf = (league) =>
    buildContext({
      task: 'postseason',
      config,
      league: { ...league, name: 'Fantasy Island', startingSlots: [], benchSlots: 0, taxiSlots: 0 },
      teams: TEAMS_AFTER_WEEK_4.map((team) => ({ ...team, playerIds: [], starterIds: [], taxiIds: [], reserveIds: [] })),
      players: {},
      week: 4,
    });
  const none = contextOf(NO_PLAYOFFS);
  assert.equal(none.league.noPlayoffs, true);
  assert.equal(none.league.playoffTeams, null);
  assert.match(none.unavailable.find((entry) => entry.field === 'playoffField').why, /has no playoffs/);

  for (const league of [{ ...LEAGUE, noPlayoffs: false }, { ...LEAGUE, playoffWeekStart: null, noPlayoffs: false }]) {
    const context = contextOf(league);
    assert.equal('noPlayoffs' in context.league, false);
    assert.equal(context.league.playoffTeams, LEAGUE.playoffTeams);
    assert.equal(context.league.playoffWeekStart, league.playoffWeekStart);
    assert.equal(context.unavailable.some((entry) => entry.field === 'playoffField'), false);
  }
});

/* ------------------------------------------- a whole season, through editions */

const LAST_SCORED = 16;
process.env.FAKE_LAST_SCORED = String(LAST_SCORED);
const { FAKE_SEASON_LEAGUE_ID } = await import('./fixtures/fake-season-api-fetch.mjs');
const seasonFetch = globalThis.fetch;

/** The invented season with `playoff_week_start` as given (undefined: missing), and every address asked for. */
function season(playoffWeekStart, { rule = null, startWeek = null } = {}) {
  const asked = [];
  globalThis.fetch = async (url, init) => {
    const address = String(url);
    asked.push(address);
    if (/_bracket$/.test(address)) return new Response('null', { status: 200 });
    const response = await seasonFetch(url, init);
    if (!address.endsWith(`/league/${FAKE_SEASON_LEAGUE_ID}`)) return response;
    const league = await response.json();
    if (playoffWeekStart === undefined) delete league.settings.playoff_week_start;
    else league.settings.playoff_week_start = playoffWeekStart;
    return new Response(JSON.stringify(league), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const root = emptyFolder();
  writeFileSync(
    join(root, '.env'),
    `SLEEPER_LEAGUE_ID=${FAKE_SEASON_LEAGUE_ID}\nLEAGUE_FORMAT=dynasty\nLEAGUE_FIRST_SEASON=2026\n`,
  );
  const config = loadConfig({ workspaceRoot: root });
  const settings = {
    ...config,
    rookieDraft: { ...config.rookieDraft, order: rule, tankWatch: { startWeek } },
    playerCache: createMemoryPlayerCache(),
  };
  const store = createMemoryStore();
  const build = (task, week) =>
    prepareEdition({
      task,
      week,
      settings,
      store,
      assets: loadDiskAssets({ promptsDir: config.promptsDir }),
      log: { say: () => {}, warn: () => {} },
    });
  return { build, asked };
}

const gamesIn = (record) => record.split('-').reduce((sum, part) => sum + Number(part), 0);
const bracketRequests = (asked) => asked.filter((address) => /_bracket$/.test(address));

test('a past week counts every played week, and no bracket is asked for', async () => {
  const { build, asked } = season(0);
  await build('rankings', LAST_SCORED);
  const { context } = await build('rankings', 15);
  assert.equal(context.teams.length, 4);
  for (const team of context.teams) assert.equal(gamesIn(team.record), 15, team.team);
  const recap = await build('recap', 15);
  const preview = await build('preview', LAST_SCORED);
  for (const edition of [recap, preview]) assert.equal('bracket' in edition.context, false);
  assert.deepEqual(bracketRequests(asked), []);
});

test('a missing start week counts every week and says nothing about having no playoffs', async () => {
  const { build, asked } = season(undefined);
  await build('rankings', LAST_SCORED);
  const { context } = await build('rankings', 15);
  for (const team of context.teams) assert.equal(gamesIn(team.record), 15, team.team);
  assert.equal(context.unavailable.some((entry) => entry.field === 'playoffField'), false);
  assert.deepEqual(bracketRequests(asked), []);
});

test('a start week still ends the records there, and still asks for the brackets', async () => {
  const { build, asked } = season(15);
  await build('rankings', LAST_SCORED);
  const { context } = await build('rankings', 15);
  for (const team of context.teams) assert.equal(gamesIn(team.record), 14, team.team);
  assert.ok(bracketRequests(asked).length > 0);
});

test('a tank watch in such a league: a split rule is refused first, then a missing start week, then it runs', async () => {
  await assert.rejects(season(0, { rule: RULE }).build('tank-watch', LAST_SCORED), /has no playoffs.*separate groups/s);
  await assert.rejects(season(0, { rule: ALL_RULE }).build('tank-watch', LAST_SCORED), /has no playoffs.*start_week/s);
  const { context } = await season(0, { rule: ALL_RULE, startWeek: 8 }).build('tank-watch', LAST_SCORED);
  assert.deepEqual(context.tankWatch.cliff, []);
  assert.ok(context.tankWatch.order.every((slot) => !('side' in slot)));
  assert.match(context.unavailable.find((entry) => entry.field === 'playoffField').why, /has no playoffs/);
});
