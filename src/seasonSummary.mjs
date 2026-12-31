/**
 * One finished season in a few kilobytes: who won it, how it ended, its
 * extremes, and how the publication's own rankings and predictions held up.
 *
 * Every fact is worked out from what was saved during the season, plus the
 * league and its winners bracket where the caller could ask the provider. A
 * fact that cannot be worked out is null and is listed in `missing` with the
 * reason: it is never guessed, and never a zero.
 *
 * The summary (`data/season-summary/<season>/summary.json`):
 *
 *   {
 *     season, format,
 *     weeks: { onFile: [n], missing: [n] },
 *     champion, runnerUp,                       from the bracket's championship game
 *     playoffTeams: [team],
 *     standings: [{ place, ...team, record, pointsFor }],   the regular season's
 *     extremes: { complete, highestScore: { week, ...team, points, opponent },
 *                 biggestBlowout: { week, margin, teams: [side, side] }, closestGame },
 *     publication: { opening: { label, biggestRiser, biggestFaller },
 *                    predictions: { right, wrong, bestCall, worstCall } },
 *     rivalries: [{ teams: [team, team], games: [{ week, points: [n, n] }] }],
 *     storylines: [text],                       the operator's own words
 *     missing: [{ fact, reason }],
 *   }
 *
 * where `team` is `{ rosterId, team }` and a `side` adds its points. In a
 * guillotine league there is no champion, standing, matchup or rivalry, so
 * those keys are left out and `lastTeamStanding` and `chopOrder` are there
 * instead, both from the saved elimination ledger.
 *
 * Teams are matched by roster ID, and each is named as it was at the season's
 * end. No manager is named: a team Sleeper shows under its manager's username
 * is written as "Roster 4".
 *
 * It is derived, not history, so building it again replaces it.
 *
 * A season fetched after it was over (its snapshots say `fetchedAfterSeason`)
 * has its results and nothing the publication would have written at the time:
 * `missing` then also names the rankings, the predictions, the trade values and
 * the names teams went by, whichever are not on file.
 *
 * PURE and browser-safe: it reads the store it is given (the file store, or a
 * league file's memory store), fetches nothing, saves nothing, and imports
 * nothing from `node:`.
 */
import { isResult, meetingIn } from './analysis/rivalry.mjs';
import { formatRecord, seededTeams, seedsByWinsThenPointsFor, winScore } from './analysis/standings.mjs';
import { recordsThrough } from './asOfWeek.mjs';
import { DEFAULT_PROVIDER, getProvider, providerOf } from './providers.mjs';
import { describeWeeks, withQuotability } from './rankingGap.mjs';
import { gradePredictions } from './rankingGrades.mjs';
import { checkRivalries } from './rivalries.mjs';
import { checkStorylineList } from './storylines.mjs';
import { attachRosterIds, createTeamIdentity } from './teamIdentity.mjs';

/** The last week number any saved file may have. */
const MAX_WEEK = 25;

/** A summary that is refused. `code` is 'under-way', 'season-end-unknown' or 'nothing-saved'. */
export class SeasonSummaryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'SeasonSummaryError';
    this.code = code;
  }
}

const round2 = (n) => Number(n.toFixed(2));
const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const sameText = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Refuses a season that is still being played, or that nothing says is over. */
function refuseUnlessOver({ season, league, over }) {
  const said = over ?? (league ? providerOf(league).seasonIsOver(league) : null);
  // A provider that reports a status is believed over the caller.
  if (said === false || (league?.status && league.status !== 'complete')) {
    throw new SeasonSummaryError(
      'under-way',
      `The ${season} season is still under way, so it has no summary yet. Build it once the season is over.`,
    );
  }
  if (said !== true) {
    throw new SeasonSummaryError('season-end-unknown', `Whether the ${season} season is over is not known, so no summary was built.`);
  }
}

/**
 * How each roster is named: its name in the last week saved, or the last week
 * that scored it. A name that is only the manager's username is not used.
 */
