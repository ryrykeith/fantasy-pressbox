/**
 * Recaps and rankings of a best ball league (docs/best-ball.md,
 * docs/editorial-model.md "Best ball"): nobody set a lineup, so no prompt asks
 * about one or offers an award for one, and every ranking says depth scores.
 *
 * Every name, ID and score here is invented.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildCardFacts } from '../src/cardFacts.mjs';
import { analyzeWeek } from '../src/analysis/week.mjs';
import { loadConfig } from '../src/config.mjs';
import { TASKS, buildContext, buildPrompt, systemPromptOnly, taskPromptOnly } from '../src/promptContext.mjs';
import { assets } from './fixtures/assets.mjs';

const SLOTS = ['QB', 'RB', 'WR', 'FLEX'];
const RECAPS = ['recap', 'chop-recap'];
const RANKINGS = ['rankings', 'preseason-rankings', 'postseason', 'survival-rankings', 'future-stock'];
const BEST_BALL = { bestBall: { note: 'x' } };

/** What a prompt says when it treats a lineup as something a manager got right or wrong. */
const LINEUP_JUDGED =
  /efficien|on the bench|rough bench|bench(ed|ing)\b|bench_?pain|malpractice|manager_?of_?(the_?)?week|potentialPoints|better\s+lineup|starting a\b|lineup choices|bad lineup/i;

/** An edition's instructions, system prompt included, on one line per paragraph's words. */
const instructions = (task, format, context) =>
  `${systemPromptOnly(format, { assets, context })}\n\n${taskPromptOnly(task, format, { assets, context })}`.replace(/\s+/g, ' ');

const formatsOf = (task) =>
  ['chop-recap', 'survival-rankings'].includes(task) ? ['guillotine'] : task === 'future-stock' ? ['dynasty'] : ['dynasty', 'redraft'];

function eachPrompt(tasks, check) {
  for (const task of tasks) {
    for (const format of formatsOf(task)) for (const length of ['short', 'full']) check({ task, format, length, name: `${task} ${format} ${length}` });
  }
}

/* ------------------------------------------------------- the instructions */

test('no recap or ranking of a best ball league asks about a lineup, in either length or format', () => {
  eachPrompt([...RECAPS, ...RANKINGS], ({ task, format, length, name }) => {
    assert.doesNotMatch(instructions(task, format, { length, ...BEST_BALL }), LINEUP_JUDGED, name);
  });
  // The pattern does catch what an ordinary league is asked.
  for (const task of RECAPS) assert.match(taskPromptOnly(task, formatsOf(task)[0], { assets, context: {} }), LINEUP_JUDGED, task);
});

