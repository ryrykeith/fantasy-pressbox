/**
 * replyCards: short preview and recap replies read into image cards
 * (docs/plans/image-cards.md). Every league, team, player and score here is
 * invented, and nothing reaches the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { analyzeWeek } from '../src/analysis/week.mjs';
import { buildCardFacts } from '../src/cardFacts.mjs';
import { loadConfig } from '../src/config.mjs';
import { replyCards } from '../src/core/index.mjs';
import { gradePredictions } from '../src/rankingGrades.mjs';
import { contractSample } from './fixtures/image-card-samples.mjs';
import { TEAMS as PLAYOFF_TEAMS } from './fixtures/playoff-league.mjs';

const FENCE = '`'.repeat(3);
const blockOf = (value) => `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
const join = (...posts) => posts.filter(Boolean).join('\n\n%%%\n\n');
const codes = ({ notes }) => notes.map(({ code, post, field }) => ({ code, post, field }));
const gamesOf = ({ cards }) => cards.filter((card) => card.kind === 'preview' || card.kind === 'recap');
const cardOf = (result, rosterId) => gamesOf(result).find((card) => card.teams.some((side) => side.rosterId === rosterId));
const awardsOf = ({ cards }) => cards.find((card) => card.kind === 'recap-awards');
const coverOf = ({ cards }) => cards.find((card) => card.kind.endsWith('-cover'));
const watches = (card) => card.teams.map((side) => side.watch);

const TEAMS = [
  { rosterId: 4, team: 'Bench Mob', record: '5-1' },
  { rosterId: 9, team: 'Sunday Scaries', record: '3-3' },
  { rosterId: 2, team: 'Taco Tuesday', record: '4-2' },
  { rosterId: 7, team: 'Bye Week Blues', record: '1-5' },
];
/** What cardFacts says about the bracket outside the playoffs. */
const NO_BRACKET = { roundName: null, lastRound: null, gameLabels: [], byes: [] };
const starters = (...names) => names.map((name) => ({ slot: 'QB', name, position: 'QB', nflTeam: 'BUF' }));

/* ---------------------------------------------------------------- previews */

const previewSide = (index, extra) => ({
  ...TEAMS[index],
  seed: null,
  pointsPerGame: 100,
  lastWeek: 90,
  pointsSoFar: null,
  starters: starters('Pat Mockup'),
  ...extra,
});
const PREVIEW_GAMES = [
  {
    matchupId: 1,
    bracket: null,
    rivalry: null,
    teams: [
      previewSide(0, { pointsPerGame: 128.4, lastWeek: 151.32, starters: starters('Sam Example', 'Lee Sample') }),
      previewSide(1, { pointsPerGame: 117.05, lastWeek: 98.6, starters: starters('Al Placeholder', "Jo O'Specimen") }),
    ],
  },
  { matchupId: 2, bracket: null, rivalry: null, teams: [previewSide(2, { starters: starters('Kim Dummy') }), previewSide(3)] },
];
const LAST_RANKING = {
  week: 6,
  label: 'week-6',
  quotable: true,
  order: [4, 2, 7, 1, 9].map((rosterId, index) => ({ rosterId, team: `Team ${rosterId}`, rank: index + 1 })),
};
const previewEdition = ({ games = PREVIEW_GAMES, facts = {}, context = {} } = {}) => ({
  task: 'preview',
  context: { task: 'preview', length: 'short', outputFormat: 'sleeper', week: 7, ...context },
  cardFacts: {
    task: 'preview',
    leagueName: 'The Example League',
    week: 7,
    teams: TEAMS,
    lastRanking: LAST_RANKING,
    movementBasis: null,
    underway: false,
    games,
    withoutGame: [],
    ...NO_BRACKET,
    ...facts,
  },
});

const PREVIEW_BODY =
  'Bench Mob have outscored everyone for two weeks. Sunday Scaries need Placeholder to win this alone, ' +
  'which he has been asked to do since September.';
const PREVIEW_OPENING = 'WEEK 7 PREVIEW • 1/4\n\nHEADLINE: Someone has to stop Bench Mob\n\nBench Mob walk in unbeaten in a month.\n\nSunday Scaries do not.';
const PICKS =
  'WEEK 7 PREVIEW • 4/4\n\nPICKS\n\n🥇 BENCH MOB\n🔥 TACO TUESDAY\n\nMATCHUP OF THE WEEK: Bench Mob vs. Sunday Scaries\n\nUPSET WATCH: Bye Week Blues';
const mobPost = ({ header = '🥇 #1 BENCH MOB (5-1)\nvs.\n🔥 #5 SUNDAY SCARIES (3-3)', watch = 'WATCH: Sam Example / Al Placeholder', body = PREVIEW_BODY } = {}) =>
  ['WEEK 7 PREVIEW • 3/4', header, body, watch, 'PREDICTION: Bench Mob 999, Sunday Scaries 1'].filter(Boolean).join('\n\n');
const tacoPost = 'WEEK 7 PREVIEW • 2/4\n\n#2 TACO TUESDAY (4-2)\nvs.\n#3 BYE WEEK BLUES (1-5)\n\nOne of them must win.\n\nWATCH: Kim Dummy / Pat Mockup\n\nPREDICTION: Taco Tuesday 110, Bye Week Blues 90';
const MOB_PICK = {
  week: 7,
  team_a: 'Bench Mob',
  team_b: 'Sunday Scaries',
  predicted_winner: 'Bench Mob',
  predicted_score_a: 134,
  predicted_score_b: 121,
};
const TACO_PICK = {
  week: 7,
  team_a: 'Taco Tuesday',
  team_b: 'Bye Week Blues',
  predicted_winner: 'Taco Tuesday',
  predicted_score_a: 110,
  predicted_score_b: 90,
};
const previewReply = ({ mob = mobPost(), taco = tacoPost, extra = null, block = blockOf([TACO_PICK, MOB_PICK]) } = {}) =>
  join(PREVIEW_OPENING, taco, mob, extra, PICKS, block);
const mobPreview = (options, edition) => {
  const result = replyCards(previewReply(options), previewEdition(edition));
  return { ...result, card: cardOf(result, 4) };
};

test("preview: one card per game, and the contract's sample field for field", () => {
  const result = replyCards(previewReply(), previewEdition());
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.notes, []);
  assert.deepEqual(result.cards.map((card) => card.post), [1, 2, 3]);
  assert.deepEqual(result.cards[2], {
    kind: 'preview',
    post: 3,
    week: 7,
    bracket: null,
    rivalry: null,
    underway: false,
    rankedWeek: 6,
    teams: [
      { rosterId: 4, team: 'Bench Mob', record: '5-1', rank: 1, seed: null, pointsPerGame: 128.4, lastWeek: 151.32, pointsSoFar: null, watch: 'Sam Example' },
      { rosterId: 9, team: 'Sunday Scaries', record: '3-3', rank: 5, seed: null, pointsPerGame: 117.05, lastWeek: 98.6, pointsSoFar: null, watch: 'Al Placeholder' },
    ],
    body: PREVIEW_BODY,
    prediction: { winnerRosterId: 4, winner: 'Bench Mob', scores: [134, 121], margin: 13 },
  });
  assert.deepEqual(result.cards[2], contractSample('### preview'));
});

