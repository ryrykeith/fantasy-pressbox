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
 *   recorded, else the latest live snapshot's before it (namesAsOfWeek), else
 *   today's name, and that one name everywhere in the prompt;
 *   the other names it went by through the week are listed beside it, so a
 *   published name from an earlier week reads as the same team.
 *
 * - a market (FantasyCalc values) only when it was saved during the week
 *   (marketSavedDuring); otherwise market values are unavailable for it;
 * - future pick ownership with every pick trade recorded after the week
 *   undone (undoPickTrades), or unavailable when one cannot be;
 * - each player's age on the week's kickoff, from his birth date, and his
 *   NFL team as the week's own live snapshot recorded it (playersAsOfWeek).
 *
 * This module has no node: imports and reads nothing itself:
 * src/pipeline.mjs#readLeagueAsOf hands it the saved weeks.
 */

import { wasBestBall } from './analysis/week.mjs';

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
 * Each roster's result against the median of one week's scores (the mean of
 * the middle two for an even number of them): above it 'W', below it 'L',
 * equal 'T'. Null when a score is missing, since the median is then not known.
 *
 * Sleeper does not document two cases, so both are assumptions: a score equal
 * to the median is a tie here, and a team with no opponent that week still
 * gets its result, its score counting toward the median like any other.
 *
 * Compared as whole hundredths, doubled, so the mean of two scores is exact.
 */
function medianResults(scores) {
  if (!scores?.length || scores.some(({ points }) => typeof points !== 'number')) return null;
  const hundredths = ({ points }) => Math.round(points * 100);
  const sorted = scores.map(hundredths).sort((a, b) => a - b);
  const doubledMedian = sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)];
  return scores.map((score) => {
    const against = 2 * hundredths(score) - doubledMedian;
    return { rosterId: score.rosterId, result: against > 0 ? 'W' : against < 0 ? 'L' : 'T' };
  });
}

/**
 * Every roster's score as a snapshot's analysis holds them, for a week whose
 * raw bundle is not on disk. Null when a team had no opponent: the analysis
 * names it but does not keep its score.
 */
function analysisScores(analysis) {
  return analysis.unpairedRosterIds?.length ? null : (analysis.teamWeeks ?? []);
}

