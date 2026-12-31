/**
 * The steps of an edition, shared by every surface that builds one.
 *
 *   prepareEdition — refuse what this league cannot have, open the league,
 *                    resolve the week, capture it, and build the context and
 *                    the prompt.
 *   recordEdition  — save a finished reply, and file its machine-readable tail
 *                    when it has one, so a later edition can grade a
 *                    prediction or show movement.
 *
 * The command line (src/cli.mjs) calls these and does only what is its own:
 * finding the league folder, writing files, and the optional AI call. The
 * website calls the same functions, so the two build the same prompt from the
 * same league by construction.
 *
 * Browser-safe: nothing here, or in anything it imports, reads from `node:`
 * (tests/options.test.mjs walks the imports to check). The store, the shipped
 * assets and the league's prospect board are passed in.
 */
import { providerDisplayName, providerOf, getProvider } from './providers.mjs';
import {
  UNDETECTABLE_LEAGUE,
  describeOverriddenGuillotine,
  hasFutureDraftCapital,
  refuseEditionWithoutCapability,
} from './format.mjs';
import {
  captureEarlierWeeks,
  captureWeek,
  contingentBackups,
  nflTeamsOnBye,
  openLeague,
  readAvailability,
  readByeExposure,
  readLeagueAsOf,
  readLeagueHistory,
  readMarketValues,
  readMarketValuesAsOf,
  readPickCapital,
  readProjectedRoles,
  readRosterWindow,
  readSavedWeek,
  readStarterValues,
  readStrength,
  readTradedPicksAsOf,
  readTransactions,
  resolveWeek,
  settledWeeks,
  snapshotInFormat,
} from './pipeline.mjs';
import { CARD_TASKS, buildCardFacts } from './cardFacts.mjs';
import { FUTURE_STOCK_TASK, refuseFutureStock } from './futureStock.mjs';
import { FIVE_YEAR_PLAN_TASK, refuseFiveYearPlan, refuseWithoutTeam, resolvePlanTeam } from './fiveYearPlan.mjs';
import { buildFiveYearPlan } from './analysis/fiveYearPlan.mjs';
import { bracketResults, bracketWeek } from './analysis/bracket.mjs';
import { lastPlaceBattle, settlesByTotalPoints } from './analysis/lastPlaceBattle.mjs';
import { losersBracketAdvances, movedTheOtherWay } from './analysis/lastPlaceGame.mjs';
import { movedPlayerIds } from './analysis/availability.mjs';
import { likelyToCount } from './analysis/likelyToCount.mjs';
import { wasBestBall, withAwardRosterIds, withBestLineupSoFar, withoutLineupJudgements } from './analysis/week.mjs';
import { unreadableStatsWarning } from './analysis/starterValue.mjs';
import { backedUpStarterIds } from './tradeFit.mjs';
import { normalizeFutureDraftCapital } from './league/draftCapital.mjs';
import {
  TASKS,
  RANKING_TASKS,
  STRENGTH_TASKS,
  RIVALRY_TASKS,
  ELIMINATION_ONLY_TASKS,
  TRANSACTION_TASKS,
  buildContext,
  buildPrompt,
  describePlayer,
  hasShortLayout,
} from './promptContext.mjs';
import { tradedPicksOf, tradedPicksProjectionNote } from './tradePicks.mjs';
import { findJsonBlock, splitPosts } from './validate.mjs';
import { gradePredictions, withMovement, movementLabel } from './rankingGrades.mjs';
import { createTeamIdentity, attachRosterIds, presentPreviousRankings, describeUnresolved } from './teamIdentity.mjs';
import { LAST_SEASON_TASKS, readLastSeason } from './lastSeason.mjs';
import { describeVoiceInPrompt } from './voice.mjs';
import { describeRankingEdition, describeWeeks, rankedInEarlierSeason, rankingGap, withQuotability } from './rankingGap.mjs';
import { AS_OF_TASKS, analysisAsOf, isPastWeek, namesAsOfWeek } from './asOfWeek.mjs';
import { resolveRivalries } from './rivalries.mjs';
import { headToHead, readSavedSeasons } from './analysis/rivalry.mjs';
import { missingWeeksIn } from './analysis/weekCoverage.mjs';
import { TANK_WATCH_TASK, refuseTankWatch, resolveTankWatchStartWeek } from './tankWatch.mjs';
import { OPTIONS, chosenValue, editionNamed, optionNamed, quotedValues } from './options.mjs';
import {
  ESPN_ROUTE_KEY,
  resolveAgeCurves,
  resolveProjectionSplitShare,
  resolveTradeBlend,
  withRankEmojiMode,
} from './settings.mjs';

/** How a refusal names a command to run instead. The CLI passes its own, with the program in front. */
const bareCommand = (name) => name;

/** A log that prints nothing, for a caller that passes none. */
const SILENT = Object.freeze({ say() {}, warn() {} });

/**
 * What replaces each ordinary edition for a guillotine league.
 *
 * These ship one at a time, so the refusal below asks TASKS whether the
 * replacement it is about to name actually exists rather than carrying its own
 * claim about it. That way the message corrects itself the week a replacement
 * lands, instead of going stale and sending someone to a command that is not
 * there — or, worse, telling them to paste a prompt that has already shipped.
 */
const GUILLOTINE_EDITION_FOR = {
  preview: 'survival-preview',
  recap: 'chop-recap',
  rankings: 'survival-rankings',
};

/**
 * Every ordinary edition a guillotine league cannot run, and why not.
 *
 * This map is the list — a task named here is refused, a task not named here
 * is allowed — and GUILLOTINE_EDITION_FOR above says which of them has a
 * guillotine replacement to be sent to. Keeping the reason and the membership
 * in one place is what stops a task being refused with no explanation, or
 * explained and never refused.
 *
 * The reasons are genuinely different and a single message covering all of
 * them would be vague about every one. `preview`/`recap` are about a game
 * nobody played. The three ranking editions each assume a field that does not
 * shrink — and the last two of those used to be refused for free, because
 * `resolveRankingWeights` threw for a format with no weight set and every
 * ranking edition asks for one. Shipping `weights.guillotine` turned that loud
 * failure into a silent success for them, so they are named here instead: the
 * refusal is now a decision rather than a side effect of a missing config key.
 */
const GUILLOTINE_REFUSAL_BECAUSE = {
  preview:
    'there are no head-to-head matchups, so there is nothing to preview — every team just ' +
    'scores on its own each week and the lowest is eliminated',
  recap:
    'there are no head-to-head matchups, so there is nothing to recap — every team just ' +
    'scores on its own each week and the lowest is eliminated',
  rankings:
    'a power ranking here is a ranking of the teams still alive, judged on the floor that ' +
    'keeps them alive — not on the asset quality the ordinary edition weighs',
  'preseason-rankings':
    'this format is ranked on a weekly floor, bye exposure and FAAB ammunition, none of which ' +
    'exists before a single week has been played',
  postseason:
    'there is no postseason in this format — the season ends the week one team is left, and ' +
    'the last survival ranking is the final word',
};

/**
 * The other direction: which ordinary edition a guillotine-only one replaces.
 *
 * Derived from GUILLOTINE_EDITION_FOR rather than written out a second time,
 * so the two guards below can never name different commands for the same
 * pair — `refuseOrdinaryEditionInGuillotineLeague` sends a guillotine league
 * one way, `refuseSurvivalEditionWithoutEliminations` sends everyone else back.
 */
const ORDINARY_EDITION_FOR = Object.fromEntries(
  Object.entries(GUILLOTINE_EDITION_FOR).map(([ordinary, guillotine]) => [guillotine, ordinary]),
);

/**
 * Refuses an ordinary edition for a guillotine league.
 *
 * Runs twice in prepareEdition, like refuseTankWatch: on the declared format
 * before the provider is contacted, and on the resolved one (`formatType`)
 * once the league is open, before a week is captured or a file written. With
 * nothing declared the first run refuses nothing: the league has not been
 * asked yet. buildPrompt in src/promptContext.mjs checks the resolved format
 * again, in case some other caller reaches it without going through here.
 *
 * `commandFor(name)` is how the message names a command to run instead.
 */
export function refuseOrdinaryEditionInGuillotineLeague(
  config,
  task,
  { commandFor = bareCommand, formatType = config.leagueFormat } = {},
) {
  if (formatType !== 'guillotine') return;

  const because = GUILLOTINE_REFUSAL_BECAUSE[task];
  if (!because) return;

  // A refused edition either has a guillotine replacement to be sent to, or it
  // has none at all. The only ones with none are ranking editions, so the
  // ranking this format does have is what they point at — read off the map
  // rather than written out, so renaming the command renames the advice.
  const replacement = GUILLOTINE_EDITION_FOR[task];

  throw new Error(
    `This is a guillotine league: ${because}.\n\n` +
      (!replacement
        ? `There is no guillotine \`${task}\` edition. The ranking this format does have is ` +
          `\`${GUILLOTINE_EDITION_FOR.rankings}\`, written about a week that has been played: ` +
          `${commandFor(GUILLOTINE_EDITION_FOR.rankings)}`
        : TASKS.includes(replacement)
          ? `Run \`${replacement}\` instead: ${commandFor(replacement)}`
          : `Guillotine leagues get a \`${replacement}\` edition instead of \`${task}\`, but it has not ` +
            'shipped yet. Track it in the PRD under "Guillotine chopped league coverage" → "Guillotine editions".'),
  );
}

/**
 * Refuses an elimination-shaped edition in a league where nobody is eliminated.
 *
 * The mirror of the guard above, run at the same two points: guillotine is the
 * only format anyone is chopped out of, so any other declared or resolved
 * format is refused. With nothing declared the first run lets it through, and
 * the resolved format settles it.
 *
 * Covers every edition ELIMINATION_ONLY_TASKS names — the forward-looking
 * survival preview, the backward-looking chop recap and the survival
 * rankings — with one message, naming whichever ordinary edition
 * (ORDINARY_EDITION_FOR) actually replaces the one that was asked for.
 */
