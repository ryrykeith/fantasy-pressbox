/**
 * replyCards: a short rankings reply read into image cards
 * (docs/plans/image-cards.md). Previews and recaps are in
 * reply-cards-games.test.mjs, trades in reply-cards-trades.test.mjs. Every league, team, player and score here is
 * invented, and nothing reaches the network.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { replyCards } from '../src/core/index.mjs';
import { findJsonBlock, formatPost, looksCollapsed, splitPosts } from '../src/validate.mjs';
import { contractSample } from './fixtures/image-card-samples.mjs';

const TEAMS = [
  { rosterId: 4, team: 'Bench Mob', record: '5-1' },
  { rosterId: 2, team: 'Taco Tuesday', record: '4-2' },
  { rosterId: 1, team: 'Kickoff Kings', record: '3-3' },
  { rosterId: 7, team: 'Bye Week Blues', record: '1-5' },
];
/** Ranks before this edition: Bench Mob 4, Taco Tuesday 2, Kickoff Kings 1, Bye Week Blues 3. */
const BASIS = {
  week: 5,
  label: 'week-5',
  weeksSpanned: 1,
  ranks: [
    { rosterId: 1, rank: 1 },
    { rosterId: 2, rank: 2 },
    { rosterId: 7, rank: 3 },
    { rosterId: 4, rank: 4 },
  ],
};
const HEADLINE = 'Two unbeaten teams walked in and neither walked out';
const BODY =
  'Up three on 151.32 points, the most in the league, with a backup quarterback starting. ' +
  'The case against is a bench that scored 9.4.';
const VERDICT = 'Best team here, one injury from a committee meeting.';
const FENCE = '`'.repeat(3);

const edition = ({ teams = TEAMS, basis = BASIS, context = {} } = {}) => ({
  task: 'rankings',
  context: { task: 'rankings', length: 'short', outputFormat: 'sleeper', week: 6, ...context },
  cardFacts: { task: 'rankings', leagueName: 'The Example League', week: 6, teams, lastRanking: null, movementBasis: basis },
});

const opening = (headline = `HEADLINE: ${HEADLINE}`) => `POWER RANKINGS • 1/5\n\n${headline}\n\nThe body of the opening.`;
const teamPost = (header, { body = BODY, verdict = `VERDICT: ${VERDICT}` } = {}) =>
  ['POWER RANKINGS • 2/5', header, body, verdict].filter(Boolean).join('\n\n');
const blockOf = (value) => `${FENCE}json\n${JSON.stringify(value, null, 2)}\n${FENCE}`;
const ranksOf = (teams) => teams.map(({ team }, index) => ({ rank: index + 1, team }));
const join = (...posts) => posts.join('\n\n%%%\n\n');

/** A whole good reply for `teams`, in rank order; `posts` replaces a post by its index. */
function goodReply({ teams = TEAMS, posts = {}, block = blockOf(ranksOf(teams)) } = {}) {
  const all = [opening(), ...teams.map(({ team }, index) => teamPost(`🔥 ${index + 1}. ${team.toUpperCase()} ↑9`))];
  return join(...all.map((post, index) => posts[index] ?? post), ...(block ? [block] : []));
}

const codes = ({ notes }) => notes.map(({ code, post, field }) => ({ code, post, field }));
const cardFor = ({ cards }, rosterId) => cards.find((card) => card.kind === 'rankings-team' && card.rosterId === rosterId);

/** The team id a header line is matched to, or the note's code. */
function matched(header, names) {
  const teams = names.map((team, index) => ({ rosterId: index + 1, team, record: '1-1' }));
  const result = replyCards(join(opening(), teamPost(header), blockOf(ranksOf(teams))), edition({ teams, basis: null }));
  const card = result.cards.find((entry) => entry.kind === 'rankings-team');
  return card ? card.team : result.notes.find((note) => note.post === 2).code;
}

