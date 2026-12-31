/**
 * How a league decides last place, in words for the operator (doctor). The
 * setting is LAST_PLACE (src/settings.mjs#parseLastPlace). No provider reports
 * it, so it is only ever what the league declared.
 *
 * Browser-safe: no `node:` imports.
 */
import { hasMatchups } from './format.mjs';

const IN_WORDS = {
  'losers-bracket-lower-score-advances':
    'the losers bracket decides it, and the team that scores less moves on toward last',
  'losers-bracket-higher-score-advances':
    'the losers bracket decides it, and the team that scores more moves on, away from last',
  'bottom-two-total-points':
    'the two lowest regular-season teams add up their points over every playoff week, and the lower total finishes last',
};

/** Why a declared last place does nothing in `league`, or null when it counts. */
function noEffectReason(league, provider) {
  if (league.provider === 'espn') return `${provider}'s playoff brackets are not read`;
  if (!hasMatchups(league.format)) return 'a guillotine league has no playoffs';
  if (league.noPlayoffs) return 'this league has no playoffs';
  return null;
}

/** The line doctor prints for a declared last place, or null when none is declared. */
export function describeLastPlace(lastPlace, { league, provider = 'Sleeper' }) {
  if (lastPlace === null || lastPlace === undefined) return null;
  const reason = noEffectReason(league, provider);
  return `Last place         declared: ${IN_WORDS[lastPlace]}${reason ? `. It has no effect: ${reason}` : ''}`;
}
