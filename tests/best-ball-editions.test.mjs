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

const TEAMS = ['Punt Intended', 'Bye Week Blues', 'Sack Lunch', 'Bench Mob'].map((name, index) => ({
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
    pairingKey: Math.floor(index / 2) + 1,
    playerIds: Object.keys(side),
    starterIds: Object.keys(side).slice(0, 4),
    starterPoints: Object.values(side).slice(0, 4),
    playerPoints: side,
    points: Object.values(side).slice(0, 4).reduce((sum, value) => sum + value, 0),
  }));
  const teams = TEAMS.slice(0, points.length);
  const weekAnalysis = analyzeWeek({ league, teams, rosters, players, week: 4, settled });
  // Week 4 is the week an edition is about, or for a preview the week before it.
  const weeks =
    task === 'preview'
      ? { week: 5, priorWeekAnalysis: weekAnalysis, upcomingAnalysis: analyzeWeek({ league, teams, rosters, players, week: 5 }) }
      : { week: 4, weekAnalysis };
  const shared = { task, config, league, teams, players, ...weeks };
  const context = buildContext({ ...shared, length });
  return { context, prompt: buildPrompt({ task, context, assets }), cardFacts: buildCardFacts(shared), weekAnalysis };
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

/** Every edition that judges a week, with the format it is built for. */
const JUDGES_A_WEEK = [
  ['recap', 'redraft'],
  ['recap', 'dynasty'],
  ['chop-recap', 'guillotine'],
  ['rankings', 'redraft'],
  ['rankings', 'dynasty'],
  ['survival-rankings', 'guillotine'],
  ['postseason', 'redraft'],
];
/** Four teams, two games: 71 to 60, then 50 to 45. */
const FOUR = [...POINTS, { 'QB Al One': 20, 'RB Al Two': 30 }, { 'QB Bo One': 25, 'RB Bo Two': 20 }];

/** What only a finished week may be told: a result, a graded pick, or a chop that is done. */
const FINISHED = new RegExp(
  [
    'final scores, winner first',
    'we went 4-2',
    'who won\\s+it',
    'If you picked this game wrong',
    'who advanced and who is out',
    'opens with the champion',
    'The season is over\\.',
    'result actually proved',
    'just went',
    'just chopped',
    'Name who went',
    'who went last week',
    'was not enough to survive',
    'The autopsy',
    "eliminated team's own week",
    'whether this chop was',
    '"(winner|loser|highestLosingScore)":',
  ].join('|'),
);

test('an edition of an unsettled week asks for no winner, loser or finished chop, in its words or its data', () => {
  for (const [task, type] of JUDGES_A_WEEK) {
    for (const length of ['short', 'full']) {
      const unsettled = build(task, { type, length, settled: false, points: FOUR });
      assert.doesNotMatch(unsettled.prompt, FINISHED, `${task} ${type} ${length}`);
      assert.match(unsettled.prompt, /`thisWeek` is not final \(`weekNotFinal`\)/, task);

      const settled = build(task, { type, length, points: FOUR });
      assert.match(settled.prompt, FINISHED, `${task} ${type} ${length}`);
      assert.doesNotMatch(settled.prompt, /weekNotFinal|"(leader|trailer|highestTrailingScore)":/, task);
    }
  }
});

test('an unsettled recap says who leads, with the picks and awards so far', () => {
  for (const length of ['short', 'full']) {
    const { prompt } = build('recap', { length, settled: false });
    assert.match(prompt, /scores so far, the leader first/);
    assert.match(prompt, /"4-2 so far"/);
    assert.match(prompt, /`actual_winner` is the team ahead so far, not a winner/);
    assert.match(prompt, /highest score that trails so far, never as a losing score/);
  }
  assert.match(build('recap', { settled: false }).prompt, /`HEADLINE:`, the body and `VERDICT:` all go by the scores so far/);
});

