/**
 * Everything factual the publication knows about one week.
 *
 * This module produces numbers and names only. It never produces prose, never
 * ranks teams on opinion, and never decides what is funny. Downstream, the
 * model editorialises on top of this; if a fact is not here, it may not be
 * claimed.
 */
import { pairOnKey } from '../league/pairing.mjs';
import { emptySlotPlayer, playerFor } from '../league/players.mjs';
import { hasMatchups } from '../format.mjs';
import { bestLineup, canReplaceStarter, lineupEfficiency, playablePositions } from './lineup.mjs';

/** How many bench performances to carry forward per team. */
const BENCH_REPORT_LIMIT = 5;

/**
 * One player's points on a WeekData roster: a number, or null when the
 * provider reported none for him (`noPointsIds`, ESPN). Null is never 0: a
 * missing entry is unknown, not scoreless. A roster without the list
 * (Sleeper's) reads a missing value as 0, as it always has.
 */
export function reportedPoints(roster, id) {
  if ((roster.noPointsIds || []).includes(id)) return null;
  return roster.playerPoints?.[id] ?? 0;
}

/** Whether the bye table says a player on a WeekData roster had no game that week (`byeIds`, ESPN). */
export function reportedOnBye(roster, id) {
  return (roster.byeIds || []).includes(id);
}

/**
 * One WeekData roster's starters, in slot order, and its bench. A null starter id is an empty slot.
 *
 * A roster may list `noPointsIds`: players its provider reported no points for
 * that week (ESPN). Their points are null, never 0, and those also in `byeIds`
 * (their NFL team had no game, from the bye table) are flagged `onBye`. A
 * roster without the list (Sleeper's) reads a missing value as 0, as it always
 * has.
 */
function entriesFor(roster, players) {
  const playerPoints = roster.playerPoints || {};
  const starterIds = roster.starterIds || [];
  const starterPoints = roster.starterPoints || [];
  const noPoints = new Set(roster.noPointsIds || []);
  const onBye = new Set(roster.byeIds || []);
  const unknown = (id) => ({ points: null, ...(onBye.has(id) ? { onBye: true } : {}) });

  const starters = starterIds.map((id, index) => ({
    id,
    ...(id !== null && noPoints.has(id)
      ? unknown(id)
      : { points: Number((starterPoints[index] ?? (id === null ? undefined : playerPoints[id]) ?? 0).toFixed(2)) }),
    player: id === null ? emptySlotPlayer() : playerFor(players, id),
  }));

  const starterIdSet = new Set(starterIds.filter(Boolean));
  const bench = (roster.playerIds || [])
    .filter((id) => !starterIdSet.has(id))
    .map((id) => ({
      id,
      ...(noPoints.has(id) ? unknown(id) : { points: Number((playerPoints[id] ?? 0).toFixed(2)) }),
      player: playerFor(players, id),
    }));

  return { starters, bench };
}

const hasPoints = (entry) => typeof entry.points === 'number';

/**
 * The best lineup a roster could have fielded, or null when it cannot be
 * known. A player on his bye counts as 0, because a player whose team had no
 * game cannot score. Any other player with no points makes the whole lineup
 * unknowable for the week: it is not computed around the gap.
 *
 * So does a player with no position of any kind on file (one the player dictionary
 * does not know): no slot can take him, so a lineup solved without him could
 * fall below the points the team actually scored. An empty starting slot (a
 * null id) is no player and does not count.
 */
export function optimalLineup(slots, candidates) {
  if (candidates.some((entry) => !hasPoints(entry) && !entry.onBye)) return null;
  if (candidates.some((entry) => entry.id !== null && playablePositions(entry).length === 0)) return null;
  return bestLineup({ slots, candidates: candidates.map((entry) => (hasPoints(entry) ? entry : { ...entry, points: 0 })) });
}

/**
 * One WeekData roster's lineup candidates, for optimalLineup: its starters and
 * bench as entriesFor reads them, less any player in a reserve slot. A roster
 * that lists `reserveIds` (ESPN's IR slot) cannot start those players; a roster
 * without the list (Sleeper's) is read exactly as it always was.
 */
