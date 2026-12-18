/**
 * A past week's league, as it stood that week.
 *
 * An edition built for a week before the current one (a catch-up, or
 * `--week 9` run after week 14) must say only what was true at the end of
 * that week, or before its games for a preview. What the provider reports
 * about teams is as of now: Sleeper's records, rosters, injury tags and team
 * names are today's, so a week-9 ranking built from them would hand the model
 * the 11-3 team a week-9 reader saw at 6-3, players who arrived in week 12,
 * and a team under a name it took in week 10.
 *
 * Everything here is read from what was saved at the time instead:
 *
 * - records and points through the week, counted from the saved weeks'
 *   results (regular season only, as a provider counts them);
 * - each roster as that week's matchup data lists it (players and starters);
 * - no injury tag, unless the week's own live snapshot recorded it;
 * - each team under the name a live (not backfilled) snapshot of the week
 *   recorded, else today's name, and that one name everywhere in the prompt;
 *   the other names it went by through the week are listed beside it, so a
 *   published name from an earlier week reads as the same team.
 *
 * Market values, pick ownership and the strength rating are not covered here.
 *
 * This module has no node: imports and reads nothing itself:
 * src/pipeline.mjs#readLeagueAsOf hands it the saved weeks.
 */

/**
 * The editions built as of their week when that week is past. The others are
 * left as they are: a transaction edition is about moves judged on today's
 * market, and the guillotine and dynasty-outlook editions read the ledger,
 * the market and pick ownership.
 */
export const AS_OF_TASKS = ['rankings', 'postseason', 'preview', 'recap'];

/**
 * Whether `week` is before the current one. A backward-looking edition's
 * current week is the last scored week, a preview's the week after it. A
 * league that reports no last scored week is never in the past: nothing says
 * which week is current.
 */
export function isPastWeek({ league, week, forwardLooking }) {
  const last = league?.lastScoredWeek;
  if (!Number.isInteger(last)) return false;
  return forwardLooking ? week <= last : week < last;
}

/** The weeks a record through `throughWeek` counts: the regular season's, where the league says when it ends. */
function regularSeasonThrough(throughWeek, playoffWeekStart) {
  return Number.isInteger(playoffWeekStart) ? Math.min(throughWeek, playoffWeekStart - 1) : throughWeek;
}

const twoDecimals = (n) => Number(n.toFixed(2));

/**
 * Each roster's record and points through `throughWeek`, counted from the
 * saved weeks' results.
 *
 * Only regular-season weeks count, as they do in a provider's own standings.
 * A week with no saved results (never captured, or a multi-week matchup with
 * no single score) cannot be counted and is listed in `missingWeeks`; a week
 * saved as not played had no games and counts nothing. `potentialPoints` is
 * null for a roster with a week whose best lineup could not be known.
 *
 * → `{ byRosterId: Map<rosterId, { record, pointsFor, pointsAgainst,
 *   potentialPoints }>, countedWeeks, missingWeeks }`
 */
export function recordsThrough({ snapshots, throughWeek, playoffWeekStart = null }) {
  const last = regularSeasonThrough(throughWeek, playoffWeekStart);
  const byWeek = new Map((snapshots ?? []).map((snapshot) => [snapshot.week, snapshot]));
  const byRosterId = new Map();
  const entryFor = (rosterId) => {
    if (!byRosterId.has(rosterId)) {
      byRosterId.set(rosterId, {
        record: { wins: 0, losses: 0, ties: 0 },
        pointsFor: 0,
        pointsAgainst: 0,
        potentialPoints: 0,
      });
    }
    return byRosterId.get(rosterId);
  };
  const countedWeeks = [];
  const missingWeeks = [];
  for (let week = 1; week <= last; week += 1) {
    const snapshot = byWeek.get(week);
    if (!snapshot || (snapshot.played && !snapshot.analysis)) {
      missingWeeks.push(week);
      continue;
    }
    if (!snapshot.played) continue;
    countedWeeks.push(week);
    for (const side of snapshot.analysis.teamWeeks ?? []) {
      const entry = entryFor(side.rosterId);
      if (side.result === 'W') entry.record.wins += 1;
      else if (side.result === 'L') entry.record.losses += 1;
      else if (side.result === 'T') entry.record.ties += 1;
      entry.pointsFor += side.points ?? 0;
      entry.pointsAgainst += side.opponentPoints ?? 0;
      entry.potentialPoints =
        entry.potentialPoints === null || typeof side.potentialPoints !== 'number'
          ? null
          : entry.potentialPoints + side.potentialPoints;
    }
  }
  for (const entry of byRosterId.values()) {
    entry.pointsFor = twoDecimals(entry.pointsFor);
    entry.pointsAgainst = twoDecimals(entry.pointsAgainst);
    if (entry.potentialPoints !== null) entry.potentialPoints = twoDecimals(entry.potentialPoints);
  }
  return { byRosterId, countedWeeks, missingWeeks };
}

