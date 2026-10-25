/**
 * Sleeper's per-player NFL stats and projections: shape checks, the subset
 * that is saved, and the provider-neutral shape the rest of the package reads.
 *
 * These endpoints are not in Sleeper's documented API (docs/sleeper-data.md,
 * "Observed, not documented"). They were probed on 2026-10-22, and
 * everything known about them is what was observed then. So, as with ESPN's
 * guesses (src/espn/shape.mjs), every field read here is checked first:
 *
 *   - A missing required field or a wrong type throws SleeperShapeError,
 *     naming the response and the field path. The caller reports the player
 *     unavailable with that message; nothing is ever read as zero.
 *   - A field that may be absent is absent, never 0: the normalized value is
 *     null. The one exception is `gs` in a week with a game played
 *     (normalizePlayerStats).
 *   - A message names the type found, never the value.
 *
 * The response is an object keyed by week number. A week the player has no
 * stats for (a bye, a missed game) has a null entry or none at all; a week
 * with stats has `{ stats: { gp, gs, off_snp, tm_off_snp, pts_std,
 * pts_half_ppr, pts_ppr, ... }, team, week, ... }`. Projections have the
 * same shape, with projected values.
 */

/** The response names a shape error uses. */
export const STATS_VIEW = 'player stats';
export const PROJECTIONS_VIEW = 'player projections';

/**
 * Stat fields read, each optional (absent means unknown, never 0). A week must
 * carry `gp` or, in a stat row without a game, `gms_active` or a team snap
 * count (see checkWeek).
 */
const STAT_FIELDS = ['gp', 'gms_active', 'gs', 'off_snp', 'tm_off_snp', 'pts_std', 'pts_half_ppr', 'pts_ppr'];

/** The points field for each published reception rate (src/receptionScoring.mjs). */
const POINTS_FIELD = new Map([
  [0, 'pts_std'],
  [0.5, 'pts_half_ppr'],
  [1, 'pts_ppr'],
]);

/** A week key: Sleeper keys the response by week number, as a string. */
const WEEK_KEY = /^(?:[1-9]|1\d|2[0-5])$/;

export class SleeperShapeError extends Error {
  /**
   * @param {string} view   the response, e.g. "player stats"
   * @param {string} path   the field path in that response, e.g. "3.stats.gp"
   * @param {string} problem  what is wrong, e.g. "is missing"
   */
  constructor(view, path, problem) {
    super(
      `Sleeper's ${view} response does not match the observed shape: ${path} ${problem}. ` +
        'This endpoint is not in Sleeper\'s documented API (see docs/sleeper-data.md), so its shape may have ' +
        'changed. Nothing was guessed: these numbers are unavailable until the shape is checked again.',
    );
    this.name = 'SleeperShapeError';
    this.view = view;
    this.path = path;
  }
}

const typeOf = (value) => (value === null ? 'null' : Array.isArray(value) ? 'an array' : typeof value);

function fail(view, path, problem) {
  throw new SleeperShapeError(view, path, problem);
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function checkNumber(view, path, value, { required = false } = {}) {
  if (value === undefined && !required) return;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(view, path, value === undefined ? 'is missing' : `must be a number, found ${typeOf(value)}`);
  }
}

/** The status of a week the player was active but took no snap: no `gp`, a `gms_active`. */
export const ACTIVE_NO_PLAY = 'active, did not play';

/** The status of a week the player was on the roster but inactive: a stat row with no `gp` and no `gms_active`. */
export const INACTIVE_NO_PLAY = 'inactive, did not play';

/**
 * The team snap counts that mark a stat row. Read only to tell a stat row from
 * a stats object that is not one: the defensive and special-teams counts are
 * never reported.
 */
const TEAM_SNAP_FIELDS = ['tm_off_snp', 'tm_def_snp', 'tm_st_snp'];

const hasTeamSnaps = (stats) => TEAM_SNAP_FIELDS.some((field) => typeof stats[field] === 'number');