export function lineupCandidates(roster, players) {
  const { starters, bench } = entriesFor(roster, players);
  const reserve = new Set(roster.reserveIds || []);
  return {
    starters,
    bench,
    candidates: [...starters, ...bench].filter((entry) => !(roster.reserveIds && reserve.has(entry.id))),
  };
}

/** What `benchPain.replacedStarter` says when the slot was empty: there is no player to name. */
const EMPTY_SLOT = 'empty slot';

/**
 * The one bench-for-starter swap that would have gained a team the most
 * points, or null when no swap its slots allow gains any.
 *
 * A swap is legal when the starters left can still fill the slots
 * (lineup.mjs#canReplaceStarter). A player with null points is in no swap,
 * because his score is not known; a starter with none may still move slots.
 *
 * @param lineup `{ slot, entry }` per starting slot; an empty slot's entry has a null id
 * @param bench  entries, `{ points, player }`
 */
function bestSwap({ team, lineup, bench }) {
  let best = null;
  for (const entry of bench.filter(hasPoints)) {
    lineup.forEach(({ entry: starter }, out) => {
      if (!hasPoints(starter)) return;
      const pointsGained = Number((entry.points - starter.points).toFixed(2));
      if (pointsGained <= (best?.pointsGained ?? 0) || !canReplaceStarter({ lineup, out, entry })) return;
      const empty = starter.id === null;
      best = {
        team,
        name: entry.player.name,
        position: entry.player.position,
        nflTeam: entry.player.team,
        points: entry.points,
        replacedStarter: empty ? EMPTY_SLOT : starter.player.name,
        replacedPosition: empty ? null : starter.player.position,
        replacedPoints: starter.points,
        pointsGained,
      };
    });
  }
  return best;
}

/**
 * The bench pain award: the largest gain any team left on its bench, and whose
 * bench it was. Both are null when no swap gains any.
 *
 * @param swaps `{ rosterId, swap }` per team, `swap` being its bestSwap
 */
function benchPainAward(swaps) {
  const most = swaps.filter(({ swap }) => swap).sort((a, b) => b.swap.pointsGained - a.swap.pointsGained)[0];
  return { award: most?.swap ?? null, rosterId: most?.rosterId ?? null };
}

/**
 * A saved week's analysis with its bench pain award worked out again, when it
 * was saved before the award checked positions: it could then name a benched
 * QB as replacing an RB. Such an award has no `pointsGained`. One that has it
 * is kept, because it was picked from the whole bench less any reserve slot,
 * and the record holds neither. A null award is right either way: it was null
 * only when no bench player outscored any starter.
 *
 * An old week sees only its saved top 5 bench players (`benchHighlights`),
 * and cannot tell which of them sat in a reserve slot. Every other award is
 * left as saved, and `analysis` itself is not changed.
 */
export function withLegalBenchPain(analysis, startingSlots = []) {
  const saved = analysis?.awards?.benchPain;
  if (!saved || 'pointsGained' in saved) return analysis;
  const emptyName = emptySlotPlayer().name;
  const entryOf = ({ name, position, nflTeam, points }) => ({
    id: name === emptyName ? null : name,
    points,
    player: { name, position, team: nflTeam },
  });
  const swaps = analysis.teamWeeks.map((side) => ({
    rosterId: side.rosterId,
    swap: bestSwap({
      team: side.team,
      lineup: side.starters.map((starter, index) => ({
        slot: starter.slot ?? startingSlots[index],
        entry: entryOf(starter),
      })),
      bench: side.benchHighlights.map(entryOf),
    }),
  }));
  const { award, rosterId } = benchPainAward(swaps);
  return {
    ...analysis,
    awards: { ...analysis.awards, benchPain: award },
    awardRosterIds: { ...analysis.awardRosterIds, ...(award ? { benchPain: rosterId } : {}) },
  };
}

/** The awards about a game, whose roster ids are a pair. */
const GAME_AWARDS = ['biggestBlowout', 'closestGame'];

