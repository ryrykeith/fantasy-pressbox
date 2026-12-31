/**
 * What an edition may say about the season before this one: `context.lastSeason`,
 * cut from that season's summary (src/seasonSummary.mjs) to what the edition can
 * use, with the champions of the seasons before it.
 *
 *   {
 *     season, format,
 *     champion, runnerUp                 a guillotine season has lastTeamStanding
 *     standings: [{ place, team, record, madePlayoffs }]      and chopOrder instead
 *     extremes, openingRanking, predictions, rivalries        by edition (USES)
 *     earlierChampions: [{ season, champion }],
 *     storylines: [text],                the operator's own words
 *     managerNotConfirmed: { teams, note }, notJoined: { teams, note },
 *   }
 *
 * A fact the summary does not have is left out, never null.
 *
 * A team goes by the name the edition uses for it, with `formerly` when last
 * season's differs. Saved weeks hold a manager's display name and no ID for the
 * person, so whoever runs a team now is only ever "not confirmed", and a manager
 * found on another roster (a league made again) leaves both rosters unjoined.
 * No manager is named here.
 *
 * PURE and browser-safe: it reads the store it is given and imports nothing.
 */

/** The optional parts each edition gets. An edition not listed gets no lastSeason at all. */
const USES = {
  'preseason-rankings': ['openingRanking', 'predictions', 'calls'],
  rankings: [],
  postseason: ['extremes', 'openingRanking', 'predictions', 'calls'],
  preview: ['predictions', 'rivalries'],
  recap: ['extremes', 'predictions', 'rivalries'],
  'survival-rankings': [],
  'survival-preview': ['predictions'],
  'chop-recap': ['extremes', 'predictions'],
};

/** The editions that may refer to last season. */
export const LAST_SEASON_TASKS = Object.freeze(Object.keys(USES));

/** lastSeason stays under this many bytes of JSON in a league of up to 12 teams; a larger league gets its share more. */
const MAX_BYTES = 3000;

const MANAGER_NOTE =
  'Whoever runs these teams now may not have run them last season. Credit the team, never a person, ' +
  'and never say that a manager changed.';
const NOT_JOINED_NOTE =
  "Last season's names. Which team each is today is not known, or it is gone. " +
  'Never link one to a team of today, even one with the same name.';

const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).length;

/** A manager's display name as it is compared, or null when it is not known. */
const managerKey = (name) => {
  const key = String(name ?? '').trim().toLowerCase();
  return key === '' || key === 'unknown' ? null : key;
};

/** The teams in the latest week saved for `season`, as that week named them. */
function latestTeams(store, season) {
  for (const week of store.snapshotWeeks(season).reverse()) {
    const teams = store.loadSnapshot(season, week)?.teams;
    if (teams?.length) return teams;
  }
  return [];
}

/** `Map<manager, Set<rosterId>>` over the teams whose manager is known. */
function rostersByManager(teams) {
  const found = new Map();
  for (const { rosterId, manager } of teams) {
    const key = managerKey(manager);
    if (key === null) continue;
    if (!found.has(key)) found.set(key, new Set());
    found.get(key).add(rosterId);
  }
  return found;
}

/**
 * Which team of today each roster of `season` is: `{ joined, confirmed, name }`
 * for a summary's `{ rosterId, team }`.
 */
function teamJoiner({ store, season, teams }) {
  const then = latestTeams(store, season);
  const thenById = new Map(then.map((team) => [team.rosterId, team]));
  const nowById = new Map(teams.map((team) => [team.rosterId, team]));
  const nowByManager = rostersByManager(teams);
  // A manager who now runs only other rosters: the roster IDs were dealt again.
  const moved = new Set();
  for (const [manager, before] of rostersByManager(then)) {
    const after = nowByManager.get(manager);
    if (after && ![...after].some((rosterId) => before.has(rosterId))) {
      for (const rosterId of [...before, ...after]) moved.add(rosterId);
    }
  }
  return ({ rosterId, team }) => {
    const now = nowById.get(rosterId);
    if (!now || moved.has(rosterId)) return { joined: false, confirmed: true, name: { team } };
    const manager = managerKey(thenById.get(rosterId)?.manager);
    // A summary writes "Roster 4" for a team that never took a name; it was never called that.
    const renamed = now.name !== team && team !== `Roster ${rosterId}`;
    return {
      joined: true,
      confirmed: manager !== null && manager === managerKey(now.manager),
      name: { team: now.name, ...(renamed ? { formerly: team } : {}) },
    };
  };
}

/** The champions of the seasons before `before`, newest first, from the summaries on file. */
function championsBefore({ store, before, teams }) {
  return store
    .historySeasons()
    .filter((season) => Number(season) < before)
    .reverse()
    .flatMap((season) => {
      const summary = store.loadSeasonSummary(season);
      const title = summary?.champion ? 'champion' : 'lastTeamStanding';
      if (!summary?.[title]) return [];
      const { joined, confirmed, name } = teamJoiner({ store, season, teams })(summary[title]);
      return [
        {
          season,
          [title]: name.team,
          ...(name.formerly ? { formerly: name.formerly } : {}),
          ...(confirmed ? {} : { managerNotConfirmed: true }),
          ...(joined ? {} : { notJoined: true }),
        },
      ];
    });
}