function addResult(record, result) {
  if (result === 'W') record.wins += 1;
  else if (result === 'L') record.losses += 1;
  else if (result === 'T') record.ties += 1;
}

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
 * A best ball week (its snapshot's `league.bestBall`, else `bestBall`, the
 * league's setting now) adds the team's points: its best lineup is its lineup.
 *
 * With `medianGame` (the league's flag) each counted week also gives every team
 * a result against the week's median score; points are still counted once.
 * `weekScores` is then each week's scores as the provider reported them,
 * `Map<week, [{ rosterId, points }]>`: an analysis reads a missing score as 0
 * and leaves out a team with no opponent, so it is used only for a week the
 * map lacks. A week with a score missing cannot be counted either: it is in
 * `missingWeeks`, and in `unscoredWeeks` to say why.
 *
 * → `{ byRosterId: Map<rosterId, { record, pointsFor, pointsAgainst,
 *   potentialPoints }>, countedWeeks, missingWeeks, unscoredWeeks }`
 */
export function recordsThrough({
  snapshots,
  throughWeek,
  playoffWeekStart = null,
  bestBall = false,
  medianGame = false,
  weekScores = null,
}) {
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
  const unscoredWeeks = [];
  for (let week = 1; week <= last; week += 1) {
    const snapshot = byWeek.get(week);
    if (!snapshot || (snapshot.played && !snapshot.analysis)) {
      missingWeeks.push(week);
      continue;
    }
    if (!snapshot.played) continue;
    const againstMedian = medianGame
      ? medianResults(weekScores?.get(week) ?? analysisScores(snapshot.analysis))
      : [];
    if (!againstMedian) {
      missingWeeks.push(week);
      unscoredWeeks.push(week);
      continue;
    }
    countedWeeks.push(week);
    for (const { rosterId, result } of againstMedian) addResult(entryFor(rosterId).record, result);
    const bestBallWeek = wasBestBall(snapshot, bestBall);
    for (const side of snapshot.analysis.teamWeeks ?? []) {
      const entry = entryFor(side.rosterId);
      const potential = bestBallWeek ? side.points : side.potentialPoints;
      addResult(entry.record, side.result);
      entry.pointsFor += side.points ?? 0;
      entry.pointsAgainst += side.opponentPoints ?? 0;
      entry.potentialPoints =
        entry.potentialPoints === null || typeof potential !== 'number'
          ? null
          : entry.potentialPoints + potential;
    }
  }
  for (const entry of byRosterId.values()) {
    entry.pointsFor = twoDecimals(entry.pointsFor);
    entry.pointsAgainst = twoDecimals(entry.pointsAgainst);
    if (entry.potentialPoints !== null) entry.potentialPoints = twoDecimals(entry.potentialPoints);
  }
  return { byRosterId, countedWeeks, missingWeeks, unscoredWeeks };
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
 * The name each roster goes by in an edition for `week`: the one its own live
 * snapshot recorded, else the latest live (not backfilled) snapshot's at or
 * before `week` (`history`, store.loadTeamNameHistory's entries). A roster no
 * live snapshot at or before `week` names is left out, and teamsAsOfWeek keeps
 * today's name. A week captured after the fact has no names of its own, and
 * the nearest earlier name is likelier its name than today's.
 *
 * → `Map<rosterId, { name, manager }>`
 */
export function namesAsOfWeek({ snapshot, history, week }) {
  const names = new Map();
  const latest = new Map();
  for (const entry of history ?? []) {
    if (entry.backfilled || !(entry.week <= week)) continue;
    const seen = latest.get(entry.rosterId);
    if (!seen || entry.week >= seen.week) latest.set(entry.rosterId, entry);
  }
  for (const [rosterId, entry] of latest) names.set(rosterId, { name: entry.name, manager: entry.manager });
  for (const [rosterId, own] of namesInWeek(snapshot)) names.set(rosterId, own);
  return names;
}

/**
 * The league's teams as of `week`: today's teams, each with the name, record,
 * points and roster it had then.
 *
 * - `names`    namesAsOfWeek's map; a roster it does not cover keeps today's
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

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The Thursday (00:00 UTC) week `week` of the NFL season `season` kicks off:
 * the season opens the Thursday after Labor Day (the first Monday in
 * September) and each week starts seven days after the last. Null for a
 * season or week that is not a number.
 */
export function nflWeekKickoff(season, week) {
  const year = Number(season);
  if (!Number.isInteger(year) || !Number.isInteger(week) || week < 1) return null;
  const firstOfSeptember = new Date(Date.UTC(year, 8, 1)).getUTCDay();
  const laborDay = 1 + ((1 - firstOfSeptember + 7) % 7);
  return Date.UTC(year, 8, laborDay + 3 + 7 * (week - 1));
}

/**
 * Whether a market fetched at `fetchedAt` belongs to `week`: fetched in the
 * week (from the Tuesday before its Thursday kickoff) or just after it, before
 * the next week's games (the end of that Thursday, UTC, which is before its
 * evening kickoff). A market fetched later has seen games after the week; one
 * with no fetch time cannot be placed.
 *
 * → `{ ok: true }` or `{ ok: false, reason }`
 */
export function marketSavedDuring({ fetchedAt, season, week }) {
  const kickoff = nflWeekKickoff(season, week);
  const at = typeof fetchedAt === 'string' ? Date.parse(fetchedAt) : NaN;
  if (kickoff === null || !Number.isFinite(at)) {
    return { ok: false, reason: `the FantasyCalc values saved for week ${week} carry no fetch time, so they cannot be placed in the week` };
  }
  const from = kickoff - 2 * DAY_MS;
  const until = kickoff + 8 * DAY_MS;
  if (at < from) {
    return { ok: false, reason: `the FantasyCalc values saved for week ${week} were fetched ${fetchedAt.slice(0, 10)}, before the week` };
  }
  if (at >= until) {
    return {
      ok: false,
      reason:
        `the FantasyCalc values saved for week ${week} were fetched ${fetchedAt.slice(0, 10)}, ` +
        `after week ${week + 1}'s games began, so they price what happened later`,
    };
  }
  return { ok: true };
}

const pickKey = (pick) => `${pick.season}:${pick.round}:${pick.originalRosterId}`;

/**
 * Future pick ownership as it stood before `laterTrades`: today's traded
 * picks (`{ season, round, originalRosterId, ownerRosterId }`) with every pick
 * those trades moved handed back, latest trade first.
 *
 * `laterTrades` are normalized trades (WeekData transactions of type
 * 'trade', with `sides`), each carrying `week`. A pick a trade says it gave a
 * side that does not hold it now (by today's list and the trades already
 * undone) cannot be undone, and the whole ownership is unavailable: guessing
 * one pick would misstate every team's capital.
 *
 * → `{ tradedPicks, undone }` (only picks not with their original team) or
 *   `{ unavailable }`
 */
export function undoPickTrades({ tradedPicks, laterTrades }) {
  const owner = new Map();
  const shape = new Map();
  for (const pick of tradedPicks ?? []) {
    owner.set(pickKey(pick), pick.ownerRosterId);
    shape.set(pickKey(pick), pick);
  }
  const at = (transaction) => (transaction.completedAt ? Date.parse(transaction.completedAt) : 0);
  const order = [...(laterTrades ?? [])].sort((a, b) => (b.week ?? 0) - (a.week ?? 0) || at(b) - at(a));
  let undone = 0;
  for (const trade of order) {
    for (const side of trade.sides ?? []) {
      for (const pick of side.received?.picks ?? []) {
        const key = pickKey(pick);
        const holder = owner.has(key) ? owner.get(key) : pick.originalRosterId;
        if (holder !== side.rosterId || !Number.isInteger(pick.from)) {
          return {
            unavailable:
              `a ${pick.season} round ${pick.round} pick traded in week ${trade.week} cannot be traced back: ` +
              'the saved trades do not match who holds it now',
          };
        }
        owner.set(key, pick.from);
        if (!shape.has(key)) shape.set(key, { season: String(pick.season), round: pick.round, originalRosterId: pick.originalRosterId });
        undone += 1;
      }
    }
  }
  const picks = [];
  for (const [key, ownerRosterId] of owner) {
    const pick = shape.get(key);
    if (ownerRosterId === pick.originalRosterId) continue;
    picks.push(ownerRosterId === pick.ownerRosterId ? pick : { ...pick, ownerRosterId, previousOwnerRosterId: null });
  }
  return { tradedPicks: picks, undone };
}

/** Whole years from a `YYYY-MM-DD` birth date to `at` (ms), or null. */
function ageOn(birthDate, at) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof birthDate === 'string' ? birthDate : '');
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  const then = new Date(at);
  let age = then.getUTCFullYear() - year;
  if (then.getUTCMonth() + 1 < month || (then.getUTCMonth() + 1 === month && then.getUTCDate() < day)) age -= 1;
  return age >= 0 ? age : null;
}

/**
 * Each player's NFL team as a live snapshot's analysis recorded it, by name
 * and position (the analysis lists players by name): `Map<"name|position",
 * nflTeam>`. A backfilled snapshot's teams are the ones at its capture, so it
 * gives none; a name and position seen with two teams is left out.
 */
export function nflTeamsInWeek(snapshot) {
  const teams = new Map();
  if (!snapshot || snapshot.backfilled) return teams;
  const seen = (entry) => {
    if (!entry || typeof entry.name !== 'string' || !('nflTeam' in entry)) return;
    const key = `${entry.name}|${entry.position ?? ''}`;
    teams.set(key, teams.has(key) && teams.get(key) !== entry.nflTeam ? undefined : entry.nflTeam);
  };
  for (const side of snapshot.analysis?.teamWeeks ?? []) {
    for (const list of [side.starters, side.benchHighlights, side.pointsUnreported]) (list ?? []).forEach(seen);
  }
  for (const [key, team] of teams) if (team === undefined) teams.delete(key);
  return teams;
}

/**
 * The player dictionary as of `week`: each player's age on the week's
 * kickoff where his birth date is known (else today's age, at most a year
 * off), and his NFL team where `nflTeams` (nflTeamsInWeek) records it for
 * exactly one player of that name and position.
 */
export function playersAsOfWeek(players, { season, week, nflTeams = new Map() }) {
  const kickoff = nflWeekKickoff(season, week);
  const byKey = new Map();
  for (const [id, player] of Object.entries(players ?? {})) {
    if (!player) continue;
    const key = `${player.name}|${player.position ?? ''}`;
    if (nflTeams.has(key)) byKey.set(key, byKey.has(key) ? null : id);
  }
  const teamOf = new Map();
  for (const [key, id] of byKey) if (id !== null) teamOf.set(id, nflTeams.get(key));
  return Object.fromEntries(
    Object.entries(players ?? {}).map(([id, player]) => {
      if (!player) return [id, player];
      const age = kickoff === null ? null : ageOn(player.birthDate, kickoff);
      const changed = (age !== null && age !== player.age) || (teamOf.has(id) && teamOf.get(id) !== player.team);
      if (!changed) return [id, player];
      return [id, { ...player, ...(age !== null ? { age } : {}), ...(teamOf.has(id) ? { team: teamOf.get(id) } : {}) }];
    }),
  );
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
