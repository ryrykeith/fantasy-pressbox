/**
 * Moving a league to its next season, for the command line and the website.
 *
 *   planNextSeason   reads the new league and says what would happen. It
 *                    changes nothing.
 *   applyNextSeason  gives back the league file moved to the new season.
 *
 * Sleeper gives a league a new ID every season, and a wrong number would file
 * one league's weeks under another's history. So the plan checks: the new
 * league's own chain of earlier seasons has to reach the league on file. A
 * league that was made again from scratch has no such chain, and only the
 * operator can say it is the same one (`recreated: true`). ESPN keeps a
 * league's ID, so there only the season changes.
 *
 * Saved history is never touched: every season already in the file comes back
 * as it was, and the ID it came from is written down in `league.seasonIds`.
 *
 * Declared eliminations are cleared, not kept by season. They are read only to
 * build the ledger of the season being played (src/pipeline.mjs, always for
 * `league.season`); each saved week of a past season carries the ledger it was
 * written with, in its snapshot. Left in place they would chop this season's
 * teams by last season's weeks.
 *
 * Browser-safe: nothing here imports from `node:`.
 */
import { storeDataFromLeagueFile, validateLeagueFile } from './leagueFile.mjs';
import { weeksWithoutSettledSnapshot } from './pipeline.mjs';
import { getProvider } from './providers.mjs';
import { describeWeeks } from './rankingGap.mjs';
import { checkRivalries, parseRivalryTable } from './rivalries.mjs';
import { createMemoryStore } from './storeCore.mjs';
import { createTeamIdentity } from './teamIdentity.mjs';

const LEAGUE_ID = /^\d{1,20}$/;

/** A move that is refused. `code` is the plan's `refusal.code`, or 'stale-plan'. */
export class NextSeasonError extends Error {
  constructor({ code, message }) {
    super(message);
    this.name = 'NextSeasonError';
    this.code = code;
  }
}

/** The season a file is on as far as it says itself: declared, else its newest with history, else null. */
const seasonOf = (file) => file.settings.season ?? Object.keys(file.seasons).sort().pop() ?? null;

/**
 * The current season's weeks that are over and have no settled snapshot:
 * `{ known, lastCompletedWeek, seasonOver, weeks }`. A week saved before its
 * games were played is one of them. `seasonOver` is null when the provider does
 * not say. Until it says the season is over, a saved week that is not settled
 * is listed too, whether or not the provider counts it as completed. `known`
 * is false when the last completed week is not known; `weeks` then holds only
 * what the saved weeks say of themselves.
 */
function unfinishedWeeks({ store, league, season }) {
  const seasonOver = league?.status ? league.status === 'complete' : null;
  const last = Number.isInteger(league?.lastScoredWeek) ? league.lastScoredWeek : null;
  const weeks = new Set(last === null ? [] : weeksWithoutSettledSnapshot({ store, league, throughWeek: last }));
  if (!seasonOver) {
    for (const saved of store.loadSnapshotsThrough(season, Number.POSITIVE_INFINITY)) {
      if (saved.settled === false) weeks.add(saved.week);
    }
  }
  return { known: last !== null, lastCompletedWeek: last, seasonOver, weeks: [...weeks].sort((a, b) => a - b) };
}

/**
 * Every roster whose manager is not who it was, by the provider's own ID for
 * the person: `[{ rosterId, from, to }]`, each `{ team, manager }`, or null
 * where the roster has no manager or is not in that league.
 */
function changedManagers(before, after) {
  const byId = (teams) => new Map(teams.map((team) => [team.rosterId, team]));
  const old = byId(before);
  const now = byId(after);
  const shown = (team) => (team?.ownerId ? { team: team.name, manager: team.manager } : null);
  return [...new Set([...old.keys(), ...now.keys()])]
    .sort((a, b) => a - b)
    .filter((id) => (old.get(id)?.ownerId ?? null) !== (now.get(id)?.ownerId ?? null))
    .map((rosterId) => ({ rosterId, from: shown(old.get(rosterId)), to: shown(now.get(rosterId)) }));
}

