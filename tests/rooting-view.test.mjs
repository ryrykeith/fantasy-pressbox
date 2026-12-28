import test from 'node:test';
import assert from 'node:assert/strict';

import { buildRootingReport } from '../src/rooting.mjs';
import { describeRootingReport } from '../src/rootingCommand.mjs';
import { ROOTING_BEST_BALL_NOTE, leagueLetter, renderRootingHtml,rootingBuiltAtText, rootingGroup, rootingView } from '../src/rootingView.mjs';
import * as core from '../src/core/index.mjs';

// Every league, team, player and account name here is invented.

const BUILT_AT = '2026-12-20T17:00:00.000Z';

const PLAYERS = {
  p1: { name: 'Avery Quill', position: 'QB', team: 'KC' },
  p2: { name: 'Bram Ostler', position: 'RB', team: 'DET' },
  p3: { name: 'Cato Wren', position: 'WR', team: 'MIA' },
  p4: { name: 'Dace Holloway', position: 'TE', team: 'SF' },
  p5: { name: 'Ezra Pell', position: 'WR', team: 'BUF' },
  p6: { name: 'Fenn Marlow', position: 'RB', team: 'PHI' },
  p7: { name: 'Gale Thorn', position: 'K', team: 'GB' },
};

const league = (leagueId, name, weight, mine, opponent, extra = {}) => ({
  leagueId,
  name,
  weight,
  team: `${name} Team`,
  opponent: `${name} Rival`,
  titleRace: null,
  starters: { mine, opponent },
  ...extra,
});

/** Four leagues weighted 4, 3, 2 and 1; one player per score, plus both-sides and neutral cases. */
function sampleReport({ names = {}, players = PLAYERS } = {}) {
  return buildRootingReport({
    season: '2026',
    week: 16,
    builtAt: BUILT_AT,
    players,
    leagues: [
      league('L4', names.L4 ?? 'Quill Cup', 4, ['p1', 'p5'], ['p6'], { titleRace: false }),
      league('L3', names.L3 ?? 'Ink Bowl', 3, ['p2'], ['p5', 'p7']),
      league('L2', names.L2 ?? 'Slate League', 2, ['p3', 'p7'], ['p6']),
      league('L1', names.L1 ?? 'Fern Trophy', 1, ['p4'], ['p7']),
      { leagueId: 'L0', name: names.L0 ?? 'Dusty League', weight: 2, leftOut: 'no-opponent' },
      { leagueId: 'LZ', name: 'Old Keeper', weight: 0 },
    ],
  });
}

const allViewPlayers = (view) => [
  ...view.for.flatMap((group) => group.players),
  ...view.against.flatMap((group) => group.players),
  ...view.neutral,
];

test('league letters run A to Z, then AA, AB', () => {
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52].map(leagueLetter), ['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA']);
});

test('with weights 4, 3, 2 and 1, scores 4, 3, 2 and 1 fall in Most, Some, Some and A little', () => {
  assert.deepEqual([4, 3, 2, 1].map((score) => rootingGroup(score, 4)), ['Most', 'Some', 'Some', 'A little']);
  assert.deepEqual([-4, -3, -2, -1].map((score) => rootingGroup(score, 4)), ['Most', 'Some', 'Some', 'A little']);

  const view = rootingView(sampleReport());
  const groupOf = Object.fromEntries(
    [...view.for, ...view.against].flatMap((group) => group.players.map((row) => [row.name, group.label])),
  );
  assert.equal(groupOf['Avery Quill'], 'Most'); // 4
  assert.equal(groupOf['Bram Ostler'], 'Some'); // 3
  assert.equal(groupOf['Cato Wren'], 'Some'); // 2
  assert.equal(groupOf['Dace Holloway'], 'A little'); // 1
  assert.equal(groupOf['Fenn Marlow'], 'Most'); // -6
});