/**
 * One week's entry, checked: null, or an object with a `stats` object whose
 * `gp` is a number (or, in an active week with no game played, `gms_active`
 * is) and whose other read fields are numbers when present.
 */
function checkWeek(view, key, entry) {
  if (entry === null) return;
  if (!isObject(entry)) fail(view, key, `must be an object or null, found ${typeOf(entry)}`);
  if (entry.week !== undefined && entry.week !== null && String(entry.week) !== key) {
    fail(view, `${key}.week`, 'names a different week from its key');
  }
  if (entry.team !== undefined && entry.team !== null && (typeof entry.team !== 'string' || entry.team === '')) {
    fail(view, `${key}.team`, `must be a team code or null, found ${typeOf(entry.team)}`);
  }
  if (!isObject(entry.stats)) {
    fail(view, `${key}.stats`, entry.stats === undefined ? 'is missing' : `must be an object, found ${typeOf(entry.stats)}`);
  }
  // Sleeper omits zero-valued fields from a stat row, so a week with no game
  // has no `gp`: an active one has `gms_active`, an inactive one has neither
  // but still carries the team's snap counts. With none of the three, the
  // error names `gp`.
  const noGameRow =
    entry.stats.gp === undefined && (entry.stats.gms_active !== undefined || hasTeamSnaps(entry.stats));
  for (const field of STAT_FIELDS) {
    checkNumber(view, `${key}.stats.${field}`, entry.stats[field], { required: field === 'gp' && !noGameRow });
  }
  for (const field of TEAM_SNAP_FIELDS) checkNumber(view, `${key}.stats.${field}`, entry.stats[field]);
}

/**
 * A per-player stats or projections response → the subset that is saved:
 * `{ <week>: { gp, gs, off_snp, tm_off_snp, pts_std, pts_half_ppr, pts_ppr,
 * team } | null }`, keeping only the fields read, and only those present.
 * Throws SleeperShapeError, naming the field, when the response does not
 * match what was observed.
 *
 * `null` (Sleeper answered 404) is refused too: no answer is not "no stats".
 */
export function checkedPlayerWeeks(view, body) {
  if (body === null || body === undefined) fail(view, 'the response', 'is empty (Sleeper answered 404)');
  if (!isObject(body)) fail(view, 'the response', `must be an object keyed by week, found ${typeOf(body)}`);
  const weeks = {};
  for (const [key, entry] of Object.entries(body)) {
    if (!WEEK_KEY.test(key)) fail(view, `key "${key.slice(0, 12)}"`, 'is not a week number');
    checkWeek(view, key, entry);
    if (entry === null) {
      weeks[key] = null;
      continue;
    }
    const kept = {};
    for (const field of STAT_FIELDS) if (entry.stats[field] !== undefined) kept[field] = entry.stats[field];
    if (typeof entry.team === 'string') kept.team = entry.team;
    weeks[key] = kept;
  }
  return weeks;
}

const orNull = (value) => (value === undefined ? null : value);

/** The points field for a published reception rate. */
function pointsFieldFor(receptionRate) {
  const field = POINTS_FIELD.get(receptionRate);
  if (!field) throw new Error(`No Sleeper points field for ${receptionRate} per reception: pass 0, 0.5 or 1.`);
  return field;
}

/** The team a player was on in week `week`: his own row's, else the nearest week's, earlier first. */
function teamAround(rows, week) {
  if (rows.get(week)?.team) return rows.get(week).team;
  const weeks = [...rows.keys()].filter((w) => rows.get(w)?.team);
  const earlier = weeks.filter((w) => w < week).sort((a, b) => b - a)[0];
  if (earlier !== undefined) return rows.get(earlier).team;
  const later = weeks.filter((w) => w > week).sort((a, b) => a - b)[0];
  return later === undefined ? null : rows.get(later).team;
}

