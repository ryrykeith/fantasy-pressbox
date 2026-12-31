/**
 * A league that settles last place by its bottom two teams' total points over
 * the playoff weeks (LAST_PLACE=bottom-two-total-points): the totals, what
 * previews and recaps say about them, and that nothing changes without the
 * setting. The league is made up (tests/fixtures/playoff-league.mjs); nothing
 * reaches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bracketWeek } from '../src/analysis/bracket.mjs';
import { lastPlaceBattle } from '../src/analysis/lastPlaceBattle.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { captureWeek, openLeague } from '../src/pipeline.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { replyCards } from '../src/replyCards.mjs';
import { LAST_PLACE_VALUES } from '../src/settings.mjs';
import { normalizeBrackets } from '../src/sleeper/normalize.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
import { createFakeEspnFetch } from './fixtures/fake-espn-fetch.mjs';
import { PUBLIC_LEAGUE_ID, SCORED_WEEK, SEASON } from './fixtures/mock-espn-league.mjs';
import { contractSample } from './fixtures/image-card-samples.mjs';
import {
  LEAGUE,
  LOSERS_BRACKET,
  TEAMS,
  WEEK_15_SCORES,
  WINNERS_BRACKET,
  bracketsAfterRound1,
  installFakeSleeper,
  week15Matchups,
} from './fixtures/playoff-league.mjs';

const [LOWER, HIGHER, TOTAL] = LAST_PLACE_VALUES;

// The bottom two: Kickoff Kings (roster 6, seed 11) and Hail Mary Heroes (10, seed 12).
// Both have a bye in week 15, and score all the same.
const SCORES = {
  15: { ...WEEK_15_SCORES, 7: 111, 2: 112, 6: 85.4, 10: 90.1 },
  16: { 7: 130, 4: 110, 2: 128, 9: 101, 1: 99, 11: 88, 10: 71.5, 6: 70.25, 8: 92, 3: 95, 5: 104, 12: 91.75 },
  17: { 7: 140, 2: 120, 4: 111, 9: 115, 10: 90.5, 6: 95.5, 8: 101, 3: 99, 5: 98, 12: 97, 1: 80, 11: 81 },
};

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function folderWith(env) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-last-place-battle-')));
  folders.push(root);
  writeFileSync(join(root, '.env'), env);
  return loadConfig({ workspaceRoot: root, envPath: join(root, '.env') });
}

/** The brackets once `round` is scored: 6 and 10 meet in week 17 unless `meet` is false. */
function bracketsAfter(round, { meet = true } = {}) {
  if (round === 0) return { winners: WINNERS_BRACKET, losers: LOSERS_BRACKET };
  const { winners, losers } = bracketsAfterRound1();
  if (round > 1) {
    const set = (rows, match, fields) => Object.assign(rows.find((row) => row.m === match), fields);
    set(winners, 6, { t1: 7, t2: 2 });
    set(winners, 7, { t1: 4, t2: 9 });
    set(losers, 6, { t1: 10, t2: meet ? 6 : 12 });
    set(losers, 7, { t1: 5, t2: meet ? 12 : 6 });
  }
  return { winners, losers };
}

function matchupsFor(week, brackets, scores) {
  if (week === 15) return week15Matchups({ points: (id) => scores[id] ?? null });
  const paired = new Map();
  for (const [rows, base] of [[brackets.winners, 0], [brackets.losers, 10]]) {
    for (const row of rows.filter((entry) => entry.r === week - 14)) for (const id of [row.t1, row.t2]) paired.set(id, base + row.m);
  }
  return TEAMS.map(({ rosterId }) => ({
    roster_id: rosterId,
    matchup_id: paired.get(rosterId) ?? null,
    points: scores[rosterId] ?? null,
    starters: [],
    starters_points: [],
    players: [],
    players_points: {},
  }));
}

/**
 * A regular-season week in which each of the top six beats one of the rest, by
 * scores that rank the league as its records do: what a catch-up edition
 * counts its records, and so its seeds, from.
 */