test('a short reply gives the cover and one card per team, shaped as in the contract', () => {
  const result = replyCards(goodReply(), edition());
  assert.equal(result.status, 'ready');
  assert.equal(result.label, null);
  assert.deepEqual(result.notes, []);
  assert.equal(result.cards.length, 5);
  assert.deepEqual(result.cards[0], {
    kind: 'rankings-cover',
    post: 1,
    week: 6,
    leagueName: 'The Example League',
    headline: HEADLINE,
    firstEdition: false,
    weeksSpanned: 1,
    climbs: [{ rosterId: 4, team: 'Bench Mob', movement: 3 }],
    falls: [{ rosterId: 1, team: 'Kickoff Kings', movement: -2 }],
    order: [
      { rank: 1, rosterId: 4, team: 'Bench Mob', record: '5-1', movement: 3 },
      { rank: 2, rosterId: 2, team: 'Taco Tuesday', record: '4-2', movement: 0 },
      { rank: 3, rosterId: 1, team: 'Kickoff Kings', record: '3-3', movement: -2 },
      { rank: 4, rosterId: 7, team: 'Bye Week Blues', record: '1-5', movement: -1 },
    ],
  });
  // The contract's rankings-team sample, field for field.
  assert.deepEqual(result.cards[1], {
    kind: 'rankings-team',
    post: 2,
    rank: 1,
    rosterId: 4,
    team: 'Bench Mob',
    record: '5-1',
    movement: 3,
    body: BODY,
    verdict: VERDICT,
  });
});

test("the contract's rankings samples and its wrapped result are what replyCards returns", () => {
  const { cards } = replyCards(goodReply(), edition());
  assert.deepEqual(cards[0], contractSample('### rankings-cover'));
  assert.deepEqual(cards[1], contractSample('### rankings-team'));

  const posts = { 4: teamPost('4. BYE WEEK BLUES', { verdict: `VERDICT: ${'v'.repeat(68)}` }) };
  const result = replyCards(goodReply({ posts }), edition());
  assert.equal(result.cards.length, 5);
  // The contract leaves the cards out of this one.
  assert.deepEqual({ ...result, cards: [] }, contractSample('## 6. One sample per card kind'));
});

test("a card's numbers never come from the prose, and posts are matched by name, not place", () => {
  const posts = { 1: teamPost('💀 9. KICKOFF KINGS (0-6) ↓8'), 3: teamPost('💀 8. BENCH MOB (0-6) ↓7') };
  const result = replyCards(goodReply({ posts }), edition());
  const { post, rank, record, movement } = cardFor(result, 4);
  assert.deepEqual({ post, rank, record, movement }, { post: 4, rank: 1, record: '5-1', movement: 3 });
  assert.deepEqual(result.notes, []);
});

test('a missing label or a part over its limit is a note, and the text stays whole', () => {
  const longBody = 'x'.repeat(201);
  // 61 characters as checkPosts counts them, and more as UTF-16 units.
  const longVerdict = `${'y'.repeat(60)}🔥`;
  const posts = {
    0: opening('No label here.'),
    1: teamPost('1. BENCH MOB', { verdict: '' }),
    2: teamPost('2. TACO TUESDAY', { body: longBody, verdict: `VERDICT: ${longVerdict}` }),
    3: teamPost('3. KICKOFF KINGS', { body: '' }),
  };
  const result = replyCards(goodReply({ posts }), edition());
  assert.equal(result.cards.length, 5);
  assert.equal(result.cards[0].headline, null);
  assert.equal(cardFor(result, 4).verdict, null);
  assert.equal(cardFor(result, 4).body, BODY);
  assert.equal(cardFor(result, 2).body, longBody);
  assert.equal(cardFor(result, 2).verdict, longVerdict);
  assert.equal(cardFor(result, 1).body, null);
  assert.deepEqual(codes(result), [
    { code: 'missing_label', post: 1, field: 'headline' },
    { code: 'missing_label', post: 2, field: 'verdict' },
    { code: 'over_length', post: 3, field: 'body' },
    { code: 'over_length', post: 3, field: 'verdict' },
    { code: 'missing_label', post: 4, field: 'body' },
  ]);
  assert.equal(result.notes[3].reason, 'VERDICT is 61 characters; the limit is 60.');
});

test('parts at exactly their limits get no note', () => {
  const posts = {
    0: opening(`HEADLINE: ${'h'.repeat(70)}`),
    1: teamPost('1. BENCH MOB', { body: 'b'.repeat(200), verdict: `VERDICT: ${'v'.repeat(60)}` }),
  };
  assert.deepEqual(replyCards(goodReply({ posts }), edition()).notes, []);
});

test('a second VERDICT line and text after the verdict stay in the body', () => {
  const posts = { 1: `${teamPost('1. BENCH MOB')}\n\nVERDICT: Another one.\n\nA last word.` };
  const card = cardFor(replyCards(goodReply({ posts }), edition()), 4);
  assert.equal(card.verdict, VERDICT);
  assert.match(card.body, /VERDICT: Another one\.\n\nA last word\.$/);
});