function teamNamer({ snapshots, results }) {
  const latest = snapshots.findLast(({ teams }) => teams?.length) ?? null;
  const named = new Map();
  const put = (rosterId, name, manager) =>
    named.set(rosterId, !name || (manager && sameText(name, manager)) ? `Roster ${rosterId}` : name);
  for (const { analysis } of results) for (const side of analysis.teamWeeks ?? []) put(side.rosterId, side.team, side.manager);
  for (const team of latest?.teams ?? []) put(team.rosterId, team.name, team.manager);
  return {
    teams: latest?.teams ?? [],
    week: latest?.week ?? null,
    ref: (rosterId) => ({ rosterId, team: named.get(rosterId) ?? `Roster ${rosterId}` }),
  };
}

/** The saved raw weeks as `{ week, provider, brackets, scores }`, oldest first. */
function readRawWeeks({ store, season, teams }) {
  return store.loadRawThrough(season, Number.POSITIVE_INFINITY).map((bundle) => {
    const provider = getProvider(bundle.provider ?? DEFAULT_PROVIDER);
    // Only a provider that reads brackets has one, or a median game to score.
    const data = provider.capabilities.brackets ? provider.normalizeWeek(bundle, { teams }) : null;
    return {
      week: bundle.week,
      provider: provider.name,
      brackets: data?.brackets?.winners?.length ? data.brackets : null,
      scores: data?.rosters?.map(({ rosterId, points }) => ({ rosterId, points })) ?? null,
    };
  });
}

/**
 * The first playoff week, `{ week, none }`: the league's own answer, else what
 * the saved weeks show. A week's raw bundle holds a bracket from the first
 * playoff week on, so that is the first week with one, but only when the week
 * before was saved without one and the week's games are the bracket's first
 * round: a folder that began saving brackets late would otherwise read as
 * starting its playoffs late.
 */
function playoffStart({ league, rawWeeks, resultOf }) {
  if (league) return { week: Number.isInteger(league.playoffWeekStart) ? league.playoffWeekStart : null, none: league.noPlayoffs === true };
  const first = rawWeeks.find(({ brackets }) => brackets);
  const before = first && rawWeeks.find(({ week }) => week === first.week - 1);
  const analysis = first && resultOf(first.week)?.analysis;
  if (!before || !analysis) return { week: null, none: false };
  const opening = first.brackets.winners.filter(({ round }) => round === 1).map(({ slots }) => slots.map(({ rosterId }) => rosterId));
  const played = opening.length > 0 && opening.every((pair) => pair.every(Number.isInteger) && meetingIn(analysis, pair));
  return { week: played ? first.week : null, none: false };
}

/**
 * The winners bracket's championship game, or null when the bracket does not
 * say which it is. Sleeper does not document `p` (place), so the game is found
 * by the shape: the last round's one game, or the one fed by two winners. A
 * place that says otherwise leaves it unknown.
 */
function championshipGame(winners) {
  const lastRound = Math.max(...winners.map(({ round }) => round));
  const last = winners.filter(({ round }) => round === lastRound);
  const candidates = last.length === 1 ? last : last.filter(({ slots }) => slots.every(({ from }) => from === 'winner'));
  if (candidates.length !== 1) return null;
  const forFirst = last.filter(({ place }) => place === 1);
  return forFirst.length && !forFirst.includes(candidates[0]) ? null : candidates[0];
}

/** The champion and runner-up as `{ winner, loser }` roster IDs, or `{ why }`. */
function titleGame({ league, brackets, start, resultOf }) {
  if (start.none) return { why: 'This league has no playoffs.' };
  if (!brackets) return { why: 'No playoff bracket is on file.' };
  const game = championshipGame(brackets.winners);
  if (!game) return { why: 'The bracket does not show which game was for the title.' };
  const ids = game.slots.map(({ rosterId }) => rosterId);
  if (!ids.every(Number.isInteger)) return { why: 'The bracket does not say who played for the title.' };
  const decided = (winner) => ({ winner, loser: ids.find((id) => id !== winner) });
  if (ids.includes(game.winner)) return decided(game.winner);
  // No result in the bracket: the scores decide it, when the week it was played in is known.
  const oneWeekRounds = league?.playoffRoundType === 0 && start.week !== null;
  const points = oneWeekRounds ? meetingIn(resultOf(start.week + game.round - 1)?.analysis ?? {}, ids) : null;
  if (points?.every(Number.isFinite) && points[0] !== points[1]) return decided(points[0] > points[1] ? ids[0] : ids[1]);
  return { why: 'The bracket has no result for the title game, and its scores do not settle it.' };
}

