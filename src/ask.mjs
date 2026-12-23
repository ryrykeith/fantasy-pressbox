/**
 * One question on the command line, asked until its answer parses. Shared by
 * the CLI's questions (catch-up's choices, rooting's league order and team).
 *
 * Only a parse error asks again, with the error's message. A prompt that is
 * closed or aborted before it is answered (Ctrl-C, Ctrl-D, the input ending)
 * stops with PromptClosedError, so the command exits non-zero having written
 * nothing, rather than asking again forever.
 */
import { createInterface } from 'node:readline/promises';

/** The prompt closed before an answer: the command stops. */
export class PromptClosedError extends Error {
  constructor() {
    super('Stopped: the question was closed before it was answered. Nothing was written.');
    this.name = 'PromptClosedError';
  }
}

const CLOSED = Symbol('closed');

/**
 * Asks `question` until `parse(answer)` returns rather than throws, and
 * returns what it returned. `input` and `output` default to the terminal.
 */
export async function askUntil(question, parse, { input = process.stdin, output = process.stdout } = {}) {
  const rl = createInterface({ input, output });
  let closed = false;
  const closing = new Promise((resolve) => {
    rl.once('close', () => {
      closed = true;
      resolve(CLOSED);
    });
  });
  try {
    while (true) {
      if (closed) throw new PromptClosedError();
      let answer;
      try {
        answer = await Promise.race([rl.question(question), closing]);
      } catch {
        throw new PromptClosedError();
      }
      if (answer === CLOSED) throw new PromptClosedError();
      try {
        return parse(answer);
      } catch (error) {
        output.write(`  ${error.message}\n`);
      }
    }
  } finally {
    rl.close();
  }
}
