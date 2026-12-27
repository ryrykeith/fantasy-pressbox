/**
 * A made-up 12-team league on the morning of its first playoff week: the
 * final regular-season records, both Sleeper brackets as they stand before
 * round 1 is played, and week 15's pairings. Every name and number is
 * invented; none of it is a real league's data.
 *
 * Shaped like the brackets Sleeper served two 12-team leagues with
 * playoff_teams 6, playoff_week_start 15 and playoff_round_type 0 on
 * 2026-12-17 (docs/sleeper-data.md, "Playoff brackets"): seven rows over three
 * rounds in each bracket, two round-1 games, two round-2 rows whose t1 skipped
 * round 1, a round-2 row fed by the round-1 losers (p 5), and round-3 rows for
 * p 1 and p 3. The losers bracket's byes go to the two lowest seeds, as both
 * leagues' did.
 *
 * Roster ids are deliberately not the seeds, and matchup ids are not the
 * bracket's match ids, so a test cannot pass by confusing one for the other.
 *
 * Not a test file itself: `npm test` only runs tests/*.test.mjs.
 */

export const PLAYOFF_WEEK_START = 15;

export const LEAGUE = {
  id: '9000000000000000001',
  name: 'Made-Up Playoff League',
  season: '2026',
  status: 'post_season',
  provider: 'sleeper',
  teamCount: 12,
  currentWeek: 15,
  lastScoredWeek: 14,
  playoffTeams: 6,
  playoffWeekStart: PLAYOFF_WEEK_START,
  playoffRoundType: 0,
  startingSlots: ['QB', 'RB', 'WR', 'TE', 'FLEX'],
  benchSlots: 5,
  taxiSlots: 0,
  format: { type: 'redraft', source: 'detected', declaredType: null, detectedType: 'redraft', scoring: {} },
};

function team(rosterId, name, wins, pointsFor) {
  return {
    rosterId,
    name,
    manager: `${name.toLowerCase().replace(/[^a-z]+/g, '_')}_gm`,
    record: { wins, losses: 14 - wins, ties: 0 },
    seasonPointsFor: pointsFor,
    seasonPointsAgainst: 1600,
    seasonPotentialPoints: pointsFor + 200,
    players: [],
    starters: [],
    reserve: [],
    taxi: [],
  };
}

// Seeds, by wins then points for: 1 Rebuild Szn, 2 Punt Intended, 3 Bench Mob,
// 4 Sunday Scaries, 5 Taco Tuesday, 6 Bye Week Blues | 7 Pick Six Appeal,
// 8 Sack Lunch, 9 Lowered Expectations, 10 The Waiver Wire, 11 Kickoff Kings,
// 12 Hail Mary Heroes.
export const TEAMS = [
  team(1, 'Bye Week Blues', 8, 1690.4),
  team(2, 'Punt Intended', 10, 1800.2),
  team(3, 'Lowered Expectations', 5, 1600.8),
  team(4, 'Sunday Scaries', 9, 1700.1),
  team(5, 'Pick Six Appeal', 7, 1720.6),
  team(6, 'Kickoff Kings', 4, 1550.3),
  team(7, 'Rebuild Szn', 11, 1850.9),
  team(8, 'The Waiver Wire', 5, 1580.5),
  team(9, 'Bench Mob', 9, 1790.7),
  team(10, 'Hail Mary Heroes', 2, 1500.2),
  team(11, 'Taco Tuesday', 8, 1750.4),
  team(12, 'Sack Lunch', 6, 1650.0),
];

/** GET /league/<id>/winners_bracket before round 1 is played, as Sleeper returns it. */
export const WINNERS_BRACKET = [
  { r: 1, m: 1, t1: 9, t2: 1, w: null, l: null },
  { r: 1, m: 2, t1: 4, t2: 11, w: null, l: null },
  { r: 2, m: 3, t1: 7, t2: null, t2_from: { w: 2 }, w: null, l: null },
  { r: 2, m: 4, t1: 2, t2: null, t2_from: { w: 1 }, w: null, l: null },
  { r: 2, m: 5, t1: null, t2: null, t1_from: { l: 1 }, t2_from: { l: 2 }, w: null, l: null, p: 5 },
  { r: 3, m: 6, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 }, w: null, l: null, p: 1 },
  { r: 3, m: 7, t1: null, t2: null, t1_from: { l: 3 }, t2_from: { l: 4 }, w: null, l: null, p: 3 },
];

