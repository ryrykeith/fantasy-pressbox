/**
 * Format-conditional sections inside prompt files.
 *
 * A prompt file is one edition's house style, shared by every league format.
 * The few passages that only make sense for some formats — dynasty asset
 * value, future draft capital — are wrapped in a delimited block:
 *
 *   <!-- format: dynasty -->
 *   ...instructions only a dynasty league should see...
 *   <!-- end format -->
 *
 * A block may name several formats (`<!-- format: dynasty, redraft -->`).
 * Blocks are resolved when the prompt is built, not left for the model to
 * interpret: a redraft league's model never reads the dynasty passage, so it
 * cannot be talked into following it. Unmarked text applies to every format.
 *
 * Why one file with blocks rather than one file per format: see "Format-
 * conditional sections" in docs/prompt-design.md.
 */
import { FORMAT_TYPES } from './format.mjs';

const OPEN = /^<!--\s*format:\s*(.*?)\s*-->$/;
const CLOSE = /^<!--\s*end format\s*-->$/;

/**
 * Keeps the blocks that name `formatType`, drops the rest, and strips every
 * marker. Malformed markup is an error rather than a best guess: a stray marker
 * would otherwise either leak into the prompt or swallow the rest of it.
 */
export function renderFormatBlocks(text, formatType, file = 'prompt') {
  const lines = text.split('\n');
  const hasBlocks = lines.some((line) => OPEN.test(line.trim()) || CLOSE.test(line.trim()));
  if (!hasBlocks) return text;

  if (!formatType) {
    throw new Error(
      `prompts/${file} has format-specific sections, but no league format was given to choose ` +
        'between them. Pass the resolved format type (context.league.format.type).',
    );
  }

  const kept = [];
  let open = null; // { formats, line } while inside a block

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const opening = line.trim().match(OPEN);
    if (opening) {
      if (open) {
        throw new Error(
          `prompts/${file} line ${lineNumber}: format blocks cannot be nested ` +
            `(the block opened on line ${open.line} is still open).`,
        );
      }
      const formats = opening[1].split(',').map((name) => name.trim()).filter(Boolean);
      const unknown = formats.filter((name) => !FORMAT_TYPES.includes(name));
      if (!formats.length || unknown.length) {
        throw new Error(
          `prompts/${file} line ${lineNumber}: unknown format "${unknown.join(', ') || opening[1]}" ` +
            `in a format block. Valid formats: ${FORMAT_TYPES.join(', ')}.`,
        );
      }
      open = { formats, line: lineNumber };
      return;
    }
    if (CLOSE.test(line.trim())) {
      if (!open) {
        throw new Error(
          `prompts/${file} line ${lineNumber}: "<!-- end format -->" without a matching ` +
            '"<!-- format: ... -->".',
        );
      }
      open = null;
      return;
    }
    if (!open || open.formats.includes(formatType)) kept.push(line);
  });

  if (open) {
    throw new Error(
      `prompts/${file}: the format block opened on line ${open.line} is never closed. ` +
        'End it with "<!-- end format -->".',
    );
  }

  // Dropping a block leaves the blank lines that surrounded it; collapse them
  // so the rendered prompt reads as if the block had never been there.
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * How long an edition's posts are (`--length`), and what a length block may name:
 *
 *   <!-- length: short -->
 *   ...instructions only a short edition should see...
 *   <!-- end length -->
 *
 * One prompt file holds both layouts, so the rules they share cannot drift
 * apart. A length block may sit beside format and `if` blocks, inside one, or
 * around one.
 */
export const LENGTHS = Object.freeze(['short', 'full']);

const LENGTH_OPEN = /^<!--\s*length:\s*(.*?)\s*-->$/;
const LENGTH_CLOSE = /^<!--\s*end length\s*-->$/;

/**
 * Keeps the blocks for `length`, drops the other's, and strips every marker.
 * Malformed markup is an error, as it is for format blocks.
 */
