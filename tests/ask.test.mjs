/**
 * The shared command-line question (src/ask.mjs), driven through its own
 * input and output streams instead of a terminal.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';

import { PromptClosedError, askUntil } from '../src/ask.mjs';

function streams() {
  const input = new PassThrough();
  const output = new PassThrough();
  let shown = '';
  const waiters = [];
  output.on('data', (chunk) => {
    shown += chunk.toString();
    for (const waiter of waiters.splice(0)) waiter();
  });
  /** Resolves once the output has shown `text` `times` times. */
  const until = async (text, times = 1) => {
    while (shown.split(text).length - 1 < times) await new Promise((resolve) => waiters.push(resolve));
  };
  return { input, output, until, shown: () => shown };
}

const parseNumber = (text) => {
  const n = Number(text.trim());
  if (!Number.isInteger(n)) throw new Error('Type a whole number.');
  return n;
};

test('a bad answer is asked again with the reason, and a good one is returned', async () => {
  const io = streams();
  const asked = askUntil('Number: ', parseNumber, { input: io.input, output: io.output });
  await io.until('Number: ');
  io.input.write('seven\n');
  await io.until('Number: ', 2);
  assert.match(io.shown(), /Type a whole number\./);
  io.input.write('7\n');
  assert.equal(await asked, 7);
});

test('a prompt closed before an answer stops instead of asking again', async () => {
  const io = streams();
  const asked = askUntil('Number: ', parseNumber, { input: io.input, output: io.output });
  await io.until('Number: ');
  io.input.end();
  await assert.rejects(asked, PromptClosedError);
  assert.equal(io.shown().split('Number: ').length - 1, 1, 'asked only once');
  assert.doesNotMatch(io.shown(), /readline was closed/);
});

test('a prompt closed after a bad answer stops too', async () => {
  const io = streams();
  const asked = askUntil('Number: ', parseNumber, { input: io.input, output: io.output });
  await io.until('Number: ');
  io.input.write('x\n');
  await io.until('Number: ', 2);
  io.input.end();
  await assert.rejects(asked, /Stopped: .*Nothing was written\./);
});
