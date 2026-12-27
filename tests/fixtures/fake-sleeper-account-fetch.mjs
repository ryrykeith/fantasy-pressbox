/**
 * A stand-in for the Sleeper calls the rooting report makes
 * (createAccountClient in src/sleeper/client.mjs), preloaded into a spawned
 * process with `node --import ./tests/fixtures/fake-sleeper-account-fetch.mjs`.
 *
 * One invented manager, "quillfan", in four leagues for week 12 of 2026: two
 * ordinary leagues and a best ball league that count, and a league still
 * drafting. Any other address is refused with an error, so a test cannot reach
 * the network. Every URL asked for is appended to FAKE_SLEEPER_API_LOG, when set.
 *
 * Every username, team, player and ID here is invented.
 */
import { appendFileSync } from 'node:fs';

const BASE = 'https://api.sleeper.app/v1';
export const ME = '900000000000000001';
const RIVAL = '900000000000000002';
export const LEAGUE_CUP = '700000000000000001';
export const LEAGUE_BOWL = '700000000000000002';
export const LEAGUE_BEST_BALL = '700000000000000003';
export const LEAGUE_DRAFTING = '700000000000000004';

const PLAYERS = {
  1001: { full_name: 'Avery Quill', position: 'QB', team: 'KC' },
  1002: { full_name: 'Bram Ostler', position: 'RB', team: 'DET' },
  1003: { full_name: 'Cato Wren', position: 'WR', team: 'MIA' },
  // A player name a stranger could have written: control and format characters.
  1004: { full_name: 'Dace\u0007 Holl\u202eoway', position: 'TE', team: 'SF' },
};

const roster = (rosterId, ownerId) => ({ roster_id: rosterId, owner_id: ownerId, settings: { wins: 0, losses: 0, ties: 0 } });
const user = (userId, displayName, teamName) => ({ user_id: userId, display_name: displayName, metadata: { team_name: teamName } });
const entry = (rosterId, matchupId, starters) => ({ roster_id: rosterId, matchup_id: matchupId, starters, players: starters });

function headToHead(id, name, mine, theirs) {
  return {
    league: { league_id: id, name, status: 'in_season', settings: { playoff_week_start: 15 } },
    rosters: [roster(1, ME), roster(2, RIVAL)],
    users: [user(ME, 'QuillFan', 'Quill Drivers'), user(RIVAL, 'rivalry_ron', 'Ron Rockets')],
    matchups: { 12: [entry(1, 1, mine), entry(2, 1, theirs)] },
  };
}

const LEAGUES = {
  [LEAGUE_CUP]: headToHead(LEAGUE_CUP, 'Quill Cup', ['1001', '1002'], ['1003', '1004']),
  [LEAGUE_BOWL]: headToHead(LEAGUE_BOWL, 'Ink\u0000 Bowl', ['1003'], ['1001', '0']),
  [LEAGUE_BEST_BALL]: {
    league: { league_id: LEAGUE_BEST_BALL, name: 'Best Ball Bash', status: 'in_season', settings: { best_ball: 1 }, roster_positions: ['RB', 'TE', 'BN'] },
    rosters: [roster(1, ME), roster(2, RIVAL)],
    users: [user(ME, 'QuillFan', 'Quill Drivers'), user(RIVAL, 'rivalry_ron', 'Ron Rockets')],
    // Nobody sets a lineup, so `starters` is a placeholder; the quarterback can fill no slot.
    matchups: { 12: [{ ...entry(1, 1, ['0', '0']), players: ['1001', '1002'] }, { ...entry(2, 1, ['0', '0']), players: ['1004'] }] },
  },
  [LEAGUE_DRAFTING]: {
    league: { league_id: LEAGUE_DRAFTING, name: 'Draft Day Soon', status: 'drafting', settings: {} },
    rosters: [roster(1, ME), roster(2, RIVAL)],
    users: [],
  },
};

// Last season's Quill Cup: a dynasty league's ID changes every year, so an old
// link is easy to paste. Not among quillfan's 2026 leagues; only asked for by ID.
export const LEAGUE_LAST_SEASON = '700000000000000025';
const PAST = {
  [LEAGUE_LAST_SEASON]: (() => {
    const past = headToHead(LEAGUE_LAST_SEASON, 'Quill Cup 2025', ['1004'], ['1001']);
    past.league.season = '2025';
    past.league.status = 'complete';
    return past;
  })(),
};

function answer(url) {
  if (!String(url).startsWith(BASE)) return undefined;
  const path = String(url).slice(BASE.length);
  if (path === '/state/nfl') return { season: '2026', season_type: 'regular', week: 12 };
  if (path === '/players/nfl') return PLAYERS;
  if (path === '/user/quillfan' || path === `/user/${ME}`) {
    return { user_id: ME, username: 'quillfan', display_name: 'QuillFan', email: 'nobody@example.invalid', token: 'not-a-real-token' };
  }
  if (/^\/user\/[^/]+$/.test(path)) return null;
  if (path === `/user/${ME}/leagues/nfl/2026`) return Object.values(LEAGUES).map((league) => league.league);
  const match = /^\/league\/(\d+)(?:\/(users|rosters|matchups\/(\d+)|winners_bracket|losers_bracket))?$/.exec(path);
  if (!match) return undefined;
  const league = LEAGUES[match[1]] ?? PAST[match[1]];
  if (!league) return null;
  if (!match[2]) return league.league;
  if (match[2] === 'users') return league.users;
  if (match[2] === 'rosters') return league.rosters;
  if (match[3]) return league.matchups?.[match[3]] ?? [];
  return [];
}

globalThis.fetch = async (url) => {
  if (process.env.FAKE_SLEEPER_API_LOG) appendFileSync(process.env.FAKE_SLEEPER_API_LOG, `${url}\n`);
  const body = answer(url);
  if (body === undefined) throw new Error(`the fake Sleeper account API does not answer ${url}`);
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
};
