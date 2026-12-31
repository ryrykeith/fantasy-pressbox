/**
 * A league that declared its losers bracket decides last place (LAST_PLACE):
 * which game that is, what previews, recaps and cards say about it, and that
 * nothing is said without the setting. The league is made up
 * (tests/fixtures/playoff-league.mjs); nothing reaches the network.
 */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { bracketWeek } from '../src/analysis/bracket.mjs';
import { lastPlaceGame } from '../src/analysis/lastPlaceGame.mjs';
import { loadConfig, loadDiskAssets } from '../src/config.mjs';
import { prepareEdition } from '../src/edition.mjs';
import { createMemoryPlayerCache } from '../src/playerCache.mjs';
import { replyCards } from '../src/replyCards.mjs';
import { LAST_PLACE_VALUES } from '../src/settings.mjs';
import { normalizeBrackets } from '../src/sleeper/normalize.mjs';
import { createMemoryStore } from '../src/storeCore.mjs';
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

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

const copy = (rows) => rows.map((row) => ({ ...row }));
const set = (rows, match, fields) => Object.assign(rows.find((row) => row.m === match), fields);
const losersRows = (rows) => normalizeBrackets({ winnersBracket: null, losersBracket: rows }).losers;

/* ------------------------------------------------------------- which game */

/**
 * Eight teams in the losers bracket, as a 14-team league with six playoff
 * teams would have. No such bracket has been seen: this shape is an assumption,
 * the 12-team one with a round-1 game in place of each bye.
 */
const EIGHT_TEAMS = [
  { r: 1, m: 1, t1: 1, t2: 2 },
  { r: 1, m: 2, t1: 3, t2: 4 },
  { r: 1, m: 3, t1: 5, t2: 6 },
  { r: 1, m: 4, t1: 7, t2: 8 },
  { r: 2, m: 5, t1_from: { w: 1 }, t2_from: { w: 2 } },
  { r: 2, m: 6, t1_from: { w: 3 }, t2_from: { w: 4 } },
  { r: 2, m: 7, t1_from: { l: 1 }, t2_from: { l: 2 } },
  { r: 2, m: 8, t1_from: { l: 3 }, t2_from: { l: 4 } },
  { r: 3, m: 9, t1_from: { w: 5 }, t2_from: { w: 6 }, p: 1 },
  { r: 3, m: 10, t1_from: { l: 5 }, t2_from: { l: 6 }, p: 3 },
  { r: 3, m: 11, t1_from: { w: 7 }, t2_from: { w: 8 }, p: 5 },
  { r: 3, m: 12, t1_from: { l: 7 }, t2_from: { l: 8 }, p: 7 },
];

const road = (rows, lastPlace) => {
  const found = lastPlaceGame(losersRows(rows), lastPlace);
  return found && { match: found.match, on: [...found.leadsTo.keys()].sort((a, b) => a - b) };
};

test('the deciding game comes from the shape and the declared direction', () => {
  assert.deepEqual(road(LOSERS_BRACKET, LOWER), { match: 6, on: [1, 2, 3, 4] });
  assert.deepEqual(road(LOSERS_BRACKET, HIGHER), { match: 5, on: [1, 2] });
  assert.deepEqual(road(EIGHT_TEAMS, LOWER), { match: 9, on: [1, 2, 3, 4, 5, 6] });
  assert.deepEqual(road(EIGHT_TEAMS, HIGHER), { match: 12, on: [1, 2, 3, 4, 7, 8] });
  for (const off of [null, TOTAL]) assert.equal(road(LOSERS_BRACKET, off), null);
});

test("a row's w and l never change which game it is", () => {
  const played = copy(LOSERS_BRACKET).map((row) => ({ ...row, w: 5, l: 8 }));
  const swapped = played.map((row) => ({ ...row, w: row.l, l: row.w }));
  for (const value of [LOWER, HIGHER]) {
    assert.deepEqual(road(played, value), road(LOSERS_BRACKET, value));
    assert.deepEqual(road(swapped, value), road(LOSERS_BRACKET, value));
  }
});

test('with p missing, or a shape that does not fit, there is no last-place game', () => {
  const noPlaces = LOSERS_BRACKET.map(({ p, ...row }) => row);
  // Without the lowest place's p, the next one up is not taken for it.
  const noFifth = copy(LOSERS_BRACKET);
  set(noFifth, 5, { p: undefined });
  const earlyFinal = copy(LOSERS_BRACKET);
  set(earlyFinal, 6, { r: 2 });
  const crossed = copy(LOSERS_BRACKET);
  set(crossed, 6, { t1_from: { l: 3 } });
  const twice = copy(LOSERS_BRACKET);
  set(twice, 7, { p: 1 });
  assert.equal(road(noPlaces, LOWER), null);
  assert.equal(road(noPlaces, HIGHER), null);
  assert.equal(road(noFifth, HIGHER), null);
  for (const rows of [earlyFinal, crossed, twice, []]) assert.equal(road(rows, LOWER), null);
  assert.equal(lastPlaceGame(null, LOWER), null);
});