/**
 * The declared rivalries the operator should look at again: `[{ index, teams,
 * reasons }]`, `teams` as declared. `reasons` holds 'manager-changed' (one of
 * its rosters has a new manager), 'not-in-new-league' (it does not resolve to
 * two teams there) and 'different-teams' (it resolves to other rosters there).
 * Never its name or note, which are about real people.
 */
function rivalriesToReview({ declared, before, after, changed }) {
  const pairIn = (identity, entry) => (identity ? (checkRivalries([entry], identity).rivalries[0]?.rosterIds ?? null) : null);
  const changedIds = new Set(changed.map(({ rosterId }) => rosterId));
  return declared.flatMap((entry) => {
    const was = pairIn(before, entry);
    const is = pairIn(after, entry);
    const reasons = [];
    if (was?.some((id) => changedIds.has(id))) reasons.push('manager-changed');
    if (after && !is) reasons.push('not-in-new-league');
    if (was && is && was.join() !== is.join()) reasons.push('different-teams');
    return reasons.length ? [{ index: entry.index, teams: entry.teams, reasons }] : [];
  });
}

/** What the operator should know before saying yes, as `[{ code, message }]`. */
function notesFor({ provider, route, from, to, current, next, link, unfinished, managers, rivalries, firstSeason }) {
  const name = provider.displayName;
  const notes = [];
  const note = (code, message) => notes.push({ code, message });

  if (link.skipped.length) {
    note('skipped-seasons', `The league also ran in ${link.skipped.map(({ season }) => season).join(', ')}, between ${from.season} and ${to.season}.`);
  }
  if (!current) {
    note(
      'current-not-read',
      provider.keepsLeagueId
        ? `The ${from.season} league page is not on file, so that season could not be checked.`
        : `${name} has no league ${from.leagueId} any more, so the ${from.season} season could not be checked.`,
    );
  }
  if (unfinished.seasonOver === false) note('season-not-over', `${name} does not report the ${from.season} season as complete.`);
  if (unfinished.seasonOver === null && unfinished.known) {
    note(
      'season-end-unknown',
      `Whether the ${from.season} season is over is not known. Its weeks were checked through week ${unfinished.lastCompletedWeek}, the last one known to be complete.`,
    );
  }
  if (unfinished.weeks.length) {
    const one = unfinished.weeks.length === 1;
    note(
      'unfinished-weeks',
      `Not settled on file for ${from.season}: ${describeWeeks(unfinished.weeks)}. ` +
        `Save ${one ? 'it' : 'them'} before moving, because afterwards the league is read as ${to.season}.`,
    );
  }
  if (!unfinished.known) {
    note('completed-weeks-unknown', `The last completed week of ${from.season} is not known, so a week missing from the file is not listed.`);
  }
  if (!managers.compared) note('managers-not-compared', managers.reason);
  if (managers.changed.length) {
    const ids = managers.changed.map(({ rosterId }) => rosterId).join(', ');
    note('managers-changed', `The manager is not the same on ${managers.changed.length === 1 ? 'roster' : 'rosters'} ${ids}.`);
  }
  if (managers.mayBeReassigned) {
    note('rosters-may-be-reassigned', 'This league drafts new teams every season, so a roster number may belong to someone else now.');
  }
  if (rivalries.length) {
    note(
      'rivalries-to-review',
      `Look again at ${rivalries.length === 1 ? '1 declared rivalry' : `${rivalries.length} declared rivalries`}. None is removed.`,
    );
  }
  if (firstSeason.changed) {
    note('first-season-set', `${firstSeason.value} is the oldest season known, so it is written down as the league's first.`);
  }
  if (!next && route === 'import') {
    note(
      'import-new-season',
      `Import the ${to.season} league page before building an edition.\n\n` +
        provider.importInstructions({ leagueId: to.leagueId, season: to.season }),
    );
  } else if (!next) {
    note('new-season-not-checked', `${name} was not asked whether league ${to.leagueId} has a ${to.season} season.`);
  }
  return notes;
}

