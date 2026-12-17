/**
 * The trade the trade analyzer epic was reviewed on, with an invented cast.
 *
 * Week 7 of a 12-team superflex dynasty league. The Rust Belt Rebuild (2-4,
 * below the playoff line, holding its own 2027 1st) sells three veteran
 * starters to the Velvet Hammers (5-1, a contender):
 *
 * - Old Reliable, a 31-year-old tight end who missed two of six games,
 * - Iron Horse, a 29-year-old running back,
 * - Fading Star, a 28-year-old receiver projected to lose half his role from
 *   week 9,
 *
 * for younger depth (Spring Chicken, a 22-year-old back; Fresh Legs, a
 * 22-year-old receiver), a third-string quarterback who started two games
 * only while the quarterback above him was out (Clipboard Carl), and the
 * Velvet Hammers' 2028 1st.
 *
 * The Velvet Hammers' lineup is deep enough that none of the three veterans
 * starts for it, and nothing it gave up was starting: a depth move, though the
 * market total it took back is the larger one. The live report graded it A-
 * on that total; this fixture holds the facts that say otherwise.
 *
 * Every name is invented. Built in the shapes the edition passes buildContext
 * (src/edition.mjs): enriched transactions with roster shapes, readAvailability's
 * and readProjectedRoles' results, a market snapshot and a projected order.
 */
import { projectDraftOrder } from '../../src/analysis/draftOrder.mjs';
import { seasonAvailability } from '../../src/analysis/availability.mjs';
import { restOfSeasonProjection } from '../../src/analysis/projectedRole.mjs';
import { positionalShape } from '../../src/analysis/transactions.mjs';
import { futurePickOwnership } from '../../src/league/draftCapital.mjs';
import { deriveScoringProfile, normalizePlayers } from '../../src/sleeper/normalize.mjs';

export const WEEK = 7;
export const SLOTS = ['QB', 'RB', 'RB', 'WR', 'WR', 'TE', 'FLEX', 'SUPER_FLEX'];

export const HAMMERS = 1;
export const REBUILD = 3;
export const HAMMERS_NAME = 'Velvet Hammers';
export const REBUILD_NAME = 'Rust Belt Rebuild';

const NAMES = [
  'Velvet Hammers', 'Gridiron Gremlins', 'Rust Belt Rebuild', 'Fourth and Forever', 'Punt Pass Kick',
  'Hash Mark Heroes', 'Two Minute Drill', 'Red Zone Regulars', 'Blitz Brigade', 'Goal Line Stand',
  'Draw Play Dynasty', 'Onside Outlaws',
];
// Wins after six weeks; points-for and max points-for in the same order.
const WINS = [5, 5, 2, 4, 4, 3, 3, 3, 2, 2, 1, 2];
const POINTS_FOR = [780, 760, 610, 720, 700, 690, 680, 660, 640, 630, 590, 620];
const MAX_POINTS_FOR = [900, 880, 700, 840, 830, 810, 800, 790, 760, 750, 690, 730];

export const TEAMS = NAMES.map((name, i) => ({
  rosterId: i + 1,
  name,
  manager: null,
  record: { wins: WINS[i], losses: 6 - WINS[i], ties: 0 },
  seasonPointsFor: POINTS_FOR[i],
  seasonPotentialPoints: MAX_POINTS_FOR[i],
  playerIds: [],
  starterIds: [],
  taxiIds: [],
  reserveIds: [],
}));

export const LEAGUE = {
  name: 'Invented League',
  season: '2026',
  status: 'in_season',
  draftStatus: 'complete',
  startingSlots: SLOTS,
  benchSlots: 8,
  taxiSlots: 3,
  playoffTeams: 6,
  playoffWeekStart: 15,
  lastScoredWeek: 6,
  draftRounds: 4,
  waiverBudget: 100,
  format: {
    type: 'dynasty',
    source: 'declared',
    declaredType: 'dynasty',
    detectedType: 'dynasty',
    scoring: deriveScoringProfile({ rec: 0.5 }, { startingSlots: SLOTS }),
  },
};