test('a best ball recap says lineups set themselves, and what is fair instead', () => {
  eachPrompt(RECAPS, ({ task, format, length, name }) => {
    const text = instructions(task, format, { length, ...BEST_BALL });
    assert.match(text, /## Lineups set themselves/, name);
    assert.match(text, /none to praise, mock or second-guess/, name);
    assert.match(text, /fair to judge and to roast: the draft, the trades and the pickups/, name);
    assert.match(text, /`bestBenchPerformances` are the best scorers whose points did not count.*luck, or a deep roster/, name);
  });
});

test('every ranking of a best ball league says depth scores, and what the depth rating leaves out', () => {
  eachPrompt(RANKINGS, ({ task, format, length, name }) => {
    const text = instructions(task, format, { length, ...BEST_BALL });
    assert.match(text, /a deep roster scores, because the best of it counts each week/, name);
    // Survival rankings have no strength rating, nor has a redraft preseason.
    const rated = /`strength\.components`/.test(text);
    assert.equal(/`depth` measures something narrower.*It understates what depth is worth/.test(text), rated, name);
    assert.equal(rated, task !== 'survival-rankings' && !(task === 'preseason-rankings' && format === 'redraft'), name);
  });
});

test('no edition of a best ball league is told by the system prompt to roast a lineup', () => {
  const text = systemPromptOnly('redraft', { assets, context: BEST_BALL });
  assert.doesNotMatch(text, LINEUP_JUDGED);
  assert.match(text, /Lineups set themselves in this league/);
  const ordinary = systemPromptOnly('redraft', { assets });
  assert.match(ordinary, /- a manager leaving 32 points on the bench\n- a quarterback/);
  assert.match(ordinary, /Lineup choices, trades, draft picks/);
});

test('an ordinary league\'s instructions never mention best ball or an unsettled week', () => {
  for (const task of TASKS) {
    for (const format of ['dynasty', 'redraft', 'guillotine']) {
      for (const length of ['short', 'full']) {
        assert.doesNotMatch(instructions(task, format, { length }), /best ?ball|set themselves|not final|weekNotFinal/i, `${task} ${format}`);
      }
    }
  }
});

/* --------------------------------------------------------- built editions */

const TEAMS = ['Punt Intended', 'Bye Week Blues'].map((name, index) => ({
  rosterId: index + 1,
  name,
  manager: `manager${index + 1}`,
  ownerId: `owner${index + 1}`,
  record: { wins: 1, losses: 1, ties: 0 },
  playerIds: [],
  starterIds: [],
  reserveIds: [],
  taxiIds: [],
  seasonPointsFor: 200,
  seasonPointsAgainst: 190,
  seasonPotentialPoints: 230,
}));
const POINTS = [
  { 'QB Quinn Arms': 20, 'RB Dale Moss': 25, 'WR Wade Pike': 15, 'WR Cal Reed': 11, 'WR Wes Lane': 9 },
  { 'QB Ned Fields': 30, 'RB Abe Stone': 10, 'WR Gus Hart': 12, 'TE Tad Bloom': 8, 'QB Case Holt': 5 },
];

/** `'RB Dale Moss'` → a dictionary record; a leading `?` is no position on file. */
function playerOf(id) {
  const [position, ...name] = id.split(' ');
  return { id, name: name.join(' '), position: position === '?' ? null : position, team: 'BUF', injuryStatus: null };
}

function build(task, { bestBall = true, settled = true, points = POINTS, type = 'redraft', length = 'short' } = {}) {
  const config = loadConfig({ envPath: '/no/such/.env' });
  const league = {
    name: 'Invented League',
    season: '2026',
    status: 'in_season',
    bestBall,
    startingSlots: SLOTS,
    benchSlots: 2,
    taxiSlots: 0,
    playoffTeams: 2,
    playoffWeekStart: 15,
    lastScoredWeek: settled ? 4 : 3,
    format: { type, source: 'declared', declaredType: type, detectedType: 'redraft', scoring: {} },
  };
  const players = Object.fromEntries(points.flatMap((side) => Object.keys(side)).map((id) => [id, playerOf(id)]));
  // Starters are the first four: the best lineup, and the placeholder when unsettled.
  const rosters = points.map((side, index) => ({
    rosterId: index + 1,
    pairingKey: 1,
    playerIds: Object.keys(side),
    starterIds: Object.keys(side).slice(0, 4),
    starterPoints: Object.values(side).slice(0, 4),
    playerPoints: side,
    points: Object.values(side).slice(0, 4).reduce((sum, value) => sum + value, 0),
  }));
  const weekAnalysis = analyzeWeek({ league, teams: TEAMS, rosters, players, week: 4, settled });
  const shared = { task, config, league, teams: TEAMS, players, week: 4, weekAnalysis };
  const context = buildContext({ ...shared, length });
  return { context, prompt: buildPrompt({ task, context, assets }), cardFacts: buildCardFacts(shared) };
}

test('a built best ball recap or ranking holds no judged lineup, in its data either', () => {
  for (const [task, type] of [['recap', 'redraft'], ['chop-recap', 'guillotine'], ['rankings', 'redraft'], ['survival-rankings', 'guillotine']]) {
    const { context, prompt } = build(task, { type });
    assert.doesNotMatch(prompt, LINEUP_JUDGED, task);
    assert.match(context.bestBall.note, /Lineups set themselves/);
    assert.ok(!('weekNotFinal' in context), task);

    const ordinary = build(task, { type, bestBall: false });
    assert.ok(!('bestBall' in ordinary.context), task);
    assert.match(ordinary.prompt, LINEUP_JUDGED, task);
  }
});

test('awards for managing a lineup are not offered, and the others stay', () => {
  const LINEUP = ['manager_of_week', 'lineup_malpractice', 'bench_pain'];
  const offered = (task, options) => Object.keys(build(task, options).context.editorial.awards);
  const ordinary = offered('recap', { bestBall: false });
  for (const award of LINEUP) assert.ok(ordinary.includes(award), award);
  assert.deepEqual(offered('recap'), ordinary.filter((award) => !LINEUP.includes(award)));
  // A guillotine league drops the matchup awards as well.
  assert.deepEqual(offered('chop-recap', { type: 'guillotine' }), ['team_of_week', 'player_of_week', 'lowest_score']);
});

/* ------------------------------------------------------ an unsettled week */

test('a recap of a week that is not settled says scores and lineups can still change', () => {
  for (const [task, type] of [['recap', 'redraft'], ['chop-recap', 'guillotine']]) {
    for (const length of ['short', 'full']) {
      const { context, prompt } = build(task, { type, length, settled: false });
      assert.match(context.weekNotFinal.note, /Week 4 is not settled.*can still change/);
      assert.match(prompt, /`thisWeek` is not final \(`weekNotFinal`\)\. Every score and every\s+lineup in it can still change/);
      assert.doesNotMatch(prompt, /scores in `thisWeek` are final|has just been eliminated permanently/);
      assert.doesNotMatch(prompt, LINEUP_JUDGED);
    }
    assert.match(build(task, { type }).prompt, /The week is over and the scores in `thisWeek` are final/);
  }
});

test('with one team\'s score not known, its game has no winner, margin or top scorer', () => {
  const known = build('recap', { settled: false }).cardFacts.games[0];
  assert.deepEqual(known.topScorers.map((entry) => entry.player), ['Ned Fields']);

  const points = [{ ...POINTS[0], '? Al Nobody': 40 }, POINTS[1]];
  const { context, cardFacts } = build('recap', { settled: false, points });
  const [game] = cardFacts.games;
  assert.deepEqual([game.winnerRosterId, game.margin, game.tie, game.topScorers], [null, null, null, []]);
  assert.deepEqual(game.teams.map((side) => side.score), [null, 60]);
  assert.deepEqual(Object.keys(game), Object.keys(known));
  assert.match(context.thisWeek.games[0].teams[0].pointsUnavailable, /Al Nobody/);
});