/**
 * What moving the league in `file` to its next season would do. Nothing is
 * changed and nothing is saved.
 *
 * @param file       a league file (parseLeagueFile, leagueFileFromWorkspace)
 * @param leagueId   the new season's league ID; for a provider that keeps a
 *                   league's ID (ESPN), the one on file when not given
 * @param season     the new season, for a provider that keeps a league's ID:
 *                   the year after the current one when not given. Sleeper's
 *                   new league says its own, and this is not read
 * @param recreated  the operator says an unlinked league is this one, made again
 * @param opened     the current league as openLeague gave it (`{ league,
 *                   teams }`), when the provider's lookup cannot read it: ESPN
 *                   on ESPN_ROUTE=fetch. Nothing here asks ESPN
 * @param clientFor  makes a Sleeper client for a league ID: a test's stand-in
 *
 * → `{ refusal, from, to, link, recreated, unfinished, managers, rivalries,
 *   firstSeason, clears, notes }`
 *   `refusal` is null when the move can go ahead, else `{ code, message }`:
 *     'no-league', 'bad-id', 'same-league', 'not-found', 'season-unknown',
 *     'not-later', 'season-taken' or 'not-linked'. `recreated: true` goes past
 *     the last and no other. The first five leave the rest of the plan null
 *     and `notes` empty: there was nothing to compare.
 *   `from` and `to` are `{ leagueId, season }`; `link` is the provider's
 *     answer (lookupNextSeason); `recreated` is true only for an unlinked league.
 *   `unfinished` is unfinishedWeeks', `rivalries` rivalriesToReview's.
 *   `managers` is `{ compared, reason, changed, mayBeReassigned }`, `changed`
 *     being changedManagers'.
 *   `firstSeason` is `{ value, changed }`: the setting after the move.
 *   `clears` names the settings that hold a value and are not carried over.
 *   `notes` is what the operator should know, in words both surfaces print.
 *
 * A provider that cannot be reached throws its own error.
 */
export async function planNextSeason({ file, leagueId = null, season = null, recreated = false, opened = null, clientFor = undefined }) {
  const { league, settings } = file;
  const provider = getProvider(league.provider);
  const name = provider.displayName;
  const nextId = String(leagueId ?? (provider.keepsLeagueId ? league.leagueId : null) ?? '').trim();
  const from = { leagueId: league.leagueId, season: seasonOf(file) };
  const to = { leagueId: nextId || null, season: null };
  const refused = (code, message) => ({
    refusal: { code, message },
    from,
    to,
    link: null,
    recreated: false,
    unfinished: null,
    managers: null,
    rivalries: null,
    firstSeason: null,
    clears: null,
    notes: [],
  });
  const noSeason = () => refused('season-unknown', 'The current season is not known: none is declared and nothing is saved.');

  if (!league.leagueId) return refused('no-league', 'This file names no league yet, so there is no season to move on from.');
  if (!LEAGUE_ID.test(nextId)) return refused('bad-id', `A ${name} league ID is a number of 1 to 20 digits.`);
  if (provider.keepsLeagueId) {
    if (!from.season) return noSeason();
    to.season = String(season ?? Number(from.season) + 1);
  } else if (nextId === league.leagueId) {
    return refused('same-league', `This is already league ${nextId}. ${name} gives each season its own ID: give the new season's.`);
  }

  const store = createMemoryStore(storeDataFromLeagueFile(file));
  const read = await provider.lookupNextSeason({
    store,
    leagueId: league.leagueId,
    season: from.season,
    nextLeagueId: nextId,
    nextSeason: to.season,
    declaredFormatType: settings.format,
    clientFor,
  });
  const { next, link } = read;
  const current = opened ?? read.current;
  if (!provider.keepsLeagueId) {
    if (!next) return refused('not-found', `${name} has no league with ID ${nextId}. Copy the number from the new league's web address.`);
    // The provider knows which season each league is; the file may not say.
    if (current?.league.season) from.season = String(current.league.season);
    to.season = String(next.league.season ?? '') || null;
  }
  if (!from.season) return noSeason();
  if (!/^\d{4}$/.test(to.season ?? '')) return refused('season-unknown', `The season of league ${nextId} is not known.`);

  const moved = nextId !== league.leagueId;
  const taken = Object.keys(league.seasonIds).find((year) => year >= to.season || (moved && year === from.season));
  let refusal = null;
  if (to.season <= from.season) {
    refusal = {
      code: 'not-later',
      message: `League ${nextId} is the ${to.season} season, which is not later than ${from.season}, the season on file.`,
    };
  } else if (taken) {
    refusal = { code: 'season-taken', message: `The file already says ${taken} came from league ${league.seasonIds[taken]}.` };
  } else if (link.status !== 'linked' && !recreated) {
    refusal = {
      code: 'not-linked',
      message:
        `${link.status === 'unknown' ? 'Whether this is the same league could not be checked. ' : ''}${link.reason} ` +
        'If the league was made again from scratch, say so to go on.',
    };
  }

  const reportsManagers = provider.capabilities.managerNames;
  const compared = Boolean(reportsManagers && current && next);
  let reason = null;
  if (!reportsManagers) reason = `${name}'s managers are not read, so a changed manager is not listed.`;
  else if (!compared) reason = `The ${from.season} league could not be read, so a changed manager is not listed.`;
  const formatType = settings.format ?? (next ?? current)?.league.format.type ?? null;
  const managers = {
    compared,
    reason,
    changed: compared ? changedManagers(current.teams, next.teams) : [],
    mayBeReassigned: formatType !== null && formatType !== 'dynasty',
  };

  const teamsBefore =
    current?.teams ?? store.loadSnapshotsThrough(from.season, Number.POSITIVE_INFINITY).at(-1)?.teams ?? null;
  const rivalries = rivalriesToReview({
    declared: parseRivalryTable(settings.declared.rivalries),
    before: teamsBefore && createTeamIdentity({ teams: teamsBefore, history: store.loadTeamNameHistory(from.season) }),
    after: next && createTeamIdentity({ teams: next.teams }),
    changed: managers.changed,
  });

  // A renewed league's age is read from its chain. A recreated league's chain
  // starts again, so the oldest season known has to be written down.
  const isRecreated = link.status !== 'linked' && recreated;
  const known = [read.firstSeason, from.season, ...Object.keys(file.seasons), ...Object.keys(league.seasonIds)];
  const firstSeason =
    isRecreated && settings.firstSeason === null
      ? { value: Math.min(...known.filter(Boolean).map(Number)), changed: true }
      : { value: settings.firstSeason, changed: false };

  const plan = {
    refusal,
    from,
    to,
    link,
    recreated: isRecreated,
    unfinished: unfinishedWeeks({ store, league: current?.league ?? null, season: from.season }),
    managers,
    rivalries,
    firstSeason,
    clears: [
      ...(settings.season !== null ? ['season'] : []),
      ...(settings.week !== null ? ['week'] : []),
      ...(settings.declared.eliminations !== null ? ['eliminations'] : []),
    ],
  };
  const route = league.provider === 'espn' ? (settings.espnRoute ?? 'import') : null;
  return { ...plan, notes: notesFor({ ...plan, provider, route, current, next }) };
}