/** Lower picks first in each group, on max points-for. */
export const RULE = {
  groups: [
    { teams: 'non_playoff', sort: 'max_points_for', direction: 'ascending' },
    { teams: 'playoff', sort: 'max_points_for', direction: 'ascending' },
  ],
};

export const PLAYERS = normalizePlayers({
  // The Rust Belt Rebuild.
  qbR1: { full_name: 'Rebuild Starter', position: 'QB', team: 'NYJ', age: 26, depth_chart_position: 'QB', depth_chart_order: 1 },
  qbR2: { full_name: 'Rebuild Second Starter', position: 'QB', team: 'TEN', age: 30, depth_chart_position: 'QB', depth_chart_order: 1 },
  rbOld: { full_name: 'Iron Horse', position: 'RB', team: 'DAL', age: 29, depth_chart_position: 'RB', depth_chart_order: 1 },
  rbR2: { full_name: 'Rebuild Back', position: 'RB', team: 'CAR', age: 25 },
  wrFade: { full_name: 'Fading Star', position: 'WR', team: 'SEA', age: 28, depth_chart_position: 'LWR', depth_chart_order: 1 },
  wrR2: { full_name: 'Rebuild Receiver', position: 'WR', team: 'JAX', age: 24 },
  wrR3: { full_name: 'Rebuild Slot', position: 'WR', team: 'ARI', age: 25 },
  teOld: { full_name: 'Old Reliable', position: 'TE', team: 'KC', age: 31, depth_chart_position: 'TE', depth_chart_order: 1 },
  teR2: { full_name: 'Rebuild Tight End', position: 'TE', team: 'NO', age: 24 },
  // The Velvet Hammers.
  qbH1: { full_name: 'Hammer Arm', position: 'QB', team: 'BUF', age: 28, depth_chart_position: 'QB', depth_chart_order: 1 },
  qbH2: { full_name: 'Hammer Second Arm', position: 'QB', team: 'CIN', age: 27, depth_chart_position: 'QB', depth_chart_order: 1 },
  rbH1: { full_name: 'Hammer Back', position: 'RB', team: 'SF', age: 25 },
  rbH2: { full_name: 'Hammer Second Back', position: 'RB', team: 'DET', age: 24 },
  wrH1: { full_name: 'Hammer Receiver', position: 'WR', team: 'MIN', age: 26 },
  wrH2: { full_name: 'Hammer Second Receiver', position: 'WR', team: 'MIA', age: 25 },
  wrH3: { full_name: 'Hammer Slot', position: 'WR', team: 'LAR', age: 27 },
  teH1: { full_name: 'Hammer Tight End', position: 'TE', team: 'BAL', age: 26 },
  rbYoung: { full_name: 'Spring Chicken', position: 'RB', team: 'ATL', age: 22 },
  wrYoung: { full_name: 'Fresh Legs', position: 'WR', team: 'HOU', age: 22 },
  qbCarl: { full_name: 'Clipboard Carl', position: 'QB', team: 'PIT', age: 24, depth_chart_position: 'QB', depth_chart_order: 3 },
  // On neither roster: the quarterback Clipboard Carl filled in for.
  qbPit: { full_name: 'Steel Town Starter', position: 'QB', team: 'PIT', age: 29, depth_chart_position: 'QB', depth_chart_order: 1 },
});

/** The solver's weekly value for each rostered player (points per game, for the fixture). */
const VALUES = {
  qbR1: 17, qbR2: 14, rbOld: 12, rbR2: 8, wrFade: 11, wrR2: 9, wrR3: 7, teOld: 9, teR2: 4,
  qbH1: 22, qbH2: 20, rbH1: 18, rbH2: 16, wrH1: 19, wrH2: 17, wrH3: 15, teH1: 13,
  rbYoung: 6, wrYoung: 5, qbCarl: 3,
};

const REBUILD_BEFORE = ['qbR1', 'qbR2', 'rbOld', 'rbR2', 'wrFade', 'wrR2', 'wrR3', 'teOld', 'teR2'];
const HAMMERS_BEFORE = ['qbH1', 'qbH2', 'rbH1', 'rbH2', 'wrH1', 'wrH2', 'wrH3', 'teH1', 'rbYoung', 'wrYoung', 'qbCarl'];
export const VETERANS = ['teOld', 'rbOld', 'wrFade'];
export const DEPTH = ['rbYoung', 'wrYoung', 'qbCarl'];
export const HAMMERS_STARTERS = ['qbH1', 'qbH2', 'rbH1', 'rbH2', 'wrH1', 'wrH2', 'wrH3', 'teH1'];