/**
 * A saved stats record → one entry per week 1..`throughWeek`, oldest first:
 *
 *   { week, status, team, gamesPlayed, gamesStarted, offensiveSnaps,
 *     teamOffensiveSnaps, points }
 *
 * `status` is
 *   'played'       Sleeper credits a game played that week;
 *   'bye'          no game played, and the bye-week table has his team off that week;
 *   'missed'       no game played, and his team was not on a bye;
 *   'unaccounted'  no game played, and which of the two cannot be told: no
 *                  bye-week table for the season, or no team known for him;
 *   'active, did not play'  Sleeper has him active (`gms_active`) with no game
 *                  played: his team played without him, so it counts as a week
 *                  without a game, and is told apart from a week with no entry;
 *   'inactive, did not play'  a stat row with neither `gp` nor `gms_active`,
 *                  only team snap counts: on his team's roster for the game
 *                  but inactive. Read the same way.
 * A bye is never counted as a missed game. Numbers Sleeper did not supply are
 * null, never 0; a week with no entry has every number null. One exception:
 * Sleeper leaves zero-valued fields out of a week's stats (observed
 * 2026-10-24), so in a week with `gp` of 1 or more an absent `gs` is a game
 * off the bench, 0 starts. `off_snp` and the points fields are not read that
 * way: absent in a played week, they stay null.
 *
 * @param saved          `{ weeks }` as checkedPlayerWeeks returned them
 * @param receptionRate  0, 0.5 or 1: whose points to read
 * @param throughWeek    the last week to report (the last settled week)
 * @param byeWeeks       the season's resolved bye-week table (parseByeWeekTable), or null
 * @param currentTeam    the player's team today, for a week no row places him;
 *                       pass it only for the current season
 */
export function normalizePlayerStats(saved, { receptionRate, throughWeek, byeWeeks = null, currentTeam = null }) {
  const field = pointsFieldFor(receptionRate);
  const rows = new Map(
    Object.entries(saved?.weeks ?? {}).map(([key, row]) => [Number(key), row]),
  );
  const out = [];
  for (let week = 1; week <= throughWeek; week++) {
    const row = rows.get(week) ?? null;
    const team = teamAround(rows, week) ?? currentTeam ?? null;
    const played = Boolean(row) && row.gp > 0;
    // A saved row without `gp` passed checkWeek as a stat row: active when it
    // has `gms_active`, inactive when it has neither.
    const noGame = Boolean(row) && row.gp === undefined;
    let status = 'played';
    if (noGame) {
      status = row.gms_active !== undefined ? ACTIVE_NO_PLAY : INACTIVE_NO_PLAY;
    } else if (!played) {
      const bye = byeWeeks && team && byeWeeks.has(team) ? byeWeeks.get(team) : null;
      status = bye === null ? 'unaccounted' : bye === week ? 'bye' : 'missed';
    }
    out.push({
      week,
      status,
      team,
      gamesPlayed: noGame ? 0 : orNull(row?.gp),
      gamesStarted: noGame ? 0 : played ? (row.gs ?? 0) : orNull(row?.gs),
      offensiveSnaps: orNull(row?.off_snp),
      teamOffensiveSnaps: orNull(row?.tm_off_snp),
      points: orNull(row?.[field]),
    });
  }
  return out;
}

/**
 * A saved projections record → `{ week, gamesPlayed, points }` for each week
 * from `fromWeek` on that Sleeper projects, oldest first. A week with no
 * projection (a bye, a player not expected to play) is left out, never
 * reported as zero. Numbers Sleeper did not supply are null.
 */
export function normalizePlayerProjections(saved, { receptionRate, fromWeek = 1 }) {
  const field = pointsFieldFor(receptionRate);
  return Object.entries(saved?.weeks ?? {})
    .map(([key, row]) => [Number(key), row])
    .filter(([week, row]) => row && week >= fromWeek)
    .sort(([a], [b]) => a - b)
    .map(([week, row]) => ({ week, gamesPlayed: orNull(row.gp), points: orNull(row[field]) }));
}
