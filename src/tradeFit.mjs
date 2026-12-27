/**
 * What a trade does to each side's projected starting lineup: the trade
 * report's fit facts.
 *
 * A side whose projected starters are the same players after the trade as
 * before made a depth move, however large the market total it took back: none
 * of what it received enters the lineup. Such a move is worth what the depth
 * covers, which is the starters it backs up and how often they have been
 * there to start. Those starters are named here so their availability can be
 * read beside the moved players' (src/edition.mjs) and shown with them
 * (src/promptContext.mjs).
 *
 * Built from the roster shapes src/analysis/transactions.mjs#positionalShape
 * solves before and after the move, on the roster's `valueBasis`. Nothing here
 * reads a lineup a manager set.
 *
 * In a best ball league no trade is a depth move: nobody chooses a lineup, so a
 * player outside the projected one can count in any week (docs/best-ball.md).
 */

/** The ids in a shape's projected lineup, empty slots left out. */
const starterIds = (shape) => shape.projectedStarters.map((starter) => starter.id).filter((id) => id !== null);
const emptySlots = (shape) => shape.projectedStarters.filter((starter) => starter.id === null).length;

/**
 * The trade's change in a side's projected starters, or null when its roster
 * at the time of the move is not known.
 *
 * `entered` and `left` are ids, in lineup order. `depthMove` is present when
 * no starter changed and the side received at least one player: each received
 * player with the starters at his position he backs up (`backsUp`, ids; empty
 * when no starter plays his position).
 *
 * With `bestBall` there is no `depthMove`. `depthReceived` lists the received
 * players outside the projected lineup instead: depth that can score.
 *
 * @param roster  an enriched side's `roster` (before, after, received)
 * @param players the player dictionary, for a received player's position
 */
export function lineupEffect(roster, players, { bestBall = false } = {}) {
  if (!roster) return null;
  const before = starterIds(roster.before);
  const after = starterIds(roster.after);
  const entered = after.filter((id) => !before.includes(id));
  const left = before.filter((id) => !after.includes(id));
  const startersChanged = entered.length > 0 || left.length > 0 || emptySlots(roster.before) !== emptySlots(roster.after);
  const effect = { startersChanged, entered, left };
  const received = (roster.received ?? []).map((entry) => entry.id);
  if (bestBall) return { ...effect, depthReceived: received.filter((id) => !after.includes(id)) };
  if (startersChanged || received.length === 0) return effect;

  return {
    ...effect,
    depthMove: received.map((id) => {
      const position = players?.[id]?.position ?? null;
      return {
        id,
        backsUp: roster.after.projectedStarters
          .filter((starter) => starter.id !== null && position !== null && starter.position === position)
          .map((starter) => starter.id),
      };
    }),
  };
}

/**
 * Every starter a depth move backs up, across the trades, once each: the
 * players whose availability says what that depth covers. None in a best ball
 * league, which has no depth moves.
 */
export function backedUpStarterIds(trades, players, { bestBall = false } = {}) {
  const ids = new Set();
  for (const trade of trades) {
    for (const side of trade.sides ?? []) {
      for (const entry of lineupEffect(side.roster, players, { bestBall })?.depthMove ?? []) {
        for (const id of entry.backsUp) ids.add(String(id));
      }
    }
  }
  return [...ids];
}