test('a header line is matched whatever stands around the name', () => {
  const names = ["Sam's Example Club", 'Bench Mob', 'Bench Mob (and co)', '2.10', '🦄🦄', 'Straße 7'];
  const cases = [
    ['🥇 1. SAM’S EXAMPLE CLUB ↑2', "Sam's Example Club"],
    ['#4 BENCH MOB (19-9) • #1 seed', 'Bench Mob'],
    ['#4 BENCH MOB (5-1-1) — ', 'Bench Mob'],
    ['😤 BENCH MOB 108.46', 'Bench Mob'],
    ['1️⃣ 1. Bench Mob NEW', 'Bench Mob'],
    ['🥈 2. BENCH MOB (AND CO) ↓1', 'Bench Mob (and co)'],
    ['🥈 2. 2.10 ↑1', '2.10'],
    ['🦄 3. 🦄🦄 —', '🦄🦄'],
    ['6. STRASSE 7 (3-3)', 'Straße 7'],
  ];
  for (const [header, team] of cases) assert.equal(matched(header, names), team, header);
});

test('a name inside a longer name, word, number or sentence is not a match', () => {
  assert.equal(matched('2. BENCH MOB (AND CO) ↓1', ['Bench Mob', 'Taco Tuesday']), 'unknown_team');
  assert.equal(matched('2. BENCH MOBSTERS', ['Bench Mob']), 'unknown_team');
  assert.equal(matched('Bench Mob beat Taco Tuesday', ['Bench Mob', 'Taco Tuesday']), 'unknown_team');
  assert.equal(matched('10. 7 ↑1', ['10', '7']), '7');
  assert.equal(matched('2. 2.10 ↑1', ['2', '10', '2.10']), '2.10');
  assert.equal(matched('🔥 4. 💀 —', ['🔥', '💀']), '💀');
  assert.equal(matched('🔥 4. 💀 —', ['🔥', 'Bench Mob']), 'unknown_team');
  assert.equal(matched('🔥 💀', ['🔥', '💀']), '💀');
});

test('a team named only in the body does not claim the post', () => {
  const posts = { 1: teamPost('1. BENCH MOBB', { body: 'Taco Tuesday\n\nKickoff Kings' }) };
  const result = replyCards(goodReply({ posts }), edition());
  assert.equal(cardFor(result, 4), undefined);
  assert.equal(cardFor(result, 2).post, 3);
  assert.deepEqual(codes(result), [
    { code: 'unknown_team', post: 2, field: 'team' },
    { code: 'unknown_team', post: null, field: 'team' },
  ]);
  // The cover still has its row.
  assert.equal(result.cards[0].order[0].team, 'Bench Mob');
});

test('two teams with one name are never guessed between', () => {
  const teams = [...TEAMS, { rosterId: 9, team: 'Bench Mob', record: '0-6' }];
  const result = replyCards(goodReply({ teams }), edition({ teams }));
  assert.ok(!result.cards.some((card) => card.kind === 'rankings-team' && card.team === 'Bench Mob'));
  assert.equal(result.cards.length, 4);
  const ambiguous = result.notes.filter((note) => note.code === 'ambiguous_team');
  assert.deepEqual(ambiguous.map((note) => note.post), [null, null, 2, 6]);
});

test('a second post about one team gives no second card', () => {
  const posts = { 2: teamPost('2. BENCH MOB') };
  const result = replyCards(goodReply({ posts }), edition());
  assert.equal(result.cards.filter((card) => card.rosterId === 4).length, 1);
  assert.ok(result.notes.some((note) => note.code === 'unknown_team' && note.post === 3));
});

test('a block with an unknown team, a repeated rank, a bad rank or a team left out gets notes, and the cover keeps every row', () => {
  const block = blockOf([
    { rank: 1, team: 'Bench Mob' },
    { rank: 1, team: 'Taco Tuesday' },
    { rank: 99, team: 'Kickoff Kings' },
    { rank: 4, team: 'Invented Strangers' },
    null,
  ]);
  const result = replyCards(goodReply({ block }), edition());
  assert.equal(result.cards.length, 5);
  assert.equal(result.cards[0].order.length, 4);
  assert.ok(result.cards[0].order.every((row) => row.rank === null && row.movement === null));
  assert.deepEqual(result.cards[0].climbs, []);
  assert.deepEqual(result.cards[0].falls, []);
  assert.deepEqual(codes(result), [
    ...Array(2).fill({ code: 'unknown_team', post: null, field: 'team' }),
    ...Array(4).fill({ code: 'invalid_value', post: null, field: 'rank' }),
  ]);
  assert.doesNotMatch(JSON.stringify(result.notes), /Strangers|99/);
});

