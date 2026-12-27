/**
 * Every record an edition prints: wins-losses, with -ties only when a team has
 * any. Every league, team and score here is invented, and the Sleeper API is a
 * stand-in: nothing reaches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { formatRecord } from '../src/analysis/standings.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { LEAGUE, PLAYOFF_WEEK_START, WEEK_15_SCORES, installFakeSleeper } from './fixtures/playoff-league.mjs';

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

async function build(task) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-records-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE.id}\nLEAGUE_FORMAT=redraft\nLEAGUE_FIRST_SEASON=2026\n`);
  const config = loadConfig({ workspaceRoot: root, envPath: join(root, '.env') });
  return prepareEdition({
    task,
    week: PLAYOFF_WEEK_START,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store: createMemoryStore(),
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log: { say() {}, warn() {} },
  });
}

/** Bye Week Blues is 8-5-1, with fewer points than 8-6 Taco Tuesday. */
const withATie = (team) => (team.name === 'Bye Week Blues' ? { wins: 8, losses: 5, ties: 1 } : team.record);

const recordOf = (sides, name) => sides.find((side) => side.team === name).record;

function assertRecords(sides) {
  assert.equal(recordOf(sides, 'Bye Week Blues'), '8-5-1');
  assert.equal(recordOf(sides, 'Taco Tuesday'), '8-6');
}

/** A tie is half a win, so it outranks the points of a team without one. */
function assertStandings(standings) {
  assertRecords(standings);
  const order = standings.map((entry) => entry.team);
  assert.equal(order.indexOf('Bye Week Blues') + 1, order.indexOf('Taco Tuesday'));
}

test('a record has a third part only when there are ties', () => {
  assert.equal(formatRecord({ wins: 5, losses: 1, ties: 1 }), '5-1-1');
  assert.equal(formatRecord({ wins: 5, losses: 1, ties: 0 }), '5-1');
  assert.equal(formatRecord({ wins: 5, losses: 1 }), '5-1');
  assert.equal(formatRecord(null), null);
});

test('a preview shows the tie in its matchup and its standings', async () => {
  installFakeSleeper({ recordOf: withATie });
  const { context } = await build('preview');
  assertRecords(context.upcomingMatchups.flatMap((game) => game.teams));
  assertStandings(context.standings);
});

test('a recap shows the tie in its game and its standings', async () => {
  installFakeSleeper({ recordOf: withATie, lastScoredLeg: PLAYOFF_WEEK_START, week15Points: (id) => WEEK_15_SCORES[id] });
  const { context } = await build('recap');
  assertRecords(context.thisWeek.games.flatMap((game) => game.teams));
  assertStandings(context.standings);
});

test('a ranking shows the tie', async () => {
  installFakeSleeper({ recordOf: withATie });
  const { context } = await build('rankings');
  assertRecords(context.teams);
});