/** One view of `summary`, holding the optional `parts` named, and the storylines and champions given. */
function viewOf({ summary, join, parts, pairs, storylines, champions }) {
  const seen = new Map();
  const ref = (team) => {
    const link = join(team);
    seen.set(team.rosterId, link);
    return link.name;
  };
  const side = ({ points, ...team }) => ({ ...ref(team), points });
  const game = ({ week, margin, teams }) => ({ week, margin, teams: teams.map(side) });
  const has = (part) => parts.includes(part);
  const partial = (fact) => (summary.missing ?? []).some((entry) => entry.fact === fact);

  const view = { season: summary.season };
  if (summary.format) view.format = summary.format;
  for (const key of ['champion', 'runnerUp', 'lastTeamStanding']) if (summary[key]) view[key] = ref(summary[key]);

  const inPlayoffs = new Set((summary.playoffTeams ?? []).map(({ rosterId }) => rosterId));
  if (summary.standings?.length) {
    view.standings = summary.standings.map(({ place, rosterId, team, record }) => ({
      ...(place === undefined ? {} : { place }),
      ...ref({ rosterId, team }),
      record,
      ...(inPlayoffs.has(rosterId) ? { madePlayoffs: true } : {}),
    }));
  } else if (inPlayoffs.size) {
    view.playoffTeams = summary.playoffTeams.map(ref);
  }
  if (summary.chopOrder?.length) {
    view.chopOrder = summary.chopOrder.map(({ week, ...team }) => ({ week, ...ref(team) }));
    if (partial('chop order')) view.chopOrderComplete = false;
  }

  const { highestScore, biggestBlowout, closestGame, complete } = summary.extremes ?? {};
  if (has('extremes') && highestScore) {
    const { week, opponent, ...scorer } = highestScore;
    view.extremes = {
      ...(complete === false ? { complete: false } : {}),
      highestScore: { week, ...side(scorer), ...(opponent ? { opponent: side(opponent) } : {}) },
      ...(biggestBlowout ? { biggestBlowout: game(biggestBlowout) } : {}),
      ...(closestGame ? { closestGame: game(closestGame) } : {}),
    };
  }

  const { opening, predictions } = summary.publication ?? {};
  if (has('openingRanking') && (opening?.biggestRiser || opening?.biggestFaller)) {
    const move = ({ opened, finished, ...team }) => ({ ...ref(team), opened, finished });
    view.openingRanking = {
      label: opening.label,
      ...(opening.biggestRiser ? { biggestRiser: move(opening.biggestRiser) } : {}),
      ...(opening.biggestFaller ? { biggestFaller: move(opening.biggestFaller) } : {}),
    };
  }
  if (has('predictions') && predictions) {
    const call = ({ week, picked, teams, predicted }) => ({
      week,
      picked: ref(picked).team,
      teams: teams.map(side),
      ...(predicted ? { predicted } : {}),
    });
    view.predictions = {
      right: predictions.right,
      wrong: predictions.wrong,
      ...(partial('predictions') ? { complete: false } : {}),
      ...(has('calls') && predictions.bestCall ? { bestCall: call(predictions.bestCall) } : {}),
      ...(has('calls') && predictions.worstCall ? { worstCall: call(predictions.worstCall) } : {}),
    };
  }

  // Only rivals who meet this week, and only when both are still the teams they were.
  const meets = ({ teams: [a, b] }) =>
    pairs.some((pair) => pair.includes(a.rosterId) && pair.includes(b.rosterId)) && join(a).joined && join(b).joined;
  const rivalries = has('rivalries') ? (summary.rivalries ?? []).filter((each) => each.games.length && meets(each)) : [];
  if (rivalries.length) view.rivalries = rivalries.map(({ teams, games }) => ({ teams: teams.map(ref), games }));

  if (champions.length) view.earlierChampions = champions;
  if (storylines.length) view.storylines = storylines;

  const named = (wanted) => [...seen.values()].filter(wanted).map(({ name }) => name.team);
  const unconfirmed = named(({ confirmed }) => !confirmed);
  const apart = named(({ joined }) => !joined);
  if (unconfirmed.length) view.managerNotConfirmed = { teams: unconfirmed, note: MANAGER_NOTE };
  if (apart.length) view.notJoined = { teams: apart, note: NOT_JOINED_NOTE };
  return view;
}

/**
 * Last season for one edition, or null when the season directly before has no
 * summary on file, or the edition never refers to one.
 *
 * @param season  this season, such as '2026'
 * @param teams   the league's teams under the names and managers the edition
 *                shows: today's, or a past week's
 * @param pairs   the rosters that meet in the edition's week, `[[id, id]]`
 *
 * → `{ lastSeason, storylinesLeftOut }`. To stay under MAX_BYTES the least
 * needed goes first: single calls, rivalries, extremes, the publication's
 * record, the oldest champions, then the last storylines.
 */
export function readLastSeason({ store, season, teams, task, pairs = [] }) {
  const before = Number(season) - 1;
  if (!LAST_SEASON_TASKS.includes(task) || !Number.isInteger(before)) return null;
  const summary = store.loadSeasonSummary(String(before));
  if (!summary) return null;

  const join = teamJoiner({ store, season: String(before), teams });
  let parts = USES[task];
  let champions = championsBefore({ store, before, teams });
  let storylines = summary.storylines ?? [];
  const limit = MAX_BYTES * Math.max(1, teams.length / 12);
  const view = () => viewOf({ summary, join, parts, pairs, storylines, champions });

  let lastSeason = view();
  for (const part of ['calls', 'rivalries', 'extremes', 'openingRanking', 'predictions']) {
    if (bytes(lastSeason) < limit) break;
    parts = parts.filter((each) => each !== part);
    lastSeason = view();
  }
  while (bytes(lastSeason) >= limit && (champions.length || storylines.length)) {
    if (champions.length) champions = champions.slice(0, -1);
    else storylines = storylines.slice(0, -1);
    lastSeason = view();
  }
  return { lastSeason, storylinesLeftOut: (summary.storylines ?? []).length - storylines.length };
}