export function refuseSurvivalEditionWithoutEliminations(
  config,
  task,
  { commandFor = bareCommand, formatType = config.leagueFormat } = {},
) {
  if (!ELIMINATION_ONLY_TASKS.includes(task) || !formatType || formatType === 'guillotine') return;
  const replacement = ORDINARY_EDITION_FOR[task] ?? 'preview';
  throw new Error(
    `\`${task}\` is a guillotine edition: nobody is eliminated during the season in this league ` +
      '— every team plays all the way to the end.\n\n' +
      `Run \`${replacement}\` instead: ${commandFor(replacement)}\n\n` +
      'If this really is a guillotine league, say so with LEAGUE_FORMAT=guillotine in .env: ' +
      `${UNDETECTABLE_LEAGUE} looks like an ordinary one, so it has to be declared.`,
  );
}

/** "4 and 5", "4, 5 and 6". */
function listWeeks(weeks) {
  return weeks.length > 1 ? `${weeks.slice(0, -1).join(', ')} and ${weeks.at(-1)}` : String(weeks[0]);
}

/**
 * Why a week inside a matchup period of more than one NFL week has no score
 * to report, or null for any other week. `captured` is captureWeek output,
 * which carries `multiWeekMatchup` only for such a week (ESPN only).
 */
export function describeMultiWeekMatchup(captured, week) {
  const period = captured?.multiWeekMatchup;
  if (!period) return null;
  return (
    `Week ${week} is part of ESPN matchup period ${period.matchupPeriod}, which covers NFL weeks ` +
    `${listWeeks(period.weeks)}. Its matchups are scored across more than one NFL week, so no single ` +
    "week's score exists, and none is made up by splitting or summing the period."
  );
}

/**
 * Refuses an edition that reads the captured week's analysis — its scores,
 * pairings and awards — for a week with no single week's score. captureWeek
 * saves no analysis for such a week rather than one of zeros
 * (docs/plans/espn-football.md, decision 12).
 */
export function refuseMultiWeekMatchup(captured, { week, edition }) {
  const reason = describeMultiWeekMatchup(captured, week);
  if (!reason) return;
  throw new Error(
    `${reason}\n\n` +
      `\`${edition}\` needs that week's scores, so nothing was built. Matchup periods over more than ` +
      'one NFL week are not covered in this version.',
  );
}

/**
 * The playoff bracket for a preview's week (src/analysis/bracket.mjs), or null
 * when there is none to ask about: a provider that reads no bracket (ESPN), a
 * week before the playoffs, or a league that does not say when they start.
 * A playoff week whose bracket cannot be worked out is `{ unavailable }`,
 * which the context reports rather than leaves silent. `lastPlace` is
 * config.lastPlace.
 */
export function previewBracket({ league, teams, week, captured, lastPlace = null }) {
  const input = bracketInput({ league, teams, week, captured });
  return input ? bracketWeek({ ...input, lastPlace }) : null;
}

/**
 * The playoff bracket's results for a recap's week (src/analysis/bracket.mjs
 * #bracketResults): who won, the next round, byes, who is out and, in the last
 * round, the placings. Null and `{ unavailable }` as previewBracket.
 * `savedWeek` (WeekData) says which scores the provider did not report: the
 * analysis reads those as 0.
 */
export function recapBracket({ league, teams, week, captured, savedWeek = null, lastPlace = null }) {
  const input = bracketInput({ league, teams, week, captured });
  if (!input) return null;
  // This week's points by roster, from the week's games.
  const points = new Map(
    (captured?.analysis?.games ?? []).flatMap((game) => game.teams.map((side) => [side.rosterId, side.points])),
  );
  const unreported = new Set(
    (savedWeek?.rosters ?? []).filter((roster) => !Number.isFinite(roster.points)).map((roster) => roster.rosterId),
  );
  return bracketResults({ ...input, points, unreported, lastPlace });
}

/**
 * What the operator should hear about a declared losers-bracket last place
 * (config.lastPlace) that the bracket does not bear out, as lines to warn
 * with: no game in it can be told to decide last place, or a scored round
 * after which Sleeper sent the other scorer on. The declaration stands either
 * way. `rostersOf(week)` gives a saved week's WeekData rosters, or null.
 */
export function lastPlaceWarnings({ lastPlace, bracket, brackets, league, throughWeek, rostersOf }) {
  if (!losersBracketAdvances(lastPlace) || !bracket || bracket.unavailable || !brackets?.losers?.length) return [];
  if (!bracket.lastPlace) {
    return [
      'LAST_PLACE says the losers bracket decides last place, but the bracket Sleeper sent does not show which game ' +
        'does, so this edition says nothing about last place.',
    ];
  }
  const { advances } = bracket.lastPlace;
  const lastWeek = Math.min(throughWeek, league.lastScoredWeek ?? 0);
  for (let week = league.playoffWeekStart; week <= lastWeek; week += 1) {
    const scores = new Map((rostersOf(week) ?? []).map((roster) => [roster.rosterId, roster.points]));
    const scoreOf = (rosterId) => scores.get(rosterId);
    const round = week - league.playoffWeekStart + 1;
    const otherWay = brackets.losers.some(
      (row) => row.round === round && movedTheOtherWay({ losers: brackets.losers, row, advances, scoreOf }),
    );
    if (otherWay) {
      const [declared, moved] = advances === 'lower' ? ['less', 'more'] : ['more', 'less'];
      return [
        `LAST_PLACE may be the wrong way round. It says the team that scores ${declared} moves on in the losers ` +
          `bracket, but after week ${week} Sleeper moved on a team that scored ${moved}. This edition goes by what you declared.`,
      ];
    }
  }
  return [];
}

/**
 * The total-points battle for last place an edition of a playoff week reports
 * (src/analysis/lastPlaceBattle.mjs), `{ unavailable }` naming why there is
 * none, or null when there is none to ask about: the league did not declare
 * that rule, or the week is not a playoff week.
 *
 * `throughWeek` is the last week to count: a recap's own, or the one before a
 * preview's. Every earlier week has to be settled. A recap's own week need not
 * be, and in a best ball league its score is then the best lineup so far; until
 * it is `played` it has none, and its zeros are not scores.
 * `seedsMissWeeks` are regular-season weeks the records leave out.
 */
function readLastPlaceBattle({ ctx, lastPlace, bracket, week, played, throughWeek, seedsMissWeeks }) {
  const { league, players } = ctx;
  if (!settlesByTotalPoints(lastPlace) || league.noPlayoffs) return null;
  if (!Number.isInteger(league.playoffWeekStart) || week < league.playoffWeekStart) return null;
  if (!bracket) return { unavailable: `${providerOf(league).displayName}'s playoff brackets are not read.` };
  if (bracket.unavailable) return { unavailable: bracket.unavailable };
  if (seedsMissWeeks.length) {
    return { unavailable: `The records leave out ${describeWeeks(seedsMissWeeks)}, so the final seeds are not known.` };
  }
  if (bracket.bottomTwo.unavailable) return { unavailable: bracket.bottomTwo.unavailable };

  const final = Number.isInteger(league.lastScoredWeek) && league.lastScoredWeek >= throughWeek;
  const weeks = settledWeeks({ ...ctx, throughWeek: week - 1 });
  const own = throughWeek === week && played ? readSavedWeek({ ...ctx, week }) : null;
  if (own) {
    const soFar = league.bestBall && !final;
    const scored = (roster) => (soFar ? withBestLineupSoFar(roster, { slots: league.startingSlots, players }) : roster);
    weeks.push({ week, rosters: own.rosters.map(scored) });
  }
  return lastPlaceBattle({ league, bracket, throughWeek, weeks, final });
}

/** What the operator should hear about a battle whose totals are not known, or that cannot be followed at all. */
function lastPlaceBattleWarnings(battle, { league, commandFor }) {
  if (!battle) return [];
  if (battle.unavailable) {
    return [`LAST_PLACE says total points decide last place, but this edition says nothing about it: ${battle.unavailable}`];
  }
  const without = 'so this edition gives no totals for the last-place battle';
  return battle.gaps.map(({ week, rosterIds }) => {
    if (rosterIds.length) {
      const names = battle.teams.filter((team) => rosterIds.includes(team.rosterId)).map((team) => team.name);
      return (
        `LAST_PLACE: week ${week} has no reported score for ${names.join(' or ')}, ${without}. ` +
        `Week ${week} has to be saved with that score first.`
      );
    }
    if (Number.isInteger(league.lastScoredWeek) && week > league.lastScoredWeek) {
      return `LAST_PLACE: week ${week} is not scored yet, ${without}. Build it again once the week is final.`;
    }
    return (
      `LAST_PLACE: the final scores of week ${week} are not on file, ${without}. ` +
      `Save them with \`${commandFor('fetch')} --week ${week}\`, then build this again.`
    );
  });
}

/**
 * What bracketWeek and bracketResults read for a week, or null when there is
 * no bracket to ask about: a provider that reads none (ESPN), a week before
 * the playoffs, or a league that does not say when they start.
 */
function bracketInput({ league, teams, week, captured }) {
  if (!providerOf(league).capabilities.brackets) return null;
  if (!Number.isInteger(league.playoffWeekStart) || week < league.playoffWeekStart) return null;
  const analysis = captured?.analysis;
  // The week's pairings, as WeekData rosters: who shares a matchup id.
  const rosters = [
    ...(analysis?.games ?? []).flatMap((game) =>
      game.teams.map((side) => ({ rosterId: side.rosterId, pairingKey: game.matchupId })),
    ),
    ...(analysis?.unpairedRosterIds ?? []).map((rosterId) => ({ rosterId, pairingKey: null })),
  ];
  return { brackets: captured?.brackets ?? null, league, week, teams, rosters };
}

/**
 * What a week's transactions hold, section by section.
 *
 * The transactions command is one command for every kind of transaction
 * coverage rather than one per kind, so the edition has to know which sections
 * have something in them. Today only trades have an edition; `pickups` is
 * counted anyway so a quiet week and a trade-less week are told apart.
 *
 * `trades` counts only the trades that can be graded. A trade the provider
 * sent without its contents (ESPN, `contentsUnknown`) is counted apart, in
 * `tradesWithoutContents`: it was made, but there is nothing in it to grade.
 *
 * `enriched` is src/pipeline.mjs#readTransactions output.
 */