test('an unsettled week\'s games and awards name a leader and a trailer, and the analysis is left alone', () => {
  const unsettled = build('recap', { settled: false, points: FOUR });
  const settled = build('recap', { points: FOUR });
  const { games, awardFacts } = unsettled.context.thisWeek;
  assert.deepEqual(
    games.map(({ leader, trailer, margin }) => ({ leader, trailer, margin })),
    [
      { leader: 'Punt Intended', trailer: 'Bye Week Blues', margin: 11 },
      { leader: 'Sack Lunch', trailer: 'Bench Mob', margin: 5 },
    ],
  );
  assert.deepEqual(awardFacts.biggestBlowout, { leader: 'Punt Intended', trailer: 'Bye Week Blues', margin: 11 });
  assert.deepEqual(awardFacts.closestGame, { leader: 'Sack Lunch', trailer: 'Bench Mob', margin: 5 });
  assert.deepEqual(awardFacts.highestTrailingScore, { team: 'Bye Week Blues', points: 60 });

  // Settled, the same facts keep the names they always had, in the same order.
  assert.deepEqual(Object.keys(settled.context.thisWeek.games[0]), ['winner', 'loser', 'margin', 'teams']);
  assert.equal(settled.context.thisWeek.awardFacts, settled.weekAnalysis.awards);
  // The analysis and the image cards do not change with the words, except that
  // the card facts say the week is not final and nobody has lost yet.
  assert.equal(unsettled.weekAnalysis.games[0].winner, 'Punt Intended');
  assert.deepEqual(unsettled.weekAnalysis.awards, settled.weekAnalysis.awards);
  assert.ok(unsettled.cardFacts.awards.some((award) => award.key === 'highestTrailingScore'));
  assert.deepEqual(unsettled.cardFacts, {
    ...settled.cardFacts,
    notFinal: true,
    awards: settled.cardFacts.awards.map((award) =>
      award.key === 'highestLosingScore' ? { ...award, key: 'highestTrailingScore' } : award,
    ),
  });
});

test('level, or with a score not known, an unsettled game has no leader and no trailer', () => {
  const level = build('recap', { settled: false, points: [POINTS[0], { 'QB Ned Fields': 71 }] });
  const [tied] = level.context.thisWeek.games;
  assert.deepEqual([tied.leader, tied.trailer, tied.margin], [null, null, 0]);
  assert.deepEqual(level.context.thisWeek.awardFacts.biggestBlowout, { leader: null, trailer: null, margin: 0 });
  assert.equal(level.context.thisWeek.awardFacts.closestGame, null);

  const unknown = build('recap', { settled: false, points: [{ ...POINTS[0], '? Al Nobody': 40 }, POINTS[1]] });
  const [game] = unknown.context.thisWeek.games;
  assert.deepEqual([game.leader, game.trailer, game.margin], [null, null, null]);
  assert.deepEqual(unknown.context.thisWeek.awardFacts, {});
  for (const { prompt } of [level, unknown]) assert.doesNotMatch(prompt, FINISHED);
});

test('an unsettled guillotine week says "lowest so far", and a team is out only once its chop is recorded', () => {
  for (const task of ['chop-recap', 'survival-rankings']) {
    const { context, prompt } = build(task, { type: 'guillotine', settled: false, points: FOUR });
    assert.deepEqual(context.eliminationHistory, []);
    assert.equal(context.survivorCount, 4);
    assert.match(prompt, /lowest\s+so\s+far/);
    assert.match(prompt, /unless `eliminationHistory` has an entry for\s+(this week|it)/);
  }
});

test('a preview says when last week is not final, and gives it no winner or loser', () => {
  for (const length of ['short', 'full']) {
    const { context, prompt } = build('preview', { length, settled: false, points: FOUR });
    assert.match(context.previousWeekNotFinal.note, /Week 4 is not settled.*can still change/);
    assert.match(prompt, /## Last week is not final/);
    assert.match(prompt, /Say who led, never who won or lost/);
    assert.equal(context.previousWeek.games[0].leader, 'Punt Intended');
    assert.deepEqual(context.previousWeek.awardFacts.highestTrailingScore, { team: 'Bye Week Blues', points: 60 });
    assert.doesNotMatch(prompt, /"(winner|loser|highestLosingScore)":/);

    const settled = build('preview', { length, points: FOUR });
    assert.ok(!('previousWeekNotFinal' in settled.context));
    assert.deepEqual(Object.keys(settled.context.previousWeek.games[0]), ['winner', 'loser', 'margin', 'teams']);
    assert.doesNotMatch(settled.prompt, /not final/i);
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