test('a team with a bye straight into the last-place game waits for it by name', () => {
  // Three teams: one waits while the other two play.
  const losers = [
    { r: 1, m: 1, t1: 5, t2: 8 },
    { r: 2, m: 2, t1: 10, t2: null, t2_from: { w: 1 }, p: 1 },
  ];
  const week = bracketWeek({
    brackets: normalizeBrackets({ winnersBracket: WINNERS_BRACKET, losersBracket: losers }),
    league: LEAGUE,
    week: 15,
    teams: TEAMS,
    lastPlace: LOWER,
  });
  assert.equal(week.byes.find((bye) => bye.rosterId === 10).label, 'last place');
});

/* ----------------------------------------------------- through the editions */

/** Both brackets after round 2; `other` fills the losers bracket as if the higher scorer moved on. */
function afterRound2() {
  const { winners, losers } = bracketsAfterRound1();
  set(winners, 3, { w: 7, l: 4 });
  set(winners, 4, { w: 2, l: 9 });
  set(winners, 5, { w: 1, l: 11 });
  set(winners, 6, { t1: 7, t2: 2 });
  set(winners, 7, { t1: 4, t2: 9 });
  return { winners, losers };
}

/**
 * Losers-bracket weeks where the lower scorer takes the `w` slot, as in both
 * leagues observed, or the `l` slot. Week 15: The Waiver Wire (8) and Lowered
 * Expectations (3) score less.
 */
function season({ lowerIn = 'w', through = 15 } = {}) {
  const { winners, losers } = through === 15 ? bracketsAfterRound1() : afterRound2();
  const lowerMovesOn = lowerIn === 'w';
  const [w1, l1] = lowerMovesOn ? [8, 5] : [5, 8];
  const [w2, l2] = lowerMovesOn ? [3, 12] : [12, 3];
  set(losers, 1, { w: w1, l: l1 });
  set(losers, 2, { w: w2, l: l2 });
  set(losers, 3, { t2: w1 });
  set(losers, 4, { t2: w2 });
  set(losers, 5, { t1: l1, t2: l2 });
  if (through > 15) {
    // Week 16: the bye teams (10 and 6) score less than whoever they meet.
    set(losers, 6, { t1: lowerMovesOn ? 10 : w1, t2: lowerMovesOn ? 6 : w2 });
    set(losers, 7, { t1: lowerMovesOn ? w1 : 10, t2: lowerMovesOn ? w2 : 6 });
  }
  return { winners, losers };
}

const WEEK_16_SCORES = { 7: 130, 4: 110, 2: 128, 9: 101, 1: 99, 11: 88, 10: 71.5, 6: 70.25, 8: 92, 3: 95, 5: 104, 12: 91.75 };
const WEEK_17_SCORES = { 7: 140, 2: 120, 4: 111, 9: 115, 10: 90.5, 6: 95.5, 8: 101, 3: 99, 5: 98, 12: 97 };

/** Week's matchups from its bracket rows: winners matches 1 to 7, losers 11 to 17. */
function matchupsFor(round, { winners, losers }, scores) {
  const paired = new Map();
  for (const [rows, base] of [[winners, 0], [losers, 10]]) {
    for (const row of rows.filter((entry) => entry.r === round)) {
      for (const id of [row.t1, row.t2]) paired.set(id, base + row.m);
    }
  }
  return TEAMS.map(({ rosterId }) => ({
    roster_id: rosterId,
    matchup_id: paired.get(rosterId) ?? null,
    points: rosterId in scores ? scores[rosterId] : 0,
    starters: [],
    starters_points: [],
    players: [],
    players_points: {},
  }));
}

