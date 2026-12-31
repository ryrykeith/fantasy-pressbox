/**
 * Keeping the finished weeks a build fetched.
 *
 * The command line saves every week it captures into the league's own history.
 * The website builds against a throwaway store, so without this step its league
 * file never holds a week's scores, team names or trade values, and the last two
 * cannot be fetched again as they were.
 *
 * Nothing settled is rewritten: a settled week the league holds stays as it is,
 * and so do the market values of a week it already has. This module has no
 * node: imports.
 */
import { isEspnPage, stripEspnPersonalData } from './leagueFile.mjs';
import { isSettledSnapshot } from './pipeline.mjs';

/**
 * Copies `league.season`'s finished weeks from the store `from` (a build's)
 * into the store `into` (the league's), and changes nothing in `from`.
 *
 * - A week whose snapshot is settled (isSettledSnapshot) in `from` and not in
 *   `into` is copied: its raw bundle and its snapshot together, replacing any
 *   unsettled copy, the snapshot with its own `savedAt` and `backfilled`. A
 *   saved ESPN bundle loses its people on the way, as in a league file. A week
 *   with no raw bundle in `from` is left alone where `into` holds one, so a
 *   settled snapshot is never paired with a half-played bundle.
 * - Market values are copied for any week `into` has none for, settled or not:
 *   the first fetch for a week is the one that counts.
 *
 * Nothing else is copied: the caches can be read again, and rankings,
 * predictions and editions are recordEdition's job.
 *
 * → `{ raw, snapshots, market }`: the week numbers kept of each, ascending.
 */
export function keepSettledWeeks({ from, into, league }) {
  const { season } = league;
  const kept = { raw: [], snapshots: [], market: [] };

  for (const week of from.snapshotWeeks(season)) {
    const snapshot = from.loadSnapshot(season, week);
    if (!isSettledSnapshot(snapshot, league) || isSettledSnapshot(into.loadSnapshot(season, week), league)) continue;
    const bundle = from.loadRaw(season, week);
    if (!bundle && into.loadRaw(season, week)) continue;
    // Raw first: a copy cut short leaves the week unsettled, so it is copied again.
    if (bundle) {
      into.saveRaw(season, week, isEspnPage(bundle) ? stripEspnPersonalData(bundle) : bundle);
      kept.raw.push(week);
    }
    into.saveSnapshot(season, week, snapshot);
    kept.snapshots.push(week);
  }

  for (const week of from.marketWeeks(season)) {
    if (into.loadMarketValues(season, week)) continue;
    into.saveMarketValues(season, week, from.loadMarketValues(season, week));
    kept.market.push(week);
  }

  return kept;
}