test('preview: a WATCH name that is not a starter is never shown, and the other one stays', () => {
  for (const stranger of ['Sam Example Jr.', 'Sam', 'Sam Exampleson', 'Zed Invented']) {
    const { card, notes } = mobPreview({ mob: mobPost({ watch: `WATCH: ${stranger} / Al Placeholder` }) });
    assert.deepEqual(watches(card), [null, 'Al Placeholder'], stranger);
    assert.deepEqual(notes.map(({ code, post, field }) => [code, post, field]), [['unknown_player', 3, 'watch']]);
    assert.match(notes[0].reason, /a player listed for Bench Mob\./);
    assert.doesNotMatch(notes[0].reason, /Zed|Sam/);
  }
  const junior = structuredClone(PREVIEW_GAMES);
  junior[0].teams[0].starters = starters('Sam Example Jr.');
  assert.deepEqual(watches(mobPreview({}, { games: junior }).card), [null, 'Al Placeholder']);
});

test('preview: WATCH names are given as the league data spells them, to the team each starts for', () => {
  const watched = (watch) => watches(mobPreview({ mob: mobPost({ watch }) }).card);
  assert.deepEqual(watched('WATCH: SAM EXAMPLE / Jo O’Specimen'), ['Sam Example', "Jo O'Specimen"]);
  assert.deepEqual(watched('WATCH: Al Placeholder / Sam Example'), ['Sam Example', 'Al Placeholder']);
  const { card, notes } = mobPreview({ mob: mobPost({ watch: 'WATCH: Al Placeholder' }) });
  assert.deepEqual(watches(card), [null, 'Al Placeholder']);
  assert.deepEqual(notes.map((note) => note.code), ['missing_label']);
  assert.deepEqual(codes(mobPreview({ mob: mobPost({ watch: '' }) })), [{ code: 'missing_label', post: 3, field: 'watch' }]);

  // One name that starts on both teams: two players, so a lone name is not guessed at.
  const shared = structuredClone(PREVIEW_GAMES);
  shared[0].teams.forEach((side) => (side.starters = starters('Sam Example')));
  const alone = mobPreview({ mob: mobPost({ watch: 'WATCH: Sam Example' }) }, { games: shared });
  assert.deepEqual(watches(alone.card), [null, null]);
  assert.deepEqual(alone.notes.map((note) => note.code), ['unknown_player']);
  const both = mobPreview({ mob: mobPost({ watch: 'WATCH: Sam Example / Sam Example' }) }, { games: shared });
  assert.deepEqual(watches(both.card), ['Sam Example', 'Sam Example']);
});

test('preview: a team with no lineup set is left out of WATCH without a note', () => {
  const games = structuredClone(PREVIEW_GAMES);
  games[0].teams[0].starters = null;
  const one = mobPreview({ mob: mobPost({ watch: 'WATCH: Al Placeholder' }) }, { games });
  assert.deepEqual(watches(one.card), [null, 'Al Placeholder']);
  assert.deepEqual(one.notes, []);
  // A name for it anyway is not shown.
  const named = mobPreview({}, { games });
  assert.deepEqual(watches(named.card), [null, 'Al Placeholder']);
  assert.deepEqual(named.notes.map((note) => note.code), ['unknown_player']);

  games[0].teams[1].starters = null;
  const none = mobPreview({ mob: mobPost({ watch: '' }) }, { games });
  assert.deepEqual(watches(none.card), [null, null]);
  assert.deepEqual(none.notes, []);
});

test('preview: the prediction is matched by both teams in either order, and follows the order of the card', () => {
  const swapped = { ...MOB_PICK, team_a: 'SUNDAY SCARIES', team_b: 'Bench Mob', predicted_score_a: '121', predicted_score_b: 134.5 };
  assert.deepEqual(mobPreview({ block: blockOf([swapped, TACO_PICK]) }).card.prediction, {
    winnerRosterId: 4,
    winner: 'Bench Mob',
    scores: [134.5, 121],
    margin: 13.5,
  });
  const header = '#5 SUNDAY SCARIES (3-3)\nvs.\n#1 BENCH MOB (5-1)';
  const { card, notes } = mobPreview({ mob: mobPost({ header, watch: 'WATCH: Al Placeholder / Sam Example' }) });
  assert.deepEqual(card.teams.map((side) => side.rosterId), [9, 4]);
  assert.deepEqual(watches(card), ['Al Placeholder', 'Sam Example']);
  assert.deepEqual(card.prediction.scores, [121, 134]);
  assert.equal(card.prediction.margin, 13);
  assert.deepEqual(notes, []);
});

test('preview: a predicted winner without the higher score has no margin', () => {
  for (const scores of [{ predicted_score_a: 120 }, { predicted_score_a: 121 }]) {
    const { card, notes } = mobPreview({ block: blockOf([TACO_PICK, { ...MOB_PICK, ...scores }]) });
    assert.deepEqual(card.prediction, { winnerRosterId: 4, winner: 'Bench Mob', scores: [scores.predicted_score_a, 121], margin: null });
    assert.deepEqual(notes.map(({ code, post, field }) => [code, post, field]), [['invalid_value', 3, 'prediction']]);
  }
});

test('preview: a winner or score that cannot be used is null, and the rest stays', () => {
  const predicted = (extra) => mobPreview({ block: blockOf([TACO_PICK, { ...MOB_PICK, ...extra }]) });
  const stranger = predicted({ predicted_winner: 'Taco Tuesday' });
  assert.deepEqual(stranger.card.prediction, { winnerRosterId: null, winner: null, scores: [134, 121], margin: null });
  for (const bad of [null, -1, 1e9, 'lots', undefined, [], true]) {
    const { card, notes } = predicted({ predicted_score_b: bad });
    assert.deepEqual(card.prediction, { winnerRosterId: 4, winner: 'Bench Mob', scores: null, margin: null });
    assert.deepEqual(notes.map((note) => note.code), ['invalid_value']);
  }
});

test('preview: no block, a game left out of it, or a game in it twice gives a null prediction', () => {
  for (const block of [null, `${FENCE}json\n[{ "week": 7,\n${FENCE}`, blockOf([]), blockOf({})]) {
    const result = replyCards(previewReply({ block }), previewEdition());
    assert.equal(gamesOf(result).length, 2);
    assert.ok(gamesOf(result).every((card) => card.prediction === null));
    assert.deepEqual(codes(result), [{ code: 'missing_block', post: null, field: null }]);
  }
  for (const entries of [[TACO_PICK], [TACO_PICK, MOB_PICK, MOB_PICK]]) {
    const { card, notes } = mobPreview({ block: blockOf(entries) });
    assert.equal(card.prediction, null);
    assert.deepEqual(notes.map((note) => [note.code, note.post]), [['invalid_value', 3]]);
  }
  const other = replyCards(previewReply({ block: blockOf([TACO_PICK, MOB_PICK, { ...MOB_PICK, team_b: 'Taco Tuesday' }, null]) }), previewEdition());
  assert.deepEqual(codes(other), Array(2).fill({ code: 'unknown_team', post: null, field: 'team' }));
  assert.ok(gamesOf(other).every((card) => card.prediction.margin));
});

test('preview: one already begun carries its points so far', () => {
  const games = structuredClone(PREVIEW_GAMES);
  games[0].teams[0].pointsSoFar = 12.5;
  games[0].teams[1].pointsSoFar = 0;
  const header = '#1 BENCH MOB (5-1) • 12.5 so far\nvs.\n#5 SUNDAY SCARIES (3-3) • 0 so far';
  const { card, notes } = mobPreview({ mob: mobPost({ header }) }, { games, facts: { underway: true } });
  assert.equal(card.underway, true);
  assert.deepEqual(card.teams.map((side) => side.pointsSoFar), [12.5, 0]);
  assert.deepEqual(notes, []);
});