const resultsIn = ({ wins, losses, ties = 0 }) => wins + losses + ties;

/** The most results any team's record holds in a saved week, or null when a team has no record. */
function mostResults(snapshot) {
  if (!snapshot.teams?.length || !snapshot.teams.every(({ record }) => record)) return null;
  return Math.max(...snapshot.teams.map(({ record }) => resultsIn(record)));
}

/**
 * The regular season's final records: `{ rows: [{ rosterId, record,
 * seasonPointsFor }] }`, or `{ why }`.
 *
 * The provider's own records come first, as the last regular week's snapshot
 * holds them, when they count exactly that many weeks (twice as many where a
 * weekly median game is played). A snapshot filed after its week, or one whose
 * records already count a playoff game, is not used. Then they are counted
 * from the saved weeks, which needs every one of them.
 */
function regularSeasonRecords({ league, lastScoredWeek, start, snapshots, results, rawWeeks }) {
  const lastWeek = start.none ? lastScoredWeek : start.week === null ? null : start.week - 1;
  if (!Number.isInteger(lastWeek) || lastWeek < 1) return { why: 'The week the regular season ended is not known.' };

  const live = results.filter(({ backfilled }) => !backfilled);
  // One result a week in any saved week means no median game. Two a week in every
  // one means there is one; two in a single week may be a week saved late.
  const perWeek = live.map((snapshot) => (mostResults(snapshot) ?? 0) / snapshot.week);
  const medianSeen = perWeek.includes(1) ? false : perWeek.length > 1 && perWeek.every((each) => each === 2) ? true : null;
  const medianGame = league ? league.medianGame === true : medianSeen;

  const final = live.find(({ week }) => week === lastWeek);
  if (final && medianGame !== null && mostResults(final) === lastWeek * (medianGame ? 2 : 1)) {
    if (final.teams.every(({ seasonPointsFor }) => Number.isFinite(seasonPointsFor))) {
      return { rows: final.teams.map(({ rosterId, record, seasonPointsFor }) => ({ rosterId, record, seasonPointsFor })) };
    }
  }

  // A best ball score that could not be worked out would be counted as 0.
  const unscored = results.filter(({ week, analysis }) => week <= lastWeek && analysis.teamWeeks?.some(({ points }) => !Number.isFinite(points)));
  if (unscored.length) return { why: `A team has no known score in ${describeWeeks(unscored.map(({ week }) => week))}.` };
  // A week saved as over with no games in it counts nothing, and is not missing.
  const counted = [
    ...results.map((week) => ({ ...week, played: true })),
    ...snapshots.filter(({ played, settled }) => played === false && settled === true),
  ];
  const { byRosterId, missingWeeks } = recordsThrough({
    snapshots: counted,
    throughWeek: lastWeek,
    medianGame: medianGame === true,
    weekScores: new Map(rawWeeks.filter(({ scores }) => scores).map(({ week, scores }) => [week, scores])),
  });
  if (missingWeeks.length) return { why: `The records need every regular-season week, and ${describeWeeks(missingWeeks)} cannot be counted.` };
  if (medianGame === null) return { why: 'Whether the league also plays the weekly median is not on file.' };
  return { rows: [...byRosterId].map(([rosterId, { record, pointsFor }]) => ({ rosterId, record, seasonPointsFor: pointsFor })) };
}

