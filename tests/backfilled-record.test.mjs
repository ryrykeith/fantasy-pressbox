/**
 * Recording an edition written after the fact (a catch-up's week 8, built
 * after week 11) and how it counts once recorded (recordEdition and
 * recordBlock in src/edition.mjs, withQuotability for the next edition).
 *
 * - A backfilled ranking recorded on its own sets the next week's arrows but
 *   is never offered as a receipt: the next edition is told not to quote it.
 * - A week whose preview was backfilled and recorded too counts as live: the
 *   ranking is a receipt and the preview's predictions are graded.
 * - The reply names teams as its week did, so a team renamed since, whose old
 *   name another team has taken, still records against the right roster.
 *
 * The league is invented; a stand-in Sleeper API answers every request, so
 * nothing touches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition, recordEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';

const LEAGUE_ID = '000000000000000000';
const BASE = 'https://api.sleeper.app/v1';
const SEASON = '2026';

// Roster 1 renames itself after week 9, and roster 2 takes its old name.
const OLD_NAME = 'Gridiron Gnomes';
const NEW_NAME = 'Gnome Sweet Gnome';
const WIZARDS = 'Waiver Wire Wizards';
const BENCH = 'Bench Mob';
const FOURTH = 'Fourth and Forever';
const usersIn = (renamed) => [
  { user_id: 'u1', display_name: 'gnomekeeper', metadata: { team_name: renamed ? NEW_NAME : OLD_NAME } },
  { user_id: 'u2', display_name: 'wizardry', metadata: { team_name: renamed ? OLD_NAME : WIZARDS } },
  { user_id: 'u3', display_name: 'mobboss', metadata: { team_name: BENCH } },
  { user_id: 'u4', display_name: 'forever4', metadata: { team_name: FOURTH } },
];

const SLOTS = ['qb', 'rb', 'wr', 'te'];
const POSITION = { qb: 'QB', rb: 'RB', wr: 'WR', te: 'TE' };
const FIRST = ['Quill', 'Rook', 'Sable', 'Tenny'];
const LAST = { qb: 'Ashby', rb: 'Ellwood', wr: 'Ingle', te: 'Quarry' };
function rawPlayers() {
  const players = {};
  for (let i = 1; i <= 4; i += 1) {
    for (const slot of SLOTS) {
      players[`t${i}${slot}`] = { full_name: `${FIRST[i - 1]} ${LAST[slot]}`, position: POSITION[slot], team: 'BUF', age: 25 };
    }
  }
  return players;
}

const pointsOf = (rosterId, week) => 80 + rosterId * 7 + ((rosterId * week * 13) % 29) + rosterId / 10;
const PAIRINGS = [
  [[1, 2], [3, 4]],
  [[1, 3], [2, 4]],
  [[1, 4], [2, 3]],
];
const pairsIn = (week) => PAIRINGS[week % 3];

function matchups(week) {
  return [1, 2, 3, 4].map((rosterId) => {
    const starters = [`t${rosterId}qb`, `t${rosterId}rb`, `t${rosterId}wr`];
    const total = Number(pointsOf(rosterId, week).toFixed(2));
    const each = [Number((total * 0.5).toFixed(2)), Number((total * 0.3).toFixed(2))];
    each.push(Number((total - each[0] - each[1]).toFixed(2)));
    return {
      roster_id: rosterId,
      matchup_id: pairsIn(week).findIndex((pair) => pair.includes(rosterId)) + 1,
      points: total,
      starters,
      starters_points: each,
      players: [...starters, `t${rosterId}te`],
      players_points: { ...Object.fromEntries(starters.map((id, i) => [id, each[i]])), [`t${rosterId}te`]: 1 },
    };
  });
}

function standingsThrough(rosterId, week) {
  let wins = 0;
  let pointsFor = 0;
  for (let w = 1; w <= week; w += 1) {
    const opponent = pairsIn(w).find((pair) => pair.includes(rosterId)).find((id) => id !== rosterId);
    if (pointsOf(rosterId, w) > pointsOf(opponent, w)) wins += 1;
    pointsFor += Number(pointsOf(rosterId, w).toFixed(2));
  }
  return { wins, losses: week - wins, pointsFor: Number(pointsFor.toFixed(2)) };
}

/** The Sleeper API once `lastScored` weeks have been played. */
function installSeason(lastScored) {
  const league = `/league/${LEAGUE_ID}`;
  const rosters = [1, 2, 3, 4].map((rosterId) => {
    const { wins, losses, pointsFor } = standingsThrough(rosterId, lastScored);
    return {
      roster_id: rosterId,
      owner_id: `u${rosterId}`,
      players: SLOTS.map((slot) => `t${rosterId}${slot}`),
      starters: [`t${rosterId}qb`, `t${rosterId}rb`, `t${rosterId}wr`],
      settings: { wins, losses, ties: 0, fpts: Math.floor(pointsFor), fpts_decimal: Math.round((pointsFor % 1) * 100) },
    };
  });
  const answers = {
    '/state/nfl': { season: SEASON, season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': rawPlayers(),
    [league]: {
      league_id: LEAGUE_ID,
      name: 'Invented Backfill League',
      season: SEASON,
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: ['QB', 'RB', 'WR', 'BN'],
      scoring_settings: { rec: 1, pass_td: 4 },
      settings: {
        num_teams: 4,
        leg: lastScored + 1,
        last_scored_leg: lastScored,
        playoff_teams: 2,
        playoff_week_start: 15,
        draft_rounds: 3,
      },
    },
    [`${league}/users`]: usersIn(lastScored >= 10),
    [`${league}/rosters`]: rosters,
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
  };
  globalThis.fetch = async (url) => {
    const path = String(url).startsWith(BASE) ? String(url).slice(BASE.length) : null;
    const week = /^\/league\/\d+\/(matchups|transactions)\/(\d+)$/.exec(path ?? '');
    let body = path in answers ? answers[path] : undefined;
    if (week && Number(week[2]) <= lastScored) body = week[1] === 'matchups' ? matchups(Number(week[2])) : [];
    if (body === undefined) throw new Error(`the stand-in Sleeper API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

const folders = [];
after(() => {
  for (const root of folders) rmSync(root, { recursive: true, force: true });
});

function workspace() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-backfilled-record-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE_ID}\nLEAGUE_FORMAT=redraft\nLEAGUE_FIRST_SEASON=2026\n`);
  return loadConfig({ workspaceRoot: root });
}

async function build(task, week, { store, config }) {
  const said = [];
  const prepared = await prepareEdition({
    task,
    week,
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log: { say: (line) => said.push(line), warn: () => {} },
  });
  return { ...prepared, said };
}

/** A reply as a chat window returns it: posts, then the block after the last %%%. */
const reply = (block) => `Week in review.\n%%%\n\`\`\`json\n${JSON.stringify(block, null, 2)}\n\`\`\`\n`;

/** Files a pasted reply the way `record` does: no prompt, so the week decides. */
function record(task, week, block, { store, prepared }) {
  const said = [];
  const recorded = recordEdition({
    task,
    week,
    text: reply(block),
    store,
    league: prepared.league,
    teams: prepared.teams,
    from: 'pasted',
    log: { say: (line) => said.push(line), warn: () => {} },
  });
  assert.equal(recorded, 'recorded', said.join('\n'));
  return said;
}

// Week 8's order, by the names week 8 used: roster 1 is still Gridiron Gnomes.
const WEEK_8_ORDER = [OLD_NAME, WIZARDS, BENCH, FOURTH];
const WEEK_8_ROSTERS = [1, 2, 3, 4];

/**
 * A league covered live through week 7, then caught up after week 11: the
 * week-8 ranking is built and recorded after the fact, and, with `preview`,
 * week 8's preview too.
 */
async function caughtUp({ preview }) {
  const store = createMemoryStore();
  const config = workspace();
  installSeason(7);
  const live = await build('rankings', 7, { store, config });
  record('rankings', 7, [FOURTH, BENCH, WIZARDS, OLD_NAME].map((team, i) => ({ rank: i + 1, team })), { store, prepared: live });

  installSeason(11);
  let previewSaid = null;
  if (preview) {
    const built = await build('preview', 8, { store, config });
    assert.ok(built.context.writtenAfterTheFact, 'a week-8 preview built after week 11 is written after the fact');
    const nameOf = new Map([[1, OLD_NAME], [2, WIZARDS], [3, BENCH], [4, FOURTH]]);
    const predictions = pairsIn(8).map(([a, b]) => ({
      week: 8,
      team_a: nameOf.get(a),
      team_b: nameOf.get(b),
      predicted_winner: nameOf.get(a),
      predicted_score_a: 120,
      predicted_score_b: 110,
    }));
    previewSaid = record('preview', 8, predictions, { store, prepared: built });
  }
  const week8 = await build('rankings', 8, { store, config });
  assert.ok(week8.context.writtenAfterTheFact, 'a week-8 ranking built after week 11 is written after the fact');
  const rankingSaid = record('rankings', 8, WEEK_8_ORDER.map((team, i) => ({ rank: i + 1, team })), { store, prepared: week8 });
  return { store, config, rankingSaid, previewSaid };
}

// The stand-in API is one global, so the two leagues are built one at a time:
// the second only once its own test starts, after every test of the first.
const alone = caughtUp({ preview: false });

test('a backfilled ranking is filed as backfilled, and so is its whole reply', async () => {
  const { store, rankingSaid } = await alone;
  const saved = store.loadRankings(SEASON, 'week-8');
  assert.equal(saved.backfilled, true);
  assert.equal(store.loadEdition(SEASON, 8, 'rankings').backfilled, true);
  assert.ok(rankingSaid.some((line) => /recording this rankings as written after the fact/.test(line)), rankingSaid.join('\n'));
  // The ranking at the time was live, and is filed as it always was.
  assert.equal(store.loadRankings(SEASON, 'week-7').backfilled, undefined);
  assert.equal(store.loadEdition(SEASON, 7, 'rankings').backfilled, undefined);
});

test("a backfilled edition naming a team by its week-8 name records against that week's roster after a rename", async () => {
  const { store } = await alone;
  const saved = store.loadRankings(SEASON, 'week-8');
  // Today roster 2 is called Gridiron Gnomes; in week 8 that name was roster 1's.
  assert.deepEqual(
    saved.rankings.map((entry) => [entry.team, entry.rosterId]),
    WEEK_8_ORDER.map((team, i) => [team, WEEK_8_ROSTERS[i]]),
  );
  // Its arrows measure from week 7 on the same rosters: roster 1 went 4th → 1st.
  assert.equal(saved.rankings[0].previousRank, 4);
  assert.equal(saved.rankings[0].movement, 3);
});

test("a backfilled week-8 ranking recorded on its own sets week 9's arrows and is not in its receipts", async () => {
  const { store, config } = await alone;
  const week9 = await build('rankings', 9, { store, config });
  const previous = week9.context.previousRankings;
  assert.equal(previous.publishedFor, 8, 'the arrows measure from the week-8 ranking');
  assert.equal(previous.writtenAfterTheFact, true);
  assert.match(previous.quoteNote, /never quote it/);
  assert.match(week9.prompt, /is not a receipt/, 'the system prompt says such a ranking is no receipt');
  assert.ok(week9.said.some((line) => /the league never read it/.test(line)), week9.said.join('\n'));
  // Week 9 is built after week 11 too, so it shows week 9's names, which are week 8's.
  assert.deepEqual(
    previous.rankings.map((entry) => entry.team),
    WEEK_8_ORDER,
  );

  // Recording week 9 (by week 9's names) measures each roster's movement from week 8.
  record('rankings', 9, [FOURTH, OLD_NAME, WIZARDS, BENCH].map((team, i) => ({ rank: i + 1, team })), {
    store,
    prepared: week9,
  });
  const filed = store.loadRankings(SEASON, 'week-9');
  assert.deepEqual(
    filed.rankings.map((entry) => [entry.rosterId, entry.previousRank, entry.movement]),
    [
      [4, 4, 3],
      [1, 1, -1],
      [2, 2, -1],
      [3, 3, -1],
    ],
  );
});

test('a week backfilled with its preview counts as live: the ranking is a receipt and the preview is graded', async () => {
  await alone;
  const { store, config, previewSaid } = await caughtUp({ preview: true });
  const predictions = store.loadPredictions(SEASON, 8);
  assert.equal(predictions.backfilled, true);
  assert.ok(previewSaid.some((line) => /as written after the fact/.test(line)), previewSaid.join('\n'));
  // The predictions name week 8's teams, pinned to week 8's rosters.
  const gnomesGame = predictions.predictions.find((p) => p.team_a === OLD_NAME || p.team_b === OLD_NAME);
  const gnomesRoster = gnomesGame.team_a === OLD_NAME ? gnomesGame.roster_a : gnomesGame.roster_b;
  assert.equal(gnomesRoster, 1);

  const week9 = await build('rankings', 9, { store, config });
  assert.equal(week9.context.previousRankings.publishedFor, 8);
  assert.equal(week9.context.previousRankings.writtenAfterTheFact, undefined);
  assert.equal(week9.context.previousRankings.quoteNote, undefined);

  const recap = await build('recap', 8, { store, config });
  const graded = recap.context.previousPredictions;
  assert.ok(graded, 'the recap carries the graded week-8 predictions');
  assert.equal(graded.total, 2);
  assert.ok(graded.results.every((row) => row.graded), JSON.stringify(graded.results));
});
