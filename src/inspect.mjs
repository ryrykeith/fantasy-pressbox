/**
 * One status report on a league, for `doctor` and for the website.
 *
 * It answers, from the history a league has saved and (when the caller has
 * asked the provider) the provider's live state: which league this is, what
 * format, which week it is, what was recorded for last week, whether last
 * week's predictions can be graded, and what this week still needs.
 *
 * The report is built from a store (src/storeCore.mjs), so it reads a league
 * folder's file store and a league file alike: the website hands
 * `createMemoryStore(storeDataFromLeagueFile(file))`. It makes no request and
 * reads no file. `live` is what the caller learned from the provider, if it
 * could ask; nothing here guesses when it could not.
 *
 * Browser-safe: nothing here imports from `node:`.
 */
import { storeDataFromLeagueFile } from './leagueFile.mjs';
import { checkRivalries, parseRivalryTable } from './rivalries.mjs';
import { createTeamIdentity } from './teamIdentity.mjs';
import { EDITIONS, RECORDABLE_TASKS, weeklyEditions } from './options.mjs';
import { getProvider, providerDisplayName } from './providers.mjs';
import { createMemoryStore } from './storeCore.mjs';
import { describeRankingEdition, describeWeeks, rankedAfterWeek, rankingGap } from './rankingGap.mjs';

/** Editions that file a called shot under predictions/. */
const PREDICTION_TASKS = ['preview', 'survival-preview'];
/** Season-long ranking editions and the ranking label each files under. */
const SEASON_LONG_LABELS = { 'preseason-rankings': 'preseason', postseason: 'final' };
/** Editions that file a ranking under `week-N` each week. */
const WEEKLY_RANKING_TASKS = ['rankings', 'survival-rankings'];

const asId = (value) => (value === null || value === undefined ? null : String(value));

/**
 * The league ID `year` is declared to have come from (config/seasons.yml,
 * league.seasonIds), or null. A provider that keeps a league's ID gives it a
 * new one only when the league is made again, so there a season with no line of
 * its own came from the ID of the next season that has one.
 */
function declaredIdFor({ provider, seasonIds, year }) {
  if (seasonIds[year]) return seasonIds[year];
  if (!year || !getProvider(provider).keepsLeagueId) return null;
  const later = Object.keys(seasonIds).filter((declared) => declared > year).sort();
  return later.length ? seasonIds[later[0]] : null;
}

/**
 * Every season on file with the league ID it came from: `{ season, leagueId,
 * from }`, oldest first. `from` is 'declared' (config/seasons.yml,
 * league.seasonIds), 'saved page' (an imported league page names its league),
 * 'current' (the league's ID now), 'kept' (the provider keeps a league's ID, so
 * every season came from it), or null with a null `leagueId` when nothing on
 * file says. Where each season has its own ID, the ID now is the current
 * season's only: `liveSeason` when the provider was asked, else the newest
 * season reported on or on file, unless a season as late is declared to have
 * come from another ID.
 */
function seasonsOnFile({ store, provider, leagueId, seasonIds, season, liveSeason }) {
  const saved = store.historySeasons();
  const newest = [...saved, ...(season ? [season] : [])].sort().pop() ?? null;
  const superseded = Object.keys(seasonIds).some((year) => year >= newest);
  const current = liveSeason ?? (superseded ? null : newest);
  return saved.map((year) => {
    if (seasonIds[year]) return { season: year, leagueId: seasonIds[year], from: 'declared' };
    const page = asId(store.loadImportedLeague(year)?.leagueId);
    if (page) return { season: year, leagueId: page, from: 'saved page' };
    if (leagueId && year === current) return { season: year, leagueId, from: 'current' };
    const kept = getProvider(provider).keepsLeagueId ? (declaredIdFor({ provider, seasonIds, year }) ?? leagueId) : null;
    if (kept) return { season: year, leagueId: kept, from: 'kept' };
    return { season: year, leagueId: null, from: null };
  });
}

/** The week number an active week is reported for, or null. */
const isWeek = (value) => Number.isInteger(value) && value > 0;

/**
 * Whether the league is best ball (docs/best-ball.md): what the provider says
 * now, else the newest saved week that says. Null when neither does: weeks saved
 * by 0.5.0 and earlier do not, and nothing here takes that for a no.
 */