/** The season's highest score and, where teams meet, its widest and closest games. The earliest wins a tie. */
function findExtremes({ results, ref, guillotine, outAfter }) {
  let highestScore = null;
  let biggestBlowout = null;
  let closestGame = null;
  const sideOf = ({ rosterId, points }) => ({ ...ref(rosterId), points });
  for (const { week, analysis } of results) {
    const games = guillotine ? [] : (analysis.games ?? []).filter(({ teams }) => teams?.every(({ points }) => Number.isFinite(points)));
    for (const side of analysis.teamWeeks ?? []) {
      // A chopped team's roster can still score; it is no longer playing.
      if (!Number.isFinite(side.points) || side.points <= 0 || (outAfter.get(side.rosterId) ?? Infinity) < week) continue;
      if (highestScore && side.points <= highestScore.points) continue;
      const opponent = games.find(({ teams }) => teams.some(({ rosterId }) => rosterId === side.rosterId))
        ?.teams.find(({ rosterId }) => rosterId !== side.rosterId);
      highestScore = { week, ...sideOf(side), ...(opponent ? { opponent: sideOf(opponent) } : {}) };
    }
    for (const { teams } of games) {
      // Nobody scored: a pairing that was never played, not a tie.
      if (teams.every(({ points }) => points === 0)) continue;
      const margin = round2(Math.abs(teams[0].points - teams[1].points));
      const game = { week, margin, teams: teams.map(sideOf).sort((a, b) => b.points - a.points) };
      if (!biggestBlowout || margin > biggestBlowout.margin) biggestBlowout = game;
      if (!closestGame || margin < closestGame.margin) closestGame = game;
    }
  }
  return { highestScore, ...(guillotine ? {} : { biggestBlowout, closestGame }) };
}

/**
 * The first ranking the league read: the preseason one, else the earliest
 * week's. One written after the fact is passed over, by the rule every
 * edition quotes by (withQuotability).
 */
function openingRanking({ store, season }) {
  let afterTheFact = false;
  for (const label of ['preseason', ...range(0, MAX_WEEK).map((week) => `week-${week}`)]) {
    const saved = store.loadRankings(season, label);
    if (!saved?.rankings?.length) continue;
    if (!withQuotability(saved, { store, league: { season } }).notQuotable) return { label, saved };
    afterTheFact = true;
  }
  return afterTheFact
    ? { why: 'Every ranking on file was written after the fact.' }
    : { why: 'No ranking was recorded.', noneRecorded: true };
}

/** The opening ranking against the finish: `{ biggestRiser, biggestFaller }`, or `{ why }`. */
function openingAgainstFinish({ opening, identity, placeOf, ref }) {
  if (!placeOf) return { why: 'It needs every team’s finishing place, which is not known.' };
  const { entries, unresolved } = attachRosterIds(opening.saved.rankings, identity, { week: opening.saved.week ?? null });
  const ids = new Set(entries.map(({ rosterId }) => rosterId));
  const whole = ids.size === entries.length && ids.size === placeOf.size && entries.every(({ rosterId, rank }) => placeOf.has(rosterId) && Number.isInteger(rank));
  if (unresolved.length || !whole) return { why: 'The opening ranking does not match the season’s teams one for one.' };
  const moves = entries
    .map(({ rosterId, rank }) => ({ ...ref(rosterId), opened: rank, finished: placeOf.get(rosterId) }))
    .sort((a, b) => a.finished - b.finished);
  const by = (better) => moves.reduce((best, move) => (better(move.opened - move.finished, best.opened - best.finished) ? move : best));
  const riser = by((a, b) => a > b);
  const faller = by((a, b) => a < b);
  return {
    biggestRiser: riser.opened > riser.finished ? riser : null,
    biggestFaller: faller.opened < faller.finished ? faller : null,
  };
}

/**
 * Every recorded prediction graded against its week, by the rules the recap
 * grades by (gradePredictions): the counts, the right pick whose predicted
 * score was nearest, and the wrong pick that lost by most.
 */
