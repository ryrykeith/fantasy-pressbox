/**
 * A stand-in for the Sleeper API and the Anthropic API, preloaded into a
 * spawned CLI with `node --import ./tests/fixtures/fake-season-api-fetch.mjs`.
 *
 * The invented four-team league has played FAKE_LAST_SCORED weeks (14 when
 * unset). Every team keeps its name all season. The Anthropic stand-in
 * answers any edition with a short post and a ranking block (the four teams
 * in a fixed order), or a prediction block for a preview, read off the
 * context it was sent, so `--generate` writes and records without a network.
 * Every other address is refused, so a test cannot reach the network.
 */
export const FAKE_SEASON_LEAGUE_ID = '000000000000000000';
export const FAKE_SEASON = '2026';
export const FAKE_TEAMS = ['Gridiron Gnomes', 'Waiver Wire Wizards', 'Bench Mob', 'Fourth and Forever'];

const BASE = 'https://api.sleeper.app/v1';
const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const lastScored = Number.parseInt(process.env.FAKE_LAST_SCORED ?? '14', 10);

const SLOTS = ['qb', 'rb', 'wr', 'te'];
const POSITION = { qb: 'QB', rb: 'RB', wr: 'WR', te: 'TE' };
const FIRST = ['Quill', 'Rook', 'Sable', 'Tenny'];
const LAST = { qb: 'Ashby', rb: 'Ellwood', wr: 'Ingle', te: 'Quarry' };

function rawPlayers() {
  const players = {};
  for (let i = 1; i <= 4; i += 1) {
    for (const slot of SLOTS) {
      players[`t${i}${slot}`] = { full_name: `${FIRST[i - 1]} ${LAST[slot]}`, position: POSITION[slot], team: 'BUF', age: 25 };
    }
  }
  return players;
}

const pointsOf = (rosterId, week) => 80 + rosterId * 7 + ((rosterId * week * 13) % 29) + rosterId / 10;
const PAIRINGS = [
  [[1, 2], [3, 4]],
  [[1, 3], [2, 4]],
  [[1, 4], [2, 3]],
];
const pairsIn = (week) => PAIRINGS[week % 3];

function matchups(week) {
  const played = week <= lastScored;
  return [1, 2, 3, 4].map((rosterId) => {
    const starters = [`t${rosterId}qb`, `t${rosterId}rb`, `t${rosterId}wr`];
    const total = played ? Number(pointsOf(rosterId, week).toFixed(2)) : 0;
    const each = [Number((total * 0.5).toFixed(2)), Number((total * 0.3).toFixed(2))];
    each.push(Number((total - each[0] - each[1]).toFixed(2)));
    return {
      roster_id: rosterId,
      matchup_id: pairsIn(week).findIndex((pair) => pair.includes(rosterId)) + 1,
      points: total,
      starters,
      starters_points: each,
      players: [...starters, `t${rosterId}te`],
      players_points: { ...Object.fromEntries(starters.map((id, i) => [id, each[i]])), [`t${rosterId}te`]: played ? 1 : 0 },
    };
  });
}

function standingsThrough(rosterId, week) {
  let wins = 0;
  let pointsFor = 0;
  for (let w = 1; w <= week; w += 1) {
    const opponent = pairsIn(w).find((pair) => pair.includes(rosterId)).find((id) => id !== rosterId);
    if (pointsOf(rosterId, w) > pointsOf(opponent, w)) wins += 1;
    pointsFor += Number(pointsOf(rosterId, w).toFixed(2));
  }
  return { wins, losses: week - wins, pointsFor: Number(pointsFor.toFixed(2)) };
}

function sleeperAnswers() {
  const league = `/league/${FAKE_SEASON_LEAGUE_ID}`;
  return {
    '/state/nfl': { season: FAKE_SEASON, season_type: 'regular', week: lastScored + 1, leg: lastScored + 1 },
    '/players/nfl': rawPlayers(),
    [league]: {
      league_id: FAKE_SEASON_LEAGUE_ID,
      name: 'Invented Catch-up League',
      season: FAKE_SEASON,
      season_type: 'regular',
      sport: 'nfl',
      status: 'in_season',
      roster_positions: ['QB', 'RB', 'WR', 'BN'],
      scoring_settings: { rec: 1, pass_td: 4 },
      settings: {
        num_teams: 4,
        leg: lastScored + 1,
        last_scored_leg: lastScored,
        playoff_teams: 2,
        playoff_week_start: 15,
        draft_rounds: 3,
      },
    },
    [`${league}/users`]: FAKE_TEAMS.map((name, index) => ({
      user_id: `u${index + 1}`,
      display_name: `manager${index + 1}`,
      metadata: { team_name: name },
    })),
    [`${league}/rosters`]: [1, 2, 3, 4].map((rosterId) => {
      const { wins, losses, pointsFor } = standingsThrough(rosterId, lastScored);
      return {
        roster_id: rosterId,
        owner_id: `u${rosterId}`,
        players: SLOTS.map((slot) => `t${rosterId}${slot}`),
        starters: [`t${rosterId}qb`, `t${rosterId}rb`, `t${rosterId}wr`],
        settings: { wins, losses, ties: 0, fpts: Math.floor(pointsFor), fpts_decimal: Math.round((pointsFor % 1) * 100) },
      };
    }),
    [`${league}/traded_picks`]: [],
    [`${league}/drafts`]: [],
    [`${league}/winners_bracket`]: [{ r: 1, m: 1, t1: 4, t2: 3, w: 4, l: 3, p: 1 }],
  };
}

/** A reply to an edition: one post, then its block, read off the context it was sent. */
function editionReply(requestBody) {
  const user = JSON.parse(requestBody).messages?.[0]?.content ?? '';
  // The league context is the last fenced block; the task prompt shows examples before it.
  const start = user.lastIndexOf('```json\n');
  const end = user.lastIndexOf('```');
  const context = start >= 0 && end > start ? JSON.parse(user.slice(start + '```json\n'.length, end)) : {};
  const preview = Array.isArray(context.upcomingMatchups);
  const block = preview
    ? context.upcomingMatchups.map(({ teams: [a, b] }) => ({ team_a: a.team, team_b: b.team, predicted_winner: a.team }))
    : FAKE_TEAMS.map((team, index) => ({ rank: index + 1, team }));
  const text = `The week, in one post.\n%%%\n\`\`\`json\n${JSON.stringify(block, null, 2)}\n\`\`\`\n`;
  return { content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } };
}

globalThis.fetch = async (url, init = {}) => {
  const address = String(url);
  if (address === ANTHROPIC_URL) {
    return new Response(JSON.stringify(editionReply(init.body)), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  const path = address.startsWith(BASE) ? address.slice(BASE.length) : null;
  const answers = sleeperAnswers();
  const week = /^\/league\/\d+\/(matchups|transactions)\/(\d+)$/.exec(path ?? '');
  let body = path !== null && path in answers ? answers[path] : undefined;
  if (week) body = week[1] === 'matchups' ? matchups(Number(week[2])) : [];
  if (body === undefined) throw new Error(`the stand-in API does not answer ${address}`);
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
};
