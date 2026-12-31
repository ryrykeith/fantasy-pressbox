/**
 * replyCards: a short trade report read into image cards
 * (docs/plans/image-cards.md). Every league, team, player and value here is
 * invented, and nothing reaches the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { replyCards } from '../src/core/index.mjs';
import { checkPosts } from '../src/validate.mjs';
import { contractSample } from './fixtures/image-card-samples.mjs';

const CREDIT = 'Values: FantasyCalc (fantasycalc.com)';
const TEAMS = [
  { rosterId: 2, team: 'Taco Tuesday', record: '4-2' },
  { rosterId: 7, team: 'Bye Week Blues', record: '1-5' },
  { rosterId: 4, team: 'Bench Mob', record: '5-1' },
];
const player = (name, position, nflTeam) => ({ type: 'player', name, position, nflTeam });
const JO = player('Jo Specimen', 'RB', 'NYJ');
const LEE = player('Lee Sample', 'WR', 'BUF');
const PICK = { type: 'pick', season: '2028', round: 1, originalTeam: 'Taco Tuesday' };
const FAAB = { type: 'faab', amount: 25 };
const LINEUPS = {
  2: { before: 118.2, after: 124.5, change: 6.3 },
  7: { before: 101.4, after: 95, change: -6.4 },
  4: null,
};
/** Trade `number` as cardFacts carries it, from `[rosterId, gets]` for each side. */
const tradeOf = (number, ...sides) => ({
  trade: number,
  contentsUnknown: false,
  teams: sides.map(([rosterId]) => ({ rosterId, team: TEAMS.find((team) => team.rosterId === rosterId).team })),
  sides: sides.map(([rosterId, gets]) => ({
    ...TEAMS.find((team) => team.rosterId === rosterId),
    gets,
    projectedLineup: LINEUPS[rosterId],
  })),
});
const SAMPLE = tradeOf(1, [2, [JO]], [7, [LEE, PICK, FAAB]]);
const LAST_RANKING = {
  week: 6,
  label: 'week-6',
  quotable: true,
  order: [4, 2, 7].map((rosterId, index) => ({ rosterId, team: `Team ${rosterId}`, rank: index + 1 })),
};
const edition = ({ trades = [SAMPLE], teams = TEAMS, facts = {}, context = {} } = {}) => ({
  task: 'trade-report',
  context: { task: 'trade-report', length: 'short', outputFormat: 'sleeper', week: 7, ...context },
  cardFacts: { task: 'trade-report', leagueName: 'The Example League', week: 7, teams, lastRanking: LAST_RANKING, movementBasis: null, trades, ...facts },
});

const DEAL = {
  headline: 'A starter for a future',
  decidedBy: 'Specimen starts right away and adds 6.3 points to the projected lineup.',
  body: 'Taco Tuesday are 4-2 and bought this season. Bye Week Blues are 1-5 and sold it.',
  wouldChange: 'If the 2028 1st lands in the top three, this flips.',
};
const SIDE = {
  reason: 'Specimen replaces an empty flex, and nobody they gave up was starting.',
  body: 'The lineup goes from 118.2 to 124.5 projected points a week. The cost is a 1st they expect to be late.',
  verdict: 'Paid in 2028 money, which is not real yet.',
};
const lines = (...parts) => parts.filter((part) => part !== null).join('\n\n');
const dealPost = ({ trade = 'TRADE 1', gets = 'TACO TUESDAY GET: Nobody Real (QB, XXX)\nBYE WEEK BLUES GET: 99 FAAB', extra = null, ...parts } = {}) => {
  const { headline, decidedBy, body, wouldChange } = { ...DEAL, ...parts };
  const top = trade === null ? 'TRADE REPORT • 1/3' : `TRADE REPORT • 1/3\n${trade}`;
  return lines(top, gets, `HEADLINE: ${headline}`, `DECIDED BY: ${decidedBy}`, body, `WOULD CHANGE: ${wouldChange}`, extra);
};
const sidePost = (team, grade, { trade = 'TRADE 1', extra = null, ...parts } = {}) => {
  const { reason, body, verdict } = { ...SIDE, ...parts };
  return lines(`TRADE REPORT • 2/3\n${trade}`, team, grade === null ? null : `GRADE: ${grade}`, `REASON: ${reason}`, body, `VERDICT: ${verdict}`, extra);
};
const join = (...posts) => posts.join('\n\n%%%\n\n');
const reply = ({ deal = dealPost(), a = sidePost('TACO TUESDAY', 'A-'), b = sidePost('BYE WEEK BLUES', 'B') } = {}) => join(deal, a, b);
const codes = ({ notes }) => notes.map(({ code, post, field }) => [code, post, field]);
const shape = ({ cards }) => cards.map((card) => [card.kind, card.post, card.trade, card.rosterId ?? null]);
const dealOf = ({ cards }, trade = 1) => cards.find((card) => card.kind === 'trade-deal' && card.trade === trade);
const sideOf = ({ cards }, rosterId, trade = 1) =>
  cards.find((card) => card.kind === 'trade-side' && card.trade === trade && card.rosterId === rosterId);

