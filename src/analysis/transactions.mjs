/**
 * Transactions as facts a trade or a pickup can be judged on.
 *
 * src/sleeper/normalize.mjs#normalizeTransactions says who moved what. This
 * module adds the context a grade needs, numbers and references only, never
 * prose (src/promptContext.mjs is where a fact becomes an instruction):
 *
 *   roster    each side's positional shape before and after the move, and
 *             whether a player received would start for it. A receiver added
 *             to a team already starting three good ones is a different move
 *             from the same receiver filling a hole.
 *   faab      for a waiver claim, the bid as a share of the league budget and
 *             of what the claimant had left — a raw $22 means nothing without
 *             the budget it came out of.
 *   history   each moved player's points week by week, and which roster
 *             banked them.
 *   scoring   the scoring rules that decide what the moved positions are
 *             worth, so a tight end in a TE-premium league is judged on the
 *             right scale.
 *
 * Everything is "as of the move", not "as of today". Sleeper keeps no roster
 * history, so the roster a move was made with is read from that week's raw
 * matchup entries (WeekData rosters) — today's roster already carries
 * every later move, and grading against it would invent context.
 */
import { playerFor } from '../league/players.mjs';
import { claimMarket } from './faab.mjs';
import { bestLineup, canFill, eligiblePositions } from './lineup.mjs';
import { starterValueSource } from './starterValue.mjs';
import { reportedOnBye, reportedPoints } from './week.mjs';

const round1 = (value) => Math.round(value * 10) / 10;
const round3 = (value) => Math.round(value * 1000) / 1000;

/**
 * Points per rostered game for one player across `weeks`, or null when the
 * player was on no roster in any of them (a free agent until now), or on
 * rosters only in weeks his provider reported no points for him.
 *
 * A rostered week with no points entry (ESPN's `noPointsIds`) is left out of
 * the average, neither as a game nor as 0: what he scored that week is
 * unknown, and counting it as 0 would invent a bad week.
 */
function pointsPerGame(playerId, weeks) {
  const scores = [];
  for (const { rosters } of weeks) {
    for (const roster of rosters) {
      if (!roster.playerIds.includes(playerId)) continue;
      const points = reportedPoints(roster, playerId);
      if (points !== null) scores.push(points);
      break;
    }
  }
  if (scores.length === 0) return null;
  return round1(scores.reduce((sum, points) => sum + points, 0) / scores.length);
}

/**
 * A roster's positional shape against the league's starting slots.
 *
 * `byPosition` counts who can start at each position a starting slot can use
 * (a player listed at two counts at both), beside how many slots are that
 * position's alone. `projectedStarters`
 * is the best legal lineup on `valueOf` before the move — the one place
 * quality enters, and the reason a depth add and a hole filled read
 * differently.
 *
 * `valueOf(id)` is a number (points per game) or null (no score), or an object
 * `{ value, pointsPerGame, ...detail }` (starterValue.mjs): the solver ranks
 * on `value`, and a starter carries the rest beside it.
 */
export function positionalShape({ playerIds, startingSlots, players, valueOf }) {
  const startable = new Set(startingSlots.flatMap(eligiblePositions));
  const dedicated = {};
  for (const slot of startingSlots) {
    const positions = eligiblePositions(slot);
    if (positions.length === 1) dedicated[positions[0]] = (dedicated[positions[0]] ?? 0) + 1;
  }

  const roster = playerIds.map((id) => ({ id, player: playerFor(players, id) }));
  const byPosition = {};
  for (const position of startable) {
    byPosition[position] = {
      rostered: roster.filter((entry) => canFill(position, entry)).length,
      dedicatedSlots: dedicated[position] ?? 0,
    };
  }

  const valued = new Map(
    roster.map((entry) => {
      const raw = valueOf(entry.id);
      return [entry.id, raw !== null && typeof raw === 'object' ? raw : { value: raw, pointsPerGame: raw }];
    }),
  );
  const { lineup, total } = bestLineup({
    slots: startingSlots,
    candidates: roster.map((entry) => ({ ...entry, points: valued.get(entry.id).value ?? 0 })),
  });

  return {
    byPosition,
    flexSlots: startingSlots.filter((slot) => eligiblePositions(slot).length > 1),
    // The lineup's weekly points on `valueOf`: an unscored starter and an
    // empty slot add nothing, and `unscoredStarters` counts the former.
    lineupPoints: round1(total),
    unscoredStarters: lineup.filter(({ entry }) => entry && valued.get(entry.id).value === null).length,
    projectedStarters: lineup.map(({ slot, entry }) =>
      entry
        ? {
            slot,
            id: entry.id,
            name: entry.player.name,
            position: entry.player.position,
            ...detailOf(valued.get(entry.id)),
          }
        : // An empty slot is the loudest need a roster can have; it stays
          // in the list rather than disappearing from it.
          { slot, id: null, name: null, position: null, pointsPerGame: null },
    ),
  };
}