test('preview: playoff games carry their bracket, seeds and rivalry, and a byes post is silent', () => {
  const games = structuredClone(PREVIEW_GAMES);
  Object.assign(games[0], { bracket: 'winners', rivalry: 'The Invented Cup' });
  games[0].teams[0].seed = 3;
  games[0].teams[1].seed = 6;
  games[1].bracket = 'losers';
  const teams = [...TEAMS, { rosterId: 1, team: 'Kickoff Kings', record: '6-0' }, { rosterId: 3, team: 'Punt Intended', record: '5-1' }];
  const facts = { teams, withoutGame: [{ rosterId: 1, team: 'Kickoff Kings' }, { rosterId: 3, team: 'Punt Intended' }] };
  const header = 'THE INVENTED CUP\n\n🥇 #1 BENCH MOB (5-1) • #3 seed\nvs.\n🔥 #5 SUNDAY SCARIES (3-3) • #6 seed';
  const byes = [
    'WEEK 7 PREVIEW • 4/5\n\nBYES\n\nKickoff Kings wait for the winner.',
    'WEEK 7 PREVIEW • 4/5\n\n#4 KICKOFF KINGS (6-0) • #1 seed\n\nWaits for Bench Mob or Sunday Scaries.',
    'WEEK 7 PREVIEW • 4/5\n\n#4 KICKOFF KINGS (6-0) • #1 seed\n#6 PUNT INTENDED (5-1) • #2 seed',
  ];
  for (const extra of byes) {
    const taco = tacoPost.replace('#2 TACO', 'LOSERS BRACKET\n\n#2 TACO');
    const result = replyCards(previewReply({ mob: mobPost({ header }), taco, extra }), previewEdition({ games, facts }));
    assert.deepEqual(result.notes, []);
    assert.equal(gamesOf(result).length, 2);
    assert.equal(cardOf(result, 2).bracket, 'losers');
    const card = cardOf(result, 4);
    assert.equal(card.bracket, 'winners');
    assert.equal(card.rivalry, 'The Invented Cup');
    assert.deepEqual(card.teams.map((side) => side.seed), [3, 6]);
  }
});

test('preview: ranks and their week are null after a catch-up ranking or with none', () => {
  const unread = { ...LAST_RANKING, quotable: false, order: LAST_RANKING.order.map((entry) => ({ ...entry, rank: null })) };
  for (const lastRanking of [unread, null]) {
    const { card } = mobPreview({}, { facts: { lastRanking } });
    assert.equal(card.rankedWeek, null);
    assert.deepEqual(card.teams.map((side) => side.rank), [null, null]);
  }
});

test('a game is matched however its two teams are laid out', () => {
  const headers = [
    '🥇 #1 BENCH MOB (5-1) vs. 🔥 #5 SUNDAY SCARIES (3-3)',
    'BENCH MOB VS SUNDAY SCARIES',
    '#1 BENCH MOB (5-1) vs.\n#5 SUNDAY SCARIES (3-3)',
    '#1 BENCH MOB (5-1)\nv. #5 SUNDAY SCARIES (3-3)',
    '#1 BENCH MOB (5-1)\n\n—\n\n#5 SUNDAY SCARIES (3-3)',
  ];
  for (const header of headers) {
    const { card, notes } = mobPreview({ mob: mobPost({ header }) });
    assert.deepEqual(card?.teams.map((side) => side.rosterId), [4, 9], header);
    assert.equal(card.body, PREVIEW_BODY);
    assert.deepEqual(notes, []);
  }
  // A name with a "vs." of its own.
  const teams = TEAMS.map((team) => (team.rosterId === 4 ? { ...team, team: 'Us vs. Them' } : team));
  const games = structuredClone(PREVIEW_GAMES);
  games[0].teams[0].team = 'Us vs. Them';
  const { card } = mobPreview({ mob: mobPost({ header: 'US VS. THEM vs. SUNDAY SCARIES' }) }, { games, facts: { teams } });
  assert.deepEqual(card.teams.map((side) => side.team), ['Us vs. Them', 'Sunday Scaries']);
});

test('a game post naming one team, neither, or two that do not meet makes no card', () => {
  const headers = {
    '#1 BENCH MOB (5-1)': /only one team/,
    '#1 BENCH MOB (5-1)\nvs.\n#5 SUNDAY SCARYS (3-3)': /only one team/,
    '#1 BENCH MOBB (5-1)\nvs.\n#5 SUNDAY SCARIES (3-3)': /only one team/,
    '#1 BENCH MOBB (5-1)\nvs.\n#5 SUNDAY SCARYS (3-3)': /does not name two teams/,
    '#1 BENCH MOB (5-1)\nvs.\n#2 TACO TUESDAY (4-2)': /do not play each other/,
    '#1 BENCH MOB (5-1)\nvs.\n#1 BENCH MOB (5-1)': /do not play each other/,
  };
  for (const [header, reason] of Object.entries(headers)) {
    const result = mobPreview({ mob: mobPost({ header }) });
    assert.equal(result.card, undefined, header);
    assert.equal(gamesOf(result).length, 1);
    assert.deepEqual(codes(result), [
      { code: 'unknown_team', post: 3, field: 'team' },
      { code: 'unknown_team', post: null, field: 'team' },
    ]);
    assert.match(result.notes[0].reason, reason);
    assert.equal(result.notes[1].reason, 'No post was matched to Bench Mob and Sunday Scaries.');
  }
});

test('two teams with one name are never guessed between, and a second post on a game makes no second card', () => {
  const teams = [...TEAMS, { rosterId: 5, team: 'Bench Mob', record: '0-6' }];
  const shared = replyCards(previewReply(), previewEdition({ facts: { teams } }));
  assert.equal(cardOf(shared, 4), undefined);
  assert.deepEqual(codes(shared), [
    { code: 'ambiguous_team', post: null, field: 'team' },
    { code: 'ambiguous_team', post: 3, field: 'team' },
  ]);
  const twice = replyCards(previewReply({ extra: mobPost() }), previewEdition());
  assert.equal(gamesOf(twice).length, 2);
  assert.deepEqual(codes(twice), [{ code: 'unknown_team', post: 4, field: 'team' }]);
});

test('a late preview gives back its label, and one that lost its blank lines still gives its cards', () => {
  const late = replyCards(previewReply(), previewEdition({ context: { writtenAfterTheFact: { week: 7 } } }));
  assert.match(late.label, /^Week 7 .*\(catch-up edition\)$/);
  const flat = replyCards(previewReply().replace(/\n{2,}/g, '\n'), previewEdition());
  assert.deepEqual(flat.cards, replyCards(previewReply(), previewEdition()).cards);
  assert.deepEqual(codes(flat), [{ code: 'collapsed', post: null, field: null }]);
});

/* ------------------------------------------------------------------ recaps */

const RECAP_HEADLINE = 'Placeholder did it alone';
const RECAP_BODY =
  'He scored 38.2 and nobody else on the team passed 16. Bench Mob left 21.4 on the bench and lost by 4.12, ' +
  'so the committee meeting has been brought forward.';