const shape = (ids) =>
  positionalShape({ playerIds: ids, startingSlots: SLOTS, players: PLAYERS, valueOf: (id) => VALUES[id] ?? null });
const slotIn = (s, id) => s.projectedStarters.find((starter) => starter.id === id)?.slot ?? null;

/** A side as src/analysis/transactions.mjs#enrichTransactions shapes it, roster before and after. */
function sideOf({ rosterId, before, gave, got, picksIn = [], picksOut = [] }) {
  const beforeShape = shape(before);
  const afterShape = shape([...before.filter((id) => !gave.includes(id)), ...got]);
  return {
    rosterId,
    team: TEAMS[rosterId - 1].name,
    received: { players: got.map((id) => ({ id, name: PLAYERS[id].name })), picks: picksIn, faab: 0 },
    gaveUp: { players: gave.map((id) => ({ id, name: PLAYERS[id].name })), picks: picksOut, faab: 0 },
    roster: {
      asOfWeek: WEEK,
      valueBasis: 'points per game played, for the fixture',
      before: beforeShape,
      after: afterShape,
      received: got.map((id) => ({ id, startsAfter: slotIn(afterShape, id) })),
      gaveUp: gave.map((id) => ({ id, startedBefore: slotIn(beforeShape, id) })),
    },
  };
}

const HAMMERS_2028_FIRST = { season: '2028', round: 1, originalRosterId: HAMMERS };

export const TRADE = {
  type: 'trade',
  week: WEEK,
  completedAt: '2026-10-20T15:00:00.000Z',
  sides: [
    sideOf({ rosterId: REBUILD, before: REBUILD_BEFORE, gave: VETERANS, got: DEPTH, picksIn: [HAMMERS_2028_FIRST] }),
    sideOf({ rosterId: HAMMERS, before: HAMMERS_BEFORE, gave: DEPTH, got: VETERANS, picksOut: [HAMMERS_2028_FIRST] }),
  ],
  playerHistory: [],
  scoring: null,
};

export function draftOrder() {
  return projectDraftOrder({
    league: LEAGUE,
    teams: TEAMS,
    rule: RULE,
    picks: futurePickOwnership({
      tradedPicks: [],
      rosterIds: TEAMS.map((t) => t.rosterId),
      roundsPerDraft: LEAGUE.draftRounds,
      season: '2027',
    }),
  });
}

/* ------------------------------------------------------------ availability */

/** Six weeks as normalizePlayerStats reports them; `missed` and `sat` name the weeks he did not play. */
function weeks({ team, missed = [], starts = null, points = 10 }) {
  return [1, 2, 3, 4, 5, 6].map((week) => {
    const played = !missed.includes(week);
    return {
      week,
      status: played ? 'played' : 'missed',
      team,
      gamesPlayed: played ? 1 : null,
      gamesStarted: played ? (starts === null || starts.includes(week) ? 1 : 0) : null,
      offensiveSnaps: played ? 50 : null,
      teamOffensiveSnaps: played ? 64 : null,
      points: played ? points : null,
    };
  });
}

const chart = (id) => {
  const p = PLAYERS[id];
  return p.depthChart ?? null;
};
const season = (id, facts, extra = {}) =>
  seasonAvailability(weeks({ team: PLAYERS[id].team, ...facts }), { current: true, depthChart: chart(id), ...extra });