/**
 * A saved week's analysis with `awardRosterIds` (computeAwardFacts) worked out
 * for each award it has none for: one saved before they were recorded. The
 * award names its team, so the id is known only when exactly one side of the
 * week has that name; otherwise it is null. A tied game's award names nobody,
 * and is found among the week's tied games by the rule that chose it.
 *
 * Call it before the analysis is renamed (src/asOfWeek.mjs#analysisAsOf): two
 * teams that shared a name then may not now, and the award would be given to
 * whichever kept it. `analysis` itself is not changed.
 */
export function withAwardRosterIds(analysis) {
  if (!analysis?.awards) return analysis;
  const idOf = (name) => {
    const named = (analysis.teamWeeks ?? []).filter((side) => side.team === name);
    return named.length === 1 ? named[0].rosterId : null;
  };
  const idsFor = (key, fact) => {
    if (!GAME_AWARDS.includes(key)) return idOf(fact.team);
    if (fact.winner !== null) return [idOf(fact.winner), idOf(fact.loser)];
    const tied = (analysis.games ?? []).filter((game) => game.margin === 0);
    const game = key === 'biggestBlowout' ? tied[0] : tied.at(-1);
    return game ? game.teams.map((side) => side.rosterId) : [null, null];
  };
  const ids = { ...analysis.awardRosterIds };
  for (const [key, fact] of Object.entries(analysis.awards)) {
    if (fact && !(key in ids)) ids[key] = idsFor(key, fact);
  }
  return { ...analysis, awardRosterIds: ids };
}

/**
 * Whether a saved week was played as best ball (docs/best-ball.md): what its
 * snapshot says, or the league's setting now for one saved before snapshots
 * said. A league can switch in mid-season, and Sleeper reports only today's.
 */
export function wasBestBall(snapshot, bestBallNow) {
  return snapshot?.league?.bestBall ?? bestBallNow === true;
}

/** The awards that judge a lineup somebody set. A best ball week has none of them. */
const LINEUP_AWARDS = ['benchPain', 'managerOfTheWeek', 'lineupMalpractice'];
/** What a side says about how well its lineup was set. */
const LINEUP_FIELDS = ['potentialPoints', 'lineupEfficiency', 'optimalLineup'];

const without = (record, keys) => Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)));

/**
 * A saved best ball week's analysis without the fields and awards that judge a
 * lineup, for one saved before best ball was read. `analysis` itself is not
 * changed; one with none of them comes back equal.
 */
export function withoutLineupJudgements(analysis) {
  if (!analysis) return analysis;
  const stripped = (side) => without(side, LINEUP_FIELDS);
  return {
    ...analysis,
    games: (analysis.games ?? []).map((game) => ({ ...game, teams: game.teams.map(stripped) })),
    teamWeeks: (analysis.teamWeeks ?? []).map(stripped),
    awards: without(analysis.awards ?? {}, LINEUP_AWARDS),
    ...(analysis.awardRosterIds ? { awardRosterIds: without(analysis.awardRosterIds, LINEUP_AWARDS) } : {}),
  };
}

/**
 * A best ball roster in a week that is not settled, with its best lineup so
 * far as its starters and that lineup's total as its points. What Sleeper sends
 * for both until then is a placeholder that does not follow the scores, so
 * neither is read. Anyone in a reserve or taxi slot is left out, as in the
 * rooting report: whether Sleeper counts him is not known.
 *
 * When the lineup cannot be known, `points` is null, there are no starters, and
 * `pointsUnavailable` says why.
 */
export function withBestLineupSoFar(roster, { slots, players }) {
  const setAside = new Set([...(roster.reserveIds ?? []), ...(roster.taxiIds ?? [])]);
  const { bench: everyone } = entriesFor({ ...roster, starterIds: [], starterPoints: [] }, players);
  const candidates = everyone.filter((entry) => !setAside.has(entry.id));
  const best = optimalLineup(slots, candidates);
  if (!best) {
    const unplaced = candidates.filter((entry) => playablePositions(entry).length === 0);
    const why = unplaced.length
      ? `no position is on file for ${unplaced.map((entry) => entry.player.name).join(', ')}`
      : 'a player on the roster has no reported points';
    return {
      ...roster,
      starterIds: [],
      starterPoints: [],
      points: null,
      pointsUnavailable: `The best lineup so far cannot be worked out: ${why}.`,
    };
  }
  // A roster with nobody to place has no lineup, not a lineup of empty slots.
  const lineup = best.lineup.some(({ entry }) => entry) ? best.lineup : [];
  return {
    ...roster,
    starterIds: lineup.map(({ entry }) => entry?.id ?? null),
    starterPoints: lineup.map(({ entry }) => entry?.points ?? 0),
    points: best.total,
  };
}

