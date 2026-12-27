/**
 * The rooting report's Sleeper half: a person's leagues by username, one
 * league's teams, and each counted league's matchup this week, turned into
 * the platform-free input buildRootingReport (src/rooting.mjs) reads.
 *
 * `client` is optional everywhere. Left out, the functions use
 * createAccountClient (src/sleeper/client.mjs) over global fetch; the website
 * paces that itself, and tests pass a stub with the same methods:
 *
 *   state(), user(username), userLeagues(userId, season), league(leagueId),
 *   users(leagueId), rosters(leagueId), matchups(leagueId, week),
 *   winnersBracket(leagueId), losersBracket(leagueId), players()
 *
 * each answering Sleeper's raw shape, or null where Sleeper answers 404.
 *
 * Privacy: Sleeper's user object carries email, phone, real_name and token.
 * Only user_id and display_name are read from it; nothing else is kept,
 * returned or put into a message. No `node:` imports.
 */
import { bracketWeek } from '../analysis/bracket.mjs';
import { canFill } from '../analysis/lineup.mjs';
import { cachedPlayers } from '../playerCache.mjs';
import { buildRootingReport, isValidWeight, leftOutReason } from '../rooting.mjs';
import { createAccountClient } from './client.mjs';
import { normalizeBrackets, normalizeLeague, normalizePlayer, normalizeTeams, normalizeWeekRosters } from './normalize.mjs';

/** How many leagues are read at once: an account can have twenty or more. */
const LEAGUES_AT_ONCE = 4;

/** The player cache key createClient uses, so the CLI's cached list serves both. */
const PLAYERS_KEY = 'players-nfl';

/** `fn` over `items`, at most `size` at a time, results in the items' order. */
async function inBatches(items, size, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return results;
}

/** Why a league cannot be counted from its own settings alone, or null. */
function settingsLeftOut(league) {
  if (league?.status === 'pre_draft' || league?.status === 'drafting') return 'not-started';
  return null;
}

/** The roster `userId` owns or co-owns, or null. */
function rosterIdOf(rosters, userId) {
  const roster = (rosters ?? []).find(
    (entry) => String(entry?.owner_id ?? '') === userId || (entry?.co_owners ?? []).map(String).includes(userId),
  );
  return Number.isInteger(roster?.roster_id) ? roster.roster_id : null;
}

/** An Error with a `code` the website can tell apart; the message is for people. */
function codedError(message, code) {
  return Object.assign(new Error(message), { code });
}

function requireUsername(username) {
  const name = typeof username === 'string' ? username.trim() : '';
  if (!name) throw new TypeError('A Sleeper username is needed to find their leagues.');
  return name;
}

/**
 * A person's leagues this season, by Sleeper username.
 *
 * @returns `{ account: { userId, displayName }, season, week, leagues: [{ leagueId, name, teams,
 *   rosterId, canCount, reason, code }] }`, leagues in the order Sleeper returned them. season
 *   and week are Sleeper's current ones (/state/nfl). `reason` and `code` are null for a league
 *   that can be counted; else they say why not (src/rooting.mjs LEFT_OUT_REASONS). Whether a
 *   league has an opponent or players to count this week is only known once the week is read, in
 *   loadRootingReport. An unknown username throws an Error with code 'unknown-username'.
 */