/**
 * The name each roster went by in `week`, where a live snapshot of that week
 * recorded it: `Map<rosterId, { name, manager }>`. A backfilled snapshot was
 * captured after its week, so its names are the ones at capture and are not
 * read (the same rule src/teamIdentity.mjs follows).
 */
export function namesInWeek(snapshot) {
  if (!snapshot || snapshot.backfilled) return new Map();
  return new Map((snapshot.teams ?? []).map((team) => [team.rosterId, { name: team.name, manager: team.manager }]));
}

/**
 * The league's teams as of `week`: today's teams, each with the name, record,
 * points and roster it had then.
 *
 * - `names`    namesInWeek's map; a roster it does not cover keeps today's
 *              name and manager.
 * - `records`  recordsThrough's `byRosterId`; a roster with no counted week
 *              is 0-0 with no points.
 * - `rosters`  the week's WeekData rosters (players and starters, and
 *              `reserveIds` where the provider reports its IR slot). A
 *              week's matchup data does not say who was on a taxi squad, so
 *              `taxiIds` is null (unknown), and so is `reserveIds` where the
 *              provider does not list them; a roster the week does not list
 *              is null too.
 *
 * `rosterAsOfWeek` marks each team, for the views that report what is not known.
 */
export function teamsAsOfWeek({ teams, week, names, records, rosters }) {
  const rosterOf = new Map((rosters ?? []).map((roster) => [roster.rosterId, roster]));
  return teams.map((team) => {
    const then = names.get(team.rosterId);
    const counted = records.get(team.rosterId);
    const roster = rosterOf.get(team.rosterId);
    return {
      ...team,
      name: then?.name ?? team.name,
      manager: then?.manager ?? team.manager,
      record: counted ? { ...counted.record } : { wins: 0, losses: 0, ties: 0 },
      seasonPointsFor: counted?.pointsFor ?? 0,
      seasonPointsAgainst: counted?.pointsAgainst ?? 0,
      // A provider that reports no potential points has none to count either.
      seasonPotentialPoints: team.seasonPotentialPoints === null ? null : (counted?.potentialPoints ?? 0),
      playerIds: roster ? [...(roster.playerIds ?? [])] : null,
      starterIds: roster ? [...(roster.starterIds ?? [])] : null,
      // Null (unknown) unless a live capture saved the week's slot lists.
      taxiIds: roster?.taxiIds ? [...roster.taxiIds] : null,
      reserveIds: roster?.reserveIds ? [...roster.reserveIds] : null,
      rosterAsOfWeek: week,
    };
  });
}