export function renderLengthBlocks(text, length = 'full', file = 'prompt') {
  if (!LENGTHS.includes(length)) {
    throw new Error(`Unknown length "${length}". Valid lengths: ${LENGTHS.join(', ')}.`);
  }
  const lines = text.split('\n');
  if (!lines.some((line) => LENGTH_OPEN.test(line.trim()) || LENGTH_CLOSE.test(line.trim()))) return text;

  const kept = [];
  let open = null; // { length, line } while inside a block

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const opening = line.trim().match(LENGTH_OPEN);
    if (opening) {
      if (open) {
        throw new Error(
          `prompts/${file} line ${lineNumber}: length blocks cannot be nested ` +
            `(the block opened on line ${open.line} is still open).`,
        );
      }
      if (!LENGTHS.includes(opening[1])) {
        throw new Error(
          `prompts/${file} line ${lineNumber}: unknown length "${opening[1]}" in a length block. ` +
            `Valid lengths: ${LENGTHS.join(', ')}.`,
        );
      }
      open = { length: opening[1], line: lineNumber };
      return;
    }
    if (LENGTH_CLOSE.test(line.trim())) {
      if (!open) {
        throw new Error(
          `prompts/${file} line ${lineNumber}: "<!-- end length -->" without a matching "<!-- length: ... -->".`,
        );
      }
      open = null;
      return;
    }
    if (!open || open.length === length) kept.push(line);
  });

  if (open) {
    throw new Error(
      `prompts/${file}: the length block opened on line ${open.line} is never closed. ` +
        'End it with "<!-- end length -->".',
    );
  }

  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Whether a prompt's text has a short layout: at least one `<!-- length: short -->` block. */
export function hasShortBlock(text) {
  return text.split('\n').some((line) => line.trim().match(LENGTH_OPEN)?.[1] === 'short');
}

/**
 * The context fields a prompt section may be conditioned on. Such a section
 * is kept only when the edition's context has the field; otherwise the model
 * never reads it:
 *
 *   <!-- if: writtenAfterTheFact -->
 *   ...instructions only a past week's edition should see...
 *   <!-- end if -->
 *
 * A condition may be negated, and several joined; all of them must hold:
 *
 *   <!-- if: weekUnderway and not bestBall -->
 *
 * Listed so a misspelt field is refused rather than silently never matching.
 */
export const CONTEXT_BLOCK_FIELDS = [
  'writtenAfterTheFact',
  'weekUnderway',
  'bestBall',
  'weekNotFinal',
  'previousWeekNotFinal',
  'tradesOff',
  'pickupsOff',
  'lastPlaceGame',
  'lastPlaceBattle',
  'lastSeason',
  'rankedBefore',
  'voice',
];

const IF_OPEN = /^<!--\s*if:\s*(.*?)\s*-->$/;
const IF_CLOSE = /^<!--\s*end if\s*-->$/;

/** `weekUnderway and not bestBall` → `[{ field, wanted }]`. */
const parseConditions = (text) =>
  text.split(/\s+and\s+/).map((part) => {
    const negated = part.match(/^not\s+(.*)$/);
    return { field: negated ? negated[1] : part, wanted: !negated };
  });

/**
 * Keeps the `<!-- if: ... -->` blocks whose conditions hold, drops the rest,
 * and strips every marker. `context` has a field when it is present and not
 * null; with no context it has none, so only a `not` holds. Malformed markup is
 * an error, as it is for format blocks.
 */
export function renderContextBlocks(text, context, file = 'prompt') {
  const lines = text.split('\n');
  if (!lines.some((line) => IF_OPEN.test(line.trim()) || IF_CLOSE.test(line.trim()))) return text;

  const has = (field) => context?.[field] !== undefined && context?.[field] !== null;
  const kept = [];
  let open = null; // { conditions, line } while inside a block

  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    const opening = line.trim().match(IF_OPEN);
    if (opening) {
      if (open) {
        throw new Error(
          `prompts/${file} line ${lineNumber}: "if" blocks cannot be nested ` +
            `(the block opened on line ${open.line} is still open).`,
        );
      }
      const conditions = parseConditions(opening[1]);
      const unknown = conditions.find(({ field }) => !CONTEXT_BLOCK_FIELDS.includes(field));
      if (unknown) {
        throw new Error(
          `prompts/${file} line ${lineNumber}: unknown context field "${unknown.field}" in an "if" block. ` +
            `Valid fields: ${CONTEXT_BLOCK_FIELDS.join(', ')}.`,
        );
      }
      open = { conditions, line: lineNumber };
      return;
    }
    if (IF_CLOSE.test(line.trim())) {
      if (!open) {
        throw new Error(`prompts/${file} line ${lineNumber}: "<!-- end if -->" without a matching "<!-- if: ... -->".`);
      }
      open = null;
      return;
    }
    if (!open || open.conditions.every(({ field, wanted }) => has(field) === wanted)) kept.push(line);
  });

  if (open) {
    throw new Error(
      `prompts/${file}: the "if" block opened on line ${open.line} is never closed. End it with "<!-- end if -->".`,
    );
  }

  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