function bestBallOf(liveLeague, snapshots) {
  const said = [liveLeague, ...snapshots.map((snapshot) => snapshot.league).reverse()].map((league) => league?.bestBall);
  return said.find((value) => typeof value === 'boolean') ?? null;
}

/**
 * What was recorded for one edition and week: whether, when, from what, by
 * whom. `writtenBy` is null for a reply filed before editions carried it, and
 * `fullReply` says whether the whole reply was kept or only its tail.
 */
function recordedEdition({ store, season, task, week, label = null }) {
  let entry;
  if (PREDICTION_TASKS.includes(task)) {
    const saved = store.loadPredictions(season, week);
    entry = saved?.predictions?.length ? { recordedAt: saved.savedAt ?? null } : null;
  } else {
    const saved = store.loadRankings(season, label ?? `week-${week}`);
    entry = saved?.rankings?.length ? { recordedAt: saved.publishedAt ?? null } : null;
  }
  const reply = store.loadEdition(season, week ?? 0, task);
  return {
    task,
    week,
    recorded: Boolean(entry),
    recordedAt: entry ? (reply?.savedAt ?? entry.recordedAt) : null,
    from: entry ? (reply?.from ?? null) : null,
    writtenBy: entry ? (reply?.writtenBy ?? null) : null,
    fullReply: entry ? Boolean(reply) : false,
  };
}

/**
 * The newest ranking recorded at or before `week`, and every completed week
 * since it with no ranking: the weeks the next ranking's arrows will span
 * without having ranked. Checking only last week would miss a week skipped
 * before it. With nothing recorded, every completed week is listed.
 *
 * → `{ task, newest: { label, week } | null, missingWeeks }`, or null when
 *   the format has no weekly ranking edition.
 */
function rankingHistory({ store, season, week, ordered }) {
  const task = WEEKLY_RANKING_TASKS.find((name) => ordered.includes(name));
  if (!task) return null;
  const saved = store.loadPreviousRankings(season, week + 1);
  const newest = saved?.rankings?.length ? saved : null;
  const from = rankedAfterWeek(newest) ?? 0;
  const gap = rankingGap({ week: from }, week);
  return {
    task,
    newest: newest ? { label: newest.label ?? null, week: from } : null,
    missingWeeks: gap ? gap.skippedWeeks : [],
  };
}

/** Can week `week`'s predictions be graded from what is saved? `reason` says why not. */
function gradability({ store, season, week }) {
  if (!week) return { gradable: false, reason: 'there is no earlier week to grade' };
  const saved = store.loadPredictions(season, week);
  if (!saved?.predictions?.length) return { gradable: false, reason: `no predictions were recorded for week ${week}` };
  const snapshot = store.loadSnapshot(season, week);
  if (!snapshot) {
    return { gradable: false, reason: `week ${week} has not been captured, so there are no scores to grade against` };
  }
  if (snapshot.multiWeekMatchup) {
    return { gradable: false, reason: `week ${week}'s matchup period spans several weeks, so it has no single score` };
  }
  if (snapshot.settled !== true) return { gradable: false, reason: `week ${week} is not settled yet` };
  return { gradable: true, reason: null };
}

/**
 * The recaps whose reply is saved, by week: `{ task, saved: [{ week, savedAt,
 * from, writtenBy }] }`, `task` being the recap of the league's format. A recap
 * files no block, so `coverage` (what was recorded) never lists one.
 */
function savedRecaps({ store, season, formatType }) {
  const task = formatType === 'guillotine' ? 'chop-recap' : 'recap';
  const saved = (season ? store.savedEditionWeeks(season, task) : []).map((week) => {
    const reply = store.loadEdition(season, week, task);
    return { week, savedAt: reply?.savedAt ?? null, from: reply?.from ?? null, writtenBy: reply?.writtenBy ?? null };
  });
  return { task, saved };
}