test('custom weights 10 and 1 give Most only to 10 and above', () => {
  const report = buildRootingReport({
    week: 3,
    builtAt: BUILT_AT,
    players: PLAYERS,
    leagues: [league('big', 'Big One', 10, ['p1', 'p2'], ['p3']), league('small', 'Small One', 1, ['p1', 'p4'], ['p2'])],
  });
  const view = rootingView(report);
  const groups = Object.fromEntries(view.for.map((group) => [group.label, group.players.map((row) => row.score)]));
  assert.deepEqual(groups, { Most: [11], Some: [9], 'A little': [1] });
  assert.deepEqual(view.against.map((group) => group.label), ['Most']);
  assert.equal(rootingGroup(9.99, 10), 'Some');
  assert.equal(rootingGroup(5, 10), 'Some');
  assert.equal(rootingGroup(4.9, 10), 'A little');
});

test('rootingView letters the counted leagues, keeps every player and lists both sides first', () => {
  const report = sampleReport();
  const before = JSON.stringify(report);
  const view = rootingView(report);
  assert.equal(JSON.stringify(report), before, 'the report is not changed');

  assert.deepEqual(Object.keys(view).sort(), ['against', 'bothSides', 'builtAt', 'for', 'leagues', 'leftOut', 'neutral', 'season', 'week'].sort());
  assert.deepEqual(view.leagues.map((l) => [l.leagueId, l.letter]), [['L4', 'A'], ['L3', 'B'], ['L2', 'C'], ['L1', 'D']]);
  assert.deepEqual(view.leftOut.map((l) => l.leagueId).sort(), ['L0', 'LZ']);

  const reportRows = [...report.players.for, ...report.players.against, ...report.players.neutral];
  assert.equal(allViewPlayers(view).length, reportRows.length);
  for (const row of allViewPlayers(view)) {
    const original = reportRows.find((r) => r.playerId === row.playerId);
    assert.equal(row.score, original.score);
    assert.equal(row.position, original.position);
    for (const entry of row.leagues) {
      assert.equal(entry.letter, view.leagues.find((l) => l.leagueId === entry.leagueId).letter);
      assert.ok(['mine', 'opponent'].includes(entry.side));
    }
  }
  for (const group of [...view.for, ...view.against]) assert.ok(group.players.length, 'empty groups are dropped');

  // Ezra Pell: yours in A (4), against you in B (3): root for. Gale Thorn: yours in C, against in B and D: -2.
  assert.deepEqual(
    view.bothSides.map((row) => [row.name, row.verdict, row.yours, row.against]),
    [
      ['Ezra Pell', 'for', ['A'], ['B']],
      ['Gale Thorn', 'against', ['C'], ['B', 'D']],
    ],
  );
  // A player on both sides is in its own group too.
  assert.ok(allViewPlayers(view).some((row) => row.name === 'Ezra Pell'));
  assert.ok(allViewPlayers(view).some((row) => row.name === 'Gale Thorn'));
});

test('a both-sides player who cancels out is neutral and listed after for and against', () => {
  const report = buildRootingReport({
    week: 2,
    builtAt: BUILT_AT,
    players: PLAYERS,
    leagues: [league('a', 'Alpha', 2, ['p1', 'p2'], ['p3']), league('b', 'Beta', 2, ['p3'], ['p1'])],
  });
  const view = rootingView(report);
  assert.deepEqual(view.bothSides.map((row) => [row.name, row.verdict]), [['Cato Wren', 'neutral'], ['Avery Quill', 'neutral']].sort((x, y) => (x[0] < y[0] ? -1 : 1)));
  assert.deepEqual(view.neutral.map((row) => row.name), view.bothSides.map((row) => row.name));
  assert.equal(view.for.length, 1);
  assert.deepEqual(view.against, []);
});

// ---------------------------------------------------------------------------
// The page