function regularWeek() {
  const ranked = [...TEAMS].sort((a, b) => b.record.wins - a.record.wins || b.seasonPointsFor - a.seasonPointsFor);
  return matchupsFor(0, { winners: [], losers: [] }, {}).map((row) => {
    const rank = ranked.findIndex((team) => team.rosterId === row.roster_id);
    return { ...row, matchup_id: (rank % 6) + 1, points: 150 - rank * 5 };
  });
}

/**
 * An edition of `week`, with the playoff weeks before it captured as each was
 * scored, except those in `skip`. `edit(week, matchups)` changes what Sleeper
 * serves for a week, and `rename` gives roster ids new names after week 15.
 * `schedule` serves and captures the whole regular season, not week 14 alone.
 */
async function build(task, week, options = {}) {
  const { lastPlace = TOTAL, length = 'short', scores = {}, meet = true, skip = [], settings = {}, recordOf, players = {}, schedule = false } = options;
  const { edit = (_, rows) => rows, rename = {}, brackets, lastScored = task === 'preview' ? week - 1 : week } = options;
  const byWeek = { ...SCORES, ...scores };
  const serve = (scoredWeek, names = {}) => {
    const served = brackets ?? bracketsAfter(Math.min(scoredWeek, 16) - 14, { meet });
    installFakeSleeper({ lastScoredLeg: scoredWeek, winnersBracket: served.winners, losersBracket: served.losers, settings, ...(recordOf ? { recordOf } : {}) });
    const base = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const asked = Number(/\/matchups\/(1[567])$/.exec(String(url))?.[1]);
      if (asked) {
        const played = asked <= scoredWeek || scores[asked] ? byWeek[asked] : Object.fromEntries(TEAMS.map((team) => [team.rosterId, 0]));
        return new Response(JSON.stringify(edit(asked, matchupsFor(asked, bracketsAfter(Math.min(asked, 17) - 15, { meet }), played))));
      }
      const regular = Number(/\/matchups\/([1-9]|1[0-4])$/.exec(String(url))?.[1]);
      if (schedule && regular) return new Response(JSON.stringify(edit(regular, regularWeek())));
      if (/\/players\/nfl$/.test(String(url))) return new Response(JSON.stringify(players));
      const response = await base(url);
      if (!/\/users$/.test(String(url))) return response;
      const users = await response.json();
      return new Response(JSON.stringify(users.map((user) => {
        const name = names[user.user_id.slice(1)];
        return name ? { ...user, metadata: { team_name: name } } : user;
      })));
    };
  };
  const config = folderWith(`SLEEPER_LEAGUE_ID=${LEAGUE.id}\nLEAGUE_FORMAT=redraft\n${lastPlace ? `LAST_PLACE=${lastPlace}\n` : ''}`);
  const assets = loadDiskAssets({ promptsDir: config.promptsDir });
  const store = createMemoryStore();
  const inputs = () => ({ ...config, playerCache: createMemoryPlayerCache() });
  for (let earlier = schedule ? 1 : 14; earlier < week; earlier += 1) {
    if (skip.includes(earlier) || earlier > lastScored) continue;
    serve(earlier, earlier > 15 ? rename : {});
    await captureWeek({ ...(await openLeague(inputs(), { store, assets })), week: earlier });
  }
  serve(lastScored, week > 15 || lastScored > 15 ? rename : {});
  const warnings = [];
  const edition = await prepareEdition({
    task,
    week,
    options: { length },
    settings: inputs(),
    store,
    assets,
    log: { say() {}, warn: (line) => warnings.push(line) },
  });
  return { ...edition, warnings: warnings.filter((line) => /LAST_PLACE/.test(line)) };
}

const battleOf = ({ context }) => context.lastPlaceBattle;
const totalsOf = (edition) => battleOf(edition).teams.map((team) => team.totalPoints);
const instructions = ({ prompt }) => prompt.slice(0, prompt.indexOf('# LEAGUE CONTEXT\n'));
const why = ({ context }, field) => context.unavailable.find((entry) => entry.field === field);
const BATTLE_RULE = /Two teams' total points decide last place in this league/;

/* ------------------------------------------------------- week by week */