/**
 * The report.
 *
 * @param store          a file store or memory store
 * @param provider       'sleeper' or 'espn' — what the folder or file declares
 * @param leagueId       the league ID the folder or file declares
 * @param seasonIds      the league ID each other season came from, `{ '<season>': '<league ID>' }`
 *                       (config/seasons.yml, league.seasonIds)
 * @param season         the season to report on; null when none is known
 * @param declaredFormat the declared format type (LEAGUE_FORMAT, settings.format), or null
 * @param displayName    the declared display name, or null
 * @param weekOverride   a declared week (FANTASY_WEEK, settings.week), or null
 * @param espnRoute      'import' or 'fetch' for an ESPN league, else null
 * @param live           `{ league, week, source }` from the provider and resolveWeek
 *                       when it could be asked; null offline and on ESPN's import route
 * @param rivalries      the declared rivalries (parseRivalries), as written
 * @param teams          the league's teams now, `[{ rosterId, name, manager }]`,
 *                       when the caller has them; else the latest saved week's
 *
 * → `{ league, format, season, seasons, week, espn, lastWeek, missingWeeks, coverage, seasonLong, recaps, rankings, gradable, thisWeek, rivalries, problems }`
 *   `recaps` is `{ task, saved }`, the recaps whose reply is saved (savedRecaps).
 *   `seasons` lists every season on file with its league ID (seasonsOnFile).
 *   `rankings` is `{ task, newest, missingWeeks }` (rankingHistory), or null
 *   without a completed week or a weekly ranking edition for the format.
 *   `league.bestBall` is true, false, or null when it is not known. It is a
 *   field of the league and not of `format`, as it is everywhere else.
 *   `rivalries` is `{ declared, checked, unresolved }`: `checked` is false
 *   when no team list was known (nothing is saved yet), and `unresolved`
 *   lists each rivalry that no longer resolves to a team, `{ index, code,
 *   message }` — never with its name or note.
 */
