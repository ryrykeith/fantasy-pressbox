/**
 * A best ball preview (docs/best-ball.md): nobody sets a lineup, so it lists who
 * is likely to count, never the placeholder Sleeper sends, and its cards check
 * WATCH against the same players.
 *
 * Built end to end on an invented four-team league served by a fake API. Week 5
 * is the current week; in the shipped 2026 table CAR is off in week 5 and BUF is
 * not. Every name, ID and score is invented.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { likelyToCount } from '../src/analysis/likelyToCount.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { replyCards } from '../src/replyCards.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';

const LEAGUE_ID = '000000000000000000';
const BASE = 'https://api.sleeper.app/v1';
const SLOTS = ['QB', 'RB', 'WR', 'FLEX'];
const TEAM_NAMES = ['Sunday Scaries', 'Bench Mob', 'Punt Intended', 'Sack Lunch'];

const PLAYERS = {
  q1: { full_name: 'Quill Ashby', position: 'QB', team: 'BUF', injury_status: 'Questionable' },
  r1: { full_name: 'Uri Ellwood', position: 'RB', team: 'CAR' },
  r9: { full_name: 'Olin Marsh', position: 'RB', team: 'BUF' },
  w1: { full_name: 'Yarrow Ingle', position: 'WR', team: 'BUF' },
  w9: { full_name: 'Placeholder Pell', position: 'WR', team: 'BUF' },
  q2: { full_name: 'Rook Bellamy', position: 'QB', team: 'BUF', injury_status: 'Out' },
  q9: { full_name: 'Tully Voss', position: 'QB', team: 'BUF' },
  r2: { full_name: 'Vance Fairleigh', position: 'RB', team: 'BUF' },
  w2: { full_name: 'Zeb Jessop', position: 'WR', team: 'BUF' },
  q3: { full_name: 'Sable Corwin', position: 'QB', team: 'BUF', injury_status: 'IR' },
  q4: { full_name: 'Mab Quince', position: 'QB', team: 'BUF' },
};
const ROSTERED = { 1: ['q1', 'r1', 'r9', 'w1', 'w9'], 2: ['q2', 'q9', 'r2', 'w2'], 3: ['q3'], 4: ['q4'] };
// Sleeper's list before a week settles: it follows nothing.
const PLACEHOLDER = { 1: ['q1', 'r1', 'w9', '0'], 2: ['q2', 'r2', 'w2', '0'], 3: ['q3', '0', '0', '0'], 4: ['0', '0', '0', '0'] };

/** Points in weeks 1 to 4. r9 sat out two weeks, so his average is over the two he played. */
const SEASON = {
  q1: [20, 22, 18, 20],
  r1: [25, 25, 25, 25],
  r9: [0, 12, 0, 16],
  w1: [10, 11, 9, 10],
  w9: [2, 2, 2, 2],
  q2: [30, 30, 30, 30],
  q9: [8, 0, 0, 0],
  r2: [15, 15, 15, 15],
  w2: [12.5, 12.5, 12.5, 12.5],
  q3: [21, 0, 0, 0],
  q4: [17, 17, 17, 17],
};
const BEFORE_KICKOFF = () => 0;
/** r9 has not scored, w9 has a career day, and q2 played hurt and has been ruled out since. */
const UNDER_WAY = (player) => ({ w9: 31.5, q1: 14.2, q2: 9 })[player] ?? 0;