test('previews of weeks 15, 16 and 17 total the weeks before their own, byes counted', async () => {
  const first = await build('preview', 15);
  assert.deepEqual(battleOf(first).teams, [
    { team: 'Kickoff Kings', seed: 11, totalPoints: null },
    { team: 'Hail Mary Heroes', seed: 12, totalPoints: null },
  ]);
  assert.deepEqual([battleOf(first).totalsThroughWeek, battleOf(first).behind, battleOf(first).margin], [null, null, null]);
  assert.match(battleOf(first).standing, /neither team has a total/);
  assert.equal(battleOf(first).stillToCome, 'Weeks 16–17 still count.');
  assert.equal(battleOf(first).meetThisWeek, false);
  assert.match(battleOf(first).note, /The league declared.*weeks 15–17.*Sleeper does not report it, and no game decides it/);

  const second = await build('preview', 16);
  assert.deepEqual(totalsOf(second), [85.4, 90.1]);
  assert.equal(battleOf(second).standing, 'Kickoff Kings is behind Hail Mary Heroes by 4.7 through week 15: 85.4 to 90.1.');
  assert.equal(
    battleOf(second).stillToCome,
    'To go ahead this week, Kickoff Kings has to outscore Hail Mary Heroes by more than 4.7. Week 17 still counts.',
  );

  const third = await build('preview', 17);
  assert.deepEqual(totalsOf(third), [155.65, 161.6]);
  assert.match(battleOf(third).stillToCome, /last week that counts\. To avoid finishing last, Kickoff Kings .* more than 5\.95; by exactly 5\.95, the totals end level/);
  assert.equal(battleOf(third).meetThisWeek, true);
  for (const edition of [first, second, third]) {
    assert.deepEqual(edition.warnings, []);
    assert.doesNotMatch(battleOf(edition).standing, /finished last/);
    assert.doesNotMatch(JSON.stringify(battleOf(edition)), /rosterId/);
  }
});

test('recaps of weeks 15, 16 and 17 total through their own week, and only the last names who finished last', async () => {
  const first = await build('recap', 15);
  assert.deepEqual(battleOf(first).teams, [
    { team: 'Kickoff Kings', seed: 11, totalPoints: 85.4, pointsThisWeek: 85.4 },
    { team: 'Hail Mary Heroes', seed: 12, totalPoints: 90.1, pointsThisWeek: 90.1 },
  ]);
  assert.equal(battleOf(first).stillToCome, 'Weeks 16–17 still count.');

  const second = await build('recap', 16);
  assert.deepEqual(totalsOf(second), [155.65, 161.6]);
  assert.equal(battleOf(second).stillToCome, 'Week 17 still counts.');
  assert.doesNotMatch(battleOf(second).standing, /finished last/);

  const third = await build('recap', 17);
  assert.deepEqual(totalsOf(third), [251.15, 252.1]);
  // Kickoff Kings won the week 17 game (95.5 to 90.5) and still finished last.
  assert.equal(
    battleOf(third).standing,
    'Kickoff Kings finished last: 251.15 points over weeks 15–17, 0.95 fewer than the 252.1 of Hail Mary Heroes.',
  );
  assert.equal('stillToCome' in battleOf(third), false);
  assert.equal(battleOf(third).meetThisWeek, true);
  for (const edition of [first, second, third]) assert.deepEqual(edition.warnings, []);
});

test('in the last week the two may not meet, and the battle is the same', async () => {
  const preview = await build('preview', 17, { meet: false });
  const recap = await build('recap', 17, { meet: false });
  assert.equal(battleOf(preview).meetThisWeek, false);
  assert.equal(battleOf(recap).meetThisWeek, false);
  assert.deepEqual(totalsOf(recap), [251.15, 252.1]);
});

/* ------------------------------------------------------ what is not known */

test('a week that is not on file gives no totals, and names the week to save', async () => {
  const preview = await build('preview', 17, { skip: [15] });
  assert.deepEqual(totalsOf(preview), [null, null]);
  assert.equal(battleOf(preview).behind, null);
  assert.match(battleOf(preview).standing, /not known: a score from week 15 is missing/);
  assert.equal(battleOf(preview).stillToCome, 'This is the last week that counts.');
  assert.equal(preview.warnings.length, 1);
  assert.match(preview.warnings[0], /week 15 are not on file.*fetch.* --week 15/);
});