/**
 * In a best ball league (`league.bestBall`) nobody sets a lineup, so no side
 * has `potentialPoints`, `lineupEfficiency` or `optimalLineup` and no award
 * judges one. Until the week is settled its starters and points are each
 * team's best lineup so far, and the analysis is marked `notFinal: true`. A
 * team whose lineup cannot be known has null `points` and `pointsUnavailable`;
 * its game then has no result, and the week no awards and no ranks, since any
 * of them could turn on the missing score.
 *
 * @param rosters WeekData rosters (a provider's normalizeWeek), one per team
 *                that played the week
 * @param settled whether the provider has scored the week; read only for best ball
 */
export function analyzeWeek({ league, teams, rosters, players, week, settled = false }) {
  const teamsByRosterId = new Map(teams.map((team) => [team.rosterId, team]));
  const bestBall = league.bestBall === true;
  const notFinal = bestBall && !settled;
  const sides = (rosters || []).map((roster) =>
    notFinal
      ? withBestLineupSoFar(roster, { slots: league.startingSlots, players })
      : // A roster with no reported score scored nothing, as it always has here.
        { ...roster, points: roster.points ?? 0 },
  );

  // A provider can pair every league into matchups, including the formats
  // that never play one. Those pairings are discarded here, at the point they
  // are made, rather than filtered out of each thing built from them later.
  const headToHead = hasMatchups(league.format);
  const { games, unpaired } = headToHead ? pairOnKey(sides) : { games: [], unpaired: [] };
  const slots = league.startingSlots;

  const teamWeeks = [];
  const swaps = [];

  /**
   * One roster's week. Without an opponent there is no result to record, and
   * the matchup fields are left out of the record entirely rather than set to
   * null: an absent key cannot be printed, a null one invites a guess.
   */
  const buildSide = (side, opponentSide = null) => {
    const team = teamsByRosterId.get(side.rosterId);
    const { starters, bench, candidates } = lineupCandidates(side, players);
    const optimal = bestBall ? null : optimalLineup(slots, candidates);
    const unreported = [...starters, ...bench].filter((entry) => entry.id !== null && !hasPoints(entry));
    // Null only for a best ball lineup that cannot be known (withBestLineupSoFar).
    const scoreOf = ({ points }) => (points === null ? null : Number(points.toFixed(2)));
    const scored = scoreOf(side);
    const decided = opponentSide && scored !== null && opponentSide.points !== null;

    const record = {
      rosterId: side.rosterId,
      team: team?.name ?? `Roster ${side.rosterId}`,
      manager: team?.manager ?? null,
      record: team?.record ?? null,
      points: scored,
      ...(side.pointsUnavailable ? { pointsUnavailable: side.pointsUnavailable } : {}),
      ...(opponentSide
        ? {
            opponent:
              teamsByRosterId.get(opponentSide.rosterId)?.name ?? `Roster ${opponentSide.rosterId}`,
            opponentPoints: scoreOf(opponentSide),
          }
        : {}),
      ...(decided
        ? {
            result:
              scored > opponentSide.points ? 'W' : scored < opponentSide.points ? 'L' : 'T',
            margin: Number(Math.abs(scored - opponentSide.points).toFixed(2)),
          }
        : {}),
      starters: starters.map((entry, index) => ({
        slot: slots[index] ?? 'FLEX',
        name: entry.player.name,
        position: entry.player.position,
        nflTeam: entry.player.team,
        injuryStatus: entry.player.injuryStatus,
        points: entry.points,
        ...(entry.onBye ? { onBye: true } : {}),
      })),
      // Only players with points: a bench player with none has no performance to report.
      // With no lineup known, nobody is known to be out of it.
      benchHighlights: (side.pointsUnavailable ? [] : bench)
        .filter(hasPoints)
        .sort((a, b) => b.points - a.points)
        .slice(0, BENCH_REPORT_LIMIT)
        .map((entry) => ({
          name: entry.player.name,
          position: entry.player.position,
          nflTeam: entry.player.team,
          points: entry.points,
        })),
      // Unknowable when a player other than one on his bye has no points:
      // left out of the record, never computed around the gap.
      ...(optimal
        ? {
            potentialPoints: optimal.total,
            lineupEfficiency: lineupEfficiency(scored, optimal.total),
            optimalLineup: optimal.lineup.map(({ slot, entry }) => ({
              slot,
              name: entry?.player.name ?? null,
              points: entry?.points ?? 0,
            })),
          }
        : {}),
      // The players the provider reported no points for, so an edition can say why.
      ...(unreported.length
        ? {
            pointsUnreported: unreported.map((entry) => ({
              name: entry.player.name,
              position: entry.player.position,
              nflTeam: entry.player.team,
              started: starters.includes(entry),
              ...(entry.onBye ? { onBye: true } : {}),
            })),
          }
        : {}),
    };
    teamWeeks.push(record);
    // The whole bench, not only the highlights, less whoever could not have
    // started: the same players potentialPoints is worked out from.
    if (!bestBall) {
      swaps.push({
        rosterId: record.rosterId,
        swap: bestSwap({
          team: record.team,
          lineup: starters.map((entry, index) => ({ slot: record.starters[index].slot, entry })),
          bench: bench.filter((entry) => candidates.includes(entry)),
        }),
      });
    }
    return record;
  };

  const analyzedGames = games.map((game) => {
    const [a, b] = game.sides;
    const sideA = buildSide(a, b);
    const sideB = buildSide(b, a);
    const known = sideA.points !== null && sideB.points !== null;
    const winner = !known || sideA.points === sideB.points ? null : sideA.points > sideB.points ? sideA : sideB;
    return {
      matchupId: game.pairingKey,
      teams: [sideA, sideB],
      winner: winner?.team ?? null,
      loser: winner ? (winner === sideA ? sideB.team : sideA.team) : null,
      margin: known ? Number(Math.abs(sideA.points - sideB.points).toFixed(2)) : null,
      combinedPoints: known ? Number((sideA.points + sideB.points).toFixed(2)) : null,
    };
  });

  // No games to walk, so the rosters are scored straight from the week's
  // list: every roster is a team's week, and nobody has an opponent.
  if (!headToHead) {
    for (const side of sides) buildSide(side);
  }

  const everyScoreKnown = teamWeeks.every((entry) => entry.points !== null);

  return {
    week,
    season: league.season,
    ...(notFinal ? { notFinal: true } : {}),
    games: analyzedGames,
    teamWeeks,
    unpairedRosterIds: unpaired.map((roster) => roster.rosterId),
    ...(everyScoreKnown
      ? computeAwardFacts(analyzedGames, teamWeeks, bestBall ? null : swaps)
      : { awards: {}, awardRosterIds: {} }),
    // A team with no known score is last, and then nobody has a rank.
    scoringOrder: [...teamWeeks]
      .sort((a, b) => (b.points ?? -Infinity) - (a.points ?? -Infinity) || 0)
      .map((entry, index) => ({ rank: everyScoreKnown ? index + 1 : null, team: entry.team, points: entry.points })),
  };
}