test("a two-team trade gives a deal card and two side cards, the contract's samples field for field", () => {
  const result = replyCards(reply(), edition());
  assert.equal(result.status, 'ready');
  assert.equal(result.label, null);
  assert.deepEqual(result.notes, []);
  assert.equal(result.cards.length, 3);
  // The items are the league's, with a pick and FAAB, whatever the GET lines say.
  assert.deepEqual(result.cards[0], {
    kind: 'trade-deal',
    post: 1,
    trade: 1,
    week: 7,
    sides: [
      { rosterId: 2, team: 'Taco Tuesday', gets: [JO] },
      { rosterId: 7, team: 'Bye Week Blues', gets: [LEE, PICK, FAAB] },
    ],
    ...DEAL,
    result: { winnerRosterId: 2, winner: 'Taco Tuesday', size: 'narrow', gapSteps: 2 },
    creditLine: null,
  });
  assert.deepEqual(result.cards[1], {
    kind: 'trade-side',
    post: 2,
    trade: 1,
    rosterId: 2,
    team: 'Taco Tuesday',
    record: '4-2',
    rank: 2,
    rankedWeek: 6,
    grade: 'A-',
    ...SIDE,
    projectedLineup: LINEUPS[2],
    creditLine: null,
  });
  assert.deepEqual(result.cards[0], contractSample('### trade-deal'));
  assert.deepEqual(result.cards[1], contractSample('### trade-side'));
  assert.deepEqual(shape(result)[2], ['trade-side', 3, 1, 7]);
});

test('the winner and size follow the gap between the grades', () => {
  const cases = [
    ['B', 'B', null, 'even', 0],
    ['A-', 'B+', null, 'even', 1],
    ['D-', 'F', null, 'even', 1],
    ['A-', 'B', 2, 'narrow', 2],
    ['B-', 'B+', 7, 'narrow', 2],
    ['F', 'D', 7, 'narrow', 2],
    ['A-', 'B-', 2, 'clear', 3],
    ['F', 'A+', 7, 'clear', 12],
  ];
  for (const [a, b, winnerRosterId, size, gapSteps] of cases) {
    const result = replyCards(reply({ a: sidePost('TACO TUESDAY', a), b: sidePost('BYE WEEK BLUES', b) }), edition());
    const winner = TEAMS.find((team) => team.rosterId === winnerRosterId)?.team ?? null;
    assert.deepEqual(dealOf(result).result, { winnerRosterId, winner, size, gapSteps }, `${a} and ${b}`);
    assert.deepEqual([sideOf(result, 2).grade, sideOf(result, 7).grade], [a, b]);
    assert.deepEqual(result.notes, []);
  }
});

test('without both grades there is no result, and the cards stay', () => {
  const missing = replyCards(reply({ b: sidePost('BYE WEEK BLUES', null) }), edition());
  assert.equal(missing.cards.length, 3);
  assert.equal(dealOf(missing).result, null);
  assert.equal(sideOf(missing, 7).grade, null);
  assert.equal(sideOf(missing, 2).grade, 'A-');
  assert.deepEqual(codes(missing), [['missing_label', 3, 'grade']]);

  for (const grade of ['F-', 'F+', 'E', 'A++', 'a-', 'A- (barely)', '92', 'constructor']) {
    const result = replyCards(reply({ b: sidePost('BYE WEEK BLUES', grade) }), edition());
    assert.equal(sideOf(result, 7).grade, null, grade);
    assert.equal(dealOf(result).result, null, grade);
    assert.deepEqual(codes(result), [['invalid_value', 3, 'grade']], grade);
  }

  const noPost = replyCards(join(dealPost(), sidePost('TACO TUESDAY', 'A-')), edition());
  assert.equal(dealOf(noPost).result, null);
  assert.deepEqual(codes(noPost), [['unknown_team', null, 'team']]);
});

