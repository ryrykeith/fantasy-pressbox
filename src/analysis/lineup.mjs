/**
 * Optimal lineup solving.
 *
 * "Lineup efficiency" is one of the publication's sharpest tools — it is the
 * difference between "you lost" and "you beat yourself" — so it is computed
 * here from data rather than guessed at by a model.
 */

const SLOT_ELIGIBILITY = {
  QB: ['QB'],
  RB: ['RB'],
  WR: ['WR'],
  TE: ['TE'],
  K: ['K'],
  DEF: ['DEF'],
  FLEX: ['RB', 'WR', 'TE'],
  WRRB_FLEX: ['RB', 'WR'],
  REC_FLEX: ['WR', 'TE'],
  SUPER_FLEX: ['QB', 'RB', 'WR', 'TE'],
  IDP_FLEX: ['DL', 'LB', 'DB'],
  DL: ['DL'],
  LB: ['LB'],
  DB: ['DB'],
};

export function eligiblePositions(slot) {
  return SLOT_ELIGIBILITY[slot] ?? [slot];
}

/**
 * The positions an entry's player can start at: his `positions`, or his one
 * `position` when the record has no list (ESPN, older saved data). Empty when
 * neither is on file, so no slot can take him.
 */
export function playablePositions(entry) {
  const { position, positions } = entry?.player ?? {};
  return positions ?? (position ? [position] : []);
}

/** Whether an entry's player can fill a slot: the one answer to that question. */
export function canFill(slot, entry) {
  const allowed = eligiblePositions(slot);
  return playablePositions(entry).some((position) => allowed.includes(position));
}

const pointsOf = (entry) => entry?.points ?? 0;

/**
 * Highest-scoring legal lineup available from an entire roster.
 *
 * Slots are filled most-restrictive-first, which is already optimal for the
 * usual Sleeper lineup (QB/RB/WR/TE/FLEX/SUPER_FLEX), where each flex is a
 * superset of the slots before it. Leagues with overlapping-but-unrelated
 * flexes (WRRB_FLEX alongside REC_FLEX) break that guarantee, so a swap pass
 * runs afterwards until no single exchange improves the total. A player listed
 * at unrelated positions (DB and WR) can need several starters to move at once,
 * which followChains does last; it leaves a lineup that is already the best
 * exactly as it was.
 */
export function bestLineup({ slots, candidates }) {
  const pool = candidates.filter((entry) => playablePositions(entry).length > 0);
  const fillOrder = slots
    .map((slot, index) => ({ slot, index }))
    .sort((a, b) => eligiblePositions(a.slot).length - eligiblePositions(b.slot).length);

  const assignment = new Array(slots.length).fill(null);
  const used = new Set();

  for (const { slot, index } of fillOrder) {
    let best = null;
    for (const entry of pool) {
      if (used.has(entry.id) || !canFill(slot, entry)) continue;
      if (!best || entry.points > best.points) best = entry;
    }
    if (best) {
      assignment[index] = best;
      used.add(best.id);
    }
  }

  let improved = true;
  let guard = 0;
  while (improved && guard++ < 100) {
    improved = false;

    // Straight upgrade: an unused player outscores whoever holds a slot.
    for (let i = 0; i < slots.length; i++) {
      for (const entry of pool) {
        if (used.has(entry.id) || !canFill(slots[i], entry)) continue;
        if (entry.points > pointsOf(assignment[i])) {
          if (assignment[i]) used.delete(assignment[i].id);
          assignment[i] = entry;
          used.add(entry.id);
          improved = true;
        }
      }
    }

    // Shift: move a starter into another slot so a stronger bench player can
    // take the slot they vacated. Worth it when the displaced starter outscores
    // the player they replace.
    for (let i = 0; i < slots.length && !improved; i++) {
      for (let j = 0; j < slots.length && !improved; j++) {
        if (i === j) continue;
        const held = assignment[i];
        if (!held || !canFill(slots[j], held)) continue;
        const displaced = assignment[j];
        if (pointsOf(held) <= pointsOf(displaced)) continue;
        for (const entry of pool) {
          if (used.has(entry.id) || !canFill(slots[i], entry)) continue;
          const before = pointsOf(held) + pointsOf(displaced);
          const after = entry.points + pointsOf(held);
          if (after > before) {
            if (displaced) used.delete(displaced.id);
            assignment[j] = held;
            assignment[i] = entry;
            used.add(entry.id);
            improved = true;
            break;
          }
        }
      }
    }
  }

  const lineup = slots.map((slot, index) => ({ slot, entry: assignment[index] }));
  followChains(lineup, pool);
  const total = Number(lineup.reduce((sum, { entry }) => sum + pointsOf(entry), 0).toFixed(2));
  return { lineup, total };
}

/**
 * The slots that change hands when `entry` comes off the bench for whoever is
 * at index `out` (a starter, or nobody), every other starter staying in the
 * lineup: `entry` takes the first, its starter takes the second, and so on to
 * `out`. The shortest such chain, or null when there is none.
 *
 * From the vacated slot, follow the starters who could move into it, and the
 * slots they would vacate, until one takes `entry`.
 */
function slotChain({ lineup, out, entry }) {
  const vacated = [out];
  /** Slot index → the index its starter would move to. */
  const movesTo = new Map([[out, null]]);
  while (vacated.length) {
    const index = vacated.shift();
    const { slot } = lineup[index];
    if (canFill(slot, entry)) {
      const chain = [];
      for (let at = index; at !== null; at = movesTo.get(at)) chain.push(at);
      return chain;
    }
    lineup.forEach((held, from) => {
      if (movesTo.has(from) || !canFill(slot, held.entry)) return;
      movesTo.set(from, index);
      vacated.push(from);
    });
  }
  return null;
}

/**
 * Bring players in off the bench, the largest gain first, for as long as one
 * outscores somebody he can replace along a slot chain. When none can, no
 * other choice of players scores more. Changes `lineup` in place.
 */
function followChains(lineup, pool) {
  for (;;) {
    const starting = new Set(lineup.map(({ entry }) => entry?.id));
    let best = null;
    for (const entry of pool) {
      if (starting.has(entry.id)) continue;
      for (let out = 0; out < lineup.length; out++) {
        const gain = entry.points - pointsOf(lineup[out].entry);
        if (gain <= (best?.gain ?? 0)) continue;
        const chain = slotChain({ lineup, out, entry });
        if (chain) best = { gain, chain, entry };
      }
    }
    if (!best) return;
    let incoming = best.entry;
    for (const index of best.chain) {
      const outgoing = lineup[index].entry;
      lineup[index].entry = incoming;
      incoming = outgoing;
    }
  }
}

/**
 * Whether `entry` could have come off the bench for the starter at index
 * `out`, with every other starter still in the lineup. The others may move
 * between slots.
 *
 * `lineup` is one `{ slot, entry }` per starting slot, as bestLineup returns
 * it. A starter nobody moves keeps his slot whatever his position on file; a
 * starter with no position cannot move, and an `entry` with none fits nowhere.
 */
export function canReplaceStarter({ lineup, out, entry }) {
  return slotChain({ lineup, out, entry }) !== null;
}

export function lineupEfficiency(actual, optimal) {
  if (!optimal) return null;
  return Number(((actual / optimal) * 100).toFixed(1));
}
