/**
 * Where each side of a trade stands in the next rookie draft, and whether the
 * trade looks like selling for draft position: the trade report's tank
 * signals.
 *
 * A team below the playoff line that sheds starting-lineup points and takes
 * back picks is often improving its own pick as much as it is collecting new
 * ones. Whether that is so is not opinion: it is the league's declared order
 * (src/analysis/draftOrder.mjs) applied to the standings, the side's own
 * round-1 pick in that order and who holds it now, what the order sorts the
 * side's group on, and the trade's change in the side's projected weekly
 * starting lineup (the solver's lineup before and after, on the roster's
 * `valueBasis`, src/analysis/transactions.mjs#positionalShape).
 *
 * This module turns those into the facts each side carries and the
 * `unavailable` entry for a league whose order cannot be projected;
 * src/promptContext.mjs places them. Nothing here knows why a manager traded:
 * a `tankSignal` is the evidence for a read, never a record of intent.
 */
import { formatRecord } from './analysis/standings.mjs';
import { DRAFT_ORDER_CONFIG_FILE, draftSortInWords, isProjectableDraftOrder, noPlayoffsDraftOrderReason } from './rookieDraft.mjs';
import { PLAYOFF_SIDE_IN_WORDS } from './tankWatch.mjs';

/** The sorts a team's own starting lineup adds to week by week, in the words a model reads. */
const POINTS_MEASURES = { max_points_for: 'max points-for', points_for: 'points-for' };

const round1 = (value) => Math.round(value * 10) / 10;
const signed = (value) => (value > 0 ? `+${value}` : `${value}`);

/**
 * The trade's change in a side's projected weekly starting-lineup points, or
 * null when its roster at the time of the move is not known. Starters the
 * solver could not score added nothing to either total, and the note says how
 * many.
 */
export function startingLineupPoints(roster) {
  if (!roster) return null;
  const { before, after } = roster;
  const view = { before: before.lineupPoints, after: after.lineupPoints, change: round1(after.lineupPoints - before.lineupPoints) };
  if (before.unscoredStarters || after.unscoredStarters) {
    view.note =
      `Unscored starters add nothing to these totals: ${before.unscoredStarters} before the trade, ` +
      `${after.unscoredStarters} after.`;
  }
  return view;
}

/** "2028 round 1 (The Waiver Wire)": a pick by its draft, round and original team. */
const pickLine = (pick, nameOf) => `${pick.season} round ${pick.round} (${nameOf(pick.originalRosterId)})`;

/**
 * How the trade's lineup change bears on the side's own slot, in words, and
 * whether it does at all: on a points sort the lineup is what the measure is
 * built from week by week; on record it moves the slot only through results.
 */
function lineupOnSlot({ group, lineup }) {
  const ordered = draftSortInWords(group);
  const measure = POINTS_MEASURES[group.sort];
  if (!measure) {
    return {
      bears: false,
      text:
        `Its group is ordered ${ordered}: the lineup change bears on the slot only through the games it wins or ` +
        'loses, not as a measure the order is sorted on.',
    };
  }
  const opening = `Its group is ordered ${ordered}, and ${measure} builds week by week from what its starting lineup scores`;
  if (!lineup) {
    return {
      bears: true,
      text: `${opening}, so a change in that lineup bears on its own pick's slot. Its lineup before and after the trade is not known.`,
    };
  }
  if (lineup.change === 0) {
    return { bears: true, text: `${opening}. The trade leaves its projected lineup unchanged, so on that measure it does not move its pick.` };
  }
  const lower = lineup.change < 0;
  const ascending = group.direction !== 'descending';
  return {
    bears: true,
    text:
      `${opening}: a projected lineup ${Math.abs(lineup.change)} points ${lower ? 'lower' : 'higher'} a week moves ` +
      `its own round-1 pick ${lower === ascending ? 'earlier' : 'later'} in its group for as long as that holds.`,
  };
}

/**
 * One side's draft position and, where the evidence is all there, its tank
 * signal. Null when the side's team has no slot in the projected order.
 *
 * @param side       an enriched trade side (rosterId, received, gaveUp)
 * @param lineup     startingLineupPoints for the side, or null
 * @param draftOrder src/analysis/draftOrder.mjs#projectDraftOrder
 * @param rule       the declared rule the order was projected from
 * @param nameOf     roster id → team name
 */
