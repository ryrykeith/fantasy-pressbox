/**
 * The invented league of fake-season-api-fetch.mjs, over, with the league
 * Sleeper made for its next season and one that is not linked to it. Preloaded
 * into a spawned CLI (`node --import`) or imported by a test, it replaces the
 * global fetch; no request leaves the process.
 *
 * FAKE_LAST_SCORED sets how many weeks the old season scored. `state.status`
 * is the old league's status, and `state.asked` every address asked for.
 */
import { FAKE_SEASON_LEAGUE_ID } from './fake-season-api-fetch.mjs';

export const OLD_LEAGUE_ID = FAKE_SEASON_LEAGUE_ID;
export const NEW_LEAGUE_ID = '000000000000000027';
export const UNLINKED_LEAGUE_ID = '000000000000000099';
export const state = { status: 'complete', asked: [] };

const season2026 = globalThis.fetch;

globalThis.fetch = async (url, init) => {
  const address = String(url);
  state.asked.push(address);
  const id = /\/league\/(\d+)/.exec(address)?.[1] ?? null;
  const response = await season2026(address.replace(/\/league\/\d+/, `/league/${OLD_LEAGUE_ID}`), init);
  if (id === null || !address.endsWith(`/league/${id}`)) return response;
  const league = await response.json();
  const body =
    id === OLD_LEAGUE_ID
      ? { ...league, status: state.status }
      : {
          ...league,
          league_id: id,
          season: '2027',
          status: 'pre_draft',
          previous_league_id: id === NEW_LEAGUE_ID ? OLD_LEAGUE_ID : null,
          settings: { ...league.settings, leg: 1, last_scored_leg: 0 },
        };
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
};
