/**
 * The disk half of moving a league to its next season (src/nextSeason.mjs):
 * what the move changes in a league folder, and writing it.
 *
 * Only three files are ever touched here, in this order (the ended season's
 * summary, the one file added under data/, is saved by the command before
 * them):
 *   1. config/seasons.yml     one line is added, for the season that ended;
 *   2. config/guillotine.yml  renamed to guillotine.<season>.yml when it
 *                             declares eliminations, which belong to that season;
 *   3. .env                   the league ID and, where the move changes them,
 *                             the season, week and first-season keys.
 *
 * The .env is last because it decides which league the folder is: until it is
 * written the folder is still on the old league, and running the move again
 * finishes it. A move stopped after the first step leaves the current league ID
 * in seasons.yml, which a league file refuses, so readFolderToMove leaves that
 * one line out and says which season it was for.
 *
 * No message here holds the value of a .env key.
 *
 * planSeasonLine is that first step alone, for an earlier season whose weeks
 * season-summary fetches: one line added to config/seasons.yml, nothing else.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { LEAGUE_FILE_ENV_KEYS, SEASONS_FILE, leagueFileFromWorkspace, parseSeasonIds } from './leagueFile.mjs';
import { readLeagueFolder } from './leagueFolder.mjs';
import { appendLine, parseEnv, parseEnvAllowlist, setEnvValue } from './lib/envText.mjs';
import { stringifyYaml } from './lib/yaml.mjs';
import { LEAGUE_FIRST_SEASON_KEY, LEAGUE_ID_KEYS, firstSet, leagueSettingsFromEnv } from './settings.mjs';

const GUILLOTINE_FILE = 'config/guillotine.yml';
const SEASON_KEYS = ['LEAGUE_SEASON', 'SLEEPER_SEASON'];
const WEEK_KEY = 'FANTASY_WEEK';

/** Every .env key a move reads or changes. One set in the shell would override what the move writes. */
export const NEXT_SEASON_ENV_KEYS = Object.freeze([
  'LEAGUE_PROVIDER',
  ...Object.values(LEAGUE_ID_KEYS),
  ...SEASON_KEYS,
  WEEK_KEY,
  LEAGUE_FIRST_SEASON_KEY,
]);

const textIn = (entries, path) => entries.find((entry) => entry.path === path)?.text ?? null;

/**
 * The league folder as a move reads it: `{ workspaceRoot, entries, file, startedFrom }`.
 * `file` is its league file. `startedFrom` is the season an unfinished earlier
 * move wrote down in config/seasons.yml, or null.
 */
export function readFolderToMove({ workspaceRoot, dataDir, fromPackage = false }) {
  const { entries } = readLeagueFolder({ workspaceRoot, dataDir, fromPackage });
  const { values: env } = parseEnvAllowlist(textIn(entries, '.env') ?? '', LEAGUE_FILE_ENV_KEYS);
  const currentId = leagueSettingsFromEnv(env).id;
  const seasonIds = parseSeasonIds(textIn(entries, SEASONS_FILE));
  const startedFrom = Object.keys(seasonIds).find((season) => seasonIds[season] === currentId) ?? null;
  let read = entries;
  if (startedFrom) {
    const text = stringifyYaml(Object.fromEntries(Object.entries(seasonIds).filter(([season]) => season !== startedFrom)));
    read = entries.map((entry) => (entry.path === SEASONS_FILE ? { ...entry, text } : entry));
  }
  return { workspaceRoot, entries, file: leagueFileFromWorkspace(read, { surface: 'cli' }).leagueFile, startedFrom };
}

/** The .env keys the move sets (`value`) or clears (`value` ''), given the .env's own values. */
function envChanges({ env, before, after }) {
  const isSet = (key) => firstSet(env, [key]) !== null;
  const changes = [];
  const change = (key, value) => changes.push({ key, value: value === null ? '' : String(value) });
  if (after.league.leagueId !== before.league.leagueId) change(LEAGUE_ID_KEYS[after.league.provider], after.league.leagueId);
  if (after.settings.season !== before.settings.season) {
    // Clearing one season key would uncover the other, so both go; setting changes the one that is read.
    if (after.settings.season === null) SEASON_KEYS.filter(isSet).forEach((key) => change(key, null));
    else change(SEASON_KEYS.find(isSet) ?? SEASON_KEYS[0], after.settings.season);
  }
  if (after.settings.week !== before.settings.week) change(WEEK_KEY, after.settings.week);
  if (after.settings.firstSeason !== before.settings.firstSeason) change(LEAGUE_FIRST_SEASON_KEY, after.settings.firstSeason);
  return changes;
}