async function build(task, week, { lastPlace = null, length = 'short', lastScored = week, brackets, scores = {}, format = 'sleeper' } = {}) {
  installFakeSleeper({ lastScoredLeg: lastScored, winnersBracket: brackets.winners, losersBracket: brackets.losers });
  const served = globalThis.fetch;
  const all = { 15: WEEK_15_SCORES, 16: WEEK_16_SCORES, 17: WEEK_17_SCORES, ...scores };
  globalThis.fetch = async (url) => {
    const asked = Number(/\/matchups\/(1[567])$/.exec(String(url))?.[1]);
    if (!asked) return served(url);
    const points = asked > lastScored && !scores[asked] ? {} : all[asked];
    const body = asked === 15 ? week15Matchups({ points: (id) => points[id] ?? 0 }) : matchupsFor(asked - 14, brackets, points);
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pressbox-last-place-game-')));
  folders.push(root);
  const setting = lastPlace ? `LAST_PLACE=${lastPlace}\n` : '';
  writeFileSync(join(root, '.env'), `SLEEPER_LEAGUE_ID=${LEAGUE.id}\nLEAGUE_FORMAT=redraft\n${setting}`);
  const config = loadConfig({ workspaceRoot: root, envPath: join(root, '.env') });
  const warnings = [];
  const assets = loadDiskAssets({ promptsDir: config.promptsDir });
  const store = createMemoryStore();
  // Earlier playoff weeks are on file, as they are for a league covered weekly.
  for (let earlier = 15; earlier < week; earlier += 1) {
    const rows = matchupsFor(earlier - 14, brackets, all[earlier]);
    store.saveRaw(LEAGUE.season, earlier, {
      provider: 'sleeper',
      week: earlier,
      matchups: earlier === 15 ? week15Matchups({ points: (id) => all[15][id] ?? 0 }) : rows,
      transactions: [],
      winnersBracket: brackets.winners,
      losersBracket: brackets.losers,
    });
  }
  const edition = await prepareEdition({
    task,
    week,
    options: { length, format },
    settings: { ...config, playerCache: createMemoryPlayerCache() },
    store,
    assets,
    log: { say() {}, warn: (line) => warnings.push(line) },
  });
  return { ...edition, warnings: warnings.filter((line) => /LAST_PLACE/.test(line)) };
}

const gamesOf = ({ context }) => context.upcomingMatchups ?? context.thisWeek.games;
const gameOf = (edition, name) => gamesOf(edition).find((game) => game.teams.some((side) => side.team === name));
const instructions = ({ prompt }) => prompt.slice(0, prompt.indexOf('# LEAGUE CONTEXT\n'));
const saysLastPlace = (text) => /last-place game|decides last place|lastPlaceGame/i.test(text);
const labelsOf = ({ cardFacts }) => cardFacts.gameLabels.filter(({ matchupId }) => matchupId > 10);

const TO_IT = 'The lower scorer goes on to the last-place game; the higher scorer does not.';
const TOWARD_IT = 'The lower scorer goes on toward the last-place game; the higher scorer does not.';
const DECIDES = 'Decides last place: the lower scorer finishes last.';

test('lower score advances: previews of weeks 15, 16 and 17', async () => {
  const first = await build('preview', 15, { lastPlace: LOWER, lastScored: 14, brackets: { winners: WINNERS_BRACKET, losers: LOSERS_BRACKET } });
  assert.equal(gameOf(first, 'Sack Lunch').stakes, TOWARD_IT);
  assert.equal(gameOf(first, 'Sack Lunch').round, 'losers bracket, round 1');

  const before = await build('preview', 16, { lastPlace: LOWER, lastScored: 15, brackets: season() });
  assert.equal(gameOf(before, 'Hail Mary Heroes').stakes, TO_IT);
  assert.equal(gameOf(before, 'Pick Six Appeal').stakes, 'unknown', 'the game for fifth does not lead there');
  assert.deepEqual(labelsOf(before), []);
  assert.deepEqual(before.warnings, []);

  for (const length of ['short', 'full']) {
    const last = await build('preview', 17, { lastPlace: LOWER, length, lastScored: 16, brackets: season({ through: 16 }) });
    const game = gameOf(last, 'Hail Mary Heroes');
    assert.deepEqual([game.bracket, game.round, game.stakes], ['losers', 'last-place game', DECIDES]);
    assert.equal(gameOf(last, 'The Waiver Wire').stakes, 'unknown');
    assert.deepEqual(labelsOf(last), [{ matchupId: 16, label: 'last place' }]);
    assert.match(last.context.lastPlaceGame.note, /The league declared.*scores less moves on.*Sleeper does not report it/);
    assert.match(instructions(last), /This league's losers bracket decides last place/);
    assert.doesNotMatch(instructions(last), /or to avoid last place/);
    const why = last.context.unavailable.find((entry) => entry.field === 'losersBracketStakes');
    assert.match(why.why, /the rule the league declared/);
    assert.match(why.instruction, /Never call the bracket a consolation bracket, a toilet bowl or a playoff, and invent no prize/);
    assert.deepEqual(last.warnings, []);
  }
});

test('lower score advances: recaps name who goes on, then who finished last', async () => {
  const first = await build('recap', 15, { lastPlace: LOWER, brackets: season() });
  assert.equal(gameOf(first, 'Sack Lunch').result, 'Lowered Expectations goes on toward the last-place game; Sack Lunch does not.');
  assert.ok(first.context.bracket.unknowns.some((line) => /the league declared that the team that scores less does/.test(line)));
  assert.ok(!first.context.bracket.unknowns.some((line) => /does not settle|neither winning nor losing/.test(line)));

  const before = await build('recap', 16, { lastPlace: LOWER, brackets: season({ through: 16 }) });
  assert.equal(gameOf(before, 'Hail Mary Heroes').stakes, TO_IT);
  assert.equal(gameOf(before, 'Hail Mary Heroes').result, 'Hail Mary Heroes goes on to the last-place game; The Waiver Wire does not.');
  assert.equal('result' in gameOf(before, 'Pick Six Appeal'), false);
  assert.deepEqual(before.context.bracket.nextRound.games.filter((game) => game.bracket === 'losers'), [
    { bracket: 'losers', round: 'last-place game', teams: ['Hail Mary Heroes', 'Kickoff Kings'] },
    { bracket: 'losers', round: 'losers bracket, round 3', teams: ['The Waiver Wire', 'Lowered Expectations'] },
  ]);
  assert.deepEqual(before.cardFacts.nextRound.games.filter((game) => game.bracket === 'losers').map((game) => game.label), ['last place', null]);

  for (const length of ['short', 'full']) {
    const last = await build('recap', 17, { lastPlace: LOWER, length, brackets: season({ through: 16 }) });
    const game = gameOf(last, 'Hail Mary Heroes');
    assert.deepEqual([game.round, game.stakes, game.result], ['last-place game', DECIDES, 'Hail Mary Heroes finished last.']);
    assert.match(instructions(last), /say who finished last from its `result`/);
    assert.doesNotMatch(instructions(last), /Their `stakes` is `unknown`/);
    assert.deepEqual(last.cardFacts.placings.map((entry) => entry.place), last.context.bracket.placings.map((entry) => entry.place));
    assert.deepEqual(last.warnings, []);
  }
});

test('higher score advances: the lowest-place game decides it, a week earlier', async () => {
  const brackets = season({ lowerIn: 'l' });
  const first = await build('recap', 15, { lastPlace: HIGHER, brackets });
  assert.equal(gameOf(first, 'Sack Lunch').stakes, TO_IT);
  assert.equal(gameOf(first, 'Sack Lunch').result, 'Lowered Expectations goes on to the last-place game; Sack Lunch does not.');
  assert.match(first.context.lastPlaceGame.note, /scores more moves on/);
  assert.deepEqual(first.warnings, []);

  const preview = await build('preview', 16, { lastPlace: HIGHER, lastScored: 15, brackets });
  assert.deepEqual([gameOf(preview, 'The Waiver Wire').round, gameOf(preview, 'The Waiver Wire').stakes], ['last-place game', DECIDES]);
  assert.equal(gameOf(preview, 'Hail Mary Heroes').stakes, 'unknown');
  assert.deepEqual(labelsOf(preview), [{ matchupId: 15, label: 'last place' }]);

  const recap = await build('recap', 16, { lastPlace: HIGHER, brackets: season({ lowerIn: 'l', through: 16 }) });
  assert.equal(gameOf(recap, 'The Waiver Wire').result, 'The Waiver Wire finished last.');

  // The week after, no game has to do with last place.
  const after = await build('preview', 17, { lastPlace: HIGHER, lastScored: 16, brackets: season({ lowerIn: 'l', through: 16 }) });
  assert.equal('lastPlaceGame' in after.context, false);
  assert.match(instructions(after), /or to avoid last place/);
});

test('a tie, a missing score and an unfinished week name nobody', async () => {
  const brackets = season({ through: 16 });
  const last = (points, extra = {}) =>
    build('recap', 17, { lastPlace: LOWER, brackets, scores: { 17: { ...WEEK_17_SCORES, ...points } }, ...extra });
  const said = async (edition) => gameOf(await edition, 'Hail Mary Heroes').result;
  assert.match(await said(last({ 10: 90, 6: 90 })), /^The game ended level, so who finished last is not known/);
  assert.match(await said(last({ 10: null })), /^A score is missing, so who finished last is not known/);
  assert.match(await said(last({}, { lastScored: 16 })), /^The week is not final, so who finished last is not known/);

  const tied = await build('recap', 16, { lastPlace: LOWER, brackets, scores: { 16: { ...WEEK_16_SCORES, 10: 92 } } });
  assert.match(gameOf(tied, 'Hail Mary Heroes').result, /who goes on to the last-place game is not known/);
});

test('a filled round that shows the other scorer moved on warns, and the declaration stands', async () => {
  // Sleeper moved the higher scorer on; the league declared the lower one.
  const recap = await build('recap', 15, { lastPlace: LOWER, brackets: season({ lowerIn: 'l' }) });
  assert.equal(recap.warnings.length, 1);
  assert.match(recap.warnings[0], /may be the wrong way round.*scores less moves on.*after week 15 Sleeper moved on a team that scored more/);
  assert.equal(gameOf(recap, 'Sack Lunch').stakes, TOWARD_IT);
  assert.match(gameOf(recap, 'Sack Lunch').result, /^The next round of Sleeper's bracket does not follow from these scores/);

  const preview = await build('preview', 17, { lastPlace: LOWER, lastScored: 16, brackets: season({ lowerIn: 'l', through: 16 }) });
  assert.equal(preview.warnings.length, 1);
  assert.equal(gamesOf(preview).find((game) => game.matchupId === 16).stakes, DECIDES);

  const higher = await build('recap', 15, { lastPlace: HIGHER, brackets: season() });
  assert.match(higher.warnings[0], /scores more moves on.*moved on a team that scored less/);

  // Sleeper's w alone, with nothing filled from it, says nothing.
  const unfilled = bracketsAfterRound1({ filled: false });
  assert.deepEqual((await build('recap', 15, { lastPlace: LOWER, brackets: unfilled })).warnings, []);
});

test('with p missing the edition is the one built without the setting, and the operator is told', async () => {
  const brackets = season({ through: 16 });
  brackets.losers = brackets.losers.map(({ p, ...row }) => row);
  const declared = await build('recap', 17, { lastPlace: LOWER, brackets });
  const off = await build('recap', 17, { brackets });
  assert.deepEqual({ ...declared.context, generatedAt: null }, { ...off.context, generatedAt: null });
  assert.deepEqual(declared.cardFacts, off.cardFacts);
  assert.match(declared.warnings[0], /does not show which game does/);
});

test('off, or with bottom-two-total-points, no game is called the last-place game at either length', async () => {
  const brackets = season({ through: 16 });
  for (const task of ['preview', 'recap']) {
    for (const length of ['short', 'full']) {
      const scored = task === 'preview' ? 16 : 17;
      const off = await build(task, 17, { length, lastScored: scored, brackets });
      const total = await build(task, 17, { length, lastPlace: TOTAL, lastScored: scored, brackets });
      assert.ok(!saysLastPlace(off.prompt), `${task} ${length}`);
      assert.deepEqual(labelsOf(off), []);
      // The two teams' totals decide it there (tests/last-place-battle.test.mjs), and no game does.
      assert.equal('lastPlaceGame' in total.context, false);
      assert.deepEqual(gamesOf(total), gamesOf(off));
      assert.deepEqual({ ...total.cardFacts, lastPlaceBattle: null }, off.cardFacts);
      assert.deepEqual(off.warnings, []);
    }
  }
});

test("the cards' label is last place for the deciding game only", async () => {
  const brackets = season({ through: 16 });
  const preview = await build('preview', 17, { lastPlace: LOWER, lastScored: 16, brackets });
  const [game] = gamesOf(preview);
  const [a, b] = game.teams.map((side) => side.team);
  const reply = [
    'WEEK 17 PREVIEW • 1/2\n\nHEADLINE: One game left',
    `WEEK 17 PREVIEW • 2/2\n\n#1 ${a.toUpperCase()} (1-0)\nvs.\n#2 ${b.toUpperCase()} (0-1)\n\nOne of them must win.\n\nWATCH: Nobody\n\nPREDICTION: ${a} 110, ${b} 90`,
  ].join('\n\n%%%\n\n');
  const { cards, notes } = replyCards(reply, { task: 'preview', context: preview.context, cardFacts: preview.cardFacts });
  const cover = cards.find((card) => card.kind === 'preview-cover');
  assert.ok(cover, JSON.stringify(notes));
  assert.deepEqual(
    cover.games.filter((entry) => entry.bracket === 'losers').map((entry) => [entry.matchupId, entry.label]),
    [[16, 'last place'], [17, null]],
  );
});