const RECAP_VERDICT = 'The favorite had the points and hid them.';
const RECAP_TEAMS = [
  { rosterId: 4, team: 'Bench Mob', record: '5-2' },
  { rosterId: 9, team: 'Sunday Scaries', record: '4-3' },
  { rosterId: 2, team: 'Taco Tuesday', record: '4-2-1' },
  { rosterId: 7, team: 'Bye Week Blues', record: '1-5-1' },
];
const RECAP_GAMES = [
  {
    matchupId: 1,
    bracket: null,
    rivalry: null,
    tie: false,
    winnerRosterId: 9,
    margin: 4.12,
    teams: [
      { ...RECAP_TEAMS[0], score: 122.38, recordIncludesGame: true },
      { ...RECAP_TEAMS[1], score: 126.5, recordIncludesGame: true },
    ],
    topScorers: [{ rosterId: 9, player: 'Al Placeholder', position: 'WR', points: 38.2 }],
    pick: { winnerRosterId: 4, winner: 'Bench Mob', correct: false },
  },
  {
    matchupId: 2,
    bracket: null,
    rivalry: null,
    tie: true,
    winnerRosterId: null,
    margin: 0,
    teams: [
      { ...RECAP_TEAMS[2], score: 101.5, recordIncludesGame: true },
      { ...RECAP_TEAMS[3], score: 101.5, recordIncludesGame: true },
    ],
    topScorers: [],
    pick: null,
  },
];
const recapEdition = ({ games = RECAP_GAMES, facts = {} } = {}) => ({
  task: 'recap',
  context: { task: 'recap', length: 'short', outputFormat: 'sleeper', week: 7 },
  cardFacts: {
    task: 'recap',
    leagueName: 'The Example League',
    week: 7,
    teams: RECAP_TEAMS,
    lastRanking: null,
    movementBasis: null,
    games,
    withoutGame: [],
    ...NO_BRACKET,
    notFinal: false,
    picks: { right: 0, wrong: 1, ungraded: 0 },
    placings: [],
    awards: [],
    nextRound: null,
    ...facts,
  },
});
const recapPost = (header, { headline = RECAP_HEADLINE, body = RECAP_BODY, verdict = RECAP_VERDICT } = {}) =>
  ['WEEK 7 RECAP • 2/5', header, headline && `HEADLINE: ${headline}`, body, verdict && `VERDICT: ${verdict}`].filter(Boolean).join('\n\n');
const RECAP_OPENING = 'WEEK 7 RECAP • 1/5\n\nHEADLINE: The favorite hid its points on the bench\n\nWe went 0-1.\n\nBench Mob scored 122.38.';
const TIE_POST = recapPost('🥈 TACO TUESDAY 101.50\n💀 BYE WEEK BLUES 101.50');
const MOB_RECAP = recapPost('🔥 SUNDAY SCARIES 126.50\n🥇 BENCH MOB 122.38');
const AWARDS = 'WEEK 7 RECAP • 5/5\n\nAWARDS\n\nHIGH SCORE\n🔥 SUNDAY SCARIES 126.50\n🥇 BENCH MOB 122.38\n\nVERDICT: New rankings settle it.';
const recapReply = ({ mob = MOB_RECAP, tie = TIE_POST, extra = null, awards = AWARDS } = {}) =>
  join(RECAP_OPENING, extra ?? 'WEEK 7 RECAP • 2/5\n\nA word on nothing.', tie, mob, awards);

test("recap: one card per game, and the contract's sample field for field", () => {
  const result = replyCards(recapReply(), recapEdition());
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.notes, []);
  assert.equal(gamesOf(result).length, 2);
  assert.deepEqual(result.cards[2], {
    kind: 'recap',
    post: 4,
    week: 7,
    bracket: null,
    rivalry: null,
    tie: false,
    winnerRosterId: 9,
    margin: 4.12,
    teams: [
      { rosterId: 9, team: 'Sunday Scaries', record: '4-3', score: 126.5, recordIncludesGame: true },
      { rosterId: 4, team: 'Bench Mob', record: '5-2', score: 122.38, recordIncludesGame: true },
    ],
    headline: RECAP_HEADLINE,
    body: RECAP_BODY,
    verdict: RECAP_VERDICT,
    topScorers: [{ rosterId: 9, player: 'Al Placeholder', position: 'WR', points: 38.2 }],
    pick: { winnerRosterId: 4, winner: 'Bench Mob', correct: false },
  });
  assert.deepEqual(result.cards[2], contractSample('### recap'));
});

test('recap: a tie has no winner and margin 0, and no recorded pick is null', () => {
  const card = cardOf(replyCards(recapReply(), recapEdition()), 2);
  assert.deepEqual([card.tie, card.winnerRosterId, card.margin, card.pick], [true, null, 0, null]);
});

test('recap: the numbers are never the ones in the text', () => {
  const mob = recapPost('🥇 BENCH MOB 200\n🔥 SUNDAY SCARIES 1.5');
  const card = cardOf(replyCards(recapReply({ mob }), recapEdition()), 4);
  assert.equal(card.winnerRosterId, 9);
  assert.deepEqual(card.teams.map((side) => [side.rosterId, side.score]), [[4, 122.38], [9, 126.5]]);
});

test('recap: a losers-bracket game is marked losers', () => {
  const games = [{ ...RECAP_GAMES[0], bracket: 'winners' }, { ...RECAP_GAMES[1], bracket: 'losers' }];
  const tie = TIE_POST.replace('🥈 TACO', 'LOSERS BRACKET\n\n🥈 TACO');
  const result = replyCards(recapReply({ tie }), recapEdition({ games }));
  assert.equal(cardOf(result, 2).bracket, 'losers');
  assert.equal(cardOf(result, 4).bracket, 'winners');
  assert.deepEqual(result.notes, []);
});

test('recap: an odd team count leaves one team without a card or a note', () => {
  const teams = [...RECAP_TEAMS, { rosterId: 1, team: 'Kickoff Kings', record: '3-3' }];
  const facts = { teams, withoutGame: [{ rosterId: 1, team: 'Kickoff Kings' }] };
  for (const extra of [null, 'WEEK 7 RECAP • 2/5\n\n😴 KICKOFF KINGS\n\nHad the week off.', recapPost('😴 KICKOFF KINGS')]) {
    const result = replyCards(recapReply({ extra }), recapEdition({ facts }));
    assert.equal(gamesOf(result).length, 2);
    assert.deepEqual(result.notes, []);
  }
});

test('recap: missing and over-long parts are notes, and the text stays whole', () => {
  const mob = recapPost('SUNDAY SCARIES 126.50\nBENCH MOB 122.38', { headline: 'h'.repeat(31), body: 'b'.repeat(281), verdict: null });
  const result = replyCards(recapReply({ mob }), recapEdition());
  const card = cardOf(result, 4);
  assert.deepEqual([card.headline.length, card.body.length, card.verdict], [31, 281, null]);
  assert.deepEqual(codes(result), [
    { code: 'over_length', post: 4, field: 'headline' },
    { code: 'over_length', post: 4, field: 'body' },
    { code: 'missing_label', post: 4, field: 'verdict' },
  ]);
});

test('recap: a pick made before a rename is on the card, under the name used now', () => {
  const results = [
    { rosterId: 4, team: 'Bench Mob', points: 122.38, starters: [] },
    { rosterId: 9, team: 'Sunday Scaries', points: 126.5, starters: [] },
  ];
  const analysis = { week: 7, games: [{ matchupId: 1, margin: 4.12, winner: 'Sunday Scaries', loser: 'Bench Mob', teams: results }], teamWeeks: results };
  const predictions = [
    { week: 7, team_a: 'Old Mob Name', roster_a: 4, team_b: 'Sunday Scaries', roster_b: 9, predicted_winner: 'Old Mob Name', predicted_winner_roster: 4, predicted_score_a: 130, predicted_score_b: 120 },
  ];
  const cardFacts = buildCardFacts({
    task: 'recap',
    league: { format: { type: 'redraft' } },
    teams: [
      { rosterId: 4, name: 'Bench Mob', record: { wins: 5, losses: 2, ties: 0 } },
      { rosterId: 9, name: 'Sunday Scaries', record: { wins: 4, losses: 3, ties: 0 } },
    ],
    week: 7,
    weekAnalysis: analysis,
    gradedPredictions: gradePredictions(predictions, analysis),
  });
  const { cards } = replyCards(MOB_RECAP, { ...recapEdition(), cardFacts });
  assert.deepEqual(cards[0].pick, { winnerRosterId: 4, winner: 'Bench Mob', correct: false });
});