export function summarizeTransactionWeek(enriched) {
  const list = enriched ?? [];
  const allTrades = list.filter((transaction) => transaction.type === 'trade');
  const tradesWithoutContents = allTrades.filter((trade) => trade.contentsUnknown).length;
  return {
    trades: allTrades.length - tradesWithoutContents,
    tradesWithoutContents,
    pickups: list.length - allTrades.length,
    total: list.length,
  };
}

/**
 * The line printed when a transaction edition has nothing to be about, or null
 * when it does. A quiet week is a result, not an error: the command exits zero
 * and writes nothing, because a model handed an edition about nothing grades
 * something it made up. A week whose only trades arrived without their
 * contents is one of these too: the trades were made, but nothing in them can
 * be graded. `providerName` names who sent them that way. `tradesOff` and
 * `pickupsOff` are the league's own settings: when a kind of move is missing
 * because the league does not allow it, the line says so.
 */
export function describeQuietTransactionWeek(
  summary,
  week,
  { providerName = 'The provider', tradesOff = false, pickupsOff = false } = {},
) {
  if (summary.total === 0) {
    const off = [tradesOff ? 'trades' : null, pickupsOff ? 'pickups' : null].filter(Boolean).join(' and ');
    return (
      `Week ${week} has no completed transactions, so there is nothing to write about. ` +
      `${off ? `This league has ${off} switched off. ` : ''}No edition was built.`
    );
  }
  const withoutContents = summary.tradesWithoutContents ?? 0;
  if (summary.trades === 0 && withoutContents > 0) {
    const one = withoutContents === 1;
    return (
      `Week ${week} has ${one ? 'one completed trade' : `${withoutContents} completed trades`}, but ` +
      `${providerName} sent ${one ? 'the trade without its' : 'the trades without their'} contents ` +
      "(it often sends a trade's items only to the account that made it), so there is nothing to grade. " +
      'No edition was built.'
    );
  }
  if (summary.trades === 0) {
    return (
      `Week ${week} has ${summary.pickups} waiver or free-agent move(s) but no trades, and ` +
      `only trades have an edition so far. ${tradesOff ? 'This league has trades switched off. ' : ''}No edition was built.`
    );
  }
  return null;
}

/**
 * Refuses an edition the league's provider cannot support, before it is
 * contacted: the configured provider and the declared format are enough
 * (src/format.mjs#refuseEditionWithoutCapability). Runs ahead of the format
 * guards, so an ESPN league asked for a guillotine edition hears that ESPN
 * cannot run one, not that it should declare LEAGUE_FORMAT=guillotine.
 */
export function refuseEditionForProvider(config, task) {
  const provider = getProvider(config.league.provider);
  refuseEditionWithoutCapability(task, {
    capabilities: provider.capabilities,
    provider: provider.displayName,
    formatType: config.leagueFormat,
  });
}

/**
 * Refuses what only the command line offers, on any other surface: an option
 * OPTIONS marks `cliOnly` (--generate), and a setting value it marks in
 * `cliOnlyValues` (ESPN_ROUTE=fetch). Each refusal names the reason.
 *
 * An ESPN route that is not one of ESPN_ROUTES is refused too: the provider
 * reads saved pages only on the import route (the default, when none is set)
 * and builds the cookie client for any other value (src/espn/provider.mjs,
 * fromConfig), so an unknown one would reach ESPN.
 */
export function refuseCliOnly({ settings, options = {}, surface }) {
  if (surface === 'cli') return;
  for (const option of OPTIONS) {
    if (!option.cliOnly || !option.flag) continue;
    const value = options[option.name];
    if (value === undefined || value === null || value === option.default) continue;
    throw new Error(`${option.flag} is only on the command line: ${option.cliOnly}.`);
  }
  const route = optionNamed('espnRoute');
  const { provider, route: declared } = settings.league ?? {};
  if (provider !== 'espn') return;
  const chosen = declared ?? route.default;
  const savedPagesOnly = `Here, editions are built from the pages you saved from ESPN (${ESPN_ROUTE_KEY}=import).`;
  if (!route.values.includes(chosen)) {
    throw new Error(`${ESPN_ROUTE_KEY} must be ${quotedValues(route.values)}, got "${chosen}". ${savedPagesOnly}`);
  }
  const because = route.cliOnlyValues?.[chosen];
  if (!because) return;
  throw new Error(
    `This ESPN league is read with ${ESPN_ROUTE_KEY}=${chosen}, which only the command line can build an edition from: ` +
      `${because}. ${savedPagesOnly}`,
  );
}

/**
 * openLeague (src/pipeline.mjs) for a surface, and the only way anything in
 * this module or src/core/ opens a league: refuseCliOnly runs first, so off the
 * command line an ESPN league on ESPN_ROUTE=fetch is refused before a client
 * exists or a request is made. `surface` defaults to 'core'; the command line
 * passes 'cli'. The other options are openLeague's. src/core/ exports this as
 * `openLeague`.
 */
export async function openLeagueOnSurface(config, { surface = 'core', ...options } = {}) {
  refuseCliOnly({ settings: config, surface });
  return openLeague(config, options);
}

/** Resolves published team names to rosters for this league and season. */
export function teamIdentityFor({ teams, store, league }) {
  return createTeamIdentity({
    teams,
    history: typeof store.loadTeamNameHistory === 'function' ? store.loadTeamNameHistory(league.season) : [],
  });
}

/**
 * Whether an edition for `week` is built as of that week (readLeagueAsOf),
 * so its prompt carried `writtenAfterTheFact`: the same test prepareEdition
 * makes. `record` asks it of a pasted reply, which carries no prompt.
 */
export function isWrittenAfterTheFact({ task, league, week }) {
  if (!AS_OF_TASKS.includes(task) || !Number.isInteger(week)) return false;
  return isPastWeek({ league, week, forwardLooking: Boolean(editionNamed(task)?.forwardLooking) });
}

/**
 * Whether a saved edition prompt (output/<stem>-prompt.md) was built for a past
 * week: its league context, the JSON block that closes the file, carries
 * `writtenAfterTheFact` when, and only when, it was. `record` asks this of the
 * edition's own prompt, so a reply pasted late is not judged by today's week.
 * → true, false, or null when the text holds no readable context.
 */
export function promptWrittenAfterTheFact(promptText) {
  if (typeof promptText !== 'string') return null;
  const open = promptText.lastIndexOf('\n```json\n');
  const close = promptText.lastIndexOf('\n```');
  if (open < 0 || close <= open) return null;
  try {
    const context = JSON.parse(promptText.slice(open + '\n```json\n'.length, close));
    if (!context || typeof context !== 'object') return null;
    return Boolean(context.writtenAfterTheFact);
  } catch {
    return null;
  }
}

/**
 * The league's teams under the names a past `week`'s edition gave them
 * (namesAsOfWeek, as readLeagueAsOf reads them); a roster no live snapshot
 * names keeps today's name, as it did in that prompt.
 */
function teamsUnderWeekNames({ teams, store, league, week }) {
  const snapshot = typeof store.loadSnapshot === 'function' ? store.loadSnapshot(league.season, week) : null;
  const history = typeof store.loadTeamNameHistory === 'function' ? store.loadTeamNameHistory(league.season) : [];
  const names = namesAsOfWeek({ snapshot, history, week });
  return teams.map((team) => {
    const then = names.get(team.rosterId);
    return then ? { ...team, name: then.name, manager: then.manager ?? team.manager } : team;
  });
}

/**
 * Saves the weeks before `week` that have no settled snapshot, through
 * catch-up's loop (captureEarlierWeeks), and says which. Everything an edition
 * reads from saved weeks — the strength window, rivalry records, player
 * histories, the guillotine ledger, the FAAB market — would otherwise leave a
 * skipped week out without a word.
 *
 * On an import route nothing is fetched: the weeks whose pages are not saved
 * are named with their addresses, and the edition is built without them.
 */
async function captureMissingEarlierWeeks({ ctx, week, config, log, commandFor }) {
  const { say, warn } = log;
  const { league } = ctx;
  const { weeks, unsaved } = await captureEarlierWeeks({ ...ctx, week });
  if (unsaved.length) {
    const provider = getProvider(league.provider);
    const links = provider.importLinks({ leagueId: config.league.id, season: league.season, weeks: unsaved });
    warn(
      [
        `No pages are saved for ${describeWeeks(unsaved)}, ` +
          `so this edition is built without ${unsaved.length === 1 ? 'it' : 'them'}. ` +
          `Nothing was requested from ${provider.displayName}. Save these pages and import them one week at a time:`,
        ...links.weeks.flatMap(({ week: gap, matchups, transactions }) => [
          `  week ${gap} matchups      ${matchups}`,
          `  week ${gap} transactions  ${transactions}`,
        ]),
        `  ${commandFor('import-espn')} --week <n> <the saved files>`,
      ].join('\n'),
    );
    return;
  }
  const written = weeks.filter(({ status }) => status === 'saved' || status === 'not-played').map((entry) => entry.week);
  if (!written.length) return;
  say(
    `Saved ${describeWeeks(written)} first: ${written.length === 1 ? 'it was' : 'they were'} not on disk. ` +
      `Team names and records in ${written.length === 1 ? 'that snapshot' : 'those snapshots'} are today's, ` +
      `because ${providerDisplayName(league.provider ?? 'sleeper')} keeps no history of them.`,
  );
}

/**
 * The saved weeks the card facts read scores from: the edition's own and the
 * settled ones before it. One that cannot be read leaves the facts that need
 * it null; it never stops an edition whose prompt does not need it.
 */
function weeksForCards({ week, ...ctx }) {
  try {
    return { savedWeek: readSavedWeek({ ...ctx, week }), earlierWeeks: settledWeeks({ ...ctx, throughWeek: week - 1 }) };
  } catch {
    return {};
  }
}

/**
 * The name an edition's files share: `2026-week03-rankings`, or
 * `2026-preseason-rankings`. An edition about one team (`rosterId`) names it,
 * `2026-week03-five-year-plan-team7`, so two teams' plans for the same week
 * do not overwrite each other.
 */
export function editionFileStem({ task, season, week, rosterId = null }) {
  const stem =
    task === 'preseason-rankings'
      ? `${season}-preseason-rankings`
      : `${season}-week${String(week).padStart(2, '0')}-${task}`;
  return rosterId === null ? stem : `${stem}-team${rosterId}`;
}