function installLeague({ lastScored = 4, points = BEFORE_KICKOFF, bestBall = 1, players = PLAYERS } = {}) {
  const league = `/league/${LEAGUE_ID}`;
  const matchups = (week) =>
    [1, 2, 3, 4].map((id) => {
      const scoreOf = (player) => (player === '0' ? 0 : week <= Math.min(4, lastScored) ? SEASON[player][week - 1] : points(player));
      return {
        roster_id: id,
        matchup_id: id <= 2 ? 1 : 2,
        points: PLACEHOLDER[id].reduce((sum, player) => sum + scoreOf(player), 0),
        starters: PLACEHOLDER[id],
        starters_points: PLACEHOLDER[id].map(scoreOf),
        players: ROSTERED[id],
        players_points: Object.fromEntries(ROSTERED[id].map((player) => [player, scoreOf(player)])),
      };
    });
  const answers = {
    '/state/nfl': { season: '2026', season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': players,
    [league]: {
      league_id: LEAGUE_ID,
      name: 'Invented Best Ball League',
      season: '2026',
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: [...SLOTS, 'BN'],
      scoring_settings: { rec: 1, pass_td: 4 },
      settings: {
        num_teams: 4,
        leg: lastScored + 1,
        last_scored_leg: lastScored,
        playoff_teams: 2,
        playoff_week_start: 15,
        draft_rounds: 3,
        best_ball: bestBall,
      },
    },
    [`${league}/users`]: TEAM_NAMES.map((team_name, i) => ({ user_id: `u${i + 1}`, display_name: `gm${i + 1}`, metadata: { team_name } })),
    [`${league}/rosters`]: TEAM_NAMES.map((_, i) => ({
      roster_id: i + 1,
      owner_id: `u${i + 1}`,
      players: ROSTERED[i + 1],
      starters: PLACEHOLDER[i + 1],
      settings: { wins: 2, losses: 2, ties: 0, fpts: 400, fpts_decimal: 0 },
    })),
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
  };
  globalThis.fetch = async (url) => {
    const path = String(url).startsWith(BASE) ? String(url).slice(BASE.length) : '';
    const week = /\/matchups\/(\d+)$/.exec(path);
    const body = week ? matchups(Number(week[1])) : /\/transactions\/\d+$/.test(path) ? [] : answers[path];
    if (body === undefined) throw new Error(`the fake Sleeper API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

async function preview({ store = createMemoryStore(), week = 5, length = 'short', ...served } = {}) {
  installLeague(served);
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-best-ball-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE_ID}\nLEAGUE_FORMAT=redraft\nLEAGUE_FIRST_SEASON=2026\n`);
  const config = loadConfig({ workspaceRoot: root });
  const { context, prompt, cardFacts } = await prepareEdition({
    task: 'preview',
    week,
    options: { length },
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    log: { say() {}, warn() {} },
  });
  const side = (name) => context.upcomingMatchups.flatMap((game) => game.teams).find((entry) => entry.team === name);
  const cardSide = (name) => cardFacts.games.flatMap((game) => game.teams).find((entry) => entry.team === name);
  const missing = (field) => context.unavailable.find((entry) => entry.field === field);
  return { context, prompt, cardFacts, side, cardSide, missing };
}

const SCARIES_LIKELY = [
  'QB Quill Ashby (BUF) [Questionable] averages 20 over 4 games',
  'RB Olin Marsh (BUF) averages 14 over 2 games',
  'WR Yarrow Ingle (BUF) averages 10 over 4 games',
  'FLEX Placeholder Pell (BUF) averages 2 over 4 games',
];

test('before kickoff each team lists its best lineup by points per game played, less anyone out or on bye', async () => {
  for (const length of ['short', 'full']) {
    const { context, prompt, side, missing } = await preview({ length });
    assert.deepEqual(side('Sunday Scaries').likelyToCount, SCARIES_LIKELY);
    assert.deepEqual(side('Bench Mob').likelyToCount, [
      'QB Tully Voss (BUF) averages 8 over 1 game',
      'RB Vance Fairleigh (BUF) averages 15 over 4 games',
      'WR Zeb Jessop (BUF) averages 12.5 over 4 games',
    ]);
    // Nobody to go by: said, with the team named, and no other field says it.
    assert.ok(!('likelyToCount' in side('Punt Intended')));
    assert.match(missing('likelyToCount').why, /can play this week: Punt Intended\.$/);
    assert.equal(missing('startingLineups'), undefined);

    assert.match(context.bestBall.note, /Lineups set themselves/);
    assert.match(context.bestBall.likelyToCount, /from weeks 1, 2, 3 and 4\..*not that they will count/);
    for (const key of ['pointsSoFar', 'countingNow']) assert.ok(!JSON.stringify(context.upcomingMatchups).includes(key), key);
    assert.ok(!('countingNow' in context.bestBall));

    assert.doesNotMatch(prompt, /`starters`|"starters"|starters\b.*first team/);
    assert.match(prompt, /named only from the two teams'\s+`likelyToCount`/);
    assert.match(prompt, /Nobody is started, benched/);
    assert.match(prompt, /never a prediction that they\s+will count/);
    assert.equal(/^WATCH: <a player/m.test(prompt), length === 'short');
  }
});

test('once the week has begun the points are the best lineup so far, and who was likely to count has not moved', async () => {
  const { context, prompt, side, cardSide } = await preview({ points: UNDER_WAY });
  const scaries = side('Sunday Scaries');
  // The placeholder has them at 14.2 + 0 + 31.5 with a back on bye in it; only the two with points are listed.
  assert.equal(scaries.pointsSoFar, 45.7);
  assert.deepEqual(scaries.countingNow, ['QB Quill Ashby (BUF) [Questionable] 14.2 so far', 'WR Placeholder Pell (BUF) 31.5 so far']);
  assert.deepEqual(scaries.likelyToCount, SCARIES_LIKELY);
  // He was playing when the week began, so the tag he has now takes him out of nothing.
  assert.equal(side('Bench Mob').likelyToCount[0], 'QB Rook Bellamy (BUF) averages 30 over 4 games');
  assert.ok(!('countingNow' in side('Sack Lunch')));
  assert.equal(side('Sack Lunch').pointsSoFar, 0);

  assert.match(context.bestBall.countingNow, /Neither is final: .*even one whose game is over/);
  assert.match(context.weekUnderway.note, /points in `countingNow` are partial/);
  assert.match(prompt, /`countingNow` is not final/);
  assert.doesNotMatch(prompt, /`starters`|"starters"|starter's line|starter with no number/);

  assert.equal(cardSide('Sunday Scaries').pointsSoFar, 45.7);
  assert.deepEqual(cardSide('Sunday Scaries').starters.map((entry) => entry.name), [
    'Quill Ashby', 'Olin Marsh', 'Yarrow Ingle', 'Placeholder Pell',
  ]);
});

test('Sleeper\'s placeholder changes nothing, before kickoff or after', async () => {
  const saved = structuredClone(PLACEHOLDER);
  try {
    for (const points of [BEFORE_KICKOFF, UNDER_WAY]) {
      const { context, cardFacts } = await preview({ points });
      for (const id of Object.keys(PLACEHOLDER)) PLACEHOLDER[id] = ['0', '0', '0', '0'];
      const without = await preview({ points });
      assert.deepEqual(without.context.upcomingMatchups, context.upcomingMatchups);
      assert.deepEqual(without.cardFacts.games.map((g) => g.teams.map((t) => t.starters)), cardFacts.games.map((g) => g.teams.map((t) => t.starters)));
      Object.assign(PLACEHOLDER, structuredClone(saved));
    }
  } finally {
    Object.assign(PLACEHOLDER, saved);
  }
});

test('in week 1 nobody has an average: no team lists anyone, and the context says why', async () => {
  const { context, prompt, side, cardSide, missing } = await preview({ week: 1, lastScored: 0 });
  assert.ok(!('likelyToCount' in side('Sunday Scaries')));
  assert.ok(!('likelyToCount' in context.bestBall));
  assert.match(missing('likelyToCount').why, /no player has an average/);
  assert.match(missing('likelyToCount').instruction, /Name none of the players on any team/);
  assert.doesNotMatch(prompt, /`starters`|Quill Ashby|Placeholder Pell/);
  assert.equal(cardSide('Sunday Scaries').starters, null);

  const begun = await preview({ week: 1, lastScored: 0, points: UNDER_WAY });
  assert.equal(begun.side('Sunday Scaries').countingNow.length, 2);
  assert.match(begun.missing('likelyToCount').instruction, /except one in `countingNow`/);
  assert.equal(begun.cardSide('Sunday Scaries').starters, null);
});

test("a past week's preview names nobody, because the lineup on file is the week's answer", async () => {
  const store = createMemoryStore();
  const past = { store, lastScored: 5, points: UNDER_WAY };
  const { context, prompt, cardFacts, missing } = await preview(past);
  assert.ok(context.writtenAfterTheFact);
  for (const key of ['starters', 'likelyToCount', 'countingNow', 'pointsSoFar']) {
    assert.ok(!context.upcomingMatchups.some((game) => game.teams.some((side) => key in side)), key);
  }
  assert.match(missing('likelyToCount').why, /are its result/);
  assert.doesNotMatch(JSON.stringify([context.upcomingMatchups, cardFacts.games]), /Pell|Ashby|31\.5|45\.7/);
  // Not the seconds of the time it was built, such as 03:29:45.734.
  assert.doesNotMatch(prompt, /`starters`|(?<!:)(?:31\.5|45\.7)/);
  assert.ok(cardFacts.games.every((game) => game.teams.every((side) => side.starters === null && side.pointsSoFar === null)));

  // The league has switched since: the week is still read as it was played.
  const switched = await preview({ ...past, bestBall: 0 });
  assert.ok(switched.context.bestBall);
  assert.ok(!('starters' in switched.side('Sunday Scaries')));
});

test('an ordinary league keeps its lineups, and nothing in its prompt mentions best ball', async () => {
  const { context, prompt, side, cardSide } = await preview({ bestBall: 0 });
  assert.deepEqual(side('Sunday Scaries').starters, [
    'QB Quill Ashby (BUF) [Questionable]',
    'RB Uri Ellwood (CAR) on bye',
    'WR Placeholder Pell (BUF)',
    'FLEX empty',
  ]);
  assert.ok(!('bestBall' in context));
  assert.doesNotMatch(prompt, /best ?ball(?! League)|likelyToCount|countingNow/i);
  assert.deepEqual(cardSide('Sunday Scaries').starters.map((entry) => entry.name), ['Quill Ashby', 'Uri Ellwood', 'Placeholder Pell']);
});

test('a player set aside, or never seen to score, is not likely to count', () => {
  const players = { a: { id: 'a', name: 'Ada Nettle', position: 'WR', team: 'BUF' }, b: { id: 'b', name: 'Bo Tansy', position: 'WR', team: 'BUF' } };
  const roster = { rosterId: 1, playerIds: ['a', 'b'], playerPoints: {} };
  const weeks = [{ week: 1, rosters: [{ rosterId: 9, playerPoints: { a: 9, b: 0 } }] }];
  const names = (extra) =>
    likelyToCount({ slots: ['WR'], rosters: [{ ...roster, ...extra }], weeks, players }).lineups.get(1).map((entry) => entry.name);
  // Points he scored for another team still count: they are his.
  assert.deepEqual(names({}), ['Ada Nettle']);
  assert.deepEqual(names({ reserveIds: ['a'] }), []);
  assert.deepEqual(names({ taxiIds: ['a'] }), []);
});

/* ------------------------------------------------------------ image cards */

const post = (a, b, watch) =>
  [`WEEK 5 PREVIEW • 2/4`, '', `#1 ${a} (2-2)`, 'vs.', `#2 ${b} (2-2)`, '', 'A made-up argument.', '', ...(watch ? [watch, ''] : []), `PREDICTION: ${a} 100, ${b} 90`].join('\n');
const pick = (a, b) => ({ week: 5, team_a: a, team_b: b, predicted_winner: a, predicted_score_a: 100, predicted_score_b: 90 });
const replyWith = (first, second) =>
  [
    'WEEK 5 PREVIEW • 1/4\n\nHEADLINE: A made-up headline\n\nAn opening.',
    post('Sunday Scaries', 'Bench Mob', first),
    post('Punt Intended', 'Sack Lunch', second),
    'WEEK 5 PREVIEW • 4/4\n\nPicks.',
    `\`\`\`json\n${JSON.stringify([pick('Sunday Scaries', 'Bench Mob'), pick('Punt Intended', 'Sack Lunch')])}\n\`\`\``,
  ].join('\n\n%%%\n\n');

test('cards: WATCH is matched to the players the prompt listed', async () => {
  const { context, cardFacts, cardSide } = await preview();
  assert.deepEqual(cardSide('Sunday Scaries').starters[1], { slot: 'RB', name: 'Olin Marsh', position: 'RB', nflTeam: 'BUF' });
  assert.equal(cardSide('Punt Intended').starters, null);
  const read = (first, second) => replyCards(replyWith(first, second), { task: 'preview', context, cardFacts });
  const watches = ({ cards: [cover, ...games] }) => games.map((card) => card.teams.map((side) => side.watch));

  const matched = read('WATCH: Olin Marsh / Vance Fairleigh', 'WATCH: Mab Quince');
  assert.deepEqual(matched.notes, []);
  assert.deepEqual(watches(matched), [['Olin Marsh', 'Vance Fairleigh'], [null, 'Mab Quince']]);

  // On the roster and in Sleeper's placeholder, but never listed: he is on bye.
  const unlisted = read('WATCH: Uri Ellwood / Vance Fairleigh', 'WATCH: Mab Quince');
  assert.deepEqual(watches(unlisted)[0], [null, 'Vance Fairleigh']);
  assert.deepEqual(unlisted.notes.map((note) => [note.code, note.reason]), [
    ['unknown_player', 'WATCH has a name that could not be matched to a player listed for Sunday Scaries.'],
  ]);
});

test('cards: a week with nobody listed needs no WATCH line', async () => {
  const { context, cardFacts } = await preview({ week: 1, lastScored: 0 });
  const reply = replyWith(null, null).replaceAll('WEEK 5', 'WEEK 1').replaceAll('"week":5', '"week":1');
  const { cards, notes } = replyCards(reply, { task: 'preview', context, cardFacts });
  assert.deepEqual(cards.map((card) => card.kind), ['preview-cover', 'preview', 'preview']);
  assert.deepEqual(notes, []);
  assert.ok(cards.slice(1).every((card) => card.teams.every((side) => side.watch === null)));
});