test('a minus typed as a longer dash is read as the same grade', () => {
  for (const dash of ['\u2212', '\u2013', '\u2011']) {
    const result = replyCards(reply({ a: sidePost('TACO TUESDAY', `A${dash}`) }), edition());
    assert.equal(sideOf(result, 2).grade, 'A-');
    assert.deepEqual(result.notes, []);
  }
});

test('a team in two trades gets a card in each, told apart by the trade number', () => {
  const second = tradeOf(2, [4, [FAAB]], [2, [LEE]]);
  const text = join(
    reply(),
    dealPost({ trade: 'TRADE 2', gets: 'BENCH MOB GET: 25 FAAB\nTACO TUESDAY GET: Lee Sample (WR, BUF)', headline: 'Loose change' }),
    sidePost('BENCH MOB', 'D', { trade: 'TRADE 2' }),
    sidePost('TACO TUESDAY', 'B+', { trade: 'TRADE 2' }),
  );
  const result = replyCards(text, edition({ trades: [SAMPLE, second] }));
  assert.deepEqual(result.notes, []);
  assert.deepEqual(shape(result), [
    ['trade-deal', 1, 1, null],
    ['trade-side', 2, 1, 2],
    ['trade-side', 3, 1, 7],
    ['trade-deal', 4, 2, null],
    ['trade-side', 5, 2, 4],
    ['trade-side', 6, 2, 2],
  ]);
  assert.deepEqual([sideOf(result, 2, 1).grade, sideOf(result, 2, 2).grade], ['A-', 'B+']);
  assert.deepEqual(dealOf(result, 2).result, { winnerRosterId: 2, winner: 'Taco Tuesday', size: 'clear', gapSteps: 7 });
  assert.equal(dealOf(result, 1).result.size, 'narrow');
});