function gradeSeason({ store, season, resultOf, identity, ledger, ref }) {
  const graded = { recorded: 0, right: 0, wrong: 0, chops: 0, ungraded: 0, ungradedWeeks: [], best: null, worst: null };
  for (const week of range(0, MAX_WEEK)) {
    const predictions = (store.loadPredictions(season, week)?.predictions ?? []).filter(Boolean);
    if (!predictions.length) continue;
    graded.recorded += predictions.length;
    const analysis = resultOf(week)?.analysis;
    if (!analysis) {
      graded.ungradedWeeks.push(week);
      continue;
    }
    const { results, correct, total } = gradePredictions(predictions, { ...analysis, week }, { identity, eliminationLedger: ledger });
    graded.right += correct;
    graded.wrong += total - correct;
    graded.ungraded += results.length - total;

    const rosterOf = (name, recorded) =>
      recorded ?? identity.rosterIdFor(name, { week }) ?? analysis.teamWeeks.find(({ team }) => team === name)?.rosterId ?? null;
    for (const row of results.filter((entry) => entry.graded)) {
      if (row.predicted_chop !== undefined) {
        graded.chops += 1;
        continue;
      }
      const ids = [rosterOf(row.team_a, row.roster_a), rosterOf(row.team_b, row.roster_b)];
      const picked = rosterOf(row.predicted_winner, row.predicted_winner_roster);
      if (!ids.includes(picked) || ids.includes(null)) continue;
      const points = [row.actual_score_a, row.actual_score_b];
      const margin = round2(Math.abs(points[0] - points[1]));
      const call = { week, picked: ref(picked), teams: ids.map((id, i) => ({ ...ref(id), points: points[i] })) };
      const error = row.total_score_error;
      if (row.correct && Number.isFinite(error) && (!graded.best || error < graded.best.error)) {
        graded.best = { error, call: { ...call, predicted: [row.predicted_score_a, row.predicted_score_b] } };
      }
      if (!row.correct && margin > 0 && (!graded.worst || margin > graded.worst.margin)) graded.worst = { margin, call };
    }
  }
  return graded;
}

/**
 * Builds one finished season's summary. Nothing is fetched and nothing is
 * saved: `store.saveSeasonSummary(season, summary)` files it.
 *
 * @param store       the league's store (createStore, or createMemoryStore over
 *                    a league file's history)
 * @param season      the season, such as '2026'
 * @param league      that season's League, when the provider was asked
 *                    (provider.lookupSeason); null works from saved data alone
 * @param brackets    its brackets, `{ winners, losers }`, when the provider was
 *                    asked; otherwise the last saved playoff week's are read
 * @param over        whether the season is over, when `league` cannot say: true
 *                    for a season with a later one after it. Left out, the
 *                    league's provider decides
 * @param formatType  the declared league format, or null
 * @param rivalries   the declared rivalries, as parseRivalries gives them
 * @param storylines  the season's storylines, `[text]` (src/storylines.mjs)
 *
 * Throws a SeasonSummaryError for a season still under way, one nothing says
 * is over, and one with no week saved.
 */