export async function findManagerLeagues({ username, client = createAccountClient() } = {}) {
  const name = requireUsername(username);
  const state = await client.state();
  const season = state?.season ?? null;
  if (season === null || season === undefined || season === '') {
    throw new Error('Sleeper did not say which NFL season it is, so the leagues cannot be listed.');
  }
  const user = await client.user(name);
  if (!user || user.user_id === null || user.user_id === undefined) {
    throw codedError(`Sleeper has no user called "${name}". Check the spelling of the username.`, 'unknown-username');
  }
  const account = { userId: String(user.user_id), displayName: user.display_name ?? name };

  const rawLeagues = (await client.userLeagues(account.userId, season)) ?? [];
  const leagues = await inBatches(Array.isArray(rawLeagues) ? rawLeagues : [], LEAGUES_AT_ONCE, async (league) => {
    const leagueId = String(league.league_id);
    let rosters = null;
    try {
      rosters = await client.rosters(leagueId);
    } catch {
      rosters = null;
    }
    const rosterId = Array.isArray(rosters) ? rosterIdOf(rosters, account.userId) : null;
    const code =
      settingsLeftOut(league) ?? (!Array.isArray(rosters) ? 'unreadable' : rosterId === null ? 'no-team' : null);
    return {
      leagueId,
      name: league.name ?? null,
      teams: Array.isArray(rosters) ? rosters.length : (league.total_rosters ?? null),
      rosterId,
      canCount: code === null,
      reason: code ? leftOutReason(code) : null,
      code,
    };
  });

  return { account, season: String(season), week: Number.isInteger(state?.week) ? state.week : null, leagues };
}

/**
 * One league's teams, for someone with a league ID and no username who picks
 * their own team. An unknown league ID throws an Error with code 'unknown-league'.
 *
 * @returns `{ leagueId, name, season, teams: [{ rosterId, team, manager }] }`, teams by roster
 *   id; season is the league's own (a dynasty league's ID changes every year), null when unknown
 */
export async function leagueTeams({ leagueId, client = createAccountClient() } = {}) {
  const id = String(leagueId ?? '').trim();
  if (!id) throw new TypeError('A Sleeper league ID is needed to list its teams.');
  const league = await client.league(id);
  if (!league) throw codedError(`Sleeper has no league with ID "${id}".`, 'unknown-league');
  const [rosters, users] = await Promise.all([client.rosters(id), client.users(id)]);
  const teams = normalizeTeams({ rosters, users })
    .map((team) => ({ rosterId: team.rosterId, team: team.name, manager: team.manager }))
    .sort((a, b) => a.rosterId - b.rosterId);
  return { leagueId: id, name: league.name ?? null, season: seasonOf(league), teams };
}

/**
 * Sleeper's current NFL season and week (/state/nfl), each null when it does
 * not say: what the command compares a league ID's own season against.
 *
 * @returns `{ season: string|null, week: number|null }`
 */
export async function sleeperSeason({ client = createAccountClient() } = {}) {
  const state = await client.state();
  const season = state?.season;
  return {
    season: season === null || season === undefined || season === '' ? null : String(season),
    week: Number.isInteger(state?.week) && state.week >= 1 ? state.week : null,
  };
}

/**
 * Whether a team can still win the title in a playoff week, off
 * bracketWeek: in a winners game on the road to the final or for first
 * place, or waiting on a bye for one. Null when it is not known. A
 * losers-bracket game is never said to decide anything: false only means
 * the title is out of reach.
 */
function canStillWinTitle(week, brackets, rosterId) {
  if (!week || week.unavailable) return null;
  const game = week.games.find(
    (entry) => entry.bracket === 'winners' && entry.teams.some((team) => team?.rosterId === rosterId),
  );
  if (game) return game.stakes.decides === 'advance' || game.stakes.place === 1;
  const bye = week.byes.find((entry) => entry.bracket === 'winners' && entry.rosterId === rosterId);
  if (bye) {
    const row = brackets.winners.find((entry) => entry.match === bye.match && entry.round === bye.round);
    return row ? row.place === null || row.place === 1 : null;
  }
  if (week.undecided.some((team) => team.rosterId === rosterId)) return null;
  return false;
}

/** titleRace: null in the regular season or when the brackets cannot be read. */
async function titleRaceOf({ client, rawLeague, leagueId, week, teams, rosters, rosterId }) {
  let league;
  try {
    league = normalizeLeague(rawLeague);
  } catch {
    return null;
  }
  if (!Number.isInteger(league.playoffWeekStart) || week < league.playoffWeekStart) return null;
  try {
    const [winnersBracket, losersBracket] = await Promise.all([
      client.winnersBracket(leagueId),
      client.losersBracket(leagueId),
    ]);
    const brackets = normalizeBrackets({ winnersBracket, losersBracket });
    if (!brackets?.winners) return null;
    return canStillWinTitle(bracketWeek({ brackets, league, week, teams, rosters }), brackets, rosterId);
  } catch {
    return null;
  }
}