export const AVAILABILITY = {
  source: 'Sleeper',
  points: 'half-PPR',
  caveats: [],
  seasons: [
    {
      season: '2026',
      current: true,
      throughWeek: 6,
      byeWeeks: 'config/bye-weeks.2026.yml',
      players: {
        teOld: season('teOld', { missed: [3, 4], points: 9 }),
        rbOld: season('rbOld', { points: 12 }),
        wrFade: season('wrFade', { points: 11 }),
        rbYoung: season('rbYoung', { starts: [], points: 6 }),
        wrYoung: season('wrYoung', { starts: [], points: 5 }),
        // Played only the two weeks the quarterback above him was out.
        qbCarl: season('qbCarl', { missed: [1, 4, 5, 6], points: 15.2 }, { fillInStarts: true }),
        // The starters the Velvet Hammers' new depth backs up.
        rbH1: season('rbH1', { missed: [5], points: 18 }),
        rbH2: season('rbH2', { points: 16 }),
        wrH1: season('wrH1', { points: 19 }),
        wrH2: season('wrH2', { points: 17 }),
        wrH3: season('wrH3', { points: 15 }),
        teH1: season('teH1', { points: 13 }),
      },
      unavailable: {},
    },
  ],
};

/* ------------------------------------------------------------ role ahead */

const rest = (segments) =>
  restOfSeasonProjection(
    segments.flatMap(([from, through, points]) =>
      Array.from({ length: through - from + 1 }, (_, i) => ({ week: from + i, gamesPlayed: 1, points })),
    ),
    { fromWeek: WEEK, throughWeek: 14, byeWeek: null },
  );
const ownRole = (startWeeks) => ({ above: [], startWeeks, contingent: false, fillIns: [], fillInPointsPerGame: null, unknown: null });

export const PROJECTED_ROLES = {
  source: 'Sleeper',
  season: '2026',
  fromWeek: WEEK,
  throughWeek: 14,
  share: 0.3,
  points: 'half-PPR',
  caveats: [],
  players: {
    teOld: { depthChart: chart('teOld'), restOfSeason: rest([[7, 14, 8.8]]), role: ownRole([1, 2, 5, 6]) },
    rbOld: { depthChart: chart('rbOld'), restOfSeason: rest([[7, 14, 11.6]]), role: ownRole([1, 2, 3, 4, 5, 6]) },
    // His role halves from week 9.
    wrFade: { depthChart: chart('wrFade'), restOfSeason: rest([[7, 8, 10.4], [9, 14, 5.1]]), role: ownRole([1, 2, 3, 4, 5, 6]) },
    rbYoung: { depthChart: null, restOfSeason: rest([[7, 14, 5.8]]), role: null },
    wrYoung: { depthChart: null, restOfSeason: rest([[7, 14, 4.9]]), role: null },
    qbCarl: {
      depthChart: chart('qbCarl'),
      restOfSeason: rest([]),
      role: {
        above: ['qbPit'],
        startWeeks: [2, 3],
        contingent: true,
        fillIns: [{ week: 2, outAbove: ['qbPit'] }, { week: 3, outAbove: ['qbPit'] }],
        fillInPointsPerGame: 15.2,
        unknown: null,
      },
    },
  },
  unavailable: {},
};

/* ------------------------------------------------------------ market */

const priced = (id, value, overallRank, positionRank) => ({
  name: PLAYERS[id].name,
  position: PLAYERS[id].position,
  value,
  overallRank,
  positionRank,
  age: PLAYERS[id].age,
});

/** The Velvet Hammers take back the larger total: the number the live report graded on. */
export const MARKET = {
  source: 'FantasyCalc',
  label: 'dynasty, superflex, 12 teams, half-PPR',
  fetchedAt: '2026-10-20T12:00:00.000Z',
  week: WEEK,
  caveats: [],
  players: {
    teOld: priced('teOld', 2400, 90, 8),
    rbOld: priced('rbOld', 2600, 80, 20),
    wrFade: priced('wrFade', 3100, 60, 25),
    rbYoung: priced('rbYoung', 2200, 100, 28),
    wrYoung: priced('wrYoung', 2000, 110, 40),
    qbCarl: priced('qbCarl', 900, 200, 40),
  },
  picks: { '2028-1': { season: '2028', round: 1, generic: 2600, tiers: {} } },
};

export const CONFIG = {
  leagueDisplayName: null,
  editorial: {
    tone: 'dry',
    roast_intensity: 'medium',
    ranking_emoji: {},
    output: { sleeper_max_chars: 900, include_emoji: false },
    banned_phrases: [],
    awards: {},
  },
  rankings: { weekly: {} },
  rookieDraft: { order: RULE, tankWatch: { startWeek: null } },
};