/**
 * Builds an edition's prompt: every refusal, then open the league, resolve
 * the week, save any earlier week not yet settled on disk (an edition about a
 * finished week only; captureMissingEarlierWeeks), capture the week, and
 * build the context and the prompt.
 *
 * - `task`         the edition (EDITIONS in src/options.mjs).
 * - `week`         the week asked for, or undefined to work it out.
 * - `options`      the edition's options, by OPTIONS name (format, length,
 *                  early, refreshPlayers, refreshMarket, team).
 * - `settings`     the league's resolved settings (the CLI's loadConfig
 *                  output); its provider is opened from them. Its `rivalries`
 *                  (src/rivalries.mjs, as declared) are resolved to roster ids
 *                  once the league's teams are known. Its `voice` is the
 *                  declared `{ guide, samples: [text] }` (src/voice.mjs; a
 *                  league file's `settings.voice`), null or absent when there
 *                  is none, and goes into every edition's prompt.
 * - `store`        where the league's history lives (src/storeCore.mjs).
 * - `assets`       the shipped prompts and tables (src/assets.mjs).
 * - `prospectBoardFor(draftYear)`  the league's prospect board for a class,
 *                  or null; a board is the operator's own file.
 * - `surface`      'cli' for the command line, which alone may use what
 *                  OPTIONS marks CLI-only (refuseCliOnly).
 * - `commandFor(name)`  how a refusal names a command to run instead.
 * - `log`          `{ say, warn }` for the progress lines.
 * - `weekSource`   what the week came from when the caller chose it (catch-up);
 *                  replaces the "chosen from" label and silences the catch-up line.
 * - `offerCatchUp` `async ({ weeks }) => boolean`, given only where someone can
 *                  be asked (a terminal, no --generate); true when it ran.
 *
 * → `{ built: false, message }` for a transaction edition about a quiet week
 *   (nothing was built, and that is a result, not an error), or
 *   `{ built: true, task, week, prompt, context, cardFacts, fileStem, league,
 *   teams, store, previousRankings, rivalries, recordsBlock, tankWatchPath }`.
 *   `cardFacts` (src/cardFacts.mjs) is what the image cards need and the
 *   prompt does not carry; null for an edition with no cards.
 *   `rivalries` are the declared rivalries resolved to roster ids
 *   (resolveRivalries); one naming a team the league does not have refuses
 *   the edition.
 *   `recordsBlock` says whether the reply ends with a block recordEdition
 *   files; `tankWatchPath` is where a tank watch's projection was saved for
 *   the next one to measure movement from.
 */