/**
 * Candidate awards, derived strictly from the week's numbers.
 *
 * A category is omitted when the data does not support it — there is no
 * "closest game" in a week with one game, no bench pain when no swap a
 * lineup allows would have gained points, and none of the head-to-head
 * categories at all in a format where no team plays another.
 *
 * `swaps` is each team's `{ rosterId, swap }` (bestSwap), or null where nobody
 * sets a lineup (best ball): there is then no bench pain to look for.
 *
 * → `{ awards, awardRosterIds }`. The facts name teams, and two teams can share
 * a name, so `awardRosterIds` says whose each award is: a roster id, or for an
 * award about a game both of them, the winner's first (in game order for a
 * tie, which has no winner to name). They are kept apart because the facts go
 * into the prompt as they are, and a roster id must not.
 */
function computeAwardFacts(games, teamWeeks, swaps) {
  if (teamWeeks.length === 0) return { awards: {}, awardRosterIds: {} };
  const byPoints = [...teamWeeks].sort((a, b) => b.points - a.points);
  const withEfficiency = teamWeeks.filter((t) => typeof t.lineupEfficiency === 'number');
  const byEfficiency = [...withEfficiency].sort((a, b) => b.lineupEfficiency - a.lineupEfficiency);
  const byMargin = [...games].sort((a, b) => b.margin - a.margin);
  const losers = teamWeeks.filter((t) => t.result === 'L');

  // A starter with no points (null) is in no comparison: his score is not known.
  const allStarters = teamWeeks.flatMap((t) =>
    t.starters.filter(hasPoints).map((s) => ({ ...s, team: t.team, rosterId: t.rosterId })),
  );
  const topStarter = allStarters.sort((a, b) => b.points - a.points)[0] ?? null;
  const benchPain = swaps ? benchPainAward(swaps) : null;

  const facts = {
    teamOfTheWeek: { team: byPoints[0].team, points: byPoints[0].points },
    lowestScore: { team: byPoints.at(-1).team, points: byPoints.at(-1).points },
    playerOfTheWeek: topStarter
      ? { name: topStarter.name, position: topStarter.position, points: topStarter.points, team: topStarter.team }
      : null,
    ...(benchPain ? { benchPain: benchPain.award } : {}),
  };
  const ids = {
    teamOfTheWeek: byPoints[0].rosterId,
    lowestScore: byPoints.at(-1).rosterId,
    ...(topStarter ? { playerOfTheWeek: topStarter.rosterId } : {}),
    ...(benchPain?.award ? { benchPain: benchPain.rosterId } : {}),
  };
  /** Both rosters in a game, the one with more points first. */
  const idsIn = ({ teams: [a, b] }) => (b.points > a.points ? [b.rosterId, a.rosterId] : [a.rosterId, b.rosterId]);

  // Awards that only exist because two teams played each other. A format with
  // no matchups is not offered them at all: "no blowout happened this week" and
  // "a blowout is not a thing here" are different facts, and only the second one
  // is safe to leave a model holding.
  if (games.length) {
    facts.biggestBlowout = {
      winner: byMargin[0].winner,
      loser: byMargin[0].loser,
      margin: byMargin[0].margin,
    };
    facts.closestGame =
      byMargin.length > 1
        ? {
            winner: byMargin.at(-1).winner,
            loser: byMargin.at(-1).loser,
            margin: byMargin.at(-1).margin,
          }
        : null;
    ids.biggestBlowout = idsIn(byMargin[0]);
    if (facts.closestGame) ids.closestGame = idsIn(byMargin.at(-1));
  }

  if (byEfficiency.length) {
    facts.managerOfTheWeek = {
      team: byEfficiency[0].team,
      lineupEfficiency: byEfficiency[0].lineupEfficiency,
    };
    facts.lineupMalpractice = {
      team: byEfficiency.at(-1).team,
      lineupEfficiency: byEfficiency.at(-1).lineupEfficiency,
      pointsLeftOnBench: Number(
        (byEfficiency.at(-1).potentialPoints - byEfficiency.at(-1).points).toFixed(2),
      ),
    };
    ids.managerOfTheWeek = byEfficiency[0].rosterId;
    ids.lineupMalpractice = byEfficiency.at(-1).rosterId;
  }

  if (losers.length) {
    const unluckiest = [...losers].sort((a, b) => b.points - a.points)[0];
    facts.highestLosingScore = { team: unluckiest.team, points: unluckiest.points };
    ids.highestLosingScore = unluckiest.rosterId;
  }

  return { awards: facts, awardRosterIds: ids };
}
