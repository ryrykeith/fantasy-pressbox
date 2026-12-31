/**
 * The storylines an operator writes down in config/storylines.yml: what a
 * season was about, in their own words, by season.
 *
 *   storylines:
 *     2025:
 *       - Punt Intended started 0-5 and won it all.
 *
 * They are optional, and nothing here writes one or guesses one. A season's
 * lines are copied into its season summary (src/seasonSummary.mjs).
 *
 * Like a rivalry's note (src/rivalries.mjs), a storyline is about real people.
 * It lives only in the operator's league folder and in a league file they
 * export, and a refusal never repeats it: it names the season and the line's
 * place in its list, because a refusal is copied into chats and logs.
 *
 * NODE-FREE: this module imports nothing from `node:`, so the browser core can
 * use it. It reads no files.
 */
import { parseYaml } from './lib/yaml.mjs';

/** Where the file lives, relative to a league folder. */
export const STORYLINES_FILE = 'config/storylines.yml';

/** How many lines one season may have, and how long each may be, in characters. */
export const STORYLINES_PER_SEASON = 8;
export const STORYLINE_MAX_LENGTH = 200;

const refusal = (source, message) => new Error(`${source}: ${message}`);

/**
 * One season's list, checked and trimmed. `where` is how a refusal names the
 * season ("2025").
 */
export function checkStorylineList(list, { source = STORYLINES_FILE, where }) {
  if (!Array.isArray(list)) throw refusal(source, `${where} must be a list, one "- " line per storyline.`);
  if (list.length > STORYLINES_PER_SEASON) {
    throw refusal(source, `${where} has ${list.length} storylines. The most is ${STORYLINES_PER_SEASON}.`);
  }
  return list.map((value, index) => {
    const label = `${where}, storyline ${index + 1}`;
    if (typeof value !== 'string') {
      throw refusal(source, `${label} must be text. Put a line with a colon or # in it in "double quotes".`);
    }
    const text = value.trim();
    if (text === '') throw refusal(source, `${label} is empty.`);
    if ([...text].length > STORYLINE_MAX_LENGTH) {
      throw refusal(source, `${label} is longer than ${STORYLINE_MAX_LENGTH} characters.`);
    }
    if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)) throw refusal(source, `${label} must be one line of plain text.`);
    // The YAML this package writes can hold one kind or the other, so a league
    // file with both could be exported and never imported.
    if (text.includes('"') && text.includes("'")) {
      throw refusal(source, `${label} uses both " and ' marks. Use one kind.`);
    }
    return text;
  });
}

/**
 * Reads config/storylines.yml's text.
 *
 * @param text    the file's text, or null/undefined when the league has none
 * @param source  how a refusal names the file
 * @returns       `{ '<season>': [line, ...] }`, a season with no line left out
 */
export function parseStorylines(text, { source = STORYLINES_FILE } = {}) {
  if (text === null || text === undefined) return {};
  let parsed;
  try {
    parsed = parseYaml(text);
  } catch (error) {
    // The reader quotes the line it stopped at, so only its number is passed on.
    const line = /line (\d+)/.exec(error.message)?.[1];
    throw refusal(source, `could not be read${line ? ` (line ${line})` : ''}. Write each storyline as one "- " line under its season.`);
  }
  return parseStorylineTable(parsed, { source });
}

/**
 * Reads the table config/storylines.yml parses to, which is also what a league
 * file carries as `settings.declared.storylines`. Same result and refusals as
 * parseStorylines.
 */
export function parseStorylineTable(parsed, { source = STORYLINES_FILE } = {}) {
  if (parsed === null || parsed === undefined) return {};
  const isTable = (value) => typeof value === 'object' && !Array.isArray(value);
  if (!isTable(parsed)) throw refusal(source, 'must be a table with `storylines:` in it.');
  if (Object.keys(parsed).some((key) => key !== 'storylines')) {
    throw refusal(source, 'holds something besides `storylines:`, which is the only key.');
  }
  const seasons = parsed.storylines;
  if (seasons === null || seasons === undefined) return {};
  if (!isTable(seasons)) throw refusal(source, '`storylines:` must list the lines under a season, such as `2025:`.');
  const bySeason = {};
  for (const [season, list] of Object.entries(seasons)) {
    if (!/^2\d{3}$/.test(season)) throw refusal(source, 'every key under `storylines:` must be a season, such as `2025:`.');
    if (list === null) continue;
    const lines = checkStorylineList(list, { source, where: season });
    if (lines.length) bySeason[season] = lines;
  }
  return bySeason;
}

/**
 * The declared storylines as the table config/storylines.yml and a league file
 * hold, or null when there are none: parseStorylineTable reads back exactly
 * what this returns.
 */
export function storylineTable(bySeason) {
  return Object.keys(bySeason).length ? { storylines: structuredClone(bySeason) } : null;
}