export async function prepareEdition({
  task,
  week: requestedWeek,
  options = {},
  settings,
  store,
  assets,
  prospectBoardFor = () => null,
  surface = 'core',
  commandFor = bareCommand,
  log = SILENT,
  weekSource = null,
  offerCatchUp = null,
}) {
  const edition = editionNamed(task);
  if (!edition) throw new Error(`Unknown edition "${task}".`);
  // --emoji changes this run only: the league's setting is left as it was.
  const config = options.emoji === undefined ? settings : withRankEmojiMode(settings, options.emoji);
  const { say, warn } = log;
  refuseCliOnly({ settings: config, options, surface });
  refuseEditionForProvider(config, task);
  // A declared format refuses before the provider is contacted. The resolved
  // one is checked once the league is open.
  refuseOrdinaryEditionInGuillotineLeague(config, task, { commandFor });
  refuseSurvivalEditionWithoutEliminations(config, task, { commandFor });
  const isTankWatch = task === TANK_WATCH_TASK;
  // The declared format and rule are enough to refuse a tank watch before
  // Sleeper is contacted. The resolved format and the week are checked again
  // once the league is open.
  if (isTankWatch) refuseTankWatch({ formatType: config.leagueFormat, rule: config.rookieDraft.order });
  const isFutureStock = task === FUTURE_STOCK_TASK;
  // Same two-step as the tank watch: the declared format refuses before
  // Sleeper is contacted, the resolved one once the league is open.
  if (isFutureStock) refuseFutureStock({ formatType: config.leagueFormat });
  const isFiveYearPlan = task === FIVE_YEAR_PLAN_TASK;
  // The declared format refuses before the provider is contacted, and so does
  // a missing --team. Whether the team exists needs the league's teams, so an
  // unknown or ambiguous one is refused once the league is open.
  if (isFiveYearPlan) {
    refuseFiveYearPlan({ formatType: config.leagueFormat });
    refuseWithoutTeam(options.team, { commandFor });
  }
  const format = chosenValue('format', { format: options.format || undefined });
  const lengthAsked = chosenValue('length', options);

  // Without allowStaleLeague: a provider with an import route refuses a saved
  // league page older than its saved week pages (EspnStaleLeagueError).
  const ctx = await openLeagueOnSurface(config, { surface, store, assets, refreshPlayers: options.refreshPlayers });
  const { league, teams, players, client } = ctx;
  // Again with the opened league: its provider and its resolved format.
  const leagueProvider = providerOf(league);
  refuseEditionWithoutCapability(task, {
    capabilities: leagueProvider.capabilities,
    provider: leagueProvider.displayName,
    formatType: league.format.type,
  });
  refuseOrdinaryEditionInGuillotineLeague(config, task, { commandFor, formatType: league.format.type });
  refuseSurvivalEditionWithoutEliminations(config, task, { commandFor, formatType: league.format.type });
  const overridden = describeOverriddenGuillotine(league.format, { provider: leagueProvider.displayName });
  if (overridden) warn(overridden);
  // Null for a provider with no traded future picks (ESPN); every use is gated on that capability.
  const tradedPicks = ctx.draftCapital?.tradedPicks ?? [];
  const teamsByRosterId = new Map(teams.map((team) => [team.rosterId, team]));
  // Declared in config/rivalries.yml by team name or roster id; resolved here,
  // where the teams are known, the way config/guillotine.yml's teams are.
  const rivalries = resolveRivalries(config.rivalries ?? [], teamIdentityFor({ teams, store, league }));
  if (isFiveYearPlan) refuseFiveYearPlan({ formatType: league.format.type });
  // Before the week is captured: a typo'd team costs no fetch and writes nothing.
  const planTeam = isFiveYearPlan ? resolvePlanTeam(options.team, teamIdentityFor({ teams, store, league })) : null;

  // Not computed for a format without future picks: Sleeper can still report
  // picks traded for a redraft league's own upcoming draft, so the data being
  // present says nothing about whether the concept exists. Nor for a provider
  // whose traded picks are not read: every team would appear to hold only its
  // own picks, which nothing on file says.
  let futureDraftCapital = hasFutureDraftCapital(league.format, leagueProvider.capabilities)
    ? normalizeFutureDraftCapital({
        tradedPicks,
        league,
        teamsByRosterId,
        roundsPerDraft: league.draftRounds,
      })
    : null;

  // A preview looks at the week about to be played; a recap and its rankings
  // look at the week that just finished.
  const offset = edition.forwardLooking ? 0 : -1;
  const { week, source } = await resolveWeek({ client, league, config, requested: requestedWeek, offset });
  const isTransactionEdition = TRANSACTION_TASKS.includes(task);
  if (isTankWatch) {
    // Before a start week is worked out: no start week helps a rule that
    // splits on playoffs the league does not play.
    if (league.noPlayoffs) refuseTankWatch({ formatType: league.format.type, rule: config.rookieDraft.order, league });
    refuseTankWatch({
      formatType: league.format.type,
      rule: config.rookieDraft.order,
      week,
      // --early skips the start week entirely, including working one out.
      startWeek: options.early
        ? null
        : resolveTankWatchStartWeek({ declared: config.rookieDraft.tankWatch.startWeek, league }),
    });
  }
  if (isFutureStock) refuseFutureStock({ formatType: league.format.type });
  say(`Building ${task} for week ${week} (week chosen from ${weekSource ?? source}).`);
  // A week before the current one is built from what was true that week
  // (src/asOfWeek.mjs): its records, rosters and team names, not today's.
  const pastWeek = AS_OF_TASKS.includes(task) && isPastWeek({ league, week, forwardLooking: edition.forwardLooking });
  // The league as of the week, read once the week is on disk; null for the current week.
  let asOf = null;
  // A past week's future pick ownership (readTradedPicksAsOf): `{ tradedPicks }`
  // or `{ unavailable }`; null for the current week or a league without picks.
  let picksAsOf = null;
  /** The teams an edition shows: as of the week for a past one, else today's. */
  const teamsShown = () => asOf?.teams ?? teams;
  /** A saved week's analysis under the teams shown; `live` keeps its injury tags. */
  const shownAnalysis = (analysis, { live = true } = {}) =>
    asOf ? analysisAsOf(analysis, new Map(asOf.teams.map((team) => [team.rosterId, team])), { injuries: live }) : analysis;

  let weekAnalysis = null;
  let upcomingAnalysis = null;
  // Set for a current-week preview built once its week has points: `{ scoresReadAt }`.
  let weekUnderway = null;
  // A best ball preview's likelyToCount result; null in any other, and for a past week.
  let likelyLineups = null;
  // The league as the edition shows it: one about a week already played keeps the lineup rule that week was played under.
  let shownLeague = league;
  let bracket = null;
  // The total-points battle for last place (readLastPlaceBattle).
  let battle = null;
  let priorWeekAnalysis = null;
  let transactions = null;
  let transactionsUnavailable = false;
  let gradedPredictions = null;
  // Who is still alive, for the formats where that changes. Not built for
  // preseason-rankings — the season has not started, so nobody has been
  // chopped and captureWeek is never called to compute it.
  let eliminationLedger = null;
  let faabMarket = null;
  let dangerBoard = null;
  let byeExposure = null;
  let enrichedTransactions = null;
  let marketValues = null;
  let availability = null;
  let projectedRoles = null;
  let draftOrder = null;
  let previousTankWatch = null;
  let prospectBoard = null;
  let rosterWindow = null;
  let pickCapital = null;
  let strength = null;
  let rivalryRecords = null;
  let fiveYearPlan = null;
  // Whether the captured week has scores. The card facts call no unplayed game a tie.
  let weekPlayed = false;

  /**
   * The team strength rating, for an edition in STRENGTH_TASKS, from what is
   * on file and the week's market (fetched once and saved, so the same week
   * always rates on the same prices). A market that cannot be fetched leaves
   * the priced components out, saying so; it never stops the edition.
   */
  const rateStrength = async ({ preseason = false } = {}) => {
    if (!marketValues && asOf) {
      // A past week rates on a market saved that week, or none: never on
      // today's values, and never fetching them to save as that week's.
      marketValues = readMarketValuesAsOf({ store, league, week });
      if (marketValues.unavailable) warn(`Trade values are left out of week ${week}'s strength rating: ${marketValues.unavailable}.`);
    }
    if (!marketValues) {
      marketValues = await readMarketValues({ store, league, teams, week, refresh: options.refreshMarket });
      if (marketValues.unavailable) {
        warn(`Trade values could not be fetched (${marketValues.unavailable}). The strength rating leaves them out.`);
      }
    }
    return readStrength({
      store,
      assets,
      league,
      // A past week's rosters, records (for a projected draft order) and ages.
      teams: teamsShown(),
      players: asOf?.players ?? players,
      config,
      throughWeek: week,
      market: marketValues,
      tradedPicks: picksAsOf?.tradedPicks ?? tradedPicks,
      ...(picksAsOf?.unavailable ? { pickOwnershipUnavailable: picksAsOf.unavailable } : {}),
      ...(pickCapital ? { pickCapital } : {}),
      preseason,
    });
  };

  if (task === 'preseason-rankings') {
    say('Preseason edition: regular-season results are deliberately excluded.');
    strength = await rateStrength({ preseason: true });
  } else {
    // Earlier weeks first, oldest first, before this one: captureWeek builds
    // the guillotine ledger and the FAAB market from the weeks already stored.
    // A preview of a past week counts its records from them too.
    // A best ball preview averages every earlier week, and a survival preview's bye exposure adds them up.
    const readsEarlierWeeks =
      !edition.forwardLooking || pastWeek || (['preview', 'survival-preview'].includes(task) && league.bestBall);
    if (readsEarlierWeeks) await captureMissingEarlierWeeks({ ctx, week, config, log, commandFor });
    const captured = await captureWeek({ ...ctx, week });
    /** Warns where the bracket does not bear out the declared LAST_PLACE, going by the weeks scored through `throughWeek`. */
    const warnAboutLastPlace = (throughWeek) =>
      lastPlaceWarnings({
        lastPlace: config.lastPlace,
        bracket,
        brackets: captured.brackets,
        league,
        throughWeek,
        rostersOf: (scored) => readSavedWeek({ ...ctx, week: scored })?.rosters ?? null,
      }).forEach((line) => warn(line));
    /** Reads the total-points battle for last place through `throughWeek`, and warns where it cannot be told. */
    const readBattle = (throughWeek) => {
      battle = readLastPlaceBattle({
        ctx,
        lastPlace: config.lastPlace,
        bracket,
        week,
        played: weekPlayed,
        throughWeek,
        seedsMissWeeks: asOf?.missingWeeks ?? [],
      });
      lastPlaceBattleWarnings(battle, { league, commandFor }).forEach((line) => warn(line));
    };
    if (pastWeek) {
      asOf = readLeagueAsOf({ ...ctx, week, forwardLooking: edition.forwardLooking });
      say(
        `Week ${week} is before the current week: records through week ${asOf.recordsThrough}, ` +
          `week ${week}'s rosters and the names teams went by then.`,
      );
      const notOnDisk = asOf.missingWeeks.filter((missing) => !asOf.unscoredWeeks.includes(missing));
      if (notOnDisk.length) {
        warn(`Records through week ${asOf.recordsThrough} leave out ${describeWeeks(notOnDisk)}: no results are on disk.`);
      }
      if (asOf.unscoredWeeks.length) {
        warn(
          `Records through week ${asOf.recordsThrough} leave out ${describeWeeks(asOf.unscoredWeeks)}: a team's score ` +
            "is missing, so the results against the league's median score are not known.",
        );
      }
      if (!asOf.transactions && captured.transactions?.length) {
        warn(`Week ${week}'s raw data is not on disk, so its moves name teams as they are called today.`);
      }
      // Who held which future pick at the end of the week: today's list with
      // every later pick trade undone, or unavailable when one cannot be.
      if (hasFutureDraftCapital(league.format, leagueProvider.capabilities)) {
        picksAsOf = await readTradedPicksAsOf({ ...ctx, config, tradedPicks, week });
        if (picksAsOf.unavailable) warn(`Future draft capital is left out of week ${week}'s edition: ${picksAsOf.unavailable}.`);
      }
    }
    weekPlayed = Boolean(captured.played);
    eliminationLedger = captured.elimination ?? null;
    faabMarket = captured.faab ?? null;
    // Already normalized by captureWeek, with the same lines describePlayer
    // writes; a past week's are read again under that week's names.
    transactions = asOf?.transactions ?? captured.transactions;
    transactionsUnavailable = Boolean(captured.transactionsUnavailable);

    if (isTransactionEdition && transactionsUnavailable) {
      // Unknown is not quiet: grading an empty list would call the week quiet.
      const provider = getProvider(league.provider);
      throw new Error(
        `Week ${week}'s transactions are not on file: the week was imported without its transactions page, ` +
          'so there is nothing to grade.' +
          (provider.importInstructions
            ? `\n\n${provider.importInstructions({ leagueId: config.league.id, season: config.league.season, week })}`
            : ''),
      );
    }

    if (isTransactionEdition) {
      // Everything a transaction edition reads is a raw bundle captureWeek has
      // just saved. A quiet week is settled before the market is fetched, so
      // a week with nothing in it costs no network call and writes no file.
      enrichedTransactions = readTransactions({ store, assets, league, teams, players, describePlayer, week });
      const quiet = describeQuietTransactionWeek(summarizeTransactionWeek(enrichedTransactions), week, {
        providerName: getProvider(league.provider).displayName,
        tradesOff: league.tradesOff,
        pickupsOff: league.pickupsOff,
      });
      if (quiet) return { built: false, task, week, message: quiet };
      marketValues = await readMarketValues({ store, league, teams, week, refresh: options.refreshMarket });
      if (marketValues.unavailable) {
        warn(`Trade values could not be fetched (${marketValues.unavailable}). Grades will not quote a market.`);
      }
      if (task === 'trade-report') {
        const movedIds = movedPlayerIds(enrichedTransactions.filter((transaction) => transaction.type === 'trade'));
        // Each moved player's projected rest of season, and whether his starts
        // were fill-ins for the player above him on today's depth chart. Read
        // first: a contingent backup is ranked on his projection alone below.
        projectedRoles = await readProjectedRoles({
          store,
          assets,
          league,
          provider: ctx.provider,
          config,
          players,
          playerIds: movedIds,
          week,
          share: resolveProjectionSplitShare(config.rankings),
        });
        if (typeof projectedRoles.unavailable === 'string') {
          warn(`Rest-of-season projections are not reported (${projectedRoles.unavailable}).`);
        } else {
          if (Object.keys(projectedRoles.unavailable).length) {
            warn(`Projections could not be read for ${Object.keys(projectedRoles.unavailable).length} moved player(s); their entries say why.`);
          }
          if (projectedRoles.contingentUnavailable) {
            warn(`Fill-in starts are not checked (${projectedRoles.contingentUnavailable}).`);
          }
        }
        const contingent = contingentBackups(projectedRoles);
        // Who would start for each side is solved over every rostered player's
        // points per game played and this week's projection, not the literal
        // lineup. Without player stats (ESPN) the solver keeps points per
        // rostered game; without projections it keeps the per-game average.
        const starterValues = await readStarterValues({
          store,
          assets,
          league,
          teams,
          players,
          describePlayer,
          provider: ctx.provider,
          config,
          blend: resolveTradeBlend(config.rankings),
          week,
          contingent,
        });
        if (starterValues.unavailable) {
          warn(`Who would start is ranked on points per rostered game (${starterValues.unavailable}).`);
        } else {
          if (!starterValues.projections) {
            warn(`Who would start is ranked on points per game alone (${starterValues.projectionsUnavailable}).`);
          }
          if (starterValues.unreadable.length) {
            warn(unreadableStatsWarning(starterValues.unreadableNames));
          }
          enrichedTransactions = readTransactions({ store, assets, league, teams, players, describePlayer, week, starterValues });
        }
        // Games played, started and missed for every moved player, this season
        // and last, and for every starter a depth move backs up (what that
        // depth covers). Each season is fetched once per player and saved; a
        // provider without player stats contacts nothing and says so.
        const trades = enrichedTransactions.filter((transaction) => transaction.type === 'trade');
        availability = await readAvailability({
          store,
          assets,
          league,
          provider: ctx.provider,
          config,
          players,
          playerIds: [...new Set([...movedIds, ...backedUpStarterIds(trades, players, { bestBall: league.bestBall })])],
          week,
          contingent,
        });
        if (availability.unavailable) {
          warn(`Player availability is not reported (${availability.unavailable}).`);
        } else {
          const missing = availability.seasons.flatMap((season) => Object.keys(season.unavailable));
          if (missing.length) {
            warn(`Availability could not be read for ${new Set(missing).size} player(s); their entries say why.`);
          }
        }
        // Traded picks are valued at their projected slot when the league
        // declares its draft order; without one they keep the refusal to name
        // a slot, and the edition still runs.
        draftOrder = captured.draftOrder ?? null;
        prospectBoard = draftOrder ? prospectBoardFor(draftOrder.draftSeason) : null;
        if (draftOrder) {
          const note = tradedPicksProjectionNote(
            tradedPicksOf(enrichedTransactions.filter((transaction) => transaction.type === 'trade')),
            draftOrder,
            { hasBoard: Boolean(prospectBoard) },
          );
          if (note) say(note);
        }
      }
    } else if (isTankWatch) {
      // The refusals above leave one way for the projection to be missing: a
      // league that does not report its number of playoff teams.
      draftOrder = captured.draftOrder ?? null;
      if (!draftOrder) {
        throw new Error(
          'The rookie draft order could not be projected: the league does not report how many teams make the playoffs.',
        );
      }
      // Sleeper reports standings only as they are now, so an earlier --week
      // still gets today's order.
      if (Number.isInteger(league.lastScoredWeek) && week !== league.lastScoredWeek) {
        warn(
          `Note: the draft order is projected from the standings after week ${league.lastScoredWeek}, ` +
            `not week ${week}. Sleeper only reports the current standings.`,
        );
      }
      previousTankWatch = store.loadPreviousTankWatch(league.season, week);
      say(
        previousTankWatch
          ? `Measuring movement against the week ${previousTankWatch.week} tank watch.`
          : 'No earlier tank watch this season: no movement to report.',
      );
      prospectBoard = prospectBoardFor(draftOrder.draftSeason);
    } else if (isFutureStock) {
      // Everything the edition reads is already on disk or one market fetch
      // away. A market that cannot be fetched degrades to unpriced picks
      // (pickCapital.marketUnavailable) rather than stopping the edition.
      marketValues = await readMarketValues({ store, league, teams, week, refresh: options.refreshMarket });
      if (marketValues.unavailable) {
        warn(`Pick values could not be fetched (${marketValues.unavailable}). Picks will be counted, not priced.`);
      }
      rosterWindow = readRosterWindow({ store, assets, league, teams, players, throughWeek: week });
      pickCapital = readPickCapital({ league, teams, tradedPicks, market: marketValues, config });
      // Optional: without a declared draft rule the picks simply carry no slot.
      draftOrder = captured.draftOrder ?? null;
      prospectBoard = draftOrder ? prospectBoardFor(draftOrder.draftSeason) : null;
      if (!rosterWindow.weeksCovered.length) {
        warn(`Week ${week} has no completed week on disk: production by age cannot be reported yet.`);
      }
      strength = await rateStrength();
    } else if (isFiveYearPlan) {
      // The future stock's inputs, for one team: the week's market (a market
      // that cannot be fetched leaves picks and the roster unpriced, saying
      // so), the league's pick capital, and the settled weeks today's
      // starters scored in. Nothing is projected.
      marketValues = await readMarketValues({ store, league, teams, week, refresh: options.refreshMarket });
      if (marketValues.unavailable) {
        warn(`Trade values could not be fetched (${marketValues.unavailable}). Picks and the roster will not be priced.`);
      }
      pickCapital = readPickCapital({ league, teams, tradedPicks, market: marketValues, config });
      draftOrder = captured.draftOrder ?? null;
      const weeks = settledWeeks({ store, assets, league, teams, players, throughWeek: week });
      if (!weeks.length) {
        const missing = league.bestBall ? 'who this best ball team starts is not known' : "today's starters have no production to report";
        warn(`No settled week is on disk through week ${week}: ${missing}.`);
      }
      strength = await rateStrength();
      fiveYearPlan = buildFiveYearPlan({
        league,
        team: planTeam,
        teams,
        players,
        weeks,
        ageCurves: resolveAgeCurves(config.rankings),
        pickCapital,
        strength,
        market: marketValues,
      });
      say(`Planning ${planTeam.name}'s seasons ${fiveYearPlan.seasons[0]} to ${fiveYearPlan.seasons.at(-1)}.`);
    } else if (task === 'preview') {
      // The week is not over, so the preview gets the pairings plus last
      // week's results. Once the week has points it gets those too, as points
      // so far (weekUnderway below), never as a result.
      refuseMultiWeekMatchup(captured, { week, edition: task });
      // Its lineups come with it. A past week's injury tags are from after the
      // games, whenever its snapshot was saved, so none is shown.
      upcomingAnalysis = shownAnalysis(captured.analysis, { live: false });
      bracket = previewBracket({ league, teams: teamsShown(), week, captured, lastPlace: config.lastPlace });
      if (bracket?.unavailable) warn(`The playoff bracket is left out of this preview: ${bracket.unavailable}`);
      else if (bracket) say(`Playoff week: ${bracket.roundName} round of the bracket.`);
      if (pastWeek) {
        shownLeague = { ...league, bestBall: wasBestBall(store.loadSnapshot(league.season, week), league.bestBall) };
      } else if (league.bestBall) {
        // Through the week before, so the answer is the same once the week is under way.
        likelyLineups = likelyToCount({
          slots: league.startingSlots,
          rosters: readSavedWeek({ ...ctx, week })?.rosters ?? [],
          weeks: settledWeeks({ ...ctx, throughWeek: week - 1 }),
          players,
          teamsOnBye: nflTeamsOnBye({ assets, season: league.season, week }),
        });
      }
      // A past week's preview (a catch-up, or --week) is built as of before
      // its games, so its scores being in is expected, not a warning.
      if (pastWeek) {
        say(`Week ${week} has been played: this preview is built as of before its games.`);
      } else if (captured.played) {
        // The bundle captureWeek just saved says when it was fetched, or on
        // ESPN's import route when its page was imported.
        const raw = store.loadRaw(league.season, week);
        weekUnderway = { scoresReadAt: raw?.fetchedAt ?? raw?.importedAt ?? null };
        warn(
          `Week ${week} has begun, so this preview gives the points so far. ` +
            'For a clean preview, run it before the first kickoff. ' +
            'If every game is over, build a recap instead once the week is scored.',
        );
      }
      if (week > 1) {
        const prior = await captureWeek({ ...ctx, week: week - 1 });
        // Last week's results are context, not the subject: a week with no
        // single score leaves them out, and says so.
        const priorMultiWeek = describeMultiWeekMatchup(prior, week - 1);
        if (priorMultiWeek) warn(`${priorMultiWeek} Last week's results are left out of this preview.`);
        priorWeekAnalysis = shownAnalysis(prior.analysis);
      }
      // Once last week is captured, so its scores are on file.
      warnAboutLastPlace(week - 1);
      readBattle(week - 1);
    } else if (task === 'survival-preview') {
      // No pairings to fetch and no prior week to fetch either: everything a
      // survival preview is built on — every completed week's chop line, each
      // roster's floor, who is still alive, what they have left to spend —
      // captureWeek has already assembled from the weeks on disk. The upcoming
      // week's own scores are deliberately not used: dangerBoardView drops
      // them, because a chop line drawn under a week in progress is a wrong
      // fact, not an early one.
      dangerBoard = captured.danger ?? null;
      byeExposure = captured.byeExposure ?? null;
      if (captured.played) {
        warn(`Note: week ${week} already has scores. This week's chop line is not final and is not used.`);
      }
    } else {
      // recap, rankings, postseason share this path with chop-recap and
      // survival-rankings. The only difference is that the two guillotine
      // editions also read the danger board — the chop line and survival
      // margin for the week that just finished, which a plain recap has no
      // format-fact to report. buildContext's dangerBoardView shifts
      // `beforeWeek` by one for a backward-looking task, so the same captured
      // danger board describes this week's own chop rather than the one
      // before it.
      refuseMultiWeekMatchup(captured, { week, edition: task });
      if (!captured.played) {
        warn(`Week ${week} has no scores yet. Re-run once the games are final.`);
      }
      // A backfilled snapshot's injury tags are the ones at its capture, not the week's.
      // Whose each award is (for the card facts) is worked out under the names the week was saved with.
      weekAnalysis = shownAnalysis(withAwardRosterIds(captured.analysis), { live: asOf?.liveSnapshot ?? true });
      // A recap judges its own week. A current ranking judges teams as they go
      // on from here, so it goes by the league's rule now.
      if (asOf || task === 'recap' || task === 'chop-recap') {
        shownLeague = { ...league, bestBall: wasBestBall(store.loadSnapshot(league.season, week), league.bestBall) };
      } else if (league.bestBall) {
        weekAnalysis = withoutLineupJudgements(weekAnalysis);
      }
      if (task === 'recap') {
        bracket = recapBracket({
          league,
          teams: teamsShown(),
          week,
          captured,
          savedWeek: readSavedWeek({ ...ctx, week }),
          lastPlace: config.lastPlace,
        });
        if (bracket?.unavailable) warn(`The playoff bracket is left out of this recap: ${bracket.unavailable}`);
        else if (bracket) say(`Playoff week: results of the ${bracket.roundName} round of the bracket.`);
        warnAboutLastPlace(week);
        readBattle(week);
      }
      if (task === 'chop-recap') dangerBoard = captured.danger ?? null;
      if (task === 'survival-rankings') {
        dangerBoard = captured.danger ?? null;
        // Bye exposure is a weighted factor in this format, so the ranking
        // needs it — but reading `captured.byeExposure` would be wrong here.
        // captureWeek computes exposure from the week it captured, which for a
        // backward-looking edition is a week already played: its byes are
        // history, and they would push a genuinely upcoming week off the end
        // of the report. The risk this edition ranks on starts the week after
        // the one it is about, so it is rebuilt from that week instead. Reads
        // only what is already on disk and fetches nothing.
        byeExposure = readByeExposure({ ...ctx, throughWeek: week, fromWeek: week + 1 });
      }
      const saved = store.loadPredictions(league.season, week);
      gradedPredictions = gradePredictions(saved?.predictions, asOf ? weekAnalysis : captured.analysis, {
        eliminationLedger,
        identity: teamIdentityFor(asOf ? { ...ctx, teams: asOf.teams } : ctx),
      });
      if (gradedPredictions) {
        say(`Grading week ${week} predictions: ${gradedPredictions.correct}/${gradedPredictions.total} correct.`);
      }
      if (STRENGTH_TASKS.includes(task)) strength = await rateStrength();
    }
  }

  // Each declared rivalry's head-to-head record, from the weeks saved so far
  // (captureWeek above has just saved this one). A preview reads up to the
  // week before the game: the game itself has not happened. A recap and a
  // trade report read through their own week, so a recap's record already
  // counts the game it is about.
  if (rivalries.length && RIVALRY_TASKS.includes(task)) {
    const through = { season: String(league.season), week: edition.forwardLooking ? week - 1 : week };
    const seasons = readSavedSeasons(store, { through });
    // The record counts only the weeks on disk, so name this season's weeks
    // up to `through` that are not: a pair whose only meeting fell in one
    // would otherwise read as having never met.
    const missingWeeks = missingWeeksIn({
      present: (seasons.find(({ season }) => season === through.season)?.snapshots ?? []).map((snapshot) => snapshot.week),
      through: through.week,
    });
    const nameShown = new Map(teamsShown().map((team) => [team.rosterId, team.name]));
    rivalryRecords = rivalries.map((rivalry) => ({
      ...rivalry,
      // Resolved under today's names; a past week's edition shows that week's.
      ...(asOf ? { teams: rivalry.rosterIds.map((rosterId, i) => nameShown.get(rosterId) ?? rivalry.teams[i]) } : {}),
      headToHead: headToHead(seasons, rivalry.rosterIds, league),
      through,
      ...(missingWeeks.length ? { missingWeeks } : {}),
    }));
  }

  // Shown to the model under the names teams go by now (in a past week's
  // edition, the names they went by that week), with the published name kept
  // as `formerly`, so a rename reads as a rename and not as a team that
  // appeared from nowhere while another vanished.
  const lastPublishedRankings = () =>
    withQuotability(
      presentPreviousRankings(
        store.loadPreviousRankings(league.season, week),
        teamIdentityFor(asOf ? { ...ctx, teams: asOf.teams } : ctx),
      ),
      { store, league },
    );
  const loadPreviousRankings = () =>
    task === 'preseason-rankings' || isTransactionEdition || isTankWatch || isFutureStock || isFiveYearPlan
      ? null
      : lastPublishedRankings();
  let previousRankings = loadPreviousRankings();
  if (previousRankings) {
    say(`Measuring movement against "${previousRankings.label ?? 'previous'}" rankings.`);
    if (previousRankings.notQuotable) {
      say(
        `  That ranking was written after the fact and the league never read it: it sets the arrows, ` +
          'and the edition is told not to quote it.',
      );
    }
    let gap = rankingGap(previousRankings, week);
    if (gap?.skippedWeeks.length) {
      warn(
        `No ranking was recorded for ${describeWeeks(gap.skippedWeeks)}, so the arrows measure ` +
          `${gap.weeksSpanned} weeks of movement from ${describeRankingEdition(gap.from)}.`,
      );
      // Not named inside catch-up itself (weekSource set), which is already the fix.
      if (!weekSource) {
        const missing = gap.skippedWeeks.length;
        say(
          `  ${missing} week${missing === 1 ? ' is' : 's are'} missing a ranking. ` +
            `Run \`${commandFor('catch-up')}\` to build ${missing === 1 ? 'it' : 'them'}.`,
        );
        // Only where the caller can ask (a terminal, no --generate); then continue with this edition.
        if (offerCatchUp && (await offerCatchUp({ weeks: gap.skippedWeeks }))) {
          previousRankings = loadPreviousRankings();
          if (previousRankings) {
            gap = rankingGap(previousRankings, week);
            say(`Measuring movement against "${previousRankings.label ?? 'previous'}" rankings.`);
          }
        }
      }
    }
    for (const { from, to } of previousRankings.renamed) say(`  Renamed since then: ${from} → ${to}`);
    if (previousRankings.unresolved.length) {
      say(`  Could not match to any current team: ${previousRankings.unresolved.join(', ')}`);
    }
  }

  // Every edition: a publication's first edition is not the league's first
  // season, and a model told neither will assume the two are the same.
  const leagueHistory = await readLeagueHistory(ctx);
  if (leagueHistory.unavailable) warn(`How long the league has run is not known: ${leagueHistory.unavailable}`);

  // Last season, from its summary alone. It was over before any week of this
  // one, so a past week's edition may have it too, under that week's names.
  let lastSeason = null;
  if (LAST_SEASON_TASKS.includes(task) && config.editorial?.refer_to_last_season !== false) {
    const games = (upcomingAnalysis ?? weekAnalysis)?.games ?? [];
    const read = readLastSeason({
      store,
      season: league.season,
      teams: teamsShown(),
      task,
      pairs: games.map((game) => game.teams.map((side) => side.rosterId)),
    });
    if (read) {
      lastSeason = read.lastSeason;
      const left = read.storylinesLeftOut;
      say(
        `This edition may refer to the ${lastSeason.season} season, from its summary` +
          `${left ? ` (${left} of its storylines did not fit)` : ''}.`,
      );
    }
  }
  const earlierRankedSeason =
    RANKING_TASKS.includes(task) && !previousRankings ? rankedInEarlierSeason({ store, season: league.season }) : null;

  // A past week's picks as that week held them, each roster under one name
  // throughout the prompt; null, and said so, when they cannot be rebuilt.
  // The strength rating was built from the week's teams already.
  let futureDraftCapitalUnavailable = null;
  if (asOf && picksAsOf) {
    if (picksAsOf.unavailable) {
      futureDraftCapital = null;
      futureDraftCapitalUnavailable = picksAsOf.unavailable;
    } else {
      futureDraftCapital = normalizeFutureDraftCapital({
        tradedPicks: picksAsOf.tradedPicks,
        league,
        teamsByRosterId: new Map(asOf.teams.map((team) => [team.rosterId, team])),
        roundsPerDraft: league.draftRounds,
      });
    }
  }

  // Short only where the prompt has the layout: a league folder's own prompt
  // file may not, and an iMessage edition is one long message.
  const isShort =
    lengthAsked === 'short' &&
    format !== 'imessage' &&
    optionNamed('length').editions.includes(task) &&
    hasShortLayout(task, league.format.type, { assets });

  const context = buildContext({
    task,
    config,
    league: shownLeague,
    teams: teamsShown(),
    players: asOf?.players ?? players,
    week,
    asOf: asOf
      ? { week, otherNames: asOf.otherNames, builtAfterWeek: league.lastScoredWeek, forwardLooking: Boolean(edition.forwardLooking) }
      : null,
    leagueHistory,
    lastSeason,
    earlierRankedSeason,
    weekAnalysis,
    upcomingAnalysis,
    weekUnderway,
    likelyLineups,
    ...(upcomingAnalysis ? { teamsOnBye: nflTeamsOnBye({ assets, season: league.season, week }) } : {}),
    bracket,
    lastPlaceBattle: battle,
    priorWeekAnalysis,
    previousRankings,
    skippedWeekSnapshots: (skipped) =>
      snapshotInFormat({ store, assets, league, teams, players, snapshot: store.loadSnapshot(league.season, skipped) }),
    gradedPredictions,
    transactions,
    transactionsUnavailable,
    enrichedTransactions,
    marketValues,
    availability,
    projectedRoles,
    futureDraftCapital,
    futureDraftCapitalUnavailable,
    eliminationLedger,
    faabMarket,
    dangerBoard,
    byeExposure,
    draftOrder,
    previousTankWatch,
    prospectBoard,
    rosterWindow,
    pickCapital,
    strength,
    rivalryRecords,
    fiveYearPlan,
    format,
    length: isShort ? 'short' : 'full',
  });

  const prompt = buildPrompt({ task, context, assets });
  if (context.voice) {
    const { voice, ...withoutVoice } = context;
    say(describeVoiceInPrompt(prompt, buildPrompt({ task, context: withoutVoice, assets })));
  }

  // For the image cards, never for the prompt.
  const cardFacts = CARD_TASKS.includes(task)
    ? buildCardFacts({
        task,
        config,
        league: shownLeague,
        teams: teamsShown(),
        players: asOf?.players ?? players,
        week,
        // A trade report's prompt has no ranking in it, but its cards show each side's rank.
        previousRankings: isTransactionEdition ? lastPublishedRankings() : previousRankings,
        upcomingAnalysis,
        priorWeekAnalysis,
        weekUnderway,
        likelyLineups,
        weekAnalysis,
        played: weekPlayed,
        bracket,
        lastPlaceBattle: battle,
        rivalries,
        gradedPredictions,
        rosterIdOf: (name) => teamIdentityFor({ ...ctx, teams: teamsShown() }).rosterIdFor(name, { week }),
        enrichedTransactions,
        ...(task === 'preview' || task === 'recap' ? weeksForCards({ ...ctx, week }) : {}),
        asOf,
      })
    : null;

  // Saved when the prompt is built, not when posts come back, so the next
  // tank watch measures movement from this one in the paste-into-a-chat
  // workflow too. A re-run for the same week replaces it.
  const tankWatchPath = isTankWatch ? store.saveTankWatch(league.season, week, draftOrder) : null;

  return {
    built: true,
    task,
    week,
    format,
    prompt,
    context,
    cardFacts,
    fileStem: editionFileStem({ task, season: league.season, week, rosterId: planTeam?.rosterId ?? null }),
    league,
    teams,
    store,
    previousRankings,
    rivalries,
    // A transaction edition, a tank watch, a future stock edition and a
    // five-year plan end with no machine-readable block: there is no
    // prediction to grade and no ranking to carry movement from.
    recordsBlock: !(isTransactionEdition || isTankWatch || isFutureStock || isFiveYearPlan),
    tankWatchPath,
  };
}