export function buildSeasonSummary({
  store,
  season: asked,
  league = null,
  brackets: given = null,
  over = null,
  formatType = null,
  rivalries = [],
  storylines = [],
}) {
  const season = String(asked);
  refuseUnlessOver({ season, league, over });
  const snapshots = store.loadSnapshotsThrough(season, Number.POSITIVE_INFINITY);
  if (!snapshots.length) {
    throw new SeasonSummaryError('nothing-saved', `No week of ${season} is saved, so there is nothing to build its summary from.`);
  }

  const missing = [];
  const lacks = (fact, reason) => {
    missing.push({ fact, reason });
    return null;
  };

  // A league page saved mid-season (ESPN) knows only the weeks before it.
  const lastScoredWeek = league && providerOf(league).seasonIsOver(league) ? (league.lastScoredWeek ?? null) : null;
  const finality = { lastScoredWeek, lastSavedWeek: snapshots.at(-1).week };
  const results = snapshots.filter((snapshot) => isResult(snapshot, finality));
  const byWeek = new Map(results.map((snapshot) => [snapshot.week, snapshot]));
  const resultOf = (week) => byWeek.get(week) ?? null;

  const { teams, week: namedInWeek, ref } = teamNamer({ snapshots, results });
  const identity = createTeamIdentity({ teams, history: store.loadTeamNameHistory(season) });
  const rawWeeks = readRawWeeks({ store, season, teams });
  const start = playoffStart({ league, rawWeeks, resultOf });
  const brackets = given?.winners?.length ? given : (rawWeeks.findLast((entry) => entry.brackets)?.brackets ?? null);

  const ledger = snapshots.findLast(({ elimination, settled }) => elimination && settled !== false)?.elimination ?? null;
  const detected = snapshots.findLast(({ league: seen }) => seen?.detectedFormat)?.league.detectedFormat ?? null;
  const type = formatType ?? league?.format?.type ?? detected;
  // What the weeks hold decides: a league may have changed format since.
  const guillotine = Boolean(ledger) || (type === 'guillotine' && !results.some(({ analysis }) => analysis.games?.length));

  // Which weeks are here.
  const rounds = !guillotine && brackets ? Math.max(...brackets.winners.map(({ round }) => round)) : 0;
  const lastWeek = Math.max(lastScoredWeek ?? 0, results.at(-1)?.week ?? 0, start.week && rounds ? start.week + rounds - 1 : 0);
  const idle = new Set(snapshots.filter(({ played, settled }) => played === false && settled === true).map(({ week }) => week));
  const weeks = {
    onFile: results.map(({ week }) => week),
    missing: range(1, lastWeek).filter((week) => !byWeek.has(week) && !idle.has(week)),
  };
  if (weeks.missing.length) {
    lacks(
      'weeks',
      `${capital(describeWeeks(weeks.missing))} ${weeks.missing.length === 1 ? 'has' : 'have'} no settled result on file, ` +
        'so no score or game from then is counted.',
    );
  }
  if (lastScoredWeek === null) lacks('last week', `The season's last week is not on file. Weeks were checked through week ${lastWeek}.`);
  if (namedInWeek === null || namedInWeek < lastWeek) {
    lacks('team names', namedInWeek === null ? 'No saved week lists the teams.' : `Team names are as of week ${namedInWeek}, the last one saved.`);
  }

  // What fetching a season once it is over cannot bring back.
  const fetchedLate = snapshots.filter(({ fetchedAfterSeason }) => fetchedAfterSeason).map(({ week }) => week);
  const wasFetchedLate = fetchedLate.length > 0;
  if (wasFetchedLate) {
    lacks(
      'team names during the season',
      `${capital(describeWeeks(fetchedLate))} ${fetchedLate.length === 1 ? 'was' : 'were'} fetched after the season was over, ` +
        'so a name a team used and dropped is not on file.',
    );
    if (!store.marketWeeks(season).length) lacks('trade values', 'None were saved during the season, and today’s are not that season’s.');
  }

  const summary = { season, format: guillotine ? 'guillotine' : type, weeks };
  let placeOf = null;
  const outAfter = new Map();

  if (guillotine) {
    const history = ledger?.history ?? [];
    for (const { rosterId, week } of history) outAfter.set(rosterId, week);
    const unresolved = ledger?.unresolvedWeeks ?? [];
    const survivors = ledger?.survivors ?? [];
    if (!ledger) lacks('last team standing', 'No elimination ledger is on file.');
    else if (survivors.length !== 1) {
      lacks('last team standing', `The last ledger on file, through week ${ledger.throughWeek}, still has ${survivors.length} teams in it.`);
    }
    if (!ledger) lacks('chop order', 'No elimination ledger is on file.');
    else if (unresolved.length) lacks('chop order', `Who was chopped in ${describeWeeks(unresolved)} is not settled.`);
    summary.lastTeamStanding = survivors.length === 1 ? ref(survivors[0].rosterId) : null;
    summary.chopOrder = ledger ? history.map(({ week, rosterId }) => ({ week, ...ref(rosterId) })) : null;
    const oneAWeek = new Set(history.map(({ week }) => week)).size === history.length;
    if (summary.lastTeamStanding && !unresolved.length && oneAWeek) {
      placeOf = new Map([survivors[0], ...[...history].reverse()].map(({ rosterId }, index) => [rosterId, index + 1]));
    }
  } else {
    const title = titleGame({ league, brackets, start, resultOf });
    if (title.why) lacks('champion', title.why);
    summary.champion = title.why ? null : ref(title.winner);
    summary.runnerUp = title.why ? null : ref(title.loser);

    const inBracket = new Set((brackets?.winners ?? []).flatMap(({ slots }) => slots.map(({ rosterId }) => rosterId)).filter(Number.isInteger));
    summary.playoffTeams =
      inBracket.size && !start.none
        ? [...inBracket].sort((a, b) => a - b).map(ref)
        : lacks('playoff teams', start.none ? 'This league has no playoffs.' : 'No playoff bracket is on file.');

    const records = regularSeasonRecords({ league, lastScoredWeek, start, snapshots, results, rawWeeks });
    summary.standings = null;
    if (records.why) lacks('standings', records.why);
    else {
      const seeded = league
        ? seedsByWinsThenPointsFor(league)
        : (rawWeeks.at(-1)?.provider ?? DEFAULT_PROVIDER) === DEFAULT_PROVIDER;
      if (!seeded) lacks('places', 'How this league breaks a tie in the standings is not known, so no place is given.');
      const rows = seeded ? seededTeams(records.rows) : [...records.rows].sort((a, b) => a.rosterId - b.rosterId);
      const level = (a, b) => winScore(a) === winScore(b) && a.seasonPointsFor === b.seasonPointsFor;
      const place = (row) => rows.findIndex((other) => level(other, row)) + 1;
      if (seeded) placeOf = new Map(rows.map((row) => [row.rosterId, place(row)]));
      summary.standings = rows.map((row) => ({
        ...(seeded ? { place: place(row) } : {}),
        ...ref(row.rosterId),
        record: formatRecord(row.record),
        pointsFor: round2(row.seasonPointsFor),
      }));
    }
  }

  const extremes = findExtremes({ results, ref, guillotine, outAfter });
  if (!extremes.highestScore) lacks('highest score', 'No settled week on file has a score.');
  if (!guillotine && !extremes.closestGame) lacks('biggest blowout and closest game', 'No settled week on file has a game.');
  summary.extremes = { complete: weeks.missing.length === 0, ...extremes };

  // The publication's own record.
  const opening = openingRanking({ store, season });
  const against = opening.why ? null : openingAgainstFinish({ opening, identity, placeOf, ref });
  if (opening.noneRecorded && wasFetchedLate) lacks('rankings', 'None were recorded: the season was fetched after it was over.');
  else if (opening.why) lacks('opening ranking', opening.why);
  else if (against.why) lacks('biggest riser and faller', against.why);
  else if (!against.biggestRiser && !against.biggestFaller) {
    lacks('biggest riser and faller', 'Every team finished where the opening ranking had it.');
  }
  const graded = gradeSeason({ store, season, resultOf, identity, ledger, ref });
  const anyGraded = graded.right + graded.wrong > 0;
  if (!graded.recorded) {
    lacks('predictions', wasFetchedLate ? 'None were recorded: the season was fetched after it was over.' : 'No prediction was recorded.');
  } else if (graded.ungradedWeeks.length) {
    lacks('predictions', `Those for ${describeWeeks(graded.ungradedWeeks)} are not counted: no settled result is on file.`);
  }
  if (graded.ungraded) lacks('predictions', `${graded.ungraded} could not be graded against ${graded.ungraded === 1 ? 'its' : 'their'} week.`);
  if (anyGraded) {
    const onlyChops = graded.chops === graded.right + graded.wrong;
    if (!graded.best) {
      lacks('best call', onlyChops ? 'A called chop has no score to judge it by.' : graded.right ? 'No right pick has a predicted score on file.' : 'No prediction was right.');
    }
    if (!graded.worst) lacks('worst call', onlyChops ? 'A called chop has no score to judge it by.' : 'No pick lost its game.');
  }
  summary.publication = {
    opening: opening.why ? null : { label: opening.label, biggestRiser: against.biggestRiser ?? null, biggestFaller: against.biggestFaller ?? null },
    predictions: anyGraded
      ? { right: graded.right, wrong: graded.wrong, bestCall: graded.best?.call ?? null, worstCall: graded.worst?.call ?? null }
      : null,
  };

  if (!guillotine) {
    const resolved = checkRivalries(rivalries, identity);
    // Named by its place in the list: what the file wrote for a team may be a manager's username.
    for (const index of new Set(resolved.problems.map((problem) => problem.index))) {
      lacks('rivalries', `Rivalry ${index + 1} in the list does not name two teams of this season, or repeats another.`);
    }
    summary.rivalries = resolved.rivalries.map(({ rosterIds }) => ({
      teams: rosterIds.map(ref),
      games: results.flatMap(({ week, analysis }) => {
        const points = meetingIn(analysis, rosterIds);
        return points ? [{ week, points }] : [];
      }),
    }));
  }
  summary.storylines = checkStorylineList(storylines, { where: season });
  return { ...summary, missing };
}

