import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PACKAGE_ROOT } from '../src/config.mjs';
import { buildRootingReport, LEFT_OUT_REASONS, weightsFromOrder } from '../src/rooting.mjs';

// The README's worked example (section "The rooting report") and the Sleeper
// notes in docs/sleeper-data.md are held to the code here. Every name is invented.

const read = (...parts) => readFileSync(join(PACKAGE_ROOT, ...parts), 'utf8');
const README = read('README.md');
const SLEEPER_DOC = read('docs', 'sleeper-data.md');

const PLAYERS = {
  1: { name: 'Avery Quill', position: 'QB', team: 'KC' },
  2: { name: 'Bram Ostler', position: 'RB', team: 'DET' },
  3: { name: 'Cato Wren', position: 'WR', team: 'MIA' },
};

// The README's league table, row for row: [name, your starters, your opponent's starters].
const EXAMPLE = [
  ['Quill Cup', ['1', '3'], ['2']],
  ['Ink Bowl', ['1'], ['3']],
  ['Margin League', ['2'], ['1', '3']],
];

function exampleReport() {
  const weights = weightsFromOrder(EXAMPLE.map(([name]) => name));
  return buildRootingReport({
    season: '2026',
    week: 12,
    builtAt: '2026-12-20T17:00:00.000Z',
    players: PLAYERS,
    leagues: EXAMPLE.map(([name, mine, opponent]) => ({
      leagueId: name,
      name,
      weight: weights.get(name),
      team: 'Quill Drivers',
      opponent: 'Ron Rockets',
      titleRace: null,
      starters: { mine, opponent },
    })),
  });
}

/** "3 + 2 - 1" or "-3 + 1": the sum as the README writes it, heaviest league first. */
function sumText(row) {
  return row.leagues
    .map((entry, index) => {
      const sign = entry.side === 'mine' ? '+' : '-';
      if (index === 0) return `${entry.side === 'mine' ? '' : '-'}${entry.weight}`;
      return `${sign} ${entry.weight}`;
    })
    .join(' ');
}

const scoreText = (score) => (score > 0 ? `+${score}` : String(score));

test("the README's league table is the example the test runs", () => {
  const report = exampleReport();
  assert.deepEqual(
    report.leagues.map((league) => [league.name, league.weight]),
    [['Quill Cup', 3], ['Ink Bowl', 2], ['Margin League', 1]],
  );
  for (const [name, mine, opponent] of EXAMPLE) {
    const weight = report.leagues.find((league) => league.name === name).weight;
    const names = (ids) => ids.map((id) => PLAYERS[id].name).join(', ');
    assert.ok(
      README.includes(`| ${name} | ${weight} | ${names(mine)} | ${names(opponent)} |`),
      `README has no table row for ${name}`,
    );
  }
});

test("the README's worked example sums to what buildRootingReport returns", () => {
  const { players } = exampleReport();
  const expected = [
    [players.for, 'root for'],
    [players.against, 'root against'],
    [players.neutral, 'neutral'],
  ];
  assert.deepEqual(
    expected.map(([rows]) => rows.map((row) => [row.name, row.score])),
    [[['Avery Quill', 4]], [['Bram Ostler', -2]], [['Cato Wren', 0]]],
  );
  for (const [rows, verdict] of expected) {
    for (const row of rows) {
      const line = `| ${row.name} | ${sumText(row)} = ${scoreText(row.score)} | ${verdict} |`;
      assert.ok(README.includes(line), `README is missing: ${line}`);
    }
  }
});

test('docs/sleeper-data.md lists the user endpoints and the two quirks of the user object', () => {
  assert.match(SLEEPER_DOC, /GET \/user\/\{username\}/);
  assert.match(SLEEPER_DOC, /GET \/user\/\{user_id\}\/leagues\/nfl\/\{season\}/);
  assert.match(SLEEPER_DOC, /HTTP 200 with the body `null`/);
  for (const key of ['email', 'phone', 'real_name', 'token', 'user_id', 'display_name']) {
    assert.ok(SLEEPER_DOC.includes(`\`${key}\``), `docs/sleeper-data.md never names ${key}`);
  }
});

test('docs/sleeper-data.md names every left-out case, and the README gives its reason', () => {
  for (const code of [...Object.keys(LEFT_OUT_REASONS), 'not-listed']) {
    assert.ok(SLEEPER_DOC.includes(`\`${code}\``), `docs/sleeper-data.md never names ${code}`);
  }
  for (const phrase of ['Not started', 'Best ball', 'No opponent', 'No team', 'Empty lineup', 'Weight 0', 'Not in `--leagues`', 'Could not be read']) {
    assert.ok(README.includes(`| ${phrase}`), `README's left-out table has no "${phrase}" row`);
  }
});