export function sideDraftPosition({ side, lineup, draftOrder, rule, nameOf }) {
  const slot = draftOrder.slots.find((entry) => entry.originalRosterId === side.rosterId);
  if (!slot) return null;

  // A snapshot written before `inPlayoffField` was recorded still has the
  // group, which says it unless the group is every team.
  const inField = slot.inPlayoffField ?? (slot.groupTeams === 'all' ? null : slot.groupTeams === 'playoff');
  const belowPlayoffLine = inField === null ? null : !inField;
  const playoffLine = draftOrder.noPlayoffs
    ? 'none: this league has no playoffs'
    : inField === null
      ? 'not known'
      : PLAYOFF_SIDE_IN_WORDS[inField ? 'playoff' : 'non_playoff'];
  const group = rule?.groups?.[slot.group - 1] ?? { sort: slot.sort, direction: null };
  const onSlot = lineupOnSlot({ group, lineup });
  const holdsOwn = slot.ownerRosterId === side.rosterId;
  const received = side.received.picks.map((pick) => pickLine(pick, nameOf));
  const gaveUp = side.gaveUp.picks.map((pick) => pickLine(pick, nameOf));

  const draftPosition = {
    draft: draftOrder.draftSeason,
    orderStatus: draftOrder.status,
    belowPlayoffLine,
    playoffLine,
    ownRound1Pick: { projectedPick: slot.pick, of: draftOrder.slots.length, heldBy: slot.owner },
    ...(holdsOwn
      ? {}
      : {
          ownRound1PickNote:
            `Its own ${draftOrder.draftSeason} 1st is held by ${slot.owner}: where it lands decides ` +
            `${slot.owner}'s pick, not this team's.`,
        }),
    groupOrderedBy: draftSortInWords(group),
    lineupChangeBearsOnSlot: onSlot.bears,
    lineupChangeOnSlot: onSlot.text,
    picks: { received, gaveUp },
  };

  const sellsForPosition =
    belowPlayoffLine === true && holdsOwn && lineup !== null && lineup.change < 0 && received.length > gaveUp.length;
  if (!sellsForPosition) return { draftPosition };

  return {
    draftPosition,
    tankSignal: {
      read:
        'Below the playoff line, a lower projected lineup, its own 1st in hand and more picks back: on this ' +
        'evidence the trade reads as selling for draft position. That is a read of the trade, not a record of ' +
        "its manager's plan.",
      evidence: {
        belowPlayoffLine: `${playoffLine} (${formatRecord(slot.record)})`,
        ownRound1Pick: `${draftOrder.draftSeason} ${slot.pick} of ${draftOrder.slots.length}, held by ${slot.owner}`,
        startingLineupPoints: `${lineup.before} → ${lineup.after} a week (${signed(lineup.change)})`,
        lineupChangeOnSlot: onSlot.text,
        picksReceived: received,
        picksGivenUp: gaveUp,
      },
    },
  };
}

/**
 * Why a league that holds future picks has no projected order to read a
 * side's draft position from. Mirrors src/pipeline.mjs#readDraftOrder's
 * checks, so the reason given is the one that applies, never a guess.
 */
export function draftOrderUnprojectedReason({ rule, league }) {
  if (!rule) {
    return `No rookie draft order is declared in ${DRAFT_ORDER_CONFIG_FILE}, so where any team's own pick lands cannot be projected.`;
  }
  if (!isProjectableDraftOrder(rule)) {
    const sorts = [...new Set(rule.groups.map((group) => group.sort))].join(' and ');
    return `The rookie draft order declared in ${DRAFT_ORDER_CONFIG_FILE} sorts by ${sorts}, which cannot be projected.`;
  }
  const noPlayoffsReason = noPlayoffsDraftOrderReason(rule, league);
  if (noPlayoffsReason) return noPlayoffsReason;
  if (!league?.noPlayoffs && (!Number.isInteger(league?.playoffTeams) || league.playoffTeams < 1)) {
    return (
      'The league does not report how many teams make the playoffs, so which teams are below the line, and ' +
      'where their picks land, cannot be projected.'
    );
  }
  return 'The rookie draft order was not projected for this edition.';
}

/** The `unavailable` entry for tank signals, given why no order is projected. */
export function tankSignalsUnavailable(why) {
  return {
    field: 'tankSignals',
    why,
    instruction:
      'Do not call any side a tank, and do not say a trade moves a team\'s own pick up or down the draft ' +
      'order. Read each side\'s window from `standing` and `roster` alone. `roster.startingLineupPoints` may ' +
      'still be quoted as the change in its projected lineup.',
  };
}