/* ------------------------------------------------------------------ covers */

const HEADLINE_MISSING = (post) => ({ code: 'missing_label', post, field: 'headline' });
const withoutHeadline = (text) => text.replace(/HEADLINE: .*\n\n/, '');
/** Card facts as a version before 0.7.0 saved them. */
const beforeCovers = (edition) => {
  const { roundName, lastRound, gameLabels, byes, notFinal, picks, placings, awards, nextRound, ...cardFacts } = edition.cardFacts;
  return { ...edition, cardFacts };
};

const playoffTeam = (rosterId) => {
  const { name, record } = PLAYOFF_TEAMS.find((team) => team.rosterId === rosterId);
  return { rosterId, team: name, record: `${record.wins}-${record.losses}` };
};
const PLAYOFF_LIST = PLAYOFF_TEAMS.map(({ rosterId }) => playoffTeam(rosterId));
const bye = (rosterId, seed, bracket) => ({ rosterId, team: playoffTeam(rosterId).team, seed, bracket });

/** A recap's playoff game, from `[rosterId, score]` pairs in league-data order. */
function playoffResult(matchupId, bracket, ...sides) {
  const [[a, scoreA], [b, scoreB]] = sides;
  return {
    matchupId,
    bracket,
    rivalry: null,
    tie: scoreA === scoreB,
    winnerRosterId: scoreA === scoreB ? null : scoreA > scoreB ? a : b,
    margin: Number(Math.abs(scoreA - scoreB).toFixed(2)),
    teams: sides.map(([rosterId, score]) => ({ ...playoffTeam(rosterId), score, recordIncludesGame: false })),
    topScorers: [],
    pick: null,
  };
}
const resultPost = ({ teams }) => recapPost(teams.map(({ team, score }) => `${team.toUpperCase()} ${score}`).join('\n'));
const recapOf = (games, headline) => join(`WEEK 17 RECAP • 1/6\n\nHEADLINE: ${headline}\n\nA body.`, ...games.map(resultPost));

const FINAL_GAMES = [
  playoffResult(1, 'losers', [5, 99.72], [12, 110.1]),
  playoffResult(2, 'winners', [7, 121.9], [9, 128.46]),
  playoffResult(3, 'losers', [6, 84.3], [10, 84.3]),
  playoffResult(4, 'winners', [2, 117.84], [4, 104.2]),
];
const PLACES = [[9, 'champion'], [7, 'runner-up'], [2, '3rd place'], [4, '4th place'], [11, '5th place'], [1, '6th place']];
const FINAL_FACTS = {
  week: 17,
  teams: PLAYOFF_LIST,
  roundName: 'final',
  lastRound: true,
  gameLabels: [{ matchupId: 2, label: 'championship' }, { matchupId: 4, label: 'third place' }],
  picks: { right: 2, wrong: 1, ungraded: 1 },
  placings: PLACES.map(([rosterId, label], index) => ({ place: index + 1, label, rosterId, team: playoffTeam(rosterId).team })),
};

test("recap cover: the contract's sample, a final week with its placings", () => {
  const sample = contractSample('### recap-cover');
  const result = replyCards(recapOf(FINAL_GAMES, sample.headline), recapEdition({ games: FINAL_GAMES, facts: FINAL_FACTS }));
  assert.deepEqual(result.cards[0], sample);
  assert.deepEqual(result.notes, []);
  assert.equal(result.cards.length, 5);
});

test('recap cover: the championship comes first wherever the league data has it', () => {
  const games = [FINAL_GAMES[3], { ...FINAL_GAMES[0], bracket: null }, FINAL_GAMES[2], FINAL_GAMES[1]];
  const result = replyCards(recapOf(games, 'A trophy'), recapEdition({ games, facts: FINAL_FACTS }));
  assert.deepEqual(result.cards[0].games.map((game) => game.matchupId), [2, 4, 3, 1]);
});

test("preview cover: the contract's sample, a first playoff week with its byes", () => {
  const sample = contractSample('### preview-cover');
  const seeds = { 4: 4, 11: 5, 3: 9, 12: 8, 1: 6, 9: 3, 5: 7, 8: 10 };
  const game = (matchupId, bracket, ids, rivalry = null) => ({
    matchupId,
    bracket,
    rivalry,
    teams: ids.map((id) => ({ ...previewSide(0), ...playoffTeam(id), seed: seeds[id], starters: null })),
  });
  const games = [game(1, 'winners', [4, 11], 'The Leftovers Bowl'), game(2, 'losers', [3, 12]), game(3, 'winners', [1, 9]), game(4, 'losers', [5, 8])];
  const facts = {
    week: 15,
    teams: PLAYOFF_LIST,
    lastRanking: null,
    roundName: 'quarterfinal',
    lastRound: false,
    gameLabels: [{ matchupId: 3, label: 'quarterfinal' }, { matchupId: 1, label: 'quarterfinal' }],
    byes: [bye(7, 1, 'winners'), bye(2, 2, 'winners'), bye(10, 12, 'losers'), bye(6, 11, 'losers')],
  };
  const names = games.map(({ teams }) => teams.map((side) => side.team));
  const posts = names.map(([a, b]) => `WEEK 15 PREVIEW • 2/6\n\n${a}\nvs.\n${b}\n\nA body.\n\nPREDICTION: ${a} 100, ${b} 90`);
  const block = names.map(([a, b]) => ({ week: 15, team_a: a, team_b: b, predicted_winner: a, predicted_score_a: 100, predicted_score_b: 90 }));
  const reply = join(`WEEK 15 PREVIEW • 1/6\n\nHEADLINE: ${sample.headline}\n\nA body.`, ...posts, blockOf(block));
  const result = replyCards(reply, previewEdition({ games, facts }));
  assert.deepEqual(result.cards[0], sample);
  assert.deepEqual(result.notes, []);
  assert.equal(result.cards.length, 5);
});

test('covers: a regular-season week has no round, byes or placings, and a tie has no winner', () => {
  const [recap] = replyCards(recapReply(), recapEdition()).cards;
  assert.deepEqual(recap, {
    kind: 'recap-cover',
    post: 1,
    week: 7,
    leagueName: 'The Example League',
    roundName: null,
    lastRound: null,
    notFinal: false,
    headline: 'The favorite hid its points on the bench',
    games: [
      {
        matchupId: 1,
        bracket: null,
        tie: false,
        winnerRosterId: 9,
        margin: 4.12,
        teams: [{ rosterId: 4, team: 'Bench Mob', score: 122.38 }, { rosterId: 9, team: 'Sunday Scaries', score: 126.5 }],
      },
      {
        matchupId: 2,
        bracket: null,
        tie: true,
        winnerRosterId: null,
        margin: 0,
        teams: [{ rosterId: 2, team: 'Taco Tuesday', score: 101.5 }, { rosterId: 7, team: 'Bye Week Blues', score: 101.5 }],
      },
    ],
    byes: [],
    picks: { right: 0, wrong: 1, ungraded: 0 },
    placings: [],
    lastPlaceBattle: null,
  });
  const [preview] = replyCards(previewReply(), previewEdition()).cards;
  assert.equal(preview.kind, 'preview-cover');
  assert.deepEqual([preview.roundName, preview.byes, preview.underway], [null, [], false]);
  assert.deepEqual(preview.games.map((game) => [game.matchupId, game.bracket, game.label, game.rivalry]), [[1, null, null, null], [2, null, null, null]]);
  assert.deepEqual(preview.games[0].teams[0], { rosterId: 4, team: 'Bench Mob', record: '5-1', seed: null });
});

