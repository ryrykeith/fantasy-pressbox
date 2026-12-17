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