/** A league's own season as a string, or null when it does not say. */
function seasonOf(league) {
  const season = league?.season;
  return season === null || season === undefined || season === '' ? null : String(season);
}

/** The league's starting slots, empty when Sleeper does not say. */
function startingSlotsOf(rawLeague) {
  try {
    return normalizeLeague(rawLeague).startingSlots;
  } catch {
    return [];
  }
}

/**
 * Everyone a best ball roster holds this week, less its reserve and taxi
 * players (whether Sleeper counts those is not known). Its `starters` are not
 * read, in any week: until the week settles they are a placeholder
 * (docs/best-ball.md). The reserve and taxi lists are today's, because Sleeper
 * keeps no weekly ones.
 */
function bestBallPlayers(weekRoster, team) {
  const setAside = new Set([...(team?.reserveIds ?? []), ...(team?.taxiIds ?? [])]);
  return weekRoster.playerIds.filter((id) => !setAside.has(id));
}

/**
 * A best ball league as readLeague left it, with each side cut to the players
 * who can fill one of its starting slots. That needs the player list, so it is
 * done once the list is loaded.
 */
function withUsablePlayers({ startingSlots, ...league }, players) {
  const usable = (ids) => ids.filter((id) => startingSlots.some((slot) => canFill(slot, { player: players[id] })));
  const starters = { mine: usable(league.starters.mine), opponent: usable(league.starters.opponent) };
  if (starters.mine.length) return { ...league, starters };
  return { leagueId: league.leagueId, name: league.name, weight: league.weight, leftOut: 'no-players' };
}

/**
 * One league as buildRootingReport's input. A best ball league also carries
 * `startingSlots`, for withUsablePlayers to finish. A failed request is 'unreadable'; it never throws.
 * A league whose own season is known and is not `season` (the current one) is 'wrong-season',
 * before every reason but weight 0, and nothing more is fetched for it.
 */
async function readLeague({ client, leagueId, rosterId, weight, week, season }) {
  let rawLeague = null;
  try {
    rawLeague = await client.league(leagueId);
  } catch {
    rawLeague = null;
  }
  const name = rawLeague?.name ?? null;
  const base = { leagueId, name, weight };
  if (weight === 0) return base; // ignored: nothing more is fetched
  if (!rawLeague) return { ...base, leftOut: 'unreadable' };
  const leagueSeason = seasonOf(rawLeague);
  if (season !== null && leagueSeason !== null && leagueSeason !== season) return { ...base, leftOut: 'wrong-season' };
  const fromSettings = settingsLeftOut(rawLeague);
  if (fromSettings) return { ...base, leftOut: fromSettings };
  if (!Number.isInteger(rosterId)) return { ...base, leftOut: 'no-team' };

  let rosters;
  let users;
  let matchups;
  try {
    [rosters, users, matchups] = await Promise.all([
      client.rosters(leagueId),
      client.users(leagueId),
      client.matchups(leagueId, week),
    ]);
  } catch {
    return { ...base, leftOut: 'unreadable' };
  }
  if (!Array.isArray(rosters)) return { ...base, leftOut: 'unreadable' };
  if (!rosters.some((roster) => roster?.roster_id === rosterId)) return { ...base, leftOut: 'no-team' };

  const weekRosters = normalizeWeekRosters(Array.isArray(matchups) ? matchups : []);
  const mine = weekRosters.find((roster) => roster.rosterId === rosterId);
  const pairingKey = mine?.pairingKey ?? null;
  const others = pairingKey === null ? [] : weekRosters.filter((roster) => roster.pairingKey === pairingKey && roster !== mine);
  // A guillotine league gives every roster a matchup_id with no other roster on it.
  if (others.length !== 1) return { ...base, leftOut: 'no-opponent' };
  const opponent = others[0];

  const teams = normalizeTeams({ rosters, users: Array.isArray(users) ? users : [] });
  const teamOf = (id) => teams.find((team) => team.rosterId === id);
  const nameOf = (id) => teamOf(id)?.name ?? `Roster ${id}`;

  let sides;
  if (rawLeague.settings?.best_ball) {
    const startingSlots = startingSlotsOf(rawLeague);
    if (!startingSlots.length) return { ...base, leftOut: 'unreadable' };
    const held = (roster) => bestBallPlayers(roster, teamOf(roster.rosterId));
    sides = { bestBall: true, startingSlots, starters: { mine: held(mine), opponent: held(opponent) } };
  } else {
    const starters = (roster) => roster.starterIds.filter((id) => id !== null && id !== '0');
    if (!starters(mine).length) return { ...base, leftOut: 'no-lineup' };
    sides = { starters: { mine: starters(mine), opponent: starters(opponent) } };
  }

  const titleRace = await titleRaceOf({ client, rawLeague, leagueId, week, teams, rosters: weekRosters, rosterId });
  return {
    ...base,
    team: nameOf(rosterId),
    opponent: nameOf(opponent.rosterId),
    titleRace,
    ...sides,
  };
}

