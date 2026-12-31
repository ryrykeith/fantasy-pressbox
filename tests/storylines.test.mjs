/**
 * config/storylines.yml (src/storylines.mjs): the operator's own lines about a
 * season, their limits, and refusals that never repeat them. All invented.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { stringifyYaml } from '../src/lib/yaml.mjs';
import { STORYLINES_PER_SEASON, STORYLINE_MAX_LENGTH, parseStorylines, storylineTable } from '../src/storylines.mjs';

const file = (...lines) => `storylines:\n  2025:\n${lines.map((line) => `    - ${line}\n`).join('')}`;

test('lines are read by season, and what is written back reads the same', () => {
  const bySeason = parseStorylines(`${file('"Punt Intended: 0-5, then won it all."')}  2024:\n    - It's an invented year.\n`);
  assert.deepEqual(bySeason, { 2024: ["It's an invented year."], 2025: ['Punt Intended: 0-5, then won it all.'] });
  assert.deepEqual(parseStorylines(stringifyYaml(storylineTable(bySeason))), bySeason);
});

test('no file, an empty one and a season with no line declare none', () => {
  for (const text of [null, '', '# nothing yet\n', 'storylines:\n', 'storylines:\n  2025:\n']) {
    assert.deepEqual(parseStorylines(text), {}, String(text));
  }
  assert.equal(storylineTable({}), null);
});

test('the limits are accepted at their edge and refused past it', () => {
  const longest = 'a'.repeat(STORYLINE_MAX_LENGTH);
  assert.equal(parseStorylines(file(...Array(STORYLINES_PER_SEASON).fill(longest)))['2025'].length, STORYLINES_PER_SEASON);
  assert.throws(() => parseStorylines(file(...Array(STORYLINES_PER_SEASON + 1).fill('One.'))), /2025 has 9 storylines\. The most is 8/);
  assert.throws(() => parseStorylines(file('Fine.', `${longest}a`)), /2025, storyline 2 is longer than 200/);
});

test('a refusal names the place and never repeats the text', () => {
  const secret = 'Sekrit';
  const refused = {
    'too long': file(secret.repeat(40)),
    'both kinds of quote': file(`${secret} said "no" and didn't.`),
    'a table for a line': file(`${secret}: started 0-5`),
    'another key': `${secret}: 1\n`,
    'a season that is not a year': `storylines:\n  ${secret}:\n    - One.\n`,
    'a line for a list': `storylines:\n  2025: ${secret}\n`,
    'a line for a table': `storylines: ${secret}\n`,
    'broken YAML': `storylines:\n  2025:\n    - One.\n  ${secret}\n`,
    'a bracket list': `storylines:\n  2025: [${secret}]\n`,
  };
  for (const [label, text] of Object.entries(refused)) {
    assert.throws(
      () => parseStorylines(text),
      (error) => error.message.startsWith('config/storylines.yml: ') && !error.message.includes(secret),
      label,
    );
  }
});