export function inspectLeague({
  store,
  provider = 'sleeper',
  leagueId = null,
  seasonIds = {},
  season = null,
  declaredFormat = null,
  displayName = null,
  weekOverride = null,
  espnRoute = null,
  live = null,
  rivalries = [],
  teams = null,
}) {
  const seasonName = asId(season ?? live?.league?.season);
  const snapshots = seasonName ? store.loadSnapshotsThrough(seasonName, Number.POSITIVE_INFINITY) : [];
  const latest = snapshots.length ? snapshots[snapshots.length - 1] : null;
  const problems = [];

  const importRoute = provider === 'espn' && espnRoute !== 'fetch';
  // Saved pages are the provider's to read: only the registry names one.
  const importer = importRoute ? getProvider(provider) : null;
  const pages = importer && seasonName ? importer.readSavedPages({ store, season: seasonName }) : null;

  // Which league. The folder decides it, so a provider (or a saved page) that
  // names another is a mismatch, never quietly followed. An earlier season is
  // held to the ID it is declared to have come from.
  const currentId = asId(leagueId);
  const liveSeason = asId(live?.league?.season);
  for (const [actual, from, year] of [
    [asId(live?.league?.id), 'the provider', liveSeason ?? seasonName],
    [asId(pages?.league?.leagueId), 'the saved league page', seasonName],
  ]) {
    const declaredId = declaredIdFor({ provider, seasonIds, year });
    const expectedId = declaredId ?? currentId;
    if (expectedId && actual && actual !== expectedId) {
      problems.push({
        code: 'league-mismatch',
        message: declaredId
          ? `Season ${year} is declared as league ${expectedId}, but ${from} reports league ${actual}.`
          : `This is league ${expectedId}, but ${from} reports league ${actual}. A folder or file holds one league.`,
      });
    }
  }

  const name =
    live?.league?.name
      ? { value: live.league.name, from: 'the provider' }
      : latest?.league?.name
        ? { value: latest.league.name, from: 'the latest snapshot' }
        : displayName
          ? { value: displayName, from: 'the declared display name' }
          : { value: null, from: null };

  const detected = live?.league?.format?.detectedType ?? latest?.league?.detectedFormat ?? null;
  const declared = declaredFormat ?? null;
  const formatType = declared ?? live?.league?.format?.type ?? detected ?? null;
  const format = {
    declared,
    detected,
    effective: formatType,
    winner: declared ? 'declared' : formatType ? 'detected' : null,
  };

  // Which week. Never a guess: a declared week, the provider's live answer,
  // the latest saved pages (ESPN import), or the last week captured — each
  // marked for what it is. `live` is true only for the provider's own answer.
  let week = null;
  if (isWeek(weekOverride)) {
    week = { number: weekOverride, live: false, source: 'declared', capturedAt: null };
  } else if (isWeek(live?.week)) {
    week = { number: live.week, live: true, source: live.source ?? 'the provider', capturedAt: null };
  } else if (importRoute) {
    const number = seasonName ? importer.readSavedPagesWeek({ store, season: seasonName }) : null;
    if (isWeek(number)) {
      week = { number, live: false, source: 'saved pages', capturedAt: pages?.league?.importedAt ?? null };
    }
  } else if (latest && isWeek(latest.week)) {
    week = { number: latest.week, live: false, source: 'last captured', capturedAt: latest.savedAt ?? null };
  }

  let espn = null;
  if (importRoute) {
    espn = {
      route: 'import',
      leaguePage: pages?.league ?? null,
      weeks: pages?.weeks ?? [],
      latestPeriod: pages?.latestPeriod ?? null,
      stale: Boolean(pages?.stale),
      imported: Boolean(pages?.league || pages?.weeks.length),
    };
    if (!espn.imported) {
      problems.push({ code: 'nothing-imported', message: 'Nothing has been imported yet: there are no saved ESPN pages.' });
    }
    if (espn.stale) {
      problems.push({
        code: 'stale-league-page',
        message:
          `The saved league page is from scoring period ${pages.league.period}, behind the latest saved page ` +
          `(scoring period ${pages.latestPeriod}). Import the league page again.`,
      });
    }
  } else if (provider === 'espn') {
    espn = { route: 'fetch' };
  }
  if (!week && !(importRoute && !espn.imported)) {
    problems.push({ code: 'no-week', message: 'No week has been captured yet, and no live state was available.' });
  }

  // Coverage and next steps need a season and a week; without them there is
  // nothing true to say, so the lists are empty rather than guessed.
  const lastWeek = week && week.number > 1 ? week.number - 1 : null;
  const recordable = EDITIONS.filter(
    (edition) => edition.recordable && (!formatType || edition.formats.includes(formatType)),
  ).map((edition) => edition.name);
  const ordered = RECORDABLE_TASKS.filter((task) => recordable.includes(task));

  const coverage = [];
  if (seasonName && lastWeek) {
    for (const task of ordered) {
      if (task in SEASON_LONG_LABELS) continue;
      coverage.push(recordedEdition({ store, season: seasonName, task, week: lastWeek }));
    }
  }
  const seasonLong = [];
  if (seasonName) {
    for (const [task, label] of Object.entries(SEASON_LONG_LABELS)) {
      if (!ordered.includes(task)) continue;
      seasonLong.push(recordedEdition({ store, season: seasonName, task, week: 0, label }));
    }
  }

  const rankings = seasonName && lastWeek ? rankingHistory({ store, season: seasonName, week: week.number, ordered }) : null;

  const gradable = seasonName ? gradability({ store, season: seasonName, week: lastWeek }) : { gradable: false, reason: 'no season is known' };

  // Completed weeks with no settled snapshot on disk: coverage that began
  // mid-season, or a week that was skipped. Offline, so it reads the
  // snapshot's own `settled` flag; one written before the flag counts as kept.
  const missingWeeks = [];
  if (seasonName && lastWeek) {
    for (let number = 1; number <= lastWeek; number += 1) {
      const saved = store.loadSnapshot(seasonName, number);
      if (!saved || saved.settled === false) missingWeeks.push(number);
    }
  }

  const missing = [];
  if (seasonName && week) {
    for (const { task, when, recordable: isRecordable } of weeklyEditions(formatType)) {
      if (!isRecordable) continue;
      if (!recordedEdition({ store, season: seasonName, task, week: week.number }).recorded) {
        missing.push({ task, when });
      }
    }
  }

  // A rivalry is declared by team name or roster id; a team that left the
  // league, or a name that was misspelt, is reported rather than dropped.
  const knownTeams = teams ?? latest?.teams ?? null;
  const rivalryReport = { declared: rivalries.length, checked: false, unresolved: [] };
  if (rivalries.length && knownTeams?.length) {
    const identity = createTeamIdentity({
      teams: knownTeams,
      history: seasonName ? store.loadTeamNameHistory(seasonName) : [],
    });
    rivalryReport.checked = true;
    rivalryReport.unresolved = checkRivalries(rivalries, identity).problems.map(({ index, code, message }) => ({ index, code, message }));
    for (const { code, message } of rivalryReport.unresolved) problems.push({ code: `rivalry-${code}`, message });
  }

  return {
    league: { provider, id: currentId, name: name.value, nameFrom: name.from, bestBall: bestBallOf(live?.league, snapshots) },
    format,
    season: seasonName,
    seasons: seasonsOnFile({ store, provider, leagueId: currentId, seasonIds, season: seasonName, liveSeason }),
    week,
    espn,
    lastWeek,
    missingWeeks,
    coverage,
    seasonLong,
    recaps: savedRecaps({ store, season: seasonName, formatType }),
    rankings,
    gradable,
    thisWeek: { week: week?.number ?? null, missing },
    rivalries: rivalryReport,
    problems,
  };
}