test('a score Sleeper did not report is never 0: neither team has a total', async () => {
  const scores = { 15: { ...SCORES[15], 6: null } };
  for (const [task, week] of [['preview', 16], ['recap', 15], ['recap', 17]]) {
    const edition = await build(task, week, { scores });
    assert.deepEqual(totalsOf(edition), [null, null], `${task} ${week}`);
    assert.match(battleOf(edition).standing, /week 15 is missing\. Give no total/);
    assert.match(edition.warnings[0], /week 15 has no reported score for Kickoff Kings/);
  }
});

test('a team left out of the week altogether has no score either', async () => {
  const edit = (week, rows) => (week === 16 ? rows.filter((row) => row.roster_id !== 10) : rows);
  const recap = await build('recap', 16, { edit });
  assert.deepEqual(totalsOf(recap), [null, null]);
  assert.match(recap.warnings[0], /week 16 has no reported score for Hail Mary Heroes/);
});

test('level totals name nobody, before the end or at it', async () => {
  const level = { 17: { ...SCORES[17], 6: 96.45 } };
  const recap = await build('recap', 17, { scores: level });
  assert.deepEqual(totalsOf(recap), [252.1, 252.1]);
  assert.deepEqual([battleOf(recap).behind, battleOf(recap).margin], [null, 0]);
  assert.equal(
    battleOf(recap).standing,
    'The totals ended level at 252.1, so nobody has finished last. How the league breaks that tie is not known.',
  );
  const preview = await build('preview', 17, { scores: { 16: { ...SCORES[16], 6: 76.2 } } });
  assert.equal(battleOf(preview).standing, 'The two are level at 161.6 through week 16.');
  assert.match(battleOf(preview).stillToCome, /whichever of the two scores less finishes last/);
});

test('an unfinished last week gives the totals so far, and nobody has finished last', async () => {
  const recap = await build('recap', 17, { lastScored: 16, scores: { 17: SCORES[17] } });
  assert.deepEqual(totalsOf(recap), [251.15, 252.1]);
  assert.match(battleOf(recap).standing, /Week 17 is not final, so these are the totals so far and nobody has finished last/);
  assert.equal(battleOf(recap).stillToCome, 'Week 17 has to be scored before anyone finishes last.');
});

test('a preview built before last week is scored has no totals', async () => {
  const preview = await build('preview', 16, { lastScored: 14, scores: { 15: SCORES[15] } });
  assert.deepEqual(totalsOf(preview), [null, null]);
  assert.match(preview.warnings[0], /week 15 is not scored yet/);
});

test('seeds that cannot be trusted give no battle, and the context says why', async () => {
  const edition = await build('recap', 16, { recordOf: (team) => ({ ...team.record, wins: team.record.wins + 1 }) });
  assert.equal('lastPlaceBattle' in edition.context, false);
  assert.match(why(edition, 'lastPlaceBattle').why, /record counts more than the 14 regular-season games/);
  assert.match(why(edition, 'lastPlaceBattle').instruction, /Say nothing about last place/);
  assert.doesNotMatch(instructions(edition), BATTLE_RULE);
  assert.match(edition.warnings[0], /this edition says nothing about it/);
});

test('a bracket that cannot be read gives no battle, and a regular-season week has none to report', async () => {
  const twoWeeks = await build('preview', 16, { settings: { playoff_round_type: 1 } });
  assert.match(why(twoWeeks, 'lastPlaceBattle').why, /rounds are not one week each/);
  const regular = await build('recap', 14, { lastScored: 14 });
  assert.equal('lastPlaceBattle' in regular.context, false);
  assert.equal(why(regular, 'lastPlaceBattle'), undefined);
  assert.deepEqual(regular.warnings, []);
});

