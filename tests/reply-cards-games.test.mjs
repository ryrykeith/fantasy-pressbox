/**
 * replyCards: short preview and recap replies read into image cards
 * (docs/plans/image-cards.md). Every league, team, player and score here is
 * invented, and nothing reaches the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildCardFacts } from '../src/cardFacts.mjs';
import { replyCards } from '../src/core/index.mjs';
import { gradePredictions } from '../src/rankingGrades.mjs';
import { contractSample } from './fixtures/image-card-samples.mjs';

const FENCE = '`'.repeat(3);
const blockOf = (value) => `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
const join = (...posts) => posts.filter(Boolean).join('\n\n%%%\n\n');
const codes = ({ notes }) => notes.map(({ code, post, field }) => ({ code, post, field }));
const cardOf = ({ cards }, rosterId) => cards.find((card) => card.teams.some((side) => side.rosterId === rosterId));
const watches = (card) => card.teams.map((side) => side.watch);

const TEAMS = [
  { rosterId: 4, team: 'Bench Mob', record: '5-1' },
  { rosterId: 9, team: 'Sunday Scaries', record: '3-3' },
  { rosterId: 2, team: 'Taco Tuesday', record: '4-2' },
  { rosterId: 7, team: 'Bye Week Blues', record: '1-5' },
];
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
    ...facts,
  },
});

const PREVIEW_BODY =
  'Bench Mob have outscored everyone for two weeks. Sunday Scaries need Placeholder to win this alone, ' +
  'which he has been asked to do since September.';
const PREVIEW_OPENING = 'WEEK 7 PREVIEW • 1/4\n\nBench Mob walk in unbeaten in a month.\n\nSunday Scaries do not.';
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
  assert.deepEqual(result.cards.map((card) => card.post), [2, 3]);
  assert.deepEqual(result.cards[1], {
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
  assert.deepEqual(result.cards[1], contractSample('### preview'));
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
    assert.equal(result.cards.length, 2);
    assert.ok(result.cards.every((card) => card.prediction === null));
    assert.deepEqual(codes(result), [{ code: 'missing_block', post: null, field: null }]);
  }
  for (const entries of [[TACO_PICK], [TACO_PICK, MOB_PICK, MOB_PICK]]) {
    const { card, notes } = mobPreview({ block: blockOf(entries) });
    assert.equal(card.prediction, null);
    assert.deepEqual(notes.map((note) => [note.code, note.post]), [['invalid_value', 3]]);
  }
  const other = replyCards(previewReply({ block: blockOf([TACO_PICK, MOB_PICK, { ...MOB_PICK, team_b: 'Taco Tuesday' }, null]) }), previewEdition());
  assert.deepEqual(codes(other), Array(2).fill({ code: 'unknown_team', post: null, field: 'team' }));
  assert.ok(other.cards.every((card) => card.prediction.margin));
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
    assert.equal(result.cards.length, 2);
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
    assert.equal(result.cards.length, 1);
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
  assert.equal(twice.cards.length, 2);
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
    ...facts,
  },
});
const recapPost = (header, { headline = RECAP_HEADLINE, body = RECAP_BODY, verdict = RECAP_VERDICT } = {}) =>
  ['WEEK 7 RECAP • 2/5', header, headline && `HEADLINE: ${headline}`, body, verdict && `VERDICT: ${verdict}`].filter(Boolean).join('\n\n');
const RECAP_OPENING = 'WEEK 7 RECAP • 1/5\n\nWe went 0-1.\n\nBench Mob scored 122.38.';
const TIE_POST = recapPost('🥈 TACO TUESDAY 101.50\n💀 BYE WEEK BLUES 101.50');
const MOB_RECAP = recapPost('🔥 SUNDAY SCARIES 126.50\n🥇 BENCH MOB 122.38');
const AWARDS = 'WEEK 7 RECAP • 5/5\n\nAWARDS\n\nHIGH SCORE\n🔥 SUNDAY SCARIES 126.50\n🥇 BENCH MOB 122.38\n\nNEXT: new rankings.';
const recapReply = ({ mob = MOB_RECAP, tie = TIE_POST, extra = null, awards = AWARDS } = {}) =>
  join(RECAP_OPENING, extra ?? 'WEEK 7 RECAP • 2/5\n\nA word on nothing.', tie, mob, awards);

test("recap: one card per game, and the contract's sample field for field", () => {
  const result = replyCards(recapReply(), recapEdition());
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.notes, []);
  assert.equal(result.cards.length, 2);
  assert.deepEqual(result.cards[1], {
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
  assert.deepEqual(result.cards[1], contractSample('### recap'));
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
    assert.equal(result.cards.length, 2);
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

test('hostile text in a preview or recap is read in linear time', () => {
  const size = 200_000;
  const long = {
    versus: 'vs. '.repeat(size / 4),
    slashes: '/'.repeat(size),
    'team names': 'BENCH MOB vs. '.repeat(size / 14),
    'blank lines': '\n'.repeat(size),
    spaces: ' '.repeat(size),
    delimiters: '%%%\n'.repeat(size / 4),
  };
  for (const [name, text] of Object.entries(long)) {
    const start = performance.now();
    replyCards(previewReply({ mob: mobPost({ watch: `WATCH: ${text}` }), taco: `x${text}x\n\n${tacoPost}` }), previewEdition());
    replyCards(recapReply({ mob: `x${text}x\n${MOB_RECAP}` }), recapEdition());
    const took = performance.now() - start;
    assert.ok(took < 2000, `${name} took ${Math.round(took)}ms`);
  }
});