/** `2026-10-12T18:00:00Z` → `2026-10-12`, or the text unchanged when it is not a date. */
const dateOf = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : iso);

/**
 * The commands that save missing weeks and a reply. Spelled out here, not
 * taken from src/welcome.mjs: this module is part of core, which reads no
 * process or node: modules (tests/core-purity.test.mjs).
 */
const CATCH_UP_COMMAND = 'fantasy-pressbox catch-up';
const RECORD_COMMAND = 'fantasy-pressbox record <file>';

const row = (label, text) => `  ${label.padEnd(18)} ${text}`;
const CONTINUED = ' '.repeat(21);

/** "week 3" or "scoring period 5". */
const period = (p) => (p === null ? 'unknown' : `scoring period ${p}`);

/**
 * The report as the lines doctor prints, in sections so a caller can print
 * only some of them (doctor keeps its own League, Teams and Format lines):
 * `{ league, format, seasons, week, espn, coverage, recaps, rivalries, next }`, each a list of lines. A
 * section with nothing to say is an empty list.
 */
export function describeInspection(report) {
  const { league, format, week, espn, lastWeek, missingWeeks, coverage, seasonLong, rankings, gradable, thisWeek } = report;

  const leagueLines = [
    row('League', `${league.name ?? 'name not known'}${league.nameFrom ? ` (from ${league.nameFrom})` : ''}, ${league.provider} ${league.id ?? 'no ID'}`),
  ];

  const formatLines = [
    row(
      'Format',
      `declared ${format.declared ?? 'none'}, detected ${format.detected ?? 'not known offline'}` +
        (format.winner ? ` — ${format.winner} wins` : '') +
        (league.bestBall ? '; best ball' : ''),
    ),
  ];

  const howKnown = {
    declared: ' (declared)',
    'saved page': ' (from the saved league page)',
    current: ' (the ID now)',
    kept: ` (${providerDisplayName(league.provider)} keeps one ID)`,
  };
  const seasonLines = report.seasons.map(({ season, leagueId, from }, index) => {
    const text = `${season}: ${leagueId ? `league ${leagueId}${howKnown[from]}` : 'league ID not known'}`;
    return index === 0 ? row('Seasons on file', text) : `${CONTINUED}${text}`;
  });

  const weekLines = [];
  if (week) {
    if (week.live) weekLines.push(row('Current week', `${week.number} (from ${week.source})`));
    else if (week.source === 'declared') weekLines.push(row('Current week', `${week.number} (declared, not live)`));
    else if (week.source === 'saved pages') {
      weekLines.push(
        row('Current week', `${week.number} (from the saved pages, not live` +
          `${week.capturedAt ? `; league page imported ${dateOf(week.capturedAt)}` : ''})`),
      );
    } else {
      weekLines.push(
        row('Last captured', `week ${week.number}${week.capturedAt ? `, ${dateOf(week.capturedAt)}` : ''} (not live)`),
      );
    }
  } else {
    weekLines.push(row('Current week', 'not known: nothing captured and no live state'));
  }

  const espnLines = [];
  if (espn?.route === 'import') {
    espnLines.push(
      row(
        'Saved pages',
        espn.imported
          ? `league page ${espn.leaguePage ? period(espn.leaguePage.period) : 'not imported'}` +
              `${espn.stale ? ` ✗ behind the latest saved page (${period(espn.latestPeriod)})` : ''}; ` +
              `weeks ${espn.weeks.length ? espn.weeks.map((w) => w.week).join(', ') : 'none yet'}`
          : 'nothing imported yet',
      ),
    );
  }

  const coverageLines = [];
  if (lastWeek) {
    coverageLines.push(row('Last week', `week ${lastWeek}`));
    if (!coverage.length) coverageLines.push(`${CONTINUED}no recordable edition for this format`);
    for (const entry of coverage) {
      const by = entry.writtenBy ? ` by ${entry.writtenBy.surface} ${entry.writtenBy.version}` : '';
      const how = entry.from ? ` (${entry.from})` : '';
      coverageLines.push(
        `${CONTINUED}${entry.task.padEnd(18)} ` +
          (entry.recorded
            ? `recorded${entry.recordedAt ? ` ${dateOf(entry.recordedAt)}` : ''}${by}${how}`
            : 'not recorded'),
      );
    }
    for (const entry of seasonLong) {
      coverageLines.push(
        `${CONTINUED}${entry.task.padEnd(18)} ${entry.recorded ? `recorded${entry.recordedAt ? ` ${dateOf(entry.recordedAt)}` : ''}` : 'not recorded'} (season-long)`,
      );
    }
    if (rankings) {
      coverageLines.push(
        row(
          'Rankings',
          `${rankings.newest ? `newest recorded is ${describeRankingEdition(rankings.newest.week)}` : 'none recorded yet'}; ` +
            (rankings.missingWeeks.length
              ? `✗ none recorded for ${describeWeeks(rankings.missingWeeks)}; run \`${CATCH_UP_COMMAND}\` to build them`
              : 'none missing since'),
        ),
      );
    }
    coverageLines.push(
      row('Grading', gradable.gradable ? `week ${lastWeek}'s predictions can be graded` : `cannot grade: ${gradable.reason}`),
    );
  }

  // Which recaps are kept, once there is a finished week to recap.
  const recapLines = [];
  const { recaps } = report;
  if (recaps.saved.length) recapLines.push(row('Saved recaps', describeWeeks(recaps.saved.map((recap) => recap.week))));
  else if (lastWeek) recapLines.push(row('Saved recaps', `none yet; \`${RECORD_COMMAND} --task ${recaps.task}\` saves one`));

  const nextLines = [];
  if (missingWeeks.length) {
    nextLines.push(
      row(
        'Weeks not saved',
        `${describeWeeks(missingWeeks)} ${missingWeeks.length === 1 ? 'is' : 'are'} not on disk; ` +
          `run \`${CATCH_UP_COMMAND}\` to save every completed week`,
      ),
    );
  }
  if (thisWeek.week) {
    nextLines.push(
      row(
        'Not yet recorded',
        thisWeek.missing.length
          ? `week ${thisWeek.week}: ${thisWeek.missing.map((m) => m.task).join(', ')}`
          : `week ${thisWeek.week}: nothing — every recordable edition is filed`,
      ),
    );
  }

  // Nothing declared, nothing to say. Declared but unchecked says so rather
  // than implying every rivalry resolved.
  const rivalryLines = [];
  const { rivalries } = report;
  if (rivalries.declared) {
    const count = `${rivalries.declared} declared`;
    if (!rivalries.checked) rivalryLines.push(row('Rivalries', `${count}; not checked yet: no team list is saved`));
    else if (!rivalries.unresolved.length) rivalryLines.push(row('Rivalries', `${count}, every one resolves to a team`));
    else {
      rivalryLines.push(row('Rivalries', `${count}, ${rivalries.unresolved.length} no longer resolve`));
      for (const { message } of rivalries.unresolved) rivalryLines.push(`${CONTINUED}✗ ${message}`);
    }
  }

  return {
    league: leagueLines,
    format: formatLines,
    seasons: seasonLines,
    week: weekLines,
    espn: espnLines,
    coverage: coverageLines,
    recaps: recapLines,
    rivalries: rivalryLines,
    next: nextLines,
  };
}

/**
 * The report for a parsed league file (parseLeagueFile). The season is the
 * file's declared one, else its latest season of history; the file says
 * nothing live, so `live` is whatever the caller learned from the provider.
 */
export function inspectLeagueFile(file, { live = null } = {}) {
  const { settings, league } = file;
  const seasons = Object.keys(file.seasons).sort();
  return inspectLeague({
    store: createMemoryStore(storeDataFromLeagueFile(file)),
    provider: league.provider,
    leagueId: league.leagueId,
    seasonIds: league.seasonIds,
    season: settings.season ?? seasons[seasons.length - 1] ?? null,
    declaredFormat: settings.format,
    displayName: settings.displayName,
    weekOverride: settings.week,
    espnRoute: league.provider === 'espn' ? (settings.espnRoute ?? 'import') : null,
    live,
    rivalries: parseRivalryTable(settings.declared.rivalries),
  });
}