/** GET /league/<id>/losers_bracket before round 1 is played: the byes go to seeds 11 and 12. */
export const LOSERS_BRACKET = [
  { r: 1, m: 1, t1: 5, t2: 8, w: null, l: null },
  { r: 1, m: 2, t1: 12, t2: 3, w: null, l: null },
  { r: 2, m: 3, t1: 10, t2: null, t2_from: { w: 1 }, w: null, l: null },
  { r: 2, m: 4, t1: 6, t2: null, t2_from: { w: 2 }, w: null, l: null },
  { r: 2, m: 5, t1: null, t2: null, t1_from: { l: 1 }, t2_from: { l: 2 }, w: null, l: null, p: 5 },
  { r: 3, m: 6, t1: null, t2: null, t1_from: { w: 3 }, t2_from: { w: 4 }, w: null, l: null, p: 1 },
  { r: 3, m: 7, t1: null, t2: null, t1_from: { l: 3 }, t2_from: { l: 4 }, w: null, l: null, p: 3 },
];

/**
 * Week 15 as scored: Bench Mob (9) beats Bye Week Blues (1), Sunday Scaries
 * (4) beats Taco Tuesday (11); in the losers bracket Pick Six Appeal (5) and
 * Sack Lunch (12) score more. The four byes score nothing.
 */
export const WEEK_15_SCORES = { 9: 131.4, 1: 102.2, 4: 125.0, 11: 99.9, 5: 118.6, 8: 97.1, 12: 120.3, 3: 88.8, 7: 0, 2: 0, 10: 0, 6: 0 };

/**
 * Both brackets once round 1 is scored: round 1's w and l set as the scores
 * have them. With `filled`, Sleeper has also put each round-1 team in its
 * round-2 slot; without it, those slots still name only the game they are
 * filled from (as Sleeper may serve them for a while after the week ends).
 * The losers bracket's w is set as Sleeper would set it; nothing reads it as
 * a result.
 */
export function bracketsAfterRound1({ filled = true } = {}) {
  const winners = WINNERS_BRACKET.map((row) => ({ ...row }));
  Object.assign(winners[0], { w: 9, l: 1 });
  Object.assign(winners[1], { w: 4, l: 11 });
  const losers = LOSERS_BRACKET.map((row) => ({ ...row }));
  Object.assign(losers[0], { w: 5, l: 8 });
  Object.assign(losers[1], { w: 12, l: 3 });
  if (filled) {
    Object.assign(winners[2], { t2: 4 });
    Object.assign(winners[3], { t2: 9 });
    Object.assign(winners[4], { t1: 1, t2: 11 });
    Object.assign(losers[2], { t2: 5 });
    Object.assign(losers[3], { t2: 12 });
    Object.assign(losers[4], { t1: 8, t2: 3 });
  }
  return { winners, losers };
}

/** Matchup id for each round-1 game, by its two rosters; the four byes have none. */
export const WEEK_15_PAIRINGS = [
  { matchupId: 3, rosterIds: [9, 1] }, // winners match 1
  { matchupId: 1, rosterIds: [4, 11] }, // winners match 2
  { matchupId: 4, rosterIds: [5, 8] }, // losers match 1
  { matchupId: 2, rosterIds: [12, 3] }, // losers match 2
];
export const WEEK_15_BYES = [7, 2, 10, 6];

/** GET /league/<id>/matchups/15: zero points before kickoff, null matchup_id for a bye. */
export function week15Matchups({ points = () => 0 } = {}) {
  const entry = (rosterId, matchupId) => ({
    roster_id: rosterId,
    matchup_id: matchupId,
    points: points(rosterId),
    starters: [],
    starters_points: [],
    players: [],
    players_points: {},
  });
  return [
    ...WEEK_15_PAIRINGS.flatMap(({ matchupId, rosterIds }) => rosterIds.map((id) => entry(id, matchupId))),
    ...WEEK_15_BYES.map((id) => entry(id, null)),
  ];
}