/** A valued player's fields on a starter line: everything but the ranking value, which is the solver's. */
const detailOf = ({ value, ...detail }) => detail;

/** Which slot a player holds in a shape's projected lineup, or null if benched. */
const slotIn = (shape, playerId) => shape.projectedStarters.find((starter) => starter.id === playerId)?.slot ?? null;

/**
 * The roster a side made the move with, rebuilt from that week's fielded
 * roster. Removing what it received and restoring what it gave up is right
 * whether the week's entry was saved before the move cleared or after it.
 */
function rosterBefore(fielded, side) {
  const received = new Set(side.received.players.map((p) => p.id));
  const ids = fielded.playerIds.filter((id) => !received.has(id));
  for (const { id } of side.gaveUp.players) if (!ids.includes(id)) ids.push(id);
  return ids;
}

function rosterAfter(before, side) {
  const gaveUp = new Set(side.gaveUp.players.map((p) => p.id));
  return [...before.filter((id) => !gaveUp.has(id)), ...side.received.players.map((p) => p.id)];
}

/**
 * Every player on a side's roster before and after its trade in `week`, once
 * each: the players a lineup solver ranks, and so the ones whose stats it needs.
 * A side with no matchup data on disk for `week` has no roster and adds none.
 */
export function sideRosterIds({ side, week, weeks }) {
  const fielded = weeks.find((entry) => entry.week === week)?.rosters.find((r) => r.rosterId === side.rosterId);
  if (!fielded) return [];
  const before = rosterBefore(fielded, side);
  return [...new Set([...before, ...rosterAfter(before, side)].map(String))];
}

function sideRoster({ side, week, weeks, startingSlots, players, starterValues }) {
  const fielded = weeks.find((entry) => entry.week === week)?.rosters.find((r) => r.rosterId === side.rosterId);
  if (!fielded) {
    return {
      roster: null,
      rosterNote:
        `No week ${week} matchup data is on disk for this roster, so its shape at the time of the move ` +
        'is unknown. Fetch that week to fill this in.',
    };
  }

  const priorWeeks = weeks.filter((entry) => entry.week < week);
  // The solver ranks on per-game averages and this week's projection when the
  // caller read them, else on points per rostered game from the matchups.
  const source = starterValues ? starterValueSource({ ...starterValues, week }) : null;
  const valueOf = source ? source.valueOf : (id) => pointsPerGame(id, priorWeeks);
  const shape = (ids) => positionalShape({ playerIds: ids, startingSlots, players, valueOf });
  const beforeIds = rosterBefore(fielded, side);
  const before = shape(beforeIds);
  const after = shape(rosterAfter(beforeIds, side));

  return {
    roster: {
      asOfWeek: week,
      valueBasis: source
        ? source.basis
        : priorWeeks.length > 0
          ? `points per rostered game, weeks ${priorWeeks[0].week}–${priorWeeks.at(-1).week}`
          : 'no earlier week on disk; every player is unscored',
      before,
      after,
      received: side.received.players.map(({ id }) => ({ id, startsAfter: slotIn(after, id) })),
      gaveUp: side.gaveUp.players.map(({ id }) => ({ id, startedBefore: slotIn(before, id) })),
    },
  };
}