/** "week 4", "weeks 1–6", "weeks 1–3 and 7": a sorted list of weeks with its runs joined. */
export function describeWeekRuns(weeks) {
  const runs = [];
  for (const week of weeks) {
    const run = runs.at(-1);
    if (run && week === run[1] + 1) run[1] = week;
    else runs.push([week, week]);
  }
  const parts = runs.map(([from, to]) => (from === to ? `${from}` : `${from}–${to}`));
  const label = weeks.length === 1 ? 'week' : 'weeks';
  return parts.length === 1 ? `${label} ${parts[0]}` : `${label} ${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/**
 * The names each roster went by through `week` other than the one the edition
 * uses for it, from the live snapshots (`history`, store.loadTeamNameHistory's
 * entries). A name seen only after the week is left out: it had not been
 * taken yet.
 *
 * → `[{ rosterId, team, otherNames: [{ name, weeks }] }]`, rosters with no
 *   other name left out, each name's weeks as describeWeekRuns writes them.
 */
export function otherNamesThrough({ history, week, teams }) {
  const shown = new Map(teams.map((team) => [team.rosterId, team.name]));
  const seen = new Map();
  for (const entry of history ?? []) {
    if (entry.backfilled || entry.week > week || !shown.has(entry.rosterId)) continue;
    if (entry.name === shown.get(entry.rosterId)) continue;
    if (!seen.has(entry.rosterId)) seen.set(entry.rosterId, new Map());
    const names = seen.get(entry.rosterId);
    if (!names.has(entry.name)) names.set(entry.name, new Set());
    names.get(entry.name).add(entry.week);
  }
  return teams
    .filter((team) => seen.has(team.rosterId))
    .map((team) => ({
      rosterId: team.rosterId,
      team: team.name,
      otherNames: [...seen.get(team.rosterId)]
        .map(([name, weeks]) => ({ name, weeks: [...weeks].sort((a, b) => a - b) }))
        .sort((a, b) => a.weeks[0] - b.weeks[0])
        .map(({ name, weeks }) => ({ name, weeks: describeWeekRuns(weeks) })),
    }));
}

/** The keys a week's analysis names a team under, besides a side's own `team`. */
const NAME_KEYS = new Set(['team', 'opponent', 'winner', 'loser']);

/**
 * A week's analysis (src/analysis/week.mjs) with every team under its as-of
 * name and every side carrying its as-of record.
 *
 * A side (anything with a `rosterId`) takes its team's name, manager and
 * record by roster id. Every other place the analysis names a team (an
 * opponent, a game's winner, an award) is a name the analysis itself gave
 * one of its sides, so it is mapped through those sides. `injuries: false`
 * blanks every injury tag: the analysis was saved after its week, so its tags
 * are the ones at capture.
 */
export function analysisAsOf(analysis, teamsByRosterId, { injuries = true } = {}) {
  if (!analysis) return analysis;
  const renamed = new Map();
  for (const side of analysis.teamWeeks ?? []) {
    const team = teamsByRosterId.get(side.rosterId);
    if (!team || typeof side.team !== 'string') continue;
    // Two sides under one name cannot be told apart by it: left as it is.
    renamed.set(side.team, renamed.has(side.team) && renamed.get(side.team) !== team.name ? null : team.name);
  }
  const walk = (value) => {
    if (Array.isArray(value)) return value.map(walk);
    if (!value || typeof value !== 'object') return value;
    const copy = {};
    for (const [key, inner] of Object.entries(value)) {
      if (key === 'injuryStatus' && !injuries) copy[key] = null;
      else if (NAME_KEYS.has(key) && typeof inner === 'string') copy[key] = renamed.get(inner) ?? inner;
      else copy[key] = walk(inner);
    }
    const team = Number.isInteger(value.rosterId) ? teamsByRosterId.get(value.rosterId) : null;
    if (team && 'team' in value) {
      copy.team = team.name;
      if ('manager' in value) copy.manager = team.manager;
      if ('record' in value) copy.record = { ...team.record };
    }
    return copy;
  };
  return walk(analysis);
}

/**
 * The player dictionary without injury tags. The dictionary is today's, and
 * a tag on it is today's injury, not the week's.
 */
export function withoutInjuryTags(players) {
  return Object.fromEntries(
    Object.entries(players ?? {}).map(([id, player]) => [
      id,
      player && player.injuryStatus ? { ...player, injuryStatus: null } : player,
    ]),
  );
}