/** The heading buildPrompt puts above the league's data: only a prompt file holds it. */
const PROMPT_HEADING = /^[ \t]*# LEAGUE CONTEXT[ \t]*$/m;

/** What a reply's block holds, 'predictions' or 'ranking', or null when it is neither. */
function blockKind(block) {
  if (!Array.isArray(block) || block.length === 0) return null;
  const every = (test) => block.every((entry) => entry && typeof entry === 'object' && test(entry));
  if (every((entry) => 'predicted_winner' in entry || 'predicted_chop' in entry)) return 'predictions';
  if (every((entry) => 'rank' in entry && 'team' in entry)) return 'ranking';
  return null;
}

/**
 * Refuses a pasted reply that is plainly not `task`'s, an edition that ends
 * with no block: nothing in it, the prompt itself, or another edition's reply.
 * Its length and style are never a reason.
 */
function refuseWrongReply(task, text) {
  if (splitPosts(text).length === 0) {
    throw new Error(`That file is empty, so nothing was saved. Copy the whole ${task} reply from the chat into it.`);
  }
  if (PROMPT_HEADING.test(text)) {
    throw new Error(
      'That is the prompt file, not the reply (it holds "# LEAGUE CONTEXT"), so nothing was saved.\n' +
        'Paste the prompt into a chat, then save what the chat answers.',
    );
  }
  const found = findJsonBlock(text);
  const kind = found.status === 'found' ? blockKind(found.value) : null;
  if (kind) {
    throw new Error(
      `That reply ends with a ${kind} block, and a ${task} reply has none, so nothing was saved.\n` +
        "It looks like another edition's reply: check --task.",
    );
  }
}