/** Order transactions the way they cleared. */
function chronological(a, b) {
  return (a.week ?? 0) - (b.week ?? 0) || String(a.completedAt ?? '').localeCompare(String(b.completedAt ?? ''));
}

/**
 * What each roster had left to spend after every transaction it was part of,
 * keyed by transaction id then roster id. Bids spend it; FAAB sent in a trade
 * moves it between rosters.
 */
function faabRemainingAfter(seasonTransactions, waiverBudget) {
  const balance = new Map();
  const after = new Map();
  // A league that never set a budget has no balance to report, not a zero one.
  if (waiverBudget === null || waiverBudget === undefined) return after;
  for (const transaction of [...seasonTransactions].sort(chronological)) {
    for (const side of transaction.sides ?? []) {
      const current = balance.get(side.rosterId) ?? waiverBudget;
      balance.set(side.rosterId, current + side.received.faab - side.gaveUp.faab - (side.waiverBid ?? 0));
    }
    // Every roster seen so far, not just this transaction's: the market a
    // claim was made in includes teams that sat the week out. A roster not in
    // the snapshot has not moved FAAB yet and still holds the full budget.
    if (transaction.id !== null) after.set(transaction.id, new Map(balance));
  }
  return after;
}

function claimCost({ bid, waiverBudget, remainingAfter }) {
  if (waiverBudget === null || waiverBudget === undefined) {
    return { bid, budget: null, shareOfBudget: null, remainingAfter: null, shareOfRemaining: null };
  }
  const hadBefore = remainingAfter === null ? null : remainingAfter + bid;
  return {
    bid,
    budget: waiverBudget,
    shareOfBudget: waiverBudget > 0 ? round3(bid / waiverBudget) : null,
    remainingAfter,
    shareOfRemaining: hadBefore > 0 ? round3(bid / hadBefore) : null,
  };
}

/**
 * Each moved player's week-by-week points, and which roster scored them.
 * A week his provider reported no points for has `points: null` (never 0),
 * and `onBye: true` when the bye table says his NFL team had no game.
 */
function playerHistory(transaction, weeks, teamName) {
  const ids = [
    ...new Set(transaction.sides.flatMap((side) => [...side.received.players, ...side.gaveUp.players].map((p) => p.id))),
  ];
  return ids.map((id) => ({
    id,
    weeks: weeks.flatMap(({ week, rosters }) => {
      const roster = rosters.find((r) => r.playerIds.includes(id));
      if (!roster) return [];
      const points = reportedPoints(roster, id);
      return [
        {
          week,
          rosterId: roster.rosterId,
          team: teamName(roster.rosterId),
          points,
          ...(points === null && reportedOnBye(roster, id) ? { onBye: true } : {}),
          started: roster.starterIds.includes(id),
        },
      ];
    }),
  }));
}

/**
 * The scoring rules that bear on this move: superflex and the reception
 * scale for any position that changed hands, so a premium position is
 * visibly a premium position.
 */
export function scoringContext(scoring, positions) {
  if (!scoring) return null;
  const moved = new Set(positions.filter(Boolean));
  const perCatch = {};
  for (const position of moved) {
    const entry = scoring.reception?.byPosition?.[position];
    if (entry) perCatch[position] = entry.perCatch;
  }
  return {
    superflex: scoring.superflex,
    receptionTier: scoring.reception?.tier ?? null,
    perCatch,
    premiumPositions: (scoring.reception?.premiumPositions ?? []).filter((position) => moved.has(position)),
    ...(moved.has('QB') ? { passing: scoring.passing } : {}),
  };
}