/** A summary as the command line prints it: one text per line. */
export function describeSeasonSummary(summary) {
  const lines = [];
  const row = (label, text) => lines.push(`  ${label.padEnd(18)} ${text}`);
  const { weeks, extremes, publication } = summary;
  const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

  lines.push(`The ${summary.season} season`);
  row('Weeks on file', `${weeks.onFile.length}${weeks.missing.length ? ` (not ${describeWeeks(weeks.missing)})` : ''}`);
  if (summary.champion) row('Champion', summary.champion.team);
  if (summary.runnerUp) row('Runner-up', summary.runnerUp.team);
  if (summary.lastTeamStanding) row('Last standing', summary.lastTeamStanding.team);
  if (summary.playoffTeams) row('Playoff teams', summary.playoffTeams.map(({ team }) => team).join(', '));

  if (extremes.highestScore) row('Highest score', `${extremes.highestScore.team}, ${extremes.highestScore.points} in week ${extremes.highestScore.week}`);
  const game = ({ week, margin, teams: [a, b] }) => `${a.team} ${a.points}, ${b.team} ${b.points} in week ${week} (by ${margin})`;
  if (extremes.biggestBlowout) row('Biggest blowout', game(extremes.biggestBlowout));
  if (extremes.closestGame) row('Closest game', game(extremes.closestGame));

  const { opening, predictions } = publication;
  const move = ({ team, opened, finished }) => `${team}, ranked ${opened} and finished ${finished}`;
  if (opening?.biggestRiser) row('Biggest riser', move(opening.biggestRiser));
  if (opening?.biggestFaller) row('Biggest faller', move(opening.biggestFaller));
  if (predictions) {
    row('Predictions', `${predictions.right} right, ${predictions.wrong} wrong`);
    const call = ({ week, picked, teams: [a, b] }) => `${picked.team} in week ${week}: ${a.team} ${a.points}, ${b.team} ${b.points}`;
    if (predictions.bestCall) row('Best call', call(predictions.bestCall));
    if (predictions.worstCall) row('Worst call', call(predictions.worstCall));
  }

  if (summary.standings) {
    lines.push('', 'Final regular-season standings');
    for (const { place, team, record, pointsFor } of summary.standings) {
      lines.push(`  ${place === undefined ? '' : `${String(place).padStart(2)}. `}${team}  ${record}  ${pointsFor} points`);
    }
  }
  if (summary.chopOrder?.length) {
    lines.push('', 'Chopped');
    for (const { week, team } of summary.chopOrder) lines.push(`  week ${week}: ${team}`);
  }
  if (summary.rivalries?.length) {
    lines.push('', 'Rivalries');
    for (const { teams: [a, b], games } of summary.rivalries) {
      const met = games.map(({ week, points }) => `week ${week}, ${points[0]} to ${points[1]}`).join('; ');
      lines.push(`  ${a.team} and ${b.team}: ${met || 'no meeting on file'}`);
    }
  }
  if (summary.storylines.length) lines.push('', `${count(summary.storylines.length, 'storyline')} from config/storylines.yml`);
  if (summary.missing.length) {
    lines.push('', 'Not known');
    for (const { fact, reason } of summary.missing) lines.push(`  - ${capital(fact)}: ${reason}`);
  }
  return lines;
}