test('recap cover: a semifinal has its byes, and an unfinished week with no recorded picks says so', () => {
  const byes = [bye(7, 1, 'winners')];
  const facts = { roundName: 'semifinal', lastRound: false, byes, notFinal: true, picks: null };
  const cover = coverOf(replyCards(recapReply(), recapEdition({ facts })));
  assert.deepEqual([cover.roundName, cover.lastRound, cover.byes], ['semifinal', false, byes]);
  assert.deepEqual([cover.notFinal, cover.picks, cover.placings], [true, null, []]);
  assert.equal(cover.games[0].winnerRosterId, 9, 'the leader so far');
});

test('preview cover: one already begun says it is underway', () => {
  assert.equal(coverOf(replyCards(previewReply(), previewEdition({ facts: { underway: true } }))).underway, true);
});

test('recap cover: a 14-team league has all seven games, also the six the reply skipped', () => {
  const teams = [...'ABCDEFGHIJKLMN'].map((letter, index) => ({ rosterId: index + 1, team: `Squad ${letter}`, record: '3-3' }));
  const games = Array.from({ length: 7 }, (_, index) => ({
    ...RECAP_GAMES[0],
    matchupId: index + 1,
    winnerRosterId: 2 * index + 1,
    teams: teams.slice(2 * index, 2 * index + 2).map((side, at) => ({ ...side, score: 100 - at, recordIncludesGame: true })),
  }));
  const result = replyCards(join(RECAP_OPENING, recapPost('SQUAD C 100\nSQUAD D 99')), recapEdition({ games, facts: { teams } }));
  assert.deepEqual(coverOf(result).games.map((game) => game.teams.map((side) => side.rosterId)), games.map((game) => game.teams.map((side) => side.rosterId)));
  assert.equal(gamesOf(result).length, 1);
  assert.deepEqual(codes(result), Array(6).fill({ code: 'unknown_team', post: null, field: 'team' }));
});

test('recap cover: two teams with one name keep their own roster ids, though their game has no card', () => {
  const twin = { rosterId: 9, team: 'Bench Mob', record: '4-3' };
  const games = structuredClone(RECAP_GAMES);
  Object.assign(games[0].teams[1], twin);
  const teams = RECAP_TEAMS.map((team) => (team.rosterId === 9 ? twin : team));
  const result = replyCards(recapReply({ mob: recapPost('BENCH MOB 126.50\nBENCH MOB 122.38') }), recapEdition({ games, facts: { teams } }));
  assert.equal(cardOf(result, 4), undefined);
  assert.deepEqual(coverOf(result).games[0].teams, [{ rosterId: 4, team: 'Bench Mob', score: 122.38 }, { rosterId: 9, team: 'Bench Mob', score: 126.5 }]);
  assert.deepEqual(codes(result), [{ code: 'ambiguous_team', post: 4, field: 'team' }]);
});

test('a misspelled first game post is never taken for the opening', () => {
  const misspelled = recapPost('🔥 SUNDAY SCARYS 126.50\n🥇 BENCH MOBB 122.38');
  const unmatched = [
    { code: 'unknown_team', post: 2, field: 'team' },
    { code: 'unknown_team', post: null, field: 'team' },
  ];
  // Under an opening with a headline, under an old one without, and with no opening at all.
  const good = replyCards(join(RECAP_OPENING, misspelled, TIE_POST), recapEdition());
  assert.equal(coverOf(good).post, 1);
  assert.deepEqual(codes(good), unmatched);
  const old = replyCards(join(withoutHeadline(RECAP_OPENING), misspelled, TIE_POST), recapEdition());
  assert.deepEqual([coverOf(old).post, coverOf(old).headline], [1, null]);
  assert.deepEqual(codes(old), [HEADLINE_MISSING(1), ...unmatched]);
  const none = replyCards(join(misspelled, TIE_POST), recapEdition());
  assert.equal(coverOf(none), undefined);
  assert.deepEqual(codes(none), [HEADLINE_MISSING(null), { ...unmatched[0], post: 1 }, unmatched[1]]);

  const wrong = mobPost({ header: '#1 BENCH MOBB (5-1)\nvs.\n#5 SUNDAY SCARYS (3-3)' });
  const preview = replyCards(join(wrong, tacoPost, blockOf([TACO_PICK, MOB_PICK])), previewEdition());
  assert.equal(coverOf(preview), undefined);
  assert.deepEqual(codes(preview), [HEADLINE_MISSING(null), { ...unmatched[0], post: 1 }, unmatched[1]]);
});

test('the opening is looked for only above the first matched game, and makes no team note of its own', () => {
  const below = replyCards(join(TIE_POST, RECAP_OPENING, MOB_RECAP), recapEdition());
  assert.equal(coverOf(below), undefined);
  assert.deepEqual(codes(below), [HEADLINE_MISSING(null)]);
  // A line of chat before it, and a team named above its headline.
  const opening = 'WEEK 7 RECAP • 1/5\n\nBENCH MOB\n\nHEADLINE: A long way down\n\nA body.';
  const named = replyCards(join('Here is the recap.', opening, TIE_POST, MOB_RECAP), recapEdition());
  assert.deepEqual([coverOf(named).post, coverOf(named).headline], [2, 'A long way down']);
  assert.deepEqual(named.notes, []);
});

test("another week's reply matches no game, so it gives no cards and no note about a cover", () => {
  const unmatched = { code: 'unknown_team', field: 'team' };
  const lastWeek = [recapPost('SUNDAY SCARIES 90\nTACO TUESDAY 80'), recapPost('BENCH MOB 90\nBYE WEEK BLUES 80')];
  const recap = replyCards(join(RECAP_OPENING, ...lastWeek), recapEdition());
  assert.deepEqual([recap.status, recap.cards], ['none', []]);
  assert.deepEqual(codes(recap), [2, 3, null, null].map((post) => ({ ...unmatched, post })));
  const preview = replyCards(join(PREVIEW_OPENING, blockOf([TACO_PICK, MOB_PICK])), previewEdition());
  assert.deepEqual([preview.status, preview.cards], ['none', []]);
  assert.deepEqual(codes(preview), [null, null].map((post) => ({ ...unmatched, post })));
});

test('a reply written before there were headlines gets its cover with a null one, and one note', () => {
  for (const [reply, edition] of [[previewReply(), previewEdition()], [recapReply(), recapEdition()]]) {
    const now = replyCards(reply, edition);
    const old = replyCards(withoutHeadline(reply), edition);
    assert.deepEqual(old.cards, [{ ...now.cards[0], headline: null }, ...now.cards.slice(1)]);
    assert.deepEqual(codes(old), [HEADLINE_MISSING(1)]);
  }
});

test('card facts saved before there were covers give the same cards and notes, without one or an awards card', () => {
  for (const [reply, edition] of [[previewReply(), previewEdition()], [recapReply(), recapEdition()]]) {
    const games = gamesOf(replyCards(reply, edition));
    for (const text of [reply, withoutHeadline(reply)]) {
      // An awards post had no VERDICT then.
      const saved = replyCards(text.replace('VERDICT: New', 'NEXT: New'), beforeCovers(edition));
      assert.deepEqual(saved.cards, games);
      assert.deepEqual(saved.notes, []);
    }
  }
});

test("a cover's headline runs to 70 characters, and a longer one is kept whole with a note", () => {
  for (const [length, notes] of [[70, []], [71, [{ code: 'over_length', post: 1, field: 'headline' }]]]) {
    const headline = 'h'.repeat(length);
    for (const [reply, edition] of [[previewReply(), previewEdition()], [recapReply(), recapEdition()]]) {
      const result = replyCards(reply.replace(/HEADLINE: .*/, `HEADLINE: ${headline}`), edition);
      assert.equal(coverOf(result).headline, headline);
      assert.deepEqual(codes(result), notes);
    }
  }
});