/**
 * @param transactions        normalized transactions to enrich (one week's, usually)
 * @param league              normalized league: startingSlots, waiverBudget, format.scoring
 * @param teams               normalized teams, for display names only
 * @param players             the player file, keyed by id
 * @param weeks               `[{ week, rosters }]` with WeekData rosters
 *                            (normalizeWeek), every week on disk — before
 *                            the move for its shape, after it for its history
 * @param settledWeeks        the week numbers whose result is final
 *                            (pipeline.mjs#isSettledSnapshot), or null for
 *                            all. Only these weeks enter `playerHistory`: a
 *                            week not played yet has no score (a 0 would be
 *                            invented) and a lineup its manager may not have
 *                            set. When a week is left out, each transaction
 *                            carries `historyThrough` (the last week the
 *                            history covers, or null) and `historyLeftOut`
 *                            (the weeks on disk it leaves out).
 * @param starterValues       what the lineup solver ranks on, from
 *                            pipeline.mjs#readStarterValues (its fields are
 *                            starterValue.mjs#starterValueSource's, less the
 *                            week); omitted, it ranks on points per rostered
 *                            game from the matchups, which counts a missed
 *                            game as 0 and ignores the coming week
 * @param market              `{ bids, releasedPools }`: the week's bids from
 *                            faab.mjs#weekBids (won and lost) and, in a
 *                            guillotine league, buildFaabMarket's pools. Gives
 *                            each waiver claim a `market` beside its `faab`
 *                            cost; omitted, claims carry no market.
 * @param seasonTransactions  every normalized transaction this season so far,
 *                            for the FAAB each claimant had left; defaults to
 *                            `transactions` alone
 */
export function enrichTransactions({
  transactions = [],
  league,
  teams = [],
  players = {},
  weeks = [],
  seasonTransactions = null,
  market = null,
  settledWeeks = null,
  starterValues = null,
}) {
  const names = new Map(teams.map((team) => [team.rosterId, team.name]));
  const teamName = (rosterId) => names.get(rosterId) ?? `Roster ${rosterId}`;
  const ordered = [...weeks].sort((a, b) => a.week - b.week);
  const settled = settledWeeks === null ? null : new Set(settledWeeks);
  const played = settled === null ? ordered : ordered.filter(({ week }) => settled.has(week));
  const historyThrough = played.length > 0 ? played[played.length - 1].week : null;
  const historyLeftOut = ordered.filter(({ week }) => !played.some((p) => p.week === week)).map(({ week }) => week);

  // The week's own transactions are part of the season's ledger even when the
  // caller's season list was loaded before they were.
  const season = [...(seasonTransactions ?? [])];
  const seen = new Set(season.map((t) => t.id).filter((id) => id !== null));
  for (const transaction of transactions) if (transaction.id === null || !seen.has(transaction.id)) season.push(transaction);
  const remaining = faabRemainingAfter(season, league.waiverBudget ?? null);

  return transactions.map((transaction) => {
    const positions = transaction.sides.flatMap((side) =>
      [...side.received.players, ...side.gaveUp.players].map((p) => p.position),
    );
    return {
      ...transaction,
      sides: transaction.sides.map((side) => {
        const enriched = {
          ...side,
          ...sideRoster({
            side,
            week: transaction.week,
            weeks: ordered,
            startingSlots: league.startingSlots ?? [],
            players,
            starterValues,
          }),
        };
        if (side.waiverBid !== undefined) {
          enriched.faab = claimCost({
            bid: side.waiverBid,
            waiverBudget: league.waiverBudget ?? null,
            remainingAfter: remaining.get(transaction.id)?.get(side.rosterId) ?? null,
          });
          const added = side.received.players[0]?.id;
          const won = market?.bids.find(
            (bid) => bid.outcome === 'won' && bid.rosterId === side.rosterId && bid.playerId === added,
          );
          if (won) {
            const budget = league.waiverBudget ?? null;
            enriched.market = {
              ...claimMarket({ bid: won, bids: market.bids, releasedPools: market.releasedPools ?? [] }),
              balances: teams.map((team) => ({
                rosterId: team.rosterId,
                team: team.name,
                remaining: budget === null ? null : (remaining.get(transaction.id)?.get(team.rosterId) ?? budget),
              })),
            };
          }
        }
        return enriched;
      }),
      playerHistory: playerHistory(transaction, played, teamName),
      ...(historyLeftOut.length > 0 ? { historyThrough, historyLeftOut } : {}),
      scoring: scoringContext(league.format?.scoring, positions),
    };
  });
}