test('an ESPN playoff week has no battle, and says that its brackets are not read', async () => {
  const fake = createFakeEspnFetch();
  globalThis.fetch = async (...args) => {
    const response = await fake(...args);
    const text = await response.text();
    return new Response(text.replace(/"matchupPeriodCount":\s*13/g, `"matchupPeriodCount":${SCORED_WEEK - 1}`), { status: response.status });
  };
  const config = folderWith(
    `LEAGUE_PROVIDER=espn\nESPN_ROUTE=fetch\nESPN_LEAGUE_ID=${PUBLIC_LEAGUE_ID}\nLEAGUE_SEASON=${SEASON}\nLEAGUE_FORMAT=redraft\nLAST_PLACE=${TOTAL}\n`,
  );
  const edition = await prepareEdition({
    task: 'recap',
    week: SCORED_WEEK,
    options: {},
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store: createMemoryStore(),
    assets: loadDiskAssets({ promptsDir: config.promptsDir }),
    surface: 'cli',
  });
  assert.equal(edition.league.playoffWeekStart, SCORED_WEEK);
  assert.equal('lastPlaceBattle' in edition.context, false);
  assert.match(why(edition, 'lastPlaceBattle').why, /ESPN's playoff brackets are not read/);
});

/* ------------------------------------------------- other kinds of league */

test('a 14-team league: the 13th and 14th', () => {
  const extra = [
    { ...TEAMS[9], rosterId: 13, name: 'Fourth And Long', record: { wins: 1, losses: 13, ties: 0 } },
    { ...TEAMS[9], rosterId: 14, name: 'Garbage Time', record: { wins: 0, losses: 14, ties: 0 } },
  ];
  const bracket = bracketWeek({
    brackets: normalizeBrackets({ winnersBracket: WINNERS_BRACKET, losersBracket: null }),
    league: LEAGUE,
    week: 15,
    teams: [...extra, ...TEAMS],
    lastPlace: TOTAL,
  });
  assert.deepEqual(bracket.bottomTwo.teams, [
    { rosterId: 13, name: 'Fourth And Long', seed: 13 },
    { rosterId: 14, name: 'Garbage Time', seed: 14 },
  ]);
  const weeks = [{ week: 15, rosters: [{ rosterId: 13, points: 70.1 }, { rosterId: 14, points: 80.2 }] }];
  const battle = lastPlaceBattle({ league: LEAGUE, bracket, throughWeek: 15, weeks, final: true });
  assert.deepEqual([battle.fromWeek, battle.toWeek, battle.behindRosterId, battle.margin, battle.decided], [15, 17, 13, 10.1, false]);
});

test('best ball: an unsettled week counts each best lineup so far, never the placeholder score', async () => {
  const players = { p6: { full_name: 'Pat Placeholder', position: 'QB', team: 'KC' }, p10: { full_name: 'Sam Sample', position: 'QB', team: 'BUF' } };
  // Sleeper's own `points` is a placeholder until the week settles.
  const edit = (week, rows) =>
    rows.map((row) => {
      const points = { 6: 20.5, 10: 12.25 }[row.roster_id];
      if (week !== 16 || points === undefined) return row;
      const id = `p${row.roster_id}`;
      return { ...row, points: 0, players: [id], players_points: { [id]: points } };
    });
  const options = { settings: { best_ball: 1 }, players, edit, scores: { 16: SCORES[16] } };
  const recap = await build('recap', 16, { ...options, lastScored: 15 });
  assert.ok(recap.context.weekNotFinal);
  assert.deepEqual(totalsOf(recap), [105.9, 102.35]);
  assert.match(battleOf(recap).standing, /totals so far/);
  assert.deepEqual(totalsOf(await build('recap', 17, { settings: { best_ball: 1 } })), [251.15, 252.1]);
});

test('a rename between the weeks keeps the total, and a catch-up uses its own week and names', async () => {
  const rename = { 6: 'Punting On Purpose' };
  const now = await build('recap', 16, { rename });
  assert.deepEqual(battleOf(now).teams.map((team) => [team.team, team.totalPoints]), [['Punting On Purpose', 155.65], ['Hail Mary Heroes', 161.6]]);
  // Week 15 built once week 16 is scored.
  const past = await build('recap', 15, { rename, lastScored: 16, schedule: true });
  assert.ok(past.context.writtenAfterTheFact);
  assert.deepEqual(battleOf(past).teams.map((team) => [team.team, team.totalPoints]), [['Kickoff Kings', 85.4], ['Hail Mary Heroes', 90.1]]);
  assert.equal(battleOf(past).totalsThroughWeek, 15);
  // With a regular-season week the records cannot count (a median result needs every score), the seeds are not known either.
  const settings = { league_average_match: 1 };
  const edit = (week, rows) => (week === 5 ? rows.map((row) => (row.roster_id === 6 ? { ...row, points: null } : row)) : rows);
  const partial = await build('recap', 15, { lastScored: 16, schedule: true, settings, edit });
  assert.equal('lastPlaceBattle' in partial.context, false);
  assert.match(why(partial, 'lastPlaceBattle').why, /leave out week 5, so the final seeds are not known/);
});

test('two teams with one name are told apart by seed', async () => {
  const recap = await build('recap', 16, { rename: { 6: 'Same Name', 10: 'Same Name' } });
  assert.match(battleOf(recap).standing, /^Same Name \(seed 11\) is behind Same Name \(seed 12\) by 5\.95/);
});

/* ------------------------------------------------------------ the prompts */

test('the prompts follow the battle at both lengths, and keep the rest of the losers-bracket rule', async () => {
  for (const task of ['preview', 'recap']) {
    for (const length of ['short', 'full']) {
      const edition = await build(task, 16, { length });
      const text = instructions(edition);
      assert.match(text, BATTLE_RULE);
      assert.match(text, /`LAST-PLACE BATTLE` and nothing else/);
      assert.match(text, /consolation bracket or a toilet bowl/);
      assert.doesNotMatch(text, /or to avoid last place|or what any team plays\s+for next/);
      assert.match(why(edition, 'losersBracketStakes').why, /none of them decides last place/);
      assert.ok(edition.context.bracket.unknowns.some((line) => /No losers-bracket game decides last place/.test(line)));
      const games = edition.context.upcomingMatchups ?? edition.context.thisWeek.games;
      assert.ok(games.filter((game) => game.bracket === 'losers').every((game) => game.stakes === 'unknown'));
    }
  }
});

test('off, or with a losers-bracket value, there is no battle at either length', async () => {
  for (const task of ['preview', 'recap']) {
    for (const length of ['short', 'full']) {
      for (const lastPlace of [null, LOWER, HIGHER]) {
        const edition = await build(task, 17, { length, lastPlace });
        assert.doesNotMatch(edition.prompt, /lastPlaceBattle|LAST-PLACE BATTLE|total points decide last place/i);
        assert.ok(!edition.context.bracket.unknowns.some((line) => /two teams' total points/.test(line)));
      }
      const [on, off] = [await build(task, 17, { length }), await build(task, 17, { length, lastPlace: null })];
      assert.notEqual(on.cardFacts.lastPlaceBattle, null);
      assert.deepEqual({ ...on.cardFacts, lastPlaceBattle: null }, off.cardFacts);
    }
  }
});

const GAME_POST = {
  preview: ([a, b]) => `WEEK 16 PREVIEW • 2/9\n\n${a.team}\nvs.\n${b.team}\n\nOne of them must win.\n\nWATCH: Nobody\n\nPREDICTION: ${a.team} 110, ${b.team} 90`,
  recap: ([a, b]) => `WEEK 16 RECAP • 2/9\n\n${a.team} 110\n${b.team} 90\n\nHEADLINE: Done\n\nIt was close.\n\nVERDICT: Fine.`,
};
const AWARDS_POST = 'WEEK 16 RECAP • 8/9\n\nAWARDS\n\nEveryone gets one.\n\nVERDICT: Fine.';
/** An invented reply to an edition: its opening and one post for each game. */
const postsFor = (task, cardFacts, headline = 'Two weeks left') => [
  `WEEK 16 ${task.toUpperCase()} • 1/9\n\nHEADLINE: ${headline}\n\nHere we go.`,
  ...cardFacts.games.map((game) => GAME_POST[task](game.teams)),
];
const cardsFor = (task, { context, cardFacts }, posts) => replyCards(posts.join('\n\n%%%\n\n'), { task, context, cardFacts });

test("the battle's own post makes no card and no note", async () => {
  const battlePost = (n, title) =>
    `WEEK 16 ${title} • ${n}/9\n\nLAST-PLACE BATTLE\n\nKickoff Kings 85.4, Hail Mary Heroes 90.1. The league adds up both teams' points over ` +
    'weeks 15–17, and the lower total finishes last. Kickoff Kings is behind by 4.7.';
  for (const task of ['preview', 'recap']) {
    const edition = await build(task, 16);
    const title = task.toUpperCase();
    const posts = postsFor(task, edition.cardFacts);
    const read = (all) => cardsFor(task, edition, all);
    const without = read(posts);
    const withBattle = read([...posts, battlePost(8, title)]);
    assert.ok(without.cards.length > 1, task);
    assert.deepEqual(withBattle, without, task);
  }
});

/* -------------------------------------------------------- the cover cards */

/** The cards an invented reply to an edition makes, awards card included. */
const cardsOf = (task, edition) => {
  const posts = [...postsFor(task, edition.cardFacts), ...(task === 'recap' ? [AWARDS_POST] : [])];
  return cardsFor(task, edition, posts).cards;
};

/** The battle on an edition's cover, checked against the prompt of the same edition. */
async function coverBattle(task, week, options) {
  const edition = await build(task, week, options);
  const [cover] = cardsOf(task, edition);
  assert.equal(cover.kind, `${task}-cover`);
  assert.equal(Object.keys(cover).at(-1), 'lastPlaceBattle');
  const battle = cover.lastPlaceBattle;
  const told = battleOf(edition);
  assert.equal(battle === null, told === undefined, 'a card has a battle when its prompt does');
  if (battle) {
    assert.deepEqual(battle.teams.map((team) => [team.team, team.seed, team.points]), told.teams.map((team) => [team.team, team.seed, team.totalPoints]));
    assert.deepEqual([battle.throughWeek, battle.margin], [told.totalsThroughWeek, told.margin]);
    assert.equal(battle.decided, /finished last:|ended level/.test(told.standing));
  }
  return battle;
}

const battleCard = (throughWeek, [a, b], rest = {}) => ({
  fromWeek: 15,
  toWeek: 17,
  throughWeek,
  decided: false,
  behindRosterId: null,
  margin: null,
  ...rest,
  teams: [
    { rosterId: 6, team: 'Kickoff Kings', seed: 11, points: a },
    { rosterId: 10, team: 'Hail Mary Heroes', seed: 12, points: b },
  ],
});

test('covers: previews of the three weeks carry the totals before their own week, a bye week counted', async () => {
  assert.deepEqual(await coverBattle('preview', 15), battleCard(null, [null, null]));
  // Both teams had a bye in week 15.
  assert.deepEqual(await coverBattle('preview', 16), battleCard(15, [85.4, 90.1], { behindRosterId: 6, margin: 4.7 }));
  assert.deepEqual(await coverBattle('preview', 17), battleCard(16, [155.65, 161.6], { behindRosterId: 6, margin: 5.95 }));
});

test('covers: recaps of the three weeks count their own, and only the last is decided', async () => {
  assert.deepEqual(await coverBattle('recap', 15), battleCard(15, [85.4, 90.1], { behindRosterId: 6, margin: 4.7 }));
  assert.deepEqual(await coverBattle('recap', 16), battleCard(16, [155.65, 161.6], { behindRosterId: 6, margin: 5.95 }));
  assert.deepEqual(await coverBattle('recap', 17), battleCard(17, [251.15, 252.1], { decided: true, behindRosterId: 6, margin: 0.95 }));
});

test('covers: a missing week or score gives no total and decides nothing', async () => {
  assert.deepEqual(await coverBattle('preview', 17, { skip: [15] }), battleCard(16, [null, null]));
  const scores = { 15: { ...SCORES[15], 6: null } };
  assert.deepEqual(await coverBattle('recap', 17, { scores }), battleCard(17, [null, null]));
});

test('covers: level totals name nobody, before the end or at it', async () => {
  const before = await coverBattle('preview', 17, { scores: { 16: { ...SCORES[16], 6: 76.2 } } });
  assert.deepEqual(before, battleCard(16, [161.6, 161.6], { margin: 0 }));
  const after = await coverBattle('recap', 17, { scores: { 17: { ...SCORES[17], 6: 96.45 } } });
  assert.deepEqual(after, battleCard(17, [252.1, 252.1], { decided: true, margin: 0 }));
});

test('covers: an unfinished last week has the totals so far, and is not decided', async () => {
  const options = { lastScored: 16, scores: { 17: SCORES[17] } };
  assert.equal((await build('recap', 17, options)).cardFacts.notFinal, true);
  assert.deepEqual(await coverBattle('recap', 17, options), battleCard(17, [251.15, 252.1], { behindRosterId: 6, margin: 0.95 }));
});

test('a recap of a week with no scores yet has no totals: 0 is not a score', async () => {
  const none = Object.fromEntries(TEAMS.map((team) => [team.rosterId, 0]));
  for (const week of [15, 17]) {
    const options = { lastScored: week - 1, scores: { [week]: none } };
    assert.deepEqual(await coverBattle('recap', week, options), battleCard(week, [null, null]));
    const { warnings } = await build('recap', week, options);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], new RegExp(`week ${week} is not scored yet`));
  }
});

test('covers: two teams with one name are told apart by roster id', async () => {
  const battle = await coverBattle('recap', 16, { rename: { 6: 'Same Name', 10: 'Same Name' } });
  assert.deepEqual(battle.teams.map((team) => [team.rosterId, team.team, team.seed]), [[6, 'Same Name', 11], [10, 'Same Name', 12]]);
  assert.equal(battle.behindRosterId, 6);
});

test('covers: no battle is null, with the key still there', async () => {
  for (const task of ['preview', 'recap']) {
    for (const lastPlace of [null, LOWER, HIGHER]) assert.equal(await coverBattle(task, 17, { lastPlace }), null);
    assert.equal(await coverBattle(task, 14, { lastScored: task === 'preview' ? 13 : 14 }), null, 'a regular-season week');
    assert.equal(await coverBattle(task, 16, { settings: { playoff_round_type: 1 } }), null, 'a bracket that cannot be read');
    const recordOf = (team) => ({ ...team.record, wins: team.record.wins + 1 });
    assert.equal(await coverBattle(task, 16, { recordOf }), null, 'seeds that cannot be read');
  }
});

test('the battle changes no other card, field or note, and labels no losers-bracket game', async () => {
  for (const [task, week] of [['preview', 17], ['recap', 16], ['recap', 17]]) {
    const [on, off] = [await build(task, week), await build(task, week, { lastPlace: null })];
    const [with_, without] = [on, off].map((edition) => cardsFor(task, edition, [...postsFor(task, edition.cardFacts), AWARDS_POST]));
    assert.deepEqual(with_.notes, without.notes);
    const [cover, ...rest] = with_.cards;
    assert.deepEqual({ ...cover, lastPlaceBattle: null }, without.cards[0]);
    assert.deepEqual(rest, without.cards.slice(1));

    // Facts an earlier build saved have no such key.
    const { lastPlaceBattle: battle, ...saved } = on.cardFacts;
    assert.notEqual(battle, null);
    assert.deepEqual(cardsFor(task, { ...on, cardFacts: saved }, [...postsFor(task, saved), AWARDS_POST]), without);

    // Kickoff Kings and Hail Mary Heroes meet in week 17.
    const games = task === 'preview' ? cover.games : (rest.at(-1).nextRound?.games ?? []);
    const losers = games.filter((game) => game.bracket === 'losers');
    if (week === 17 && task === 'recap') continue;
    assert.ok(losers.some((game) => game.teams.every((team) => [6, 10].includes(team.rosterId))));
    assert.ok(losers.every((game) => game.label === null));
  }
});

test("preview cover: the contract's sample with a battle", async () => {
  const sample = contractSample('### preview-cover with a last-place battle');
  const edition = await build('preview', 17);
  const { cards } = cardsFor('preview', edition, postsFor('preview', edition.cardFacts, sample.headline));
  assert.deepEqual(cards[0], sample);
});
