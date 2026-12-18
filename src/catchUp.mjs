/**
 * Which missed editions catch-up builds, as data: the editions it offers,
 * the weeks each is missing, and the order they are built in. The command
 * line asks or reads the flags (src/cli.mjs#commandCatchUp) and builds them.
 *
 * - A ranking is missing when no ranking is recorded for its week, a preview
 *   when no predictions are, and a recap (recaps file nothing) when neither a
 *   recap prompt nor a recorded recap exists for the week.
 * - Rankings chain: week N+1's arrows measure against week N's recorded
 *   ranking, so without --generate only the oldest missing ranking is built.
 *   Previews and recaps do not chain, and every chosen week's is built.
 * - Oldest week first; within a week, the preview, then the recap, then the
 *   rankings, the order the week happened in.
 *
 * Browser-safe: nothing here imports from `node:`.
 */

/** The editions catch-up can build, in the order a week's are built. */
export const CATCH_UP_EDITIONS = Object.freeze(['preview', 'recap', 'rankings']);

/** What catch-up builds when the operator chooses nothing. */
export const DEFAULT_CATCH_UP_EDITIONS = Object.freeze(['rankings']);

/** `--editions` as the operator may type it: `previews` and `recaps` are accepted for the edition. */
const EDITION_ALIASES = { previews: 'preview', recaps: 'recap', ranking: 'rankings' };

/**
 * `--editions rankings,preview` → `['preview', 'rankings']` (in build order).
 * `none` builds no edition. Refused, naming the allowed values, for anything else.
 */
export function parseCatchUpEditions(text) {
  const words = String(text ?? '')
    .split(/[\s,]+/)
    .map((word) => word.trim().toLowerCase())
    .filter(Boolean);
  if (words.length === 0) {
    throw new Error(`--editions needs one or more of ${CATCH_UP_EDITIONS.join(', ')} (or none), e.g. --editions rankings,preview`);
  }
  if (words.length === 1 && words[0] === 'none') return [];
  const chosen = new Set();
  for (const word of words) {
    const edition = EDITION_ALIASES[word] ?? word;
    if (!CATCH_UP_EDITIONS.includes(edition)) {
      throw new Error(`--editions takes ${CATCH_UP_EDITIONS.join(', ')} or none, separated by commas; "${word.slice(0, 40)}" is not one.`);
    }
    chosen.add(edition);
  }
  return CATCH_UP_EDITIONS.filter((edition) => chosen.has(edition));
}

/**
 * `--weeks` as typed: a count (`2`, the oldest two missed weeks), a range
 * (`8-10`, the missed weeks from 8 through 10), or `all`.
 * → `{ count }`, `{ from, to }` or `{ all: true }`.
 */
export function parseCatchUpWeeks(text) {
  const value = String(text ?? '').trim().toLowerCase();
  if (value === '' || value === 'all') return { all: true };
  if (/^\d+$/.test(value)) {
    const count = Number.parseInt(value, 10);
    if (count > 0) return { count };
  }
  const range = /^(\d+)\s*-\s*(\d+)$/.exec(value);
  if (range) {
    const from = Number.parseInt(range[1], 10);
    const to = Number.parseInt(range[2], 10);
    if (from > 0 && to >= from) return { from, to };
  }
  throw new Error('--weeks takes a number of weeks (2), a range of weeks (8-10) or all.');
}

/** The weeks in `missed` (ascending) that `choice` (parseCatchUpWeeks) selects. */
export function selectWeeks(missed, choice = { all: true }) {
  if (Number.isInteger(choice?.count)) return missed.slice(0, choice.count);
  if (Number.isInteger(choice?.from)) return missed.filter((week) => week >= choice.from && week <= choice.to);
  return [...missed];
}

/**
 * The completed weeks 1 through `throughWeek` each edition is missing,
 * oldest first: `{ preview: [...], recap: [...], rankings: [...] }`.
 * `hasRecap(week)` says whether a recap prompt or recorded recap exists; the
 * store cannot know about a prompt written to the output folder.
 */
export function missedEditionWeeks({ store, league, throughWeek, hasRecap = () => false }) {
  const missed = { preview: [], recap: [], rankings: [] };
  for (let week = 1; week <= throughWeek; week += 1) {
    if (!store.loadPredictions(league.season, week)) missed.preview.push(week);
    if (!hasRecap(week) && !store.loadEdition(league.season, week, 'recap')) missed.recap.push(week);
    if (!store.loadRankings(league.season, `week-${week}`)) missed.rankings.push(week);
  }
  return missed;
}

/**
 * The editions to build, in order: `[{ week, task }]`, oldest week first.
 *
 * - `missed`    missedEditionWeeks' output.
 * - `editions`  the chosen editions (parseCatchUpEditions).
 * - `weeks`     which of each edition's missed weeks (parseCatchUpWeeks).
 * - `generate`  whether each edition is written and recorded as it is built;
 *               without it, only the oldest chosen ranking is built, because
 *               the next one measures from it once it is recorded.
 *
 * → `{ builds, rankingsHeldBack }`: `rankingsHeldBack` the chosen ranking
 *   weeks left for a later run (empty with --generate).
 */
export function planCatchUp({ missed, editions, weeks = { all: true }, generate = false }) {
  const chosen = {};
  for (const edition of editions) chosen[edition] = selectWeeks(missed[edition] ?? [], weeks);
  let rankingsHeldBack = [];
  if (chosen.rankings && !generate && chosen.rankings.length > 1) {
    rankingsHeldBack = chosen.rankings.slice(1);
    chosen.rankings = chosen.rankings.slice(0, 1);
  }
  const builds = [];
  for (const edition of CATCH_UP_EDITIONS) {
    for (const week of chosen[edition] ?? []) builds.push({ week, task: edition });
  }
  builds.sort((a, b) => a.week - b.week || CATCH_UP_EDITIONS.indexOf(a.task) - CATCH_UP_EDITIONS.indexOf(b.task));
  return { builds, rankingsHeldBack };
}

/** `8, 9 and 10`, `8-14` for a run of four or more. */
export function describeWeekList(weeks) {
  if (weeks.length === 0) return 'none';
  const runs = [];
  let start = weeks[0];
  let prev = weeks[0];
  for (const week of [...weeks.slice(1), null]) {
    if (week === prev + 1) {
      prev = week;
      continue;
    }
    runs.push(prev - start >= 2 ? `${start}-${prev}` : start === prev ? `${start}` : `${start}, ${prev}`);
    start = week;
    prev = week;
  }
  return runs.join(', ');
}