/** config/seasons.yml's text with one line added, at the indentation its other lines have. */
function withSeasonLine(text, season, leagueId) {
  const first = text.split(/\r?\n/).find((line) => !/^\s*(#|---\s*$|$)/.test(line)) ?? '';
  const indent = /^\s*/.exec(first)[0];
  return appendLine(text, `${indent}${season}: "${leagueId}"`);
}

const notAsPlanned = () =>
  new Error(
    'The league settings could not be edited so that they read back as planned, so nothing was changed. ' +
      'Check .env and config/ for unusual lines.',
  );

/** The write that adds `season`'s line to config/seasons.yml (`text`, null when there is no file), or null when it has one. */
const seasonLineWrite = (text, season, leagueId) =>
  parseSeasonIds(text)[season] ? null : { path: SEASONS_FILE, before: text, text: withSeasonLine(text ?? '', season, leagueId) };

/**
 * What saying which league `season` came from changes in the folder, as
 * writeFolderChanges takes it: `{ writes, rename: null }`, with no write when
 * config/seasons.yml says it already. Nothing is written. Refused when the
 * edited file would not read back as itself plus that line.
 */
export function planSeasonLine({ workspaceRoot, season, leagueId }) {
  const path = join(workspaceRoot, SEASONS_FILE);
  const text = existsSync(path) ? readFileSync(path, 'utf8') : null;
  const write = seasonLineWrite(text, season, leagueId);
  if (write && !isDeepStrictEqual(parseSeasonIds(write.text), { ...parseSeasonIds(text), [season]: leagueId })) throw notAsPlanned();
  return { writes: write ? [write] : [], rename: null };
}

/**
 * What the move changes in the folder: `{ writes, rename, lines }`. Nothing is
 * written. `after` is applyNextSeason's league file, `season` the one that
 * ended. `writes` holds `{ path, before, text }` (`before` null for a new
 * file), `rename` is `{ from, to }` or null, and `lines` says it in words,
 * naming .env keys and never their values.
 *
 * Refused when a guillotine.<season>.yml is already there, when seasons.yml
 * holds the current league ID for another season, or when the edited files
 * would not read back as exactly `after`.
 */
export function folderChanges({ folder, after, season }) {
  const { workspaceRoot, entries, file, startedFrom } = folder;
  if (startedFrom && startedFrom !== season) {
    throw new Error(
      `${SEASONS_FILE} says ${startedFrom} came from the league this folder is on now, but that league is the ${season} season. ` +
        'Correct that line, then run this again. Nothing was changed.',
    );
  }
  const writes = [];
  const lines = [];

  const seasonsText = textIn(entries, SEASONS_FILE);
  const oldId = after.league.seasonIds[season];
  const seasonLine = oldId ? seasonLineWrite(seasonsText, season, oldId) : null;
  if (seasonLine) {
    writes.push(seasonLine);
    lines.push(`${SEASONS_FILE}: add the line for ${season}, league ${oldId}.`);
  }

  let rename = null;
  if (file.settings.declared.eliminations !== null && after.settings.declared.eliminations === null) {
    rename = { from: GUILLOTINE_FILE, to: `config/guillotine.${season}.yml` };
    if (existsSync(join(workspaceRoot, rename.to))) {
      throw new Error(
        `${rename.from} declares the ${season} eliminations and would be renamed to ${rename.to}, but that file is already there. ` +
          'Move one of them away, then run this again. Nothing was changed.',
      );
    }
    lines.push(`${rename.from}: rename to ${rename.to}. Its eliminations are ${season}'s: the list is kept, and no longer read.`);
  }

  const envText = textIn(entries, '.env');
  const { values: env } = parseEnvAllowlist(envText, LEAGUE_FILE_ENV_KEYS);
  const changes = envChanges({ env, before: file, after });
  if (changes.length) {
    const text = changes.reduce((edited, { key, value }) => setEnvValue(edited, key, value), envText);
    const expected = { ...parseEnv(envText), ...Object.fromEntries(changes.map(({ key, value }) => [key, value])) };
    if (!isDeepStrictEqual(parseEnv(text), expected)) throw notAsPlanned();
    writes.push({ path: '.env', before: envText, text });
    const said = changes.map(({ key, value }) => `${value === '' ? 'clear' : 'set'} ${key}`).join(', ');
    lines.push(`.env: ${said}. Every other line stays as it is.`);
  }

  // The folder's settings as they will be, read the way every command reads them.
  const settings = entries.filter(({ path }) => !path.startsWith('data/') && path !== rename?.from);
  const edited = new Map(settings.map(({ path, text }) => [path, text]));
  for (const { path, text } of writes) edited.set(path, text);
  const result = leagueFileFromWorkspace([...edited].map(([path, text]) => ({ path, text })), { surface: 'cli' }).leagueFile;
  if (!isDeepStrictEqual([result.league, result.settings], [after.league, after.settings])) throw notAsPlanned();

  return { writes, rename, lines };
}

/**
 * Writes folderChanges' changes, in its order, the .env last. Refused before
 * anything is written when a file is no longer what was read.
 */
export function writeFolderChanges({ workspaceRoot, writes, rename }) {
  const target = (path) => join(workspaceRoot, ...path.split('/'));
  for (const { path, before } of writes) {
    const full = target(path);
    const same = existsSync(full) ? before !== null && readFileSync(full).equals(Buffer.from(before)) : before === null;
    if (!same) throw new Error(`${path} changed while this was running, or is not UTF-8 text. Nothing was changed: run this again.`);
  }
  if (rename && existsSync(target(rename.to))) throw new Error(`${rename.to} is already there. Nothing was changed.`);

  const [env, others] = [writes.filter(({ path }) => path === '.env'), writes.filter(({ path }) => path !== '.env')];
  for (const { path, text } of others) replaceFile(target(path), text);
  if (rename) renameSync(target(rename.from), target(rename.to));
  for (const { path, text } of env) replaceFile(target(path), text);
}

/** Replaces a file whole, so it is never left half written. Its mode, and a link to it, are kept. */
function replaceFile(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const real = existsSync(path) ? realpathSync(path) : path;
  const mode = existsSync(real) ? statSync(real).mode & 0o777 : null;
  const partial = `${real}.next-season`;
  try {
    writeFileSync(partial, text, mode === null ? {} : { mode });
    if (mode !== null) chmodSync(partial, mode);
    renameSync(partial, real);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
}