test('the same two teams trading twice keep their items and grades apart, in any post order', () => {
  const trades = [SAMPLE, tradeOf(2, [2, [FAAB]], [7, [JO]])];
  const again = { trade: 'TRADE 2' };
  const posts = [
    sidePost('BYE WEEK BLUES', 'A', again),
    dealPost({ ...again, headline: 'And back again' }),
    dealPost(),
    sidePost('TACO TUESDAY', 'C', again),
    sidePost('TACO TUESDAY', 'A-'),
    sidePost('BYE WEEK BLUES', 'B'),
  ];
  const result = replyCards(join(...posts), edition({ trades }));
  assert.deepEqual(result.notes, []);
  assert.deepEqual(result.cards.map((card) => card.post), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(dealOf(result, 2).sides.map((side) => side.gets), [[FAAB], [JO]]);
  assert.equal(dealOf(result, 2).result.winnerRosterId, 7);
  assert.equal(dealOf(result, 1).result.winnerRosterId, 2);
});

test('a post whose TRADE number and teams disagree makes no card', () => {
  const second = tradeOf(2, [4, [FAAB]], [2, [LEE]]);
  const cases = {
    'deal of another trade': [{ deal: dealPost({ trade: 'TRADE 2' }) }, 1],
    'deal with one team wrong': [{ deal: dealPost({ gets: 'TACO TUESDAY GET: a\nBENCH MOB GET: b' }) }, 1],
    'deal with one GET line': [{ deal: dealPost({ gets: 'TACO TUESDAY GET: a' }) }, 1],
    'deal with no GET line': [{ deal: dealPost({ gets: null }) }, 1],
    'deal with an unknown team': [{ deal: dealPost({ gets: 'TACO TUESDAY GET: a\nNOBODY HERE GET: b' }) }, 1],
    'deal with no number': [{ deal: dealPost({ trade: null }) }, 1],
    'side in another trade': [{ b: sidePost('BYE WEEK BLUES', 'B', { trade: 'TRADE 2' }) }, 3],
    'side with no such trade': [{ b: sidePost('BYE WEEK BLUES', 'B', { trade: 'TRADE 9' }) }, 3],
    'side of a team not in it': [{ b: sidePost('BENCH MOB', 'B') }, 3],
    'side of nobody': [{ b: sidePost('NOBODY HERE', 'B') }, 3],
  };
  for (const [name, [posts, post]] of Object.entries(cases)) {
    const result = replyCards(reply(posts), edition({ trades: [SAMPLE, second] }));
    assert.equal(result.cards.length, 2, name);
    assert.ok(!result.cards.some((card) => card.post === post), name);
    assert.deepEqual(codes(result).filter(([, at]) => at !== null), [['unknown_team', post, 'team']], name);
    assert.doesNotMatch(result.notes[0].reason, /NOBODY/i);
  }
});

test('a second post for the same side or deal is noted, and the first is kept', () => {
  const result = replyCards(join(reply(), sidePost('TACO TUESDAY', 'F'), dealPost()), edition());
  assert.equal(result.cards.length, 3);
  assert.equal(sideOf(result, 2).grade, 'A-');
  assert.deepEqual(codes(result), [['unknown_team', 4, 'team'], ['unknown_team', 5, 'team']]);
});

test('two teams with one name are ambiguous, and neither gets a card', () => {
  const teams = [...TEAMS, { rosterId: 9, team: 'taco tuesday', record: '0-6' }];
  const result = replyCards(reply(), edition({ teams }));
  assert.deepEqual(shape(result), [['trade-side', 3, 1, 7]]);
  assert.deepEqual(codes(result).slice(0, 2), [['ambiguous_team', 1, 'team'], ['ambiguous_team', 2, 'team']]);
});

test('three teams or unknown contents give one note per trade and no cards', () => {
  const three = tradeOf(1, [2, [JO]], [7, [LEE]], [4, []]);
  const unknown = { trade: 2, contentsUnknown: true, teams: [{ rosterId: 2, team: 'Taco Tuesday' }], sides: null };
  const unwritten = { ...unknown, trade: 3 };
  const gets = 'TACO TUESDAY GET: a\nBYE WEEK BLUES GET: b\nBENCH MOB GET: no players';
  const text = join(
    reply({ deal: dealPost({ gets }) }),
    sidePost('BENCH MOB', 'C'),
    'TRADE REPORT • 5/5\nTRADE 2\n\nTaco Tuesday made a trade and its contents are unknown.',
  );
  const result = replyCards(text, edition({ trades: [three, unknown, unwritten] }));
  assert.equal(result.status, 'none');
  assert.deepEqual(result.cards, []);
  assert.deepEqual(codes(result), [
    ['unsupported_trade', 1, 'trade'],
    ['unsupported_trade', 5, 'trade'],
    ['unsupported_trade', null, 'trade'],
  ]);
});

const PRICED = {
  marketCredit: { line: CREDIT },
  trades: [{ sides: [{ received: { players: [{ market: { value: 4321 } }] }, receivedMarketTotal: { value: 5678 } }] }],
};

test('a card whose post quotes a market value carries the credit, printed or not', () => {
  const quoting = { body: 'Specimen is priced at 4,321 today, and nobody asked why.' };
  const bare = sidePost('TACO TUESDAY', 'A-', quoting);
  const credited = sidePost('TACO TUESDAY', 'A-', { ...quoting, extra: CREDIT });
  assert.equal(checkPosts(bare, { context: PRICED }).creditMissing.length, 1);
  for (const a of [bare, credited]) {
    const result = replyCards(reply({ a }), edition({ context: PRICED }));
    assert.equal(sideOf(result, 2).creditLine, CREDIT);
    // The printed line is not left in the body as well.
    assert.equal(sideOf(result, 2).body, quoting.body);
    assert.equal(sideOf(result, 7).creditLine, null);
    assert.equal(dealOf(result).creditLine, null);
    assert.deepEqual(result.notes, []);
  }
  const deal = dealPost({ decidedBy: 'The side with 5678 in value also starts him.' });
  assert.equal(dealOf(replyCards(reply({ deal }), edition({ context: PRICED }))).creditLine, CREDIT);
  // With no market in the edition, the number is only a number.
  assert.equal(sideOf(replyCards(reply({ a: bare }), edition()), 2).creditLine, null);
});

test('a guillotine league has no records, and an unread ranking gives no rank', () => {
  const trades = [{ ...SAMPLE, sides: SAMPLE.sides.map((side) => ({ ...side, record: null, projectedLineup: null })) }];
  const teams = TEAMS.map((team) => ({ ...team, record: null }));
  for (const lastRanking of [null, { ...LAST_RANKING, quotable: false }]) {
    const result = replyCards(reply(), edition({ trades, teams, facts: { lastRanking } }));
    assert.deepEqual(result.notes, []);
    const { record, rank, rankedWeek, projectedLineup } = sideOf(result, 2);
    assert.deepEqual([record, rank, rankedWeek, projectedLineup], [null, null, null, null]);
  }
});

test('missing and over-long parts are notes, and the text stays whole', () => {
  const deal = dealPost({ headline: 'h'.repeat(31), decidedBy: 'd'.repeat(101), body: 'b'.repeat(131), wouldChange: 'w'.repeat(91) });
  const a = sidePost('TACO TUESDAY', 'A-', { reason: 'r'.repeat(151), body: null, verdict: '' });
  const result = replyCards(reply({ deal, a }), edition());
  assert.equal(result.cards.length, 3);
  assert.equal(dealOf(result).decidedBy.length, 101);
  assert.deepEqual([sideOf(result, 2).body, sideOf(result, 2).verdict], [null, null]);
  assert.deepEqual(codes(result), [
    ['over_length', 1, 'headline'],
    ['over_length', 1, 'decidedBy'],
    ['over_length', 1, 'body'],
    ['over_length', 1, 'wouldChange'],
    ['over_length', 2, 'reason'],
    ['missing_label', 2, 'body'],
    ['missing_label', 2, 'verdict'],
  ]);
  assert.equal(result.notes[1].reason, 'DECIDED BY is 101 characters; the limit is 100.');
});

test('odd but readable posts: chat around the report, words from the layout in the text', () => {
  const headline = 'A preview of 2028';
  const a = sidePost('🌮 TACO TUESDAY', 'A-', { body: 'What they get: a starter.\nBye Week Blues get: a wait.' });
  const text = join('Here is your trade report!', dealPost({ headline }), a, sidePost('BYE WEEK BLUES', 'B'), 'Want another tone?');
  const result = replyCards(text, edition());
  assert.deepEqual(result.notes, []);
  assert.deepEqual(result.cards.map((card) => card.post), [2, 3, 4]);
  assert.equal(dealOf(result).headline, headline);
  assert.equal(sideOf(result, 2).body, 'What they get: a starter.\nBye Week Blues get: a wait.');
});

test('a team named with "get:" or a trade number is still found', () => {
  const rename = { 2: 'We Get: Paid', 7: 'Trade 1' };
  const named = (team) => ({ ...team, team: rename[team.rosterId] ?? team.team });
  const trades = [{ ...SAMPLE, teams: SAMPLE.teams.map(named), sides: SAMPLE.sides.map(named) }];
  const text = reply({
    deal: dealPost({ gets: 'WE GET: PAID GET: Jo Specimen (RB, NYJ)\nTRADE 1 GET: Lee Sample (WR, BUF)' }),
    a: sidePost('WE GET: PAID', 'A-'),
    b: sidePost('TRADE 1', 'B'),
  });
  const result = replyCards(text, edition({ trades, teams: TEAMS.map(named) }));
  assert.deepEqual(result.notes, []);
  assert.equal(result.cards.length, 3);
});

test('hostile text in a trade report is read in linear time', () => {
  const size = 200_000;
  const long = {
    gets: ' get:'.repeat(size / 5),
    'team gets': 'TACO TUESDAY GET: '.repeat(size / 18),
    'get lines': 'TACO TUESDAY GET: x\n'.repeat(size / 20),
    trades: 'TRADE 1\n'.repeat(size / 8),
    spaces: ' '.repeat(size),
    'blank lines': '\n'.repeat(size),
    digits: '1'.repeat(size),
    delimiters: '%%%\n'.repeat(size / 4),
  };
  for (const [name, text] of Object.entries(long)) {
    // CPU time, not the clock: other work on the machine must not fail this.
    const start = process.cpuUsage();
    replyCards(reply({ deal: `x${text}x\n${dealPost()}`, a: sidePost(`x${text}x`, text) }), edition({ context: PRICED }));
    const { user, system } = process.cpuUsage(start);
    const took = (user + system) / 1000;
    assert.ok(took < 2000, `${name} took ${Math.round(took)}ms`);
  }
});
