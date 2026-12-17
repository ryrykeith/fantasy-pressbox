/**
 * Which of the three common reception scorings (standard, half-PPR, full PPR)
 * stands in for a league's own.
 *
 * Outside sources publish numbers for those three scorings only: FantasyCalc
 * prices them (src/fantasycalc/client.mjs), and Sleeper's player stats and
 * projections carry points under each (src/sleeper/playerStats.mjs). A league
 * that pays something else, or whose provider does not say, is approximated
 * by the nearest of the three, and every caller says so in a caveat.
 */

/** The reception rates outside sources publish numbers for. */
export const PUBLISHED_RECEPTION_RATES = Object.freeze([0, 0.5, 1]);

/**
 * The published rate closest to the league's per-reception rate.
 *
 * → `{ rate, reception, known }`: `rate` is one of PUBLISHED_RECEPTION_RATES;
 *   `reception` is the league's own rate, null when its provider reported
 *   none; `known` is false in that case, and `rate` is then the standard-
 *   scoring default, which is a default, not a fact about the league.
 *
 * @param scoring  a resolved format's scoring profile (`format.scoring`), or null
 */
export function nearestReceptionRate(scoring) {
  const base = scoring?.reception?.base;
  const known = base !== null && base !== undefined;
  const reception = known ? base : null;
  const target = known ? base : 0;
  const rate = PUBLISHED_RECEPTION_RATES.reduce((best, option) =>
    Math.abs(option - target) < Math.abs(best - target) ? option : best,
  );
  return { rate, reception, known };
}

/** How a published rate is named in prose: "standard", "half-PPR" or "full PPR". */
export function receptionRateLabel(rate) {
  return rate === 0 ? 'standard' : rate === 0.5 ? 'half-PPR' : 'full PPR';
}