test('one team left out of the block does not cost the others their ranks', () => {
  const block = blockOf([{ rank: '1', team: 'Bench Mob' }, { rank: 2, team: 'TACO TUESDAY' }, { rank: 3, team: 'Kickoff Kings' }]);
  const { cards } = replyCards(goodReply({ block }), edition());
  assert.deepEqual(cards[0].order.map((row) => row.rank), [1, 2, 3, null]);
  assert.deepEqual(cards[0].climbs, [{ rosterId: 4, team: 'Bench Mob', movement: 3 }]);
});

test('no rankings cards without a readable block', () => {
  for (const block of [null, `${FENCE}json\n[{ "rank": 1,\n${FENCE}`, `${FENCE}json\n[{ "rank": 1,`, blockOf([]), blockOf({ rank: 1 })]) {
    const result = replyCards(goodReply({ block }), edition());
    assert.equal(result.status, 'none');
    assert.deepEqual(result.cards, []);
    assert.deepEqual(codes(result), [{ code: 'missing_block', post: null, field: null }]);
  }
  assert.equal(replyCards('', edition()).status, 'none');
  assert.equal(replyCards(undefined, edition()).status, 'none');
});

test('posts each wrapped in a code fence are read, and the last is not taken for the block', () => {
  const wrap = (text) => text.split('\n\n%%%\n\n').map((post) => `${FENCE}\n${post}\n${FENCE}`).join('\n%%%\n');
  const good = replyCards(goodReply(), edition());
  const wrapped = `${wrap(goodReply({ block: null }))}\n%%%\n${blockOf(ranksOf(TEAMS))}`;
  assert.deepEqual(replyCards(wrapped, edition()), good);
  // One fence around the whole reply.
  assert.deepEqual(replyCards(`${FENCE}text\n${goodReply()}\n${FENCE}`, edition()), good);
  // With no block, the reason is that it is missing.
  const [note] = replyCards(wrap(goodReply({ block: null })), edition()).notes;
  assert.equal(note.code, 'missing_block');
  assert.match(note.reason, /has no JSON block/);
});

test('a reply that lost its blank lines still gives its cards, with a note', () => {
  const result = replyCards(goodReply().replace(/\n{2,}/g, '\n'), edition());
  assert.equal(result.cards.length, 5);
  assert.equal(cardFor(result, 4).body, BODY);
  assert.deepEqual(codes(result), [{ code: 'collapsed', post: null, field: null }]);
});

test('Windows line endings change nothing', () => {
  assert.deepEqual(replyCards(goodReply().replace(/\n/g, '\r\n'), edition()), replyCards(goodReply(), edition()));
});

test('a first edition has no movement', () => {
  const [cover, team] = replyCards(goodReply(), edition({ basis: null })).cards;
  assert.equal(cover.firstEdition, true);
  assert.equal(cover.weeksSpanned, null);
  assert.deepEqual([cover.climbs, cover.falls], [[], []]);
  assert.ok(cover.order.every((row) => row.movement === null));
  assert.equal(team.movement, null);
});

test('tied climbs are all listed, over the weeks the arrows span', () => {
  // Before: Kings, Blues, Mob, Taco. Now: Mob, Taco, Kings, Blues.
  const ranks = [1, 7, 4, 2].map((rosterId, index) => ({ rosterId, rank: index + 1 }));
  const [cover] = replyCards(goodReply(), edition({ basis: { ...BASIS, week: 3, weeksSpanned: 3, ranks } })).cards;
  assert.equal(cover.weeksSpanned, 3);
  assert.deepEqual(cover.climbs.map((row) => [row.team, row.movement]), [['Bench Mob', 2], ['Taco Tuesday', 2]]);
  assert.deepEqual(cover.falls.map((row) => [row.team, row.movement]), [['Kickoff Kings', -2], ['Bye Week Blues', -2]]);
});

test('a team the last ranking left out has null movement, not 0', () => {
  const basis = { ...BASIS, ranks: BASIS.ranks.filter((entry) => entry.rosterId !== 2) };
  assert.equal(cardFor(replyCards(goodReply(), edition({ basis })), 2).movement, null);
});

test('a catch-up label comes back with the cards and is not part of a post', () => {
  const label = 'Week 6 power rankings (catch-up edition)';
  const late = edition({ context: { writtenAfterTheFact: { week: 6 } } });
  const plain = replyCards(goodReply(), late);
  assert.equal(plain.label, label);
  assert.deepEqual(replyCards(`${label}\n\n${goodReply()}`, late), plain);
  // Without an opening, the label sits above a team's post.
  const noOpening = goodReply().split('%%%').slice(1).join('%%%').trim();
  const result = replyCards(`${label}\n\n${noOpening}`, late);
  assert.equal(cardFor(result, 4).post, 1);
  assert.equal(cardFor(result, 4).body, BODY);
  assert.deepEqual(codes(result), [{ code: 'missing_label', post: null, field: 'headline' }]);
});