/* ------------------------------------------------------------------ awards */

const VERDICT_MISSING = (post) => ({ code: 'missing_label', post, field: 'verdict' });
const ONE_AWARD = [
  { key: 'lowestScore', rosterId: 4, team: 'Bench Mob', otherRosterId: null, otherTeam: null, player: null, position: null, value: 122.38, unit: 'points' },
];

/**
 * Reads a recap with a post for every game, then `awards`. Its card facts are
 * built from invented scores alone, two rosters a game, in week 15.
 */
function readRecapOf(points, { names = [], league = {}, switches = {}, bracket = null, awards = 'AWARDS\n\nVERDICT: Fine.' } = {}) {
  const teams = points.map((_, index) => ({
    rosterId: index + 1,
    name: names[index] ?? `Squad ${'ABCD'[index]}`,
    record: { wins: 0, losses: 0, ties: 0 },
  }));
  const settings = { season: '2026', startingSlots: ['QB'], format: { type: 'redraft' }, lastScoredWeek: 15, playoffWeekStart: 15, ...league };
  const rosters = points.map((score, index) => ({
    rosterId: index + 1,
    pairingKey: Math.floor(index / 2) + 1,
    playerIds: [`p${index}`, `b${index}`],
    starterIds: [`p${index}`],
    starterPoints: [score],
    playerPoints: { [`p${index}`]: score, [`b${index}`]: score + index },
    points: score,
  }));
  const ids = rosters.flatMap(({ playerIds }) => playerIds);
  const players = Object.fromEntries(ids.map((id) => [id, { name: `Invented ${id}`, position: 'QB', team: 'BUF' }]));
  const { editorial } = loadConfig({ envPath: '/no/such/.env' });
  const cardFacts = buildCardFacts({
    task: 'recap',
    config: { editorial: { ...editorial, awards: { ...editorial.awards, ...switches } } },
    league: settings,
    teams,
    players,
    week: 15,
    weekAnalysis: analyzeWeek({ league: settings, teams, rosters, players, week: 15, settled: settings.lastScoredWeek >= 15 }),
    bracket,
  });
  return replyCards(join('HEADLINE: A week', ...cardFacts.games.map(resultPost), awards), { ...recapEdition(), cardFacts });
}
const FOUR = [100, 80, 95, 90];
const AWARD_UNITS = [
  ['teamOfTheWeek', 'points'],
  ['managerOfTheWeek', 'efficiency'],
  ['playerOfTheWeek', 'points'],
  ['biggestBlowout', 'margin'],
  ['closestGame', 'margin'],
  ['highestLosingScore', 'points'],
  ['lowestScore', 'points'],
  ['lineupMalpractice', 'efficiency'],
  ['benchPain', 'points'],
];
const unitsOf = ({ awards }) => awards.map(({ key, unit }) => [key, unit]);

test("awards card: the contract's sample, last in cards", () => {
  const sample = contractSample('### recap-awards');
  const games = [
    playoffResult(1, 'winners', [4, 125], [11, 99.9]),
    playoffResult(2, 'losers', [12, 120.3], [3, 88.8]),
    playoffResult(3, 'winners', [9, 131.4], [1, 102.2]),
    playoffResult(4, 'losers', [5, 118.6], [8, 97.1]),
  ];
  const { awards, nextRound } = sample;
  const facts = { week: 15, teams: PLAYOFF_LIST, roundName: 'quarterfinal', lastRound: false, awards, nextRound };
  const post = `WEEK 15 RECAP • 6/6\n\nAWARDS\n\nTEAM OF THE WEEK: BENCH MOB, 131.40\n\nVERDICT: ${sample.verdict}`;
  const result = replyCards(join(recapOf(games, 'Byes'), post), recapEdition({ games, facts }));
  assert.deepEqual(result.cards.at(-1), sample);
  assert.equal(result.cards.length, 6);
  assert.deepEqual(result.notes, []);
});

test('awards card: every award with its unit, and one switched off is left out', () => {
  const all = readRecapOf(FOUR);
  assert.deepEqual(all.notes, []);
  assert.deepEqual(unitsOf(awardsOf(all)), AWARD_UNITS);
  const fewer = readRecapOf(FOUR, { switches: { closest_game: false } });
  assert.deepEqual(unitsOf(awardsOf(fewer)), AWARD_UNITS.filter(([key]) => key !== 'closestGame'));
});

test('awards card: best ball leaves out the awards that judge a lineup', () => {
  const card = awardsOf(readRecapOf(FOUR, { league: { bestBall: true } }));
  assert.deepEqual(unitsOf(card), AWARD_UNITS.filter(([key]) => !['managerOfTheWeek', 'lineupMalpractice', 'benchPain'].includes(key)));
});

test('awards card: a tied closest game names both teams and has margin 0', () => {
  const closest = awardsOf(readRecapOf([100, 80, 95, 95])).awards.find(({ key }) => key === 'closestGame');
  assert.deepEqual([closest.rosterId, closest.otherRosterId, closest.value, closest.unit], [3, 4, 0, 'margin']);
});

test('awards card: two teams with one name keep their own awards, though their game has no card', () => {
  const result = readRecapOf(FOUR, { names: ['Bench Mob', 'Bench Mob', 'Taco Tuesday', 'Sunday Scaries'] });
  const teamsOf = (wanted) => {
    const { rosterId, team, otherRosterId, otherTeam } = awardsOf(result).awards.find(({ key }) => key === wanted);
    return [rosterId, team, otherRosterId, otherTeam];
  };
  assert.deepEqual(teamsOf('biggestBlowout'), [1, 'Bench Mob', 2, 'Bench Mob']);
  assert.deepEqual(teamsOf('lowestScore'), [2, 'Bench Mob', null, null]);
  assert.equal(gamesOf(result).length, 1);
});

/** A semifinal's bracket: one side of the championship, and of one losers-bracket game, is not decided. */
const SEMIFINAL = {
  round: 2,
  roundsTotal: 3,
  roundName: 'semifinal',
  last: false,
  games: [],
  byes: [],
  placings: [],
  next: {
    roundName: 'final',
    games: [
      { bracket: 'winners', stakes: { label: 'championship' }, teams: [{ rosterId: 1, seed: 1 }, null] },
      { bracket: 'losers', stakes: null, teams: [{ rosterId: 2, seed: 7 }, null] },
      { bracket: 'losers', stakes: null, teams: [{ rosterId: 3, seed: 8 }, { rosterId: 4, seed: 9 }] },
    ],
  },
};

test('awards card: a semifinal lists the next round, a losers-bracket game only once both sides are filled', () => {
  assert.deepEqual(awardsOf(readRecapOf(FOUR, { bracket: SEMIFINAL })).nextRound, {
    week: 16,
    roundName: 'final',
    games: [
      {
        bracket: 'winners',
        label: 'championship',
        teams: [{ rosterId: 1, team: 'Squad A', seed: 1 }, { rosterId: null, team: null, seed: null }],
      },
      {
        bracket: 'losers',
        label: null,
        teams: [{ rosterId: 3, team: 'Squad C', seed: 8 }, { rosterId: 4, team: 'Squad D', seed: 9 }],
      },
    ],
  });
});

test('awards card: a regular-season week and the last round have no next round', () => {
  assert.equal(awardsOf(readRecapOf(FOUR)).nextRound, null);
  const last = { ...SEMIFINAL, round: 3, roundName: 'final', last: true, next: null };
  assert.equal(awardsOf(readRecapOf(FOUR, { bracket: last })).nextRound, null);
});