/**
 * Reads what the rooting report needs from Sleeper and builds it
 * (buildRootingReport). One league failing to load is left out as
 * 'unreadable'; the others still count. The player list is fetched once,
 * through `playerCache` (src/playerCache.mjs), and only when a league counts.
 *
 * @param {object} options
 * @param {{ leagueId: string, rosterId: number|null, weight: number }[]} options.leagues
 *   rosterId is the person's roster; a weight is a finite number of 0 or more, 0 ignoring the league
 * @param {number} [options.week]  default Sleeper's current week
 * @param {object} [options.client]
 * @param {{get: Function, set: Function}|null} [options.playerCache]
 * @param {string} [options.builtAt]  default the time the reads finished
 */
export async function loadRootingReport({
  leagues,
  week = null,
  client = createAccountClient(),
  playerCache = null,
  builtAt = null,
} = {}) {
  if (!Array.isArray(leagues) || !leagues.length) throw new TypeError('The rooting report needs at least one league.');
  const seen = new Set();
  const wanted = leagues.map((entry, index) => {
    const leagueId = String(entry?.leagueId ?? '').trim();
    if (!leagueId) throw new TypeError(`League ${index + 1} has no league ID.`);
    if (seen.has(leagueId)) throw new TypeError(`League ${leagueId} is listed twice.`);
    seen.add(leagueId);
    if (!isValidWeight(entry.weight)) {
      throw new TypeError(`League ${leagueId}'s weight must be a number of 0 or more, not ${entry.weight}.`);
    }
    return { leagueId, rosterId: entry.rosterId ?? null, weight: entry.weight };
  });
  if (week !== null && (!Number.isInteger(week) || week < 1)) {
    throw new TypeError(`The week must be a whole number of 1 or more, not ${week}.`);
  }

  const state = await client.state();
  const theWeek = week ?? (Number.isInteger(state?.week) && state.week >= 1 ? state.week : null);
  if (theWeek === null) throw new Error('Sleeper did not say which week it is; pass a week.');
  const season = state?.season === null || state?.season === undefined || state?.season === '' ? null : String(state.season);

  const read = await inBatches(wanted, LEAGUES_AT_ONCE, (entry) => readLeague({ client, ...entry, week: theWeek, season }));

  const needed = new Set(read.flatMap((league) => (league.starters ? [...league.starters.mine, ...league.starters.opponent] : [])));
  const players = {};
  if (needed.size) {
    const raw = await cachedPlayers({ cache: playerCache, key: PLAYERS_KEY, fetchFresh: () => client.players() });
    if (!raw || typeof raw !== 'object') throw new Error('Sleeper did not send its player list, so players cannot be named.');
    for (const id of [...needed].sort()) {
      players[id] = normalizePlayer(id, raw[id]);
    }
  }

  return buildRootingReport({
    season,
    week: theWeek,
    builtAt: builtAt ?? new Date().toISOString(),
    leagues: read.map((league) => (league.bestBall ? withUsablePlayers(league, players) : league)),
    players,
  });
}