/**
 * The league file moved to its next season, as `plan` (planNextSeason) says.
 * The file given is not changed. Refused, with a NextSeasonError, when the plan
 * is refused or the file has moved on since it was made.
 *
 * Every season's history is carried as it is. The current ID goes into
 * `league.seasonIds` when the ID changes. `settings.season`, `settings.week` and
 * the declared eliminations belong to the season that ended, and are cleared,
 * except that a provider which keeps a league's ID needs the season to know
 * which one is meant, so there `settings.season` is the new one. Every other
 * setting stays, with the first season written down for a recreated league
 * that had none.
 */
export function applyNextSeason({ file, plan }) {
  if (plan.refusal) throw new NextSeasonError(plan.refusal);
  const { league, settings } = file;
  const { from, to } = plan;
  const { keepsLeagueId } = getProvider(league.provider);
  if (league.leagueId !== from.leagueId || (keepsLeagueId && seasonOf(file) !== from.season)) {
    throw new NextSeasonError({
      code: 'stale-plan',
      message: `This plan moves league ${from.leagueId} on from ${from.season}, and the file is no longer there. Plan the move again.`,
    });
  }
  return validateLeagueFile({
    ...file,
    league: {
      ...league,
      leagueId: to.leagueId,
      seasonIds: to.leagueId === from.leagueId ? league.seasonIds : { ...league.seasonIds, [from.season]: from.leagueId },
    },
    settings: {
      ...settings,
      season: keepsLeagueId ? to.season : null,
      week: null,
      firstSeason: plan.firstSeason.value,
      declared: { ...settings.declared, eliminations: null },
    },
  });
}