/** A saved week-15 raw bundle, as fetchWeek writes it in a playoff week. */
export function week15Bundle(options) {
  return {
    provider: 'sleeper',
    fetchedAt: '2026-12-17T12:00:00.000Z',
    leagueId: LEAGUE.id,
    week: PLAYOFF_WEEK_START,
    matchups: week15Matchups(options),
    transactions: [],
    winnersBracket: WINNERS_BRACKET,
    losersBracket: LOSERS_BRACKET,
  };
}

/* ----------------------------------------------- the league as Sleeper serves it */

const RAW_LEAGUE = {
  league_id: LEAGUE.id,
  name: LEAGUE.name,
  season: LEAGUE.season,
  season_type: 'regular',
  sport: 'nfl',
  status: 'post_season',
  roster_positions: [...LEAGUE.startingSlots, 'BN', 'BN', 'BN', 'BN', 'BN'],
  scoring_settings: { rec: 1, pass_td: 4 },
  settings: {
    num_teams: 12,
    leg: 15,
    last_scored_leg: 14,
    playoff_teams: 6,
    playoff_week_start: PLAYOFF_WEEK_START,
    playoff_round_type: 0,
    draft_rounds: 3,
  },
};

const RAW_USERS = TEAMS.map((team) => ({
  user_id: `u${team.rosterId}`,
  display_name: team.manager,
  metadata: { team_name: team.name },
}));

const RAW_ROSTERS = TEAMS.map((team) => {
  const [whole, decimal = '0'] = team.seasonPointsFor.toFixed(2).split('.');
  return {
    roster_id: team.rosterId,
    owner_id: `u${team.rosterId}`,
    players: [],
    starters: [],
    settings: { ...team.record, fpts: Number(whole), fpts_decimal: Number(decimal) },
  };
});

/** Week 14, the last regular-season week: six games, every team scored. */
const WEEK_14_MATCHUPS = TEAMS.map((team, index) => ({
  roster_id: team.rosterId,
  matchup_id: Math.floor(index / 2) + 1,
  points: 100 + team.rosterId,
  starters: [],
  starters_points: [],
  players: [],
  players_points: {},
}));

/**
 * Replaces the global fetch with this league's Sleeper API on the morning of
 * week 15, before or after the week is scored (`week15Points`). Any address
 * it does not serve is an error, so a test cannot reach the network.
 * `asked` collects every URL. `winnersBracket` and `losersBracket` replace
 * the brackets served (bracketsAfterRound1 gives them once week 15 is scored).
 * `settings` adds league settings, and `recordOf(team)` replaces each record.
 */
export function installFakeSleeper({
  week15Points = () => 0,
  asked = [],
  winnersBracket = WINNERS_BRACKET,
  losersBracket = LOSERS_BRACKET,
  lastScoredLeg = LEAGUE.lastScoredWeek,
  settings = {},
  recordOf = (team) => team.record,
} = {}) {
  const BASE = 'https://api.sleeper.app/v1';
  const league = `/league/${LEAGUE.id}`;
  const routes = {
    '/state/nfl': { season: '2026', season_type: 'regular', week: 15, leg: 15 },
    '/players/nfl': {},
    [league]: { ...RAW_LEAGUE, settings: { ...RAW_LEAGUE.settings, last_scored_leg: lastScoredLeg, ...settings } },
    [`${league}/users`]: RAW_USERS,
    [`${league}/rosters`]: RAW_ROSTERS.map((roster, index) => ({
      ...roster,
      settings: { ...roster.settings, ...recordOf(TEAMS[index]) },
    })),
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
    [`${league}/winners_bracket`]: winnersBracket,
    [`${league}/losers_bracket`]: losersBracket,
    [`${league}/matchups/14`]: WEEK_14_MATCHUPS,
    [`${league}/matchups/15`]: week15Matchups({ points: week15Points }),
  };
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const path = String(url).startsWith(BASE) ? String(url).slice(BASE.length) : null;
    // Transactions are quiet all season, and the weeks before 14 had no games
    // worth reading: an empty list, as Sleeper answers for a week with none.
    const body =
      path === null ? undefined : (routes[path] ?? (/\/(transactions|matchups)\/\d+$/.test(path) ? [] : undefined));
    if (body === undefined) throw new Error(`the fake Sleeper API does not answer ${url}`);
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return asked;
}