/**
 * Saves an edition's whole reply (store.saveEdition) and says so, naming the
 * date of the different one it replaces (`before`), if any.
 */
function saveReply({ store, season, week, task, before, reply, log }) {
  const path = store.saveEdition(season, week, task, reply);
  log.say(`Saved the whole reply → ${path}`);
  if (!before) return;
  const date = /^\d{4}-\d{2}-\d{2}/.exec(before.savedAt ?? '')?.[0];
  log.say(
    `It replaced the week ${week} ${task} reply saved ${date ? `on ${date}` : 'earlier (its date is not on file)'}.` +
      (task === FIVE_YEAR_PLAN_TASK ? ' One five-year plan is kept a week, whichever team it is for.' : ''),
  );
}

/**
 * Saves a finished reply, and files its machine-readable tail (recordBlock)
 * when its edition has one (`recordable` in src/options.mjs).
 *
 * `from` says where the reply came from. 'pasted' is a reply pasted back from
 * a chat (the `record` command, the website's paste-back box): it must end
 * with its block, and a missing one is refused. 'generated' is a reply just
 * written for an edition (`--generate`): a missing block is reported, not
 * refused, since the posts are already written.
 *
 * `league` and `teams` are the opened league's. `teams` is required for an
 * edition that files a block: every team name in it is pinned to its roster
 * before anything is saved. For any other edition no name is checked, and
 * only the reply is saved; a pasted one that is plainly not that edition's
 * reply is refused (refuseWrongReply).
 *
 * The whole reply goes to editions/<season>/week-<n>-<task>.json
 * (store.saveEdition), once any block is filed, with `writtenBy`
 * ({ package, version, surface }) when the caller says who filed it, so
 * inspectLeague (src/inspect.mjs) can report it. One is kept a week for each
 * edition: replacing a different one is said through `log`, and the same text
 * again leaves it as it is.
 *
 * → true when a block was filed (and the reply saved with it), 'saved' when only
 *   the reply was (or already is), and false when nothing was. The website tests
 *   a preview or ranking for exactly true.
 */