test('other editions, full-length ones and iMessage ones are unsupported', () => {
  const unsupported = { status: 'unsupported', label: null, cards: [], notes: [] };
  const rankings = edition();
  assert.deepEqual(replyCards(goodReply(), { ...rankings, context: { ...rankings.context, length: undefined } }), unsupported);
  assert.deepEqual(replyCards(goodReply(), edition({ context: { outputFormat: 'imessage' } })), unsupported);
  for (const task of ['waiver-report', 'tank-watch', 'constructor', '__proto__', undefined]) {
    const cardFacts = { ...rankings.cardFacts, task };
    assert.deepEqual(replyCards(goodReply(), { ...rankings, task, cardFacts }), unsupported, String(task));
  }
  assert.deepEqual(replyCards(goodReply(), { ...rankings, cardFacts: null }), unsupported);
  assert.deepEqual(replyCards(goodReply()), unsupported);
});

test('a full-length reply to a short prompt keeps its text, and its tiers post makes no card', () => {
  const posts = Object.fromEntries(TEAMS.map(({ team }, index) => [index + 1, teamPost(`${index + 1}. ${team}`, { body: `${BODY}\n\n${BODY}` })]));
  const reply = goodReply({ posts, block: null });
  const result = replyCards(join(reply, 'TIER 1 — PLEASE STOP\n\n🥇 Bench Mob', blockOf(ranksOf(TEAMS))), edition());
  assert.equal(result.cards.length, 5);
  assert.equal(cardFor(result, 4).body, `${BODY}\n\n${BODY}`);
  assert.deepEqual(result.notes.map((note) => note.code), [...Array(4).fill('over_length'), 'unknown_team']);
});

test('hostile text is read in linear time and reaches no prototype', () => {
  const hostileBlock = `${FENCE}json\n[{"__proto__": {"rank": 1, "team": "Bench Mob"}}, {"rank": 1, "team": {"toString": 1}}, {"rank": 1, "team": "__proto__"}]\n${FENCE}`;
  const result = replyCards(goodReply({ block: hostileBlock }), edition());
  assert.equal(result.notes.filter((note) => note.code === 'unknown_team').length, 3);
  assert.equal({}.rank, undefined);

  const size = 200_000;
  const long = {
    spaces: ' '.repeat(size),
    'blank lines': '\n'.repeat(size),
    digits: '1'.repeat(size),
    'team names': 'BENCH MOB '.repeat(size / 10),
    colons: ':'.repeat(size),
    'open fences': `${FENCE}a\n`.repeat(size / 5),
    backticks: '`'.repeat(size),
    emoji: '🔥'.repeat(size / 2),
    delimiters: '%%%\n'.repeat(size / 4),
  };
  for (const [name, text] of Object.entries(long)) {
    // CPU time, not the clock: other work on the machine must not fail this.
    const start = process.cpuUsage();
    replyCards(goodReply({ posts: { 1: `x${text}x`, 2: teamPost(`x${text}x`) }, block: `x${text}x\n${blockOf(ranksOf(TEAMS))}` }), edition());
    const { user, system } = process.cpuUsage(start);
    const took = (user + system) / 1000;
    // Quadratic matching on this much text takes tens of seconds.
    assert.ok(took < 2000, `${name} took ${Math.round(took)}ms`);
  }
});

test('the shared reply helpers read posts as before, now in linear time', () => {
  assert.deepEqual(splitPosts('one\n \t%%% \n\n%%%\r\n\n two \n%%%'), ['one', 'two']);
  assert.deepEqual(splitPosts('100 %%% kept\n%%%%'), ['100 %%% kept\n%%%%']);
  assert.equal(formatPost('a  b \t\n\t\nc  '), 'a  b\n\nc');
  assert.equal(looksCollapsed('a\n \nb\nc'), false);
  const two = `${FENCE}\nnot this\n${FENCE}\n${FENCE}JSON\n[1]${FENCE}  \nafter`;
  const found = findJsonBlock(two);
  assert.deepEqual(found.value, [1]);
  assert.equal(two.slice(found.start, found.end), `${FENCE}JSON\n[1]${FENCE}  `);
});