test('awards card: an unfinished week has a trailer, no loser and no next round', () => {
  const awards = 'AWARDS SO FAR\n\nVERDICT: So far.';
  const card = awardsOf(readRecapOf(FOUR, { bracket: SEMIFINAL, league: { lastScoredWeek: 14 }, awards }));
  assert.deepEqual([card.notFinal, card.nextRound, card.verdict], [true, null, 'So far.']);
  assert.deepEqual(unitsOf(card), AWARD_UNITS.map(([key, unit]) => [key === 'highestLosingScore' ? 'highestTrailingScore' : key, unit]));
});

test("an awards post naming two opponents never takes their game's card, above it or below", () => {
  const edition = recapEdition({ facts: { awards: ONE_AWARD } });
  for (const [post, posts] of [[3, [AWARDS, MOB_RECAP]], [4, [MOB_RECAP, AWARDS]]]) {
    const result = replyCards(join(RECAP_OPENING, TIE_POST, ...posts), edition);
    assert.deepEqual(result.notes, []);
    assert.deepEqual(result.cards.map((card) => card.kind), ['recap-cover', 'recap', 'recap', 'recap-awards']);
    assert.equal(cardOf(result, 4).headline, RECAP_HEADLINE);
    const verdict = 'New rankings settle it.';
    assert.deepEqual(awardsOf(result), { kind: 'recap-awards', post, week: 7, notFinal: false, verdict, awards: ONE_AWARD, nextRound: null });
  }
  // Nor is there a note about two that did not play each other.
  const strangers = AWARDS.replace('SUNDAY SCARIES', 'TACO TUESDAY');
  assert.deepEqual(replyCards(recapReply({ awards: strangers }), edition).notes, []);
});

test('the AWARDS line is known by its words, and the last such post is the one', () => {
  for (const line of ['AWARDS', '🏆 Awards 🏆', '**AWARDS:**', '1️⃣ AWARDS', 'AWARDS SO FAR', '---\n\nAWARDS']) {
    const result = replyCards(recapReply({ awards: AWARDS.replace('AWARDS', line) }), recapEdition());
    assert.equal(awardsOf(result)?.post, 5, line);
    assert.deepEqual(result.notes, [], line);
  }
  const twice = replyCards(join(recapReply(), AWARDS.replace('New rankings settle it.', 'The second one.')), recapEdition());
  assert.deepEqual([awardsOf(twice).post, awardsOf(twice).verdict], [6, 'The second one.']);
  assert.deepEqual(twice.notes, []);
});

test('a byes post, a picks post or one that only mentions awards is never the awards post', () => {
  const others = [
    'WEEK 7 RECAP • 6/6\n\nBYES\n\nKickoff Kings sat out.',
    'WEEK 7 RECAP • 6/6\n\nBYES\n\nKickoff Kings sat out.\n\nAWARDS\n\nVERDICT: None for them.',
    'WEEK 7 RECAP • 6/6\n\nPICKS\n\nWe went 0-1.',
    'WEEK 7 RECAP • 6/6\n\nNo awards for anyone.\n\nVERDICT: Awards are earned.',
    'WEEK 7 RECAP • 6/6\n\nAWARDS NIGHT\n\nVERDICT: Bring a coat.',
  ];
  const edition = recapEdition({ facts: { awards: ONE_AWARD } });
  for (const other of others) {
    const after = replyCards(join(recapReply(), other), edition);
    assert.equal(awardsOf(after).post, 5, other);
    assert.deepEqual(after.notes, []);
    const alone = replyCards(recapReply({ awards: other }), edition);
    assert.equal(awardsOf(alone), undefined, other);
    assert.deepEqual(codes(alone), [VERDICT_MISSING(null)]);
  }
});

test('a team called Awards keeps its game card', () => {
  const teams = RECAP_TEAMS.map((team) => (team.rosterId === 4 ? { ...team, team: 'Awards' } : team));
  const games = structuredClone(RECAP_GAMES);
  games[0].teams[0].team = 'Awards';
  for (const header of ['AWARDS\nSUNDAY SCARIES', '🥇 AWARDS 122.38\n🔥 SUNDAY SCARIES 126.50']) {
    const result = replyCards(join(RECAP_OPENING, recapPost(header), TIE_POST), recapEdition({ games, facts: { teams } }));
    assert.equal(cardOf(result, 4)?.post, 2, header);
    assert.equal(awardsOf(result), undefined);
    assert.deepEqual(result.notes, []);
  }
});

test('an old awards post, with no VERDICT, gets its card with a null one, and one note', () => {
  const old = replyCards(recapReply({ awards: AWARDS.replace('VERDICT', 'NEXT') }), recapEdition({ facts: { awards: ONE_AWARD } }));
  assert.deepEqual([awardsOf(old).verdict, awardsOf(old).awards], [null, ONE_AWARD]);
  assert.deepEqual(codes(old), [VERDICT_MISSING(5)]);
});

test('a missing awards post is one note, and none when there were no awards to give', () => {
  for (const [awards, notes] of [[ONE_AWARD, [VERDICT_MISSING(null)]], [[], []]]) {
    const result = replyCards(recapReply({ awards: null }), recapEdition({ facts: { awards } }));
    assert.equal(awardsOf(result), undefined);
    assert.deepEqual(codes(result), notes);
  }
});

test('an awards post with no game matched makes no card and no note of its own', () => {
  const result = replyCards(join(RECAP_OPENING, AWARDS), recapEdition({ facts: { awards: ONE_AWARD } }));
  assert.deepEqual([result.status, result.cards], ['none', []]);
  assert.deepEqual(codes(result), Array(2).fill({ code: 'unknown_team', post: null, field: 'team' }));
});

test("the awards post's verdict runs to 60 characters, and a longer one is kept whole with a note", () => {
  for (const [length, notes] of [[60, []], [61, [{ code: 'over_length', post: 5, field: 'verdict' }]]]) {
    const verdict = 'v'.repeat(length);
    const result = replyCards(recapReply({ awards: `AWARDS\n\nVERDICT: ${verdict}` }), recapEdition());
    assert.equal(awardsOf(result).verdict, verdict);
    assert.deepEqual(codes(result), notes);
  }
});

test('hostile text in a preview or recap is read in linear time', () => {
  const size = 200_000;
  const long = {
    versus: 'vs. '.repeat(size / 4),
    slashes: '/'.repeat(size),
    'team names': 'BENCH MOB vs. '.repeat(size / 14),
    'blank lines': '\n'.repeat(size),
    spaces: ' '.repeat(size),
    delimiters: '%%%\n'.repeat(size / 4),
    'awards posts': 'AWARDS\nVERDICT: x\n%%%\n'.repeat(size / 24),
    'headline posts': 'HEADLINE: x\nVERDICT: x\n%%%\n'.repeat(size / 28),
  };
  for (const [name, text] of Object.entries(long)) {
    // CPU time, not the clock: other work on the machine must not fail this.
    const start = process.cpuUsage();
    replyCards(previewReply({ mob: mobPost({ watch: `WATCH: ${text}` }), taco: `x${text}x\n\n${tacoPost}` }), previewEdition());
    replyCards(recapReply({ mob: `x${text}x\n${MOB_RECAP}` }), recapEdition());
    replyCards(recapReply({ awards: `${text}AWARDS${text}\n\nVERDICT: ${text}` }), recapEdition());
    // In the opening, and in many posts above the first game.
    replyCards(join(`HEADLINE: x${text}x`, TIE_POST), recapEdition());
    replyCards(join(`x${text}x\n\n${PREVIEW_OPENING}`, tacoPost), previewEdition());
    const { user, system } = process.cpuUsage(start);
    const took = (user + system) / 1000;
    assert.ok(took < 2000, `${name} took ${Math.round(took)}ms`);
  }
});