export function recordEdition({
  task,
  week,
  text,
  store,
  league,
  teams,
  previousRankings = null,
  from = 'pasted',
  writtenBy = null,
  writtenAfterTheFact = undefined,
  log = SILENT,
}) {
  const edition = editionNamed(task);
  const onlySaved = Boolean(edition?.savesReply && !edition.recordable);
  // Required: without the roster, a typo'd or renamed team would be filed as
  // written and become a "new" team with no history. recordBlock alone keeps
  // teams optional, for its own tests.
  if (!onlySaved && !Array.isArray(teams)) {
    throw new Error(
      "recordEdition needs the `teams` argument (the opened league's team list, as prepareEdition returns it) " +
        'so every team name in the reply can be pinned to its roster.',
    );
  }
  const found = findJsonBlock(text);
  const block = found.status === 'found' ? found.value : null;
  if (onlySaved) {
    if (from === 'pasted') refuseWrongReply(task, text);
    else if (splitPosts(text).length === 0) {
      log.warn(`The ${task} reply is empty, so it was not saved.`);
      return false;
    }
    log.say(`Saving the ${task} reply for week ${week}.`);
  } else if (from === 'pasted') {
    if (found.status === 'unreadable') {
      throw new Error(
        'Found the JSON block after the last %%% but could not read it as JSON.\n' +
          'Copy the whole reply from the chat again; the block may have been cut off or edited.',
      );
    }
    if (!block) {
      throw new Error(
        'No JSON block found at the end of that file.\n' +
          'Copy the whole reply from the chat, including the JSON block after the last %%%.',
      );
    }
    log.say(`Recording ${task} for week ${week}.`);
  }
  const backfilled =
    writtenAfterTheFact === undefined ? isWrittenAfterTheFact({ task, league, week }) : Boolean(writtenAfterTheFact);
  if (backfilled) {
    log.say(`Week ${week} is before the current week: recording this ${task} as written after the fact.`);
  }
  const before = store.loadEdition(league.season, week, task);
  const again = before?.text === text;
  if (!onlySaved) {
    const recorded = recordBlock({ store, league, week, task, block, previousRankings, say: log.say, teams, backfilled, again });
    if (!recorded) return false;
  }
  // The whole reply is kept beside its tail, so the edition can be read again
  // later; the rankings and predictions files hold only what the block said.
  if (again) log.say(`This ${task} reply is already saved for week ${week}; it is kept as it is.`);
  else saveReply({ store, season: league.season, week, task, before, reply: { text, from, writtenBy, backfilled }, log });
  return onlySaved ? 'saved' : true;
}

/**
 * Files the machine-readable tail of an edition.
 *
 * Previews end with their predictions and ranking editions end with their
 * order. Saving them is what lets a later edition grade a prediction or print
 * "↑2" without anyone re-typing anything.
 *
 * `again` says the same reply is already saved: what it filed is then written
 * only when it would differ (a ranking whose earlier week has been recorded
 * since gets its arrows).
 *
 * Exported so a test can watch what it writes without a real store on disk.
 */
export function recordBlock({
  store,
  league,
  week,
  task,
  block,
  previousRankings,
  say,
  teams = null,
  backfilled = false,
  again = false,
}) {
  const sameAs = (filed, key, entries) =>
    Boolean(filed) &&
    Boolean(filed.backfilled) === backfilled &&
    JSON.stringify(filed[key]) === JSON.stringify(entries);
  if (!Array.isArray(block) || block.length === 0) {
    say('No machine-readable block found in the output — nothing recorded for next week.');
    return false;
  }

  // With the league's teams to hand, every name in the block is pinned to a
  // roster id before anything is saved, because team names change mid-season
  // and roster ids do not. A name that matches no team is refused outright:
  // filing it would silently turn a typo into a "new" team with no history.
  // Without teams (a bare call, as in some tests) names are filed as written.
  // An edition written after the fact named each team as its week did
  // (readLeagueAsOf), so its names are read against that week's first: a
  // team renamed since, or a name another team has taken since, still lands
  // on the roster the prompt meant.
  const identity = teams
    ? teamIdentityFor({ teams: backfilled ? teamsUnderWeekNames({ teams, store, league, week }) : teams, store, league })
    : null;

  // Both previews make a called shot and both file it the same way. What is
  // being called differs — a winner where games are played, the week's chop
  // where they are not — but that is a difference gradePredictions reads off
  // the record's own fields, so the storage path does not need to know.
  if (task === 'preview' || task === 'survival-preview') {
    const filed = identity ? pinPredictionsToRosters(block, identity) : block;
    if (again && sameAs(store.loadPredictions(league.season, week), 'predictions', filed)) {
      say(`Its ${block.length} predictions are already recorded.`);
      return true;
    }
    const path = store.savePredictions(league.season, week, filed, backfilled ? { backfilled: true } : undefined);
    say(`Recorded ${block.length} predictions → ${path}`);
    say(
      task === 'survival-preview'
        ? `Run \`grade --week ${week}\` once the chop is settled to score them.`
        : "Next week's recap will grade them.",
    );
    return true;
  }

  // Every edition that ranks files the same way, so a new one cannot be
  // publishable and unrecordable at the same time. A survival ranking is
  // filed under the same `week-N` label an ordinary one uses, which is what
  // lets the next week's edition measure movement against it.
  if (RANKING_TASKS.includes(task)) {
    const seasonLong = task === 'preseason-rankings' || task === 'postseason';
    const label =
      task === 'preseason-rankings' ? 'preseason' : task === 'postseason' ? 'final' : `week-${week}`;
    let ordered = block
      .filter((entry) => entry && entry.team)
      .map((entry, index) => ({ rank: Number(entry.rank) || index + 1, team: String(entry.team) }))
      .sort((a, b) => a.rank - b.rank);
    let previous = previousRankings ?? store.loadPreviousRankings(league.season, week);
    if (identity) {
      const pinned = attachRosterIds(ordered, identity);
      if (pinned.unresolved.length) throw new Error(describeUnresolved(pinned.unresolved, identity));
      ordered = pinned.entries;
      // Last week's file is read as published; its names are resolved as they
      // were meant that week, so a team renamed since still lines up.
      if (previous) {
        previous = {
          ...previous,
          rankings: attachRosterIds(previous.rankings, identity, { week: previous.week ?? null }).entries,
        };
      }
    }
    const ranked = withMovement(ordered, previous);
    if (again && sameAs(store.loadRankings(league.season, label), 'rankings', ranked)) {
      say(`Its ${ranked.length} rankings are already recorded.`);
      return true;
    }
    const path = store.saveRankings(league.season, label, {
      season: String(league.season),
      label,
      week: seasonLong ? null : week,
      publishedAt: new Date().toISOString(),
      // Written after its week: it sets the next edition's arrows, but the
      // league never read it at the time (withQuotability).
      ...(backfilled ? { backfilled: true } : {}),
      rankings: ranked,
    });
    say(`Recorded ${ranked.length} rankings → ${path}`);
    for (const entry of ranked) {
      say(`  ${String(entry.rank).padStart(2)}. ${entry.team} ${movementLabel(entry.movement)}`);
    }
    return true;
  }

  say(`Nothing to record for a ${task} edition.`);
  return false;
}

/**
 * Adds the roster behind every team a prediction names.
 *
 * The names stay exactly as published — they are what the recap quotes back —
 * and the roster ids ride alongside so the grade does not depend on nobody
 * renaming their team before the result is in.
 */
function pinPredictionsToRosters(predictions, identity) {
  const unresolved = [];
  const roster = (name) => {
    if (name === undefined || name === null) return undefined;
    const id = identity.rosterIdFor(name);
    if (id === null) unresolved.push(name);
    return id;
  };
  const pinned = predictions.map((prediction) => {
    if (!prediction || typeof prediction !== 'object') return prediction;
    const extra = {};
    if (prediction.predicted_chop !== undefined) {
      extra.predicted_chop_roster = roster(prediction.predicted_chop);
    } else {
      extra.roster_a = roster(prediction.team_a);
      extra.roster_b = roster(prediction.team_b);
      extra.predicted_winner_roster = roster(prediction.predicted_winner);
    }
    return { ...prediction, ...extra };
  });
  if (unresolved.length) throw new Error(describeUnresolved([...new Set(unresolved)], identity));
  return pinned;
}