/** The tags in a document, in order, with attribute values blanked. */
const tagsOf = (html) => html.match(/<[^>]*>/g).map((tag) => tag.replace(/"[^"]*"/g, '""'));

/** The text inside each <section>, split at each <h2>/<h3>, with its count and rows. */
function headedCounts(html) {
  const parts = html.split(/(?=<h[23]>)/).slice(1);
  return parts.map((part) => {
    const heading = part.match(/^<h[23]>([^<]*)<span class="count">\((\d+)\)<\/span><\/h[23]>/);
    return { heading: heading?.[1].trim(), count: Number(heading?.[2]), part };
  });
}

const pageOf = (report, options = { who: 'quillfan', builtAtText: 'Read Sunday 20 December at 5:00 pm' }) =>
  renderRootingHtml(rootingView(report), options);

test('the page carries the title, the key, both sides, the two columns, left out and the footer', () => {
  const html = pageOf(sampleReport());
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /<title>Who to root for in week 16<\/title>/);
  assert.match(html, /<h1>Who to root for in week 16<\/h1>/);
  assert.match(html, /quillfan, across 4 Sleeper leagues/);
  assert.match(html, /Quill Cup<\/span><span class="matchup">Quill Cup Team vs Quill Cup Rival<\/span> <span class="race">out of the title race<\/span>/);
  assert.equal((html.match(/out of the title race/g) ?? []).length, 1, 'titleRace null says nothing');
  assert.match(html, /Most important first/);
  assert.match(html, /filled: starts for you/);
  assert.match(html, /outlined: starts for your opponent/);
  assert.match(html, /<h2>On both sides/);
  assert.match(html, /Ezra Pell<\/span><span class="verdict for">root for<\/span><span class="where">yours in A, against you in B<\/span>/);
  assert.match(html, /Gale Thorn<\/span><span class="verdict against">root against<\/span><span class="where">yours in C, against you in B, D<\/span>/);
  assert.match(html, /<section class="column for"><h2>Root for/);
  assert.match(html, /<section class="column against"><h2>Root against/);
  assert.match(html, /<span class="detail">WR · MIA<\/span>/);
  assert.match(html, /<span class="chip mine"><span aria-hidden="true">A<\/span><span class="sr"> Quill Cup: starts for you<\/span><\/span>/);
  assert.match(html, /<span class="chip theirs"><span aria-hidden="true">A<\/span><span class="sr"> Quill Cup: starts for your opponent<\/span><\/span>/);
  assert.match(html, /<h2>Leagues left out/);
  assert.match(html, /Read Sunday 20 December at 5:00 pm/);
  assert.match(html, /Lineups can change until kickoff/);
  assert.match(html, /@media \(prefers-color-scheme:dark\)/);
  assert.match(html, /@media \(max-width:679px\)/);
  assert.match(html, /print-color-adjust:exact/);
  assert.match(html, /break-inside:avoid/);
  assert.doesNotMatch(html, /\bhe\b|\bhis\b|\bhim\b/i);
});

test("chips use Root for's green filled and Root against's red outlined, and both sides runs in two columns from 680px", () => {
  const html = pageOf(sampleReport());
  const style = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  assert.match(style, /\.chip\.mine\{background:var\(--for\);border-color:var\(--for\);color:var\(--for-fg\)\}/);
  assert.match(style, /\.chip\.theirs\{background:transparent;border-color:var\(--against\);color:var\(--against\)\}/);
  assert.match(style, /\.column\.for h2\{color:var\(--for\)\}/);
  assert.match(style, /\.column\.against h2\{color:var\(--against\)\}/);
  assert.doesNotMatch(style, /--chip\b|#1f3a8a|#9db7ff/, 'no blue left');
  // The letter on the green fill is set for light, dark and print.
  for (const block of [style.match(/^:root\{[^}]*\}/m)[0], style.match(/prefers-color-scheme:dark\)\{:root\{[^}]*\}/)[0], style.match(/@media print\{:root\{[^}]*\}/)[0]]) {
    assert.match(block, /--for:#[0-9a-f]{6};--for-fg:#[0-9a-f]{6}/, block);
  }
  assert.match(style, /\.both-sides ul\{display:grid;grid-template-columns:1fr 1fr/);
  assert.match(style, /@media \(max-width:679px\)\{\.columns,\.both-sides ul\{grid-template-columns:1fr\}\}/);
});

test("rootingBuiltAtText is the reader's own time, as a person writes it, and the page shows it by default", () => {
  assert.equal(rootingBuiltAtText('2026-12-23T23:12:00.000Z', { timeZone: 'America/Chicago' }), 'Dec 23, 2026, 5:12 PM CST');
  assert.equal(rootingBuiltAtText('2026-07-04T16:05:00.000Z', { timeZone: 'America/New_York' }), 'Jul 4, 2026, 12:05 PM EDT');
  assert.equal(rootingBuiltAtText('not a time'), 'not a time');
  const page = renderRootingHtml(rootingView(sampleReport()), { who: 'quillfan', timeZone: 'America/Chicago' });
  assert.match(page, new RegExp(`<p>Built ${rootingBuiltAtText(BUILT_AT, { timeZone: 'America/Chicago' })}</p>`));
});

test('every player and every left-out league appears, and each heading count equals the rows under it', () => {
  const report = sampleReport();
  const html = pageOf(report);
  for (const row of [...report.players.for, ...report.players.against, ...report.players.neutral]) assert.ok(html.includes(row.name), row.name);
  for (const left of report.leftOut) {
    assert.ok(html.includes(left.name), left.name);
    assert.ok(html.includes(left.reason), left.reason);
  }

  const sections = headedCounts(html);
  assert.ok(sections.length >= 6);
  // Group headings (h3) count their own rows; column headings (h2) count every row up to the next h2.
  for (let i = 0; i < sections.length; i += 1) {
    const { part, count, heading } = sections[i];
    const isColumn = /^<h2>/.test(part);
    let span = part;
    if (isColumn) for (let j = i + 1; j < sections.length && /^<h3>/.test(sections[j].part); j += 1) span += sections[j].part;
    const rows = (span.match(/<li class="(player|both|left-out)">/g) ?? []).length;
    assert.equal(rows, count, `${heading} says ${count}`);
  }
  const playerRows = (html.match(/<li class="player">/g) ?? []).length;
  const total = report.players.for.length + report.players.against.length + report.players.neutral.length;
  assert.equal(playerRows, total);
});

test('an empty side says nobody, and no both-sides, neutral or left-out section appears when empty', () => {
  const report = buildRootingReport({ week: 1, builtAt: BUILT_AT, players: PLAYERS, leagues: [league('a', 'Alpha', 1, ['p1'], [])] });
  const html = pageOf(report, { who: 'quillfan' });
  assert.match(html, /across 1 Sleeper league</);
  assert.match(html, /Root against <span class="count">\(0\)<\/span><\/h2><p class="empty">/);
  assert.doesNotMatch(html, /On both sides|Neutral|Leagues left out/);
});

test('names holding markup, quotes or an event handler appear as text and add no element or attribute', () => {
  const hostile = {
    L4: '<script>alert(1)</script>',
    L3: '"><img src=x onerror=alert(1)>',
    L2: "' onmouseover='alert(1)",
    L1: '<a href="https://evil.example">x</a>',
    L0: '</style><b>left</b>',
  };
  const plainNames = { L4: 'Plain One', L3: 'Plain Two', L2: 'Plain Three', L1: 'Plain Four', L0: 'Plain Five' };
  const hostilePlayers = {
    ...PLAYERS,
    p1: { name: '<svg onload=alert(1)>', position: '<i>QB</i>', team: '"KC"' },
    p6: { name: "Fenn \"<u>Marlow</u>' onclick=x", position: 'RB', team: 'PHI' },
  };
  const plainPlayers = { ...PLAYERS, p1: { name: 'Plain Player', position: 'QB', team: 'KC' }, p6: { name: 'Plain Six', position: 'RB', team: 'PHI' } };

  const withTeams = (report, team) => ({ ...report, leagues: report.leagues.map((l) => ({ ...l, team, opponent: team })) });
  const bad = pageOf(withTeams(sampleReport({ names: hostile, players: hostilePlayers }), '<b onclick="x">Team</b>'), {
    who: '<marquee>"who"</marquee>',
    builtAtText: 'Read <em>now</em>',
  });
  const good = pageOf(withTeams(sampleReport({ names: plainNames, players: plainPlayers }), 'Plain Team'), { who: 'plainwho', builtAtText: 'Read now' });

  assert.deepEqual(tagsOf(bad), tagsOf(good), 'hostile names add no tag and no attribute');
  assert.ok(bad.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(bad.includes('&quot;&gt;&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(bad.includes('&#39; onmouseover=&#39;alert(1)'));
  assert.ok(bad.includes('&lt;marquee&gt;&quot;who&quot;&lt;/marquee&gt;'));
  assert.doesNotMatch(bad, /<(script|img|svg|a|b|i|u|em|marquee)\b/i);
  for (const tag of bad.match(/<[^>]*>/g)) assert.doesNotMatch(tag, /\son\w+=/i, tag);
});

test('the page holds no script and no address outside itself', () => {
  const html = pageOf(sampleReport());
  assert.doesNotMatch(html, /<script|<link|<img|<iframe|<object|<embed|@import|url\(|@font-face/i);
  assert.doesNotMatch(html, /\b(src|href|action|srcset|poster)=/i);
  assert.doesNotMatch(html, /https?:|\/\/[a-z]/i);
  assert.match(
    html,
    /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">/,
  );
});

// ---------------------------------------------------------------------------
// Best ball: nobody starts anyone, and points may not count

const reportOf = (leagues) => buildRootingReport({ season: '2026', week: 16, builtAt: BUILT_AT, players: PLAYERS, leagues });
const terminalOf = (report) => describeRootingReport(report, { who: 'quillfan', timeZone: 'America/Chicago' });
const times = (text, part) => text.split(part).length - 1;
const ORDINARY = league('o', 'Quill Cup', 2, ['p1', 'p2'], ['p3']);
// p1 is yours in both leagues, p2 yours in one and theirs in the other, p4 and p5 only in best ball.
const BEST_BALL = league('b', 'Fern Bash', 1, ['p1', 'p4'], ['p2', 'p5'], { bestBall: true });

test('the terminal marks a best ball league, says once that points may not count, and never says anyone starts', () => {
  const text = terminalOf(reportOf([ORDINARY, BEST_BALL]));
  assert.ok(
    text.includes(
      '  A  Quill Cup (weight 2): Quill Cup Team vs Quill Cup Rival\n' +
        '  B  Fern Bash (weight 1, best ball): Fern Bash Team vs Fern Bash Rival\n' +
        '  Best ball: his points count only if he makes the best lineup.\n\nOn both sides (1)\n',
    ),
    text,
  );
  assert.equal(times(text, ROOTING_BEST_BALL_NOTE), 1);
  assert.match(text, /^ {4}Avery Quill +QB KC +yours A, B$/m);
  assert.match(text, /^ {2}Bram Ostler +RB DET +root for +yours A +theirs B$/m);
  assert.doesNotMatch(text, /\bstart|\bwill (play|score)/i);
  for (const line of text.split('\n')) assert.ok(line.length <= 100, line);
});

test('the page says roster for a best ball chip and starts for an ordinary one, with the note once', () => {
  const html = pageOf(reportOf([ORDINARY, BEST_BALL]));
  const row = (name) => html.match(new RegExp(`<li class="player"><span class="name">${name}</span>.*?</li>`))[0];
  const chip = (kind, letter, words) => `<span class="chip ${kind}"><span aria-hidden="true">${letter}</span><span class="sr"> ${words}</span></span>`;
  assert.ok(row('Avery Quill').includes(chip('mine', 'A', 'Quill Cup: starts for you') + chip('mine', 'B', 'Fern Bash: on your roster')));
  assert.ok(row('Bram Ostler').includes(chip('mine', 'A', 'Quill Cup: starts for you') + chip('theirs', 'B', 'Fern Bash: on your opponent&#39;s roster')));
  assert.ok(row('Cato Wren').includes(chip('theirs', 'A', 'Quill Cup: starts for your opponent')));
  assert.doesNotMatch(html, /Fern Bash: starts/);
  assert.match(html, /Fern Bash Team vs Fern Bash Rival<\/span> <span class="race">best ball<\/span>/);
  assert.equal(times(html, '<span class="race">'), 1);
  assert.match(html, /filled: starts for you, or in best ball is on your roster\./);
  assert.match(html, /outlined: starts for your opponent, or in best ball is on your opponent&#39;s roster\./);
  assert.equal(times(html, ROOTING_BEST_BALL_NOTE), 1);
});

test('with only best ball leagues nothing says a player starts, and the title race mark sits beside best ball', () => {
  const report = reportOf([{ ...BEST_BALL, titleRace: false }, league('c', 'Slate Bash', 1, ['p3'], [], { bestBall: true })]);
  const html = pageOf(report);
  assert.doesNotMatch(html, /\bstarts\b/);
  assert.match(html, /filled: on your roster\./);
  assert.match(html, /outlined: on your opponent&#39;s roster\./);
  assert.match(html, /<span class="race">best ball, out of the title race<\/span>/);
  const text = terminalOf(report);
  assert.doesNotMatch(text, /\bstarts\b/);
  assert.match(text, /\(weight 1, best ball\): .*, out of the title race$/m);
  for (const shown of [html, text]) assert.equal(times(shown, ROOTING_BEST_BALL_NOTE), 1, 'once for two leagues');
});

test('without a counted best ball league the terminal and the page say what they always did', () => {
  // An ignored best ball league is left out, so it brings no note.
  for (const leagues of [[ORDINARY], [ORDINARY, { ...BEST_BALL, weight: 0 }]]) {
    const report = reportOf(leagues);
    const text = terminalOf(report);
    assert.ok(
      text.startsWith(
        'Rooting report for quillfan: 2026 week 16\n\nLeagues counted (1), most important first\n' +
          '  A  Quill Cup (weight 2): Quill Cup Team vs Quill Cup Rival\n\nRoot for (2)\n',
      ),
      text,
    );
    const html = pageOf(report);
    assert.ok(
      html.includes(
        '<p class="note">Most important first. <span class="chip mine" aria-hidden="true">A</span> filled: starts for you. ' +
          '<span class="chip theirs" aria-hidden="true">A</span> outlined: starts for your opponent.</p></section>',
      ),
    );
    for (const shown of [html, text]) assert.doesNotMatch(shown, /best ball|roster/i);
  }
});

test('the closing line says rosters only when every counted league is best ball', () => {
  const other = league('c', 'Slate Bash', 1, ['p3'], [], { bestBall: true });
  const cases = [
    ['all best ball', [BEST_BALL, other], 'Rosters'],
    ['every counted league best ball, an ordinary one ignored', [BEST_BALL, { ...ORDINARY, weight: 0 }], 'Rosters'],
    ['mixed', [ORDINARY, BEST_BALL], 'Lineups'],
    ['no best ball', [ORDINARY], 'Lineups'],
    ['no counted league', [{ ...BEST_BALL, weight: 0 }], 'Lineups'],
  ];
  for (const [label, leagues, word] of cases) {
    const report = reportOf(leagues);
    const html = pageOf(report);
    const text = terminalOf(report);
    assert.ok(html.includes(`<p>${word} can change until kickoff.</p></footer>`), label);
    const line = `${word} can change until kickoff, so run it again before the games.`;
    assert.ok(text.split('\n').includes(line), label);
    assert.ok(line.length <= 100, label);
    for (const shown of [html, text]) assert.equal(times(shown, 'can change until kickoff'), 1, label);
  }
});

test('core exports rootingView and renderRootingHtml', () => {
  assert.equal(core.rootingView, rootingView);
  assert.equal(core.renderRootingHtml, renderRootingHtml);
});
