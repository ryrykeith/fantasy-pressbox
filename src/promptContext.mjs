/**
 * Assembles the package handed to the language model.
 *
 * A prompt is three things, in this order:
 *   1. system.md            — who the publication is and what it may not do
 *   2. prompts/<task>.md    — what this particular edition must contain
 *   3. a JSON context block — the only facts that exist
 *
 * The JSON block is authoritative. If a number is not in it, the model has no
 * business printing that number. Keeping facts in structured form rather than
 * prose is what makes that rule enforceable.
 */
import { ageStageSummary, ageStageText, playerAgeStage } from './analysis/fiveYearPlan.mjs';
import { rankEmojiOf, resolveAgeCurves, resolveFutureStockWeights, resolveRankingChoice } from './settings.mjs';
import {
  capabilityGap,
  hasMatchups,
  hasEliminations,
  hasFutureDraftCapital,
  refuseEditionWithoutCapability,
} from './format.mjs';
import { providerOf } from './providers.mjs';
import { hasShortBlock, renderContextBlocks, renderFormatBlocks, renderLengthBlocks } from './promptTemplate.mjs';
import { describePlayer, emptySlotPlayer } from './league/players.mjs';
import { currentSeeds, formatRecord, seededTeams, seedsByWinsThenPointsFor } from './analysis/standings.mjs';
import { prospectBoardView } from './prospectBoard.mjs';
import { TANK_WATCH_TASK, tankWatchPrize, tankWatchUnavailable, tankWatchView } from './tankWatch.mjs';
import { draftProjectionView, pickProjection, tradedPicksOf, tradePicksUnavailable, tradeProspectBoard } from './tradePicks.mjs';
import {
  draftOrderUnprojectedReason,
  sideDraftPosition,
  startingLineupPoints,
  tankSignalsUnavailable,
} from './tradeDraftPosition.mjs';
import { bestBallStartersBasis } from './analysis/bestBallStarters.mjs';
import { lineupEffect } from './tradeFit.mjs';
import { FUTURE_STOCK_TASK, futureStockUnavailable, futureStockView, refuseFutureStock } from './futureStock.mjs';
import { LAST_SEASON_TASKS } from './lastSeason.mjs';
import { ordinal } from './leagueAge.mjs';
import { describeRankingEdition, describeWeeks, rankingGap, summarizeSkippedWeeks } from './rankingGap.mjs';
import {
  FIVE_YEAR_PLAN_TASK,
  fiveYearPlanUnavailable,
  fiveYearPlanView,
  planQuotesMarket,
  refuseFiveYearPlan,
} from './fiveYearPlan.mjs';
import { voiceForPrompt } from './voice.mjs';

const TASK_PROMPTS = {
  'preseason-rankings': 'preseason-power-rankings.md',
  rankings: 'weekly-power-rankings.md',
  preview: 'weekly-preview.md',
  'survival-preview': 'survival-preview.md',
  recap: 'weekly-recap.md',
  'chop-recap': 'chop-recap.md',
  'survival-rankings': 'survival-rankings.md',
  postseason: 'postseason-power-rankings.md',
  'trade-report': 'trade-report.md',
  'waiver-report': 'waiver-report.md',
  [TANK_WATCH_TASK]: 'tank-watch.md',
  [FUTURE_STOCK_TASK]: 'future-stock.md',
  [FIVE_YEAR_PLAN_TASK]: 'five-year-plan.md',
};

export const TASKS = Object.keys(TASK_PROMPTS);

/**
 * Editions about the week's transactions rather than its scores. They read
 * the enriched transactions (src/analysis/transactions.mjs) and, for a trade,
 * the market values a grade is anchored to — and they replace the incidental
 * `transactions` colour every other edition gets, rather than repeating it.
 */
export const TRANSACTION_TASKS = ['trade-report', 'waiver-report'];

/**
 * Editions that get no incidental `transactions` colour. A transaction edition
 * carries the full structure instead. A tank watch and a future stock edition
 * are about who holds which pick, and the generic "do not mention trades"
 * absence would forbid the very ownership they report. A five-year plan is
 * the same, and its options (who to sell, which picks to spend) are trades.
 */
const WITHOUT_TRANSACTION_COLOUR = [...TRANSACTION_TASKS, TANK_WATCH_TASK, FUTURE_STOCK_TASK, FIVE_YEAR_PLAN_TASK];

/**
 * Editions about a week that has not been played yet.
 *
 * Everything else is about a week that already happened. The distinction
 * decides which side of "now" `dangerBoardView` draws its chop line on: a
 * survival preview must never see the week it is about (its scores do not
 * exist yet), while a chop recap is *about* the week that just settled and
 * must see exactly that week's chop line, not the one before it.
 *
 * src/options.mjs reads the same list (EDITIONS' `forwardLooking`), which
 * decides which way prepareEdition and `record` offset `resolveWeek`
 * — imported from here rather than duplicated, so the two decisions can never
 * drift apart.
 */
export const FORWARD_LOOKING_TASKS = ['preview', 'survival-preview'];

/**
 * Ranking editions written for a league whose field never shrinks.
 *
 * All three assume every team that started the season is still in it and can
 * still hold a rank. That assumption is the whole reason a format where teams
 * are chopped needs a ranking of its own rather than a variant of these —
 * buildPrompt refuses all three for such a format, the same second line of
 * defence every other format-specific edition carries.
 */
const FIXED_FIELD_RANKING_TASKS = ['preseason-rankings', 'rankings', 'postseason'];

/**
 * Editions that put the league in order, and are therefore steered by the
 * per-format weight sets in config/rankings.yml.
 *
 * Worth naming rather than repeating, because the list decides three separate
 * things: which editions get the roster picture, which get future draft
 * capital, and which ask src/config.mjs#resolveRankingWeights for a weight set
 * at all. That last one has teeth — a format with no set of its own is refused
 * outright rather than ranked on somebody else's — so asking for one in an
 * edition that ranks nobody would block it on a decision it never reads.
 *
 * Exported because src/options.mjs (RECORDABLE_TASKS) and src/edition.mjs
 * need the same list to decide what `record`
 * will accept and what shape recordBlock files — one list, so a new ranking
 * edition cannot be publishable and unrecordable at the same time.
 */
export const RANKING_TASKS = [...FIXED_FIELD_RANKING_TASKS, 'survival-rankings'];

/**
 * Editions that carry the team strength rating (src/analysis/strength.mjs):
 * the rankings of a league whose field is fixed, and the future stock. Not
 * survival-rankings: a guillotine league gets no strength rating, because its
 * ranking already judges the floor, which is a different question.
 */
export const STRENGTH_TASKS = [...FIXED_FIELD_RANKING_TASKS, FUTURE_STOCK_TASK];

/**
 * Editions that carry the declared rivalries (src/rivalries.mjs) with their
 * head-to-head records (src/analysis/rivalry.mjs): a preview and a recap mark
 * a matchup between rivals, and a trade report marks a trade between them.
 * The survival editions play no matchups and are left as they are.
 */
export const RIVALRY_TASKS = ['preview', 'recap', 'trade-report'];

/**
 * Reads a prompt file and resolves its format-conditional sections (see
 * src/promptTemplate.mjs) for `formatType`. A file with no such sections reads
 * the same for every format, so `formatType` may be omitted for it.
 *
 * Prompts ship with the package and arrive as `assets` (src/assets.mjs): this
 * module reads no file. Whether a workspace's own prompt shadows the shipped
 * one is decided by the readText the assets were loaded with (the CLI's is
 * diskReadText in src/config.mjs), so an override's text goes through
 * renderFormatBlocks exactly as the shipped prompt's does.
 *
 * Its `<!-- if: field -->` sections are kept only when `context` has the
 * field (renderContextBlocks); with no context, none is. Its
 * `<!-- length: -->` sections follow `context.length`: "short" on a short
 * edition, and absent, meaning full, on every other.
 */
function readPrompt(file, formatType, assets, context = null) {
  if (!assets || typeof assets.prompt !== 'function') {
    throw new Error('Building a prompt needs the loaded assets: pass loadAssets(readText) (src/assets.mjs).');
  }
  const forFormat = renderFormatBlocks(assets.prompt(file).trim(), formatType, file);
  const text = renderLengthBlocks(renderContextBlocks(forFormat, context, file), context?.length, file);
  if (!text) throw new Error(`Prompt file prompts/${file} is empty.`);
  return text;
}

/** The prompt file an edition is written from, e.g. `weekly-recap.md`. */
export const promptFileFor = (task) => TASK_PROMPTS[task] ?? null;

/**
 * Whether `assets`' prompt for an edition has a short layout for this format.
 * A league folder's own prompt file written before there was one has not, and
 * neither has an edition whose prompt was never given one: both build full.
 */
export function hasShortLayout(task, formatType, { assets }) {
  const file = promptFileFor(task);
  return hasShortBlock(renderFormatBlocks(assets.prompt(file).trim(), formatType, file));
}

// One compact line per player. It lives beside the player dictionary
// (src/league/players.mjs), so a provider's normalizer can write the same
// transaction lines every edition prints.
export { describePlayer };

/** e.g. "QB Josh Allen (BUF) [Questionable]": a starter without his points. */
function starterLabel(entry) {
  const where = entry.nflTeam ? ` (${entry.nflTeam})` : '';
  const injury = entry.injuryStatus ? ` [${entry.injuryStatus}]` : '';
  return `${entry.slot} ${entry.name}${where}${injury}`;
}

/**
 * e.g. "QB Josh Allen (BUF) 35.66". A starter the provider reported no points
 * for (null) is never printed as a number: he was on his bye, or his points
 * are not known.
 */
function describeStarter(entry) {
  const points = entry.points === null ? (entry.onBye ? 'on bye, no points' : 'no points reported') : entry.points;
  return `${starterLabel(entry)} ${points}`;
}

/** An analyzed starter that is an empty slot: the analysis keeps only the stand-in's name. */
const isEmptySlot = (entry) => entry.name === emptySlotPlayer().name;

/**
 * A side's lineup for a game not over yet, one line per slot: "QB Sam Example
 * (BUF) [Questionable]", "RB Al Example (NYJ) on bye", "FLEX empty". Null when
 * no lineup is set (no starters, or only empty slots).
 *
 * Without `underway` no line has a point. With it (a week that has begun) a
 * starter with points gets them: "RB Sam Example (BUF) 18.4 so far". One at 0
 * gets no number: Sleeper reports 0 both for a player yet to play and for one
 * who played and scored nothing, and ESPN's null is not known either.
 *
 * A starter is on bye when the provider said so (ESPN) or his NFL team is in
 * `teamsOnBye`. One with points played, so his team on file is not the one he
 * had that week, and he is not marked.
 */
function upcomingStarters(side, teamsOnBye, { underway = false } = {}) {
  const starters = side.starters ?? [];
  if (starters.every(isEmptySlot)) return null;
  return starters.map((entry) => {
    if (isEmptySlot(entry)) return `${entry.slot} empty`;
    const onBye = entry.onBye || (teamsOnBye.has(entry.nflTeam) && !entry.points);
    const soFar = underway && entry.points ? ` ${entry.points} so far` : '';
    return `${starterLabel(entry)}${onBye ? ' on bye' : ''}${soFar}`;
  });
}

/** e.g. "RB Sam Example (BUF) [Questionable] averages 14.2 over 5 games": a best ball player likely to count. */
const describeLikely = (entry) =>
  `${starterLabel(entry)} averages ${entry.pointsPerGame} over ${entry.games} game${entry.games === 1 ? '' : 's'}`;

/** The players with points in a best ball side's best lineup so far, or null when nobody has any. */
function countingNow(side) {
  const scored = (side.starters ?? []).filter((entry) => !isEmptySlot(entry) && entry.points);
  return scored.length ? scored.map((entry) => `${starterLabel(entry)} ${entry.points} so far`) : null;
}

/**
 * `context.bestBall`: the one place an edition says that lineups set themselves.
 * A preview's also says what its lists of players are, a transaction edition's
 * what the players outside a projected lineup are worth, and one with bye
 * exposure whose byes it counts.
 */
function bestBallView({ task = null, byeExposure = null, likelyLineups = null, underway = false } = {}) {
  const scoredWeeks = byeExposure?.find((entry) => entry.scoredWeeks)?.scoredWeeks;
  return {
    note:
      'Lineups set themselves in this league. Nobody chooses one: after the games, the highest-scoring legal lineup ' +
      "on each roster is that team's score.",
    ...(TRANSACTION_TASKS.includes(task)
      ? {
          depth:
            'A projected starter is only a player likely to count. Everyone else on a roster is depth that can score: ' +
            'any of them counts in a week he outscores someone in the lineup.',
        }
      : {}),
    ...(scoredWeeks ? { byeExposure: bestBallStartersBasis(scoredWeeks) } : {}),
    ...(likelyLineups?.weeks.length
      ? {
          likelyToCount:
            `Each team's best legal lineup by points per game this season, from ${describeWeeks(likelyLineups.weeks)}. ` +
            'A game is a week he scored in: a week at 0 points is left out of his average. It says what these ' +
            'players have averaged, not that they will count.',
        }
      : {}),
    ...(underway
      ? {
          countingNow:
            'The players with points who are in the best lineup so far; `pointsSoFar` is what that lineup adds up to. ' +
            'Neither is final: any player can still drop out of it, even one whose game is over, when a teammate ' +
            'outscores him.',
        }
      : {}),
  };
}

function describeBench(entry) {
  const where = entry.nflTeam ? ` (${entry.nflTeam})` : '';
  return `${entry.position ?? '?'} ${entry.name}${where} ${entry.points}`;
}

/**
 * Slimmed team view: enough to judge a roster, small enough to send.
 *
 * `record` and `pointsAgainst` are both opponent-shaped facts — wins are won
 * against somebody, and points against are somebody else's points — so a format
 * that plays no matchups gets neither, and cannot cite either. That is the same
 * rule `survivalStandingsView` applies to a compact standing and `teamWeekView`
 * applies to a single week, applied here to the season. `pointsFor` and
 * `potentialPoints` stay: a team's own scoring is a fact in any format, and in
 * a format with no games it is the only one there is. A best ball league gets no
 * `potentialPoints`: set beside `pointsFor`, it can only judge a lineup.
 */
function rosterView(team, players, { headToHead = true, taxiSlots = 0, bestBall = false } = {}) {
  const describe = (id) => describePlayer(id, players[id]);
  const taxi = new Set(team.taxiIds || []);
  const reserve = new Set(team.reserveIds || []);
  return {
    team: team.name,
    manager: team.manager,
    ...(headToHead
      ? {
          record: formatRecord(team.record),
          pointsAgainst: team.seasonPointsAgainst,
        }
      : {}),
    pointsFor: team.seasonPointsFor,
    // Absent, not null, where the provider reports none (ESPN): the
    // `seasonPotentialPoints` unavailable entry says why.
    ...(team.seasonPotentialPoints === null || bestBall ? {} : { potentialPoints: team.seasonPotentialPoints }),
    // A past week's roster (src/asOfWeek.mjs) is that week's matchup data,
    // which does not say who was on the taxi squad, nor on some providers who
    // was on injured reserve. A list it cannot give is null, and is left out
    // rather than shown empty; `rosterSlots` in `unavailable` says why.
    ...(team.playerIds === null ? {} : { roster: team.playerIds.filter((id) => !taxi.has(id) && !reserve.has(id)).map(describe) }),
    // A league with no taxi slots has no taxi squad to report, only an empty
    // array the model might read as a squad that happens to be empty.
    ...(taxiSlots > 0 && team.taxiIds !== null ? { taxiSquad: [...taxi].map(describe) } : {}),
    ...(team.reserveIds === null ? {} : { injuredReserve: [...reserve].map(describe) }),
  };
}

/**
 * One team's week, flattened into lines instead of nested objects.
 *
 * `record` is a head-to-head fact — wins are won against somebody — so a format
 * that plays no matchups does not get one, and cannot cite one.
 */
function teamWeekView(side, { includeRecord = true } = {}) {
  return {
    team: side.team,
    manager: side.manager,
    points: side.points,
    // Why `points` is null: a best ball lineup that cannot be worked out.
    ...(side.pointsUnavailable ? { pointsUnavailable: side.pointsUnavailable } : {}),
    ...(includeRecord
      ? { record: formatRecord(side.record) }
      : {}),
    potentialPoints: side.potentialPoints,
    lineupEfficiency: side.lineupEfficiency,
    starters: side.starters.map(describeStarter),
    bestBenchPerformances: side.benchHighlights.map(describeBench),
    // Absent when a player's points are unknown (src/analysis/week.mjs): never built around the gap.
    ...(side.optimalLineup
      ? {
          bestPossibleLineup: side.optimalLineup
            .filter((slot) => slot.name)
            .map((slot) => `${slot.slot} ${slot.name} ${slot.points}`),
        }
      : {}),
  };
}

/**
 * Who came out ahead in a game. In a week that is not settled
 * (src/analysis/week.mjs, `notFinal`) nobody has won: the same two teams are
 * its `leader` and `trailer`, null when level or not known.
 */
const outcomeView = ({ winner, loser }, notFinal) =>
  notFinal ? { leader: winner, trailer: loser } : { winner, loser };

/** A week's award facts, in outcomeView's words when the week is not settled. */
function awardFactsView({ awards, notFinal }) {
  if (!notFinal) return awards;
  return Object.fromEntries(
    Object.entries(awards).map(([key, fact]) => {
      if (key === 'highestLosingScore') return ['highestTrailingScore', fact];
      if (fact && (key === 'biggestBlowout' || key === 'closestGame')) {
        return [key, { ...outcomeView(fact, true), margin: fact.margin }];
      }
      return [key, fact];
    }),
  );
}

/** A played game, flattened into lines instead of nested objects. */
function gameView(game, notFinal) {
  return {
    ...outcomeView(game, notFinal),
    margin: game.margin,
    teams: game.teams.map((side) => teamWeekView(side)),
  };
}

/** The plain-English name of a position, for prose the model will echo. */
const POSITION_LABEL = { RB: 'running back', WR: 'wide receiver', TE: 'tight end' };

/**
 * The kind of player a reception premium actually rewards at each position.
 *
 * "An every-down tight end" and "a pass-catching running back" are the players
 * a premium makes valuable; "a high-volume TE" is a description of a statistic.
 * The first tells a model what to look for on a roster, the second does not.
 */
const PREMIUM_PLAYER_PHRASE = {
  RB: 'a pass-catching running back',
  WR: 'a high-target wide receiver',
  TE: 'an every-down tight end',
};

/**
 * Fantasy football's ordinary passing touchdown.
 *
 * Not a Sleeper detail — it is the value nearly every league uses, and the
 * number a manager has in mind when they call six-point passing touchdowns
 * unusual. Kept here rather than imported from the Sleeper defaults table so
 * that provider field names stay behind src/sleeper/.
 */
const ORDINARY_PASSING_TOUCHDOWN = 4;

/**
 * What this league's scoring does to the value of a position.
 *
 * The scoring profile is facts: a tight end catch is worth 1.5 here. On its own
 * that changes nothing — a model handed the number reports the number and goes
 * on ranking tight ends as ordinary flex pieces. What changes an edition is the
 * sentence saying what the number means for a ranking, so every entry carries
 * the fact and the instruction together, the same way `unavailable` does.
 *
 * Derived rather than written into the prompt files because an instruction
 * about TE premium is noise in a league that does not have one, and a prompt
 * file cannot leave itself out. Only settings that differ upward from the
 * ordinary case produce an entry; a league on Sleeper's defaults gets none,
 * and its prompt says nothing about premiums it does not have.
 *
 * The instructions are deliberately about relative positional value rather
 * than arithmetic. Told a tight end catch is worth 1.5, a model will try to do
 * sums with it. Told an every-down tight end is a structural advantage, it
 * ranks the roster that has one above the roster that does not — which is the
 * judgement a power ranking is actually made of.
 */
function describePositionalValue(scoring) {
  if (!scoring) return [];

  const entries = [];

  if (scoring.superflex) {
    entries.push({
      factor: 'superflex',
      why: 'This league starts more than one quarterback, so startable quarterbacks are scarce.',
      instruction:
        'Treat quarterback quality as worth more than the raw ranking weight suggests — the ' +
        'scarcity compounds. A team starting two quarterbacks it trusts holds a structural ' +
        'advantage over one streaming the second, even when the rest of the rosters look level. The ' +
        'scarcity is in quarterbacks who start. A backup who starts only when the quarterback above him ' +
        'is out (a contingent backup) is insurance, worth a line at most and only for the chance he starts ' +
        'again: never weigh him as a starter, as meaningful superflex depth, or as a meaningful cost to the ' +
        'team that gives him up.',
    });
  }

  const passingTouchdown = scoring.passing?.touchdown ?? null;
  if (passingTouchdown !== null && passingTouchdown > ORDINARY_PASSING_TOUCHDOWN) {
    entries.push({
      factor: 'passingTouchdown',
      why: `A passing touchdown is worth ${passingTouchdown} here, not the ordinary ${ORDINARY_PASSING_TOUCHDOWN}.`,
      instruction:
        'Quarterbacks score more relative to every other position than they usually do. A genuine ' +
        'difference-maker at quarterback separates teams further than the ranking weight implies, ' +
        'and a quarterback throwing three touchdowns is a bigger share of a winning score here.',
    });
  }

  const reception = scoring.reception ?? {};
  const base = reception.base ?? 0;

  if (base >= 1) {
    entries.push({
      factor: 'receptionTier',
      why: `Every reception is worth ${base}, so target volume is scoring in its own right.`,
      instruction:
        'Rate target earners and high-floor pass catchers above boom-or-bust yardage producers, ' +
        'and treat a running back who catches passes as materially more valuable than one who ' +
        'only runs.',
    });
  }

  for (const position of reception.premiumPositions ?? []) {
    const { perCatch, bonus } = reception.byPosition?.[position] ?? {};
    if (!bonus) continue;
    const label = POSITION_LABEL[position] ?? position;
    const player = PREMIUM_PLAYER_PHRASE[position] ?? `a high-volume ${label}`;
    entries.push({
      factor: `receptionPremium:${position}`,
      why:
        `A ${label} catch is worth ${perCatch} in this league — ${bonus} more than the ${base} ` +
        'every other position is paid for the same catch.',
      instruction:
        `Treat ${player} as a genuine positional advantage and rank it as one, not as an ` +
        `ordinary flex piece. A roster holding one is ahead of a roster without, and a ${label} ` +
        'out-producing the ones on every other roster is often where a week was decided.',
    });
  }

  return entries;
}

/**
 * Awards that only exist because two teams played each other.
 *
 * Keys are the ones in config/editorial.yml. A league with no matchups is never
 * shown them switched on: the facts behind them can never arrive, and an award
 * advertised as available is an invitation to invent the fact it needs.
 */
const MATCHUP_ONLY_AWARDS = ['biggest_blowout', 'closest_game', 'highest_losing_score'];

/** Awards for how a manager set a lineup, which nobody does in a best ball league. */
const LINEUP_ONLY_AWARDS = ['manager_of_week', 'lineup_malpractice', 'bench_pain'];

/** The award switches left for a league whose games and lineups can support them; the card facts read the same ones. */
export function awardsView(awards, { headToHead, bestBall }) {
  const left = [...(headToHead ? [] : MATCHUP_ONLY_AWARDS), ...(bestBall ? LINEUP_ONLY_AWARDS : [])];
  return Object.fromEntries(Object.entries(awards).filter(([key]) => !left.includes(key)));
}

/**
 * The rank emoji as the model sees it: the mode, the table that applies and,
 * when emoji are off, the rule in words. Without the rule an empty table is
 * easy to read as "pick your own".
 */
function rankEmojiView(config, length) {
  const { mode, table } = rankEmojiOf(config);
  if (mode !== 'none') return { mode, table };
  return {
    mode,
    table: {},
    rule:
      `Print no rank emoji anywhere: not beside a team in a ranking, ${length === 'short' ? '' : 'not in a tier list, '}` +
      'and not beside a team in a standings line, a matchup header or a recap.',
  };
}

/** The ranking weights and the preset that chose them, as editorialView carries them. */
function rankingChoiceView(rankings, formatType) {
  const { preset, weights } = resolveRankingChoice(rankings, formatType);
  return { rankingPreset: preset, rankingWeights: weights };
}

function editorialView(config, league, task, length) {
  const { format } = league;
  const formatType = format?.type;
  return {
    tone: config.editorial.tone,
    roastIntensity: config.editorial.roast_intensity,
    rankEmoji: rankEmojiView(config, length),
    sleeperMaxChars: config.editorial.output.sleeper_max_chars,
    // Weights are per-format: a redraft league is never judged on the dynasty
    // set's dynasty_value/future_draft_capital factors, and a guillotine
    // league is judged on a weekly floor neither of the others weighs at all.
    // Only an edition that actually ranks asks for them — the ranking prompt
    // files are the only readers — and only an edition that asks is refused
    // when its format has no set of its own, which is what lets a league
    // publish the editions it does have while a weight set it never reads is
    // still being specified.
    //
    // `rankingPreset` names what the league ranks for (`balanced`,
    // `win-now`, `rebuild`), so a ranking can say so; null when the league
    // wrote its own weights. The prompts never print the numbers.
    ...(RANKING_TASKS.includes(task) ? rankingChoiceView(config.rankings, formatType) : {}),
    // A dynasty trade report follows the preset a league declares (win-now
    // or rebuild) when it weighs this season against the ones after it. Only
    // a declared preset travels, never the weights, and resolving it refuses
    // one this format does not have, as a ranking would.
    ...(task === 'trade-report' && formatType === 'dynasty' && config.rankings?.preset
      ? { rankingPreset: resolveRankingChoice(config.rankings, formatType).preset }
      : {}),
    // The future stock edition has its own set rather than its league
    // format's: the dynasty set has no age factor and weighs this week's form
    // far more than a forward-looking ranking should.
    ...(task === FUTURE_STOCK_TASK ? { rankingWeights: resolveFutureStockWeights(config.rankings) } : {}),
    movementGuidance: config.rankings.weekly,
    bannedPhrases: config.editorial.banned_phrases ?? [],
    awards: awardsView(config.editorial.awards ?? {}, {
      headToHead: hasMatchups(format),
      bestBall: league.bestBall === true,
    }),
  };
}

/**
 * The field still in the league, in the order it was given.
 *
 * One answer for every view that shows teams in a format where the field
 * shrinks — the compact standing, and the roster picture a survival ranking
 * judges. A chopped team is removed rather than sorted to the bottom or marked
 * somehow: left in a list, it is a team a model can rank, cite or write about
 * in the present tense, and in this format it is not in the league any more.
 * Where it does belong is `eliminationHistoryView`, in the week it went.
 */
function survivingTeams(teams, eliminationLedger) {
  const eliminatedIds = new Set((eliminationLedger?.history ?? []).map((entry) => entry.rosterId));
  return teams.filter((team) => !eliminatedIds.has(team.rosterId));
}

/**
 * Survivor standings for a format where teams are eliminated during the season.
 *
 * Win-loss is not a concept here — Sleeper's record comes from matchups nobody
 * played, and reporting it would hand the model a fact to cite that is really
 * fiction. The only standing that means anything is cumulative points among
 * teams still alive, so that is the entire sort key. `pointsAgainst` is left
 * out for the same reason `record` is: it is an opponent's score, and this
 * format has no opponents.
 *
 * A chopped team is not merely dropped to the bottom — it is removed from this
 * list entirely and moves to `eliminationHistoryView` instead, so a model
 * reading standings never sees a team that is no longer in the league.
 */
function survivalStandingsView(teams, eliminationLedger) {
  return survivingTeams(teams, eliminationLedger)
    .slice()
    .sort((a, b) => b.seasonPointsFor - a.seasonPointsFor)
    .map((team) => ({
      team: team.name,
      manager: team.manager,
      pointsFor: team.seasonPointsFor,
    }));
}

/**
 * Every chop so far, in the week it happened — kept apart from the live
 * standings above so a model can never mistake an eliminated team for one
 * still alive. An empty list is itself a fact worth stating: nobody chopped
 * yet, rather than an absent key a model has no way to distinguish from "not
 * tracked here".
 */
function eliminationHistoryView(eliminationLedger) {
  return (eliminationLedger?.history ?? [])
    .slice()
    .sort((a, b) => a.week - b.week)
    .map((entry) => ({ team: entry.team, week: entry.week }));
}

/**
 * The waiver market for a guillotine league: what each survivor has left to
 * spend, and the player pool each chop dumped onto the wire for them to
 * spend it on.
 *
 * src/analysis/faab.mjs deals only in player ids and numbers; turning a
 * released player id into a line a model can read is this file's job, the
 * same split rosterView already makes for a team's own roster. A pool whose
 * matchup data was never fetched carries `note` instead of a player list —
 * see src/analysis/faab.mjs#releasedPool — and that note is passed through
 * unchanged rather than papered over, so an editor knows to go fetch it.
 */
function faabMarketView(faabMarket, players) {
  const describe = (id) => describePlayer(id, players[id]);
  return {
    leagueBudget: faabMarket.budget,
    balances: faabMarket.balances.map((entry) => ({
      team: entry.team,
      spent: entry.spent,
      remaining: entry.remaining,
    })),
    releasedPools: faabMarket.releasedPools.map((pool) => ({
      week: pool.week,
      releasedBy: pool.team,
      ...(pool.note ? { note: pool.note } : {}),
      players: pool.playerIds.map(
        (id) =>
          pool.playerPoints?.[id] === null
            ? `${describe(id)} — no points reported that week`
            : `${describe(id)} — ${pool.playerPoints?.[id] ?? 0} pts that week`,
      ),
      ...(pool.bids?.length
        ? {
            bids: pool.bids.map(
              (bid) => `${bid.wonBy} won ${describe(bid.playerId)} for $${bid.amount} (week ${bid.week})`,
            ),
          }
        : {}),
    })),
  };
}

/**
 * The chop-line picture an elimination edition is allowed to cite.
 *
 * `lastCompletedWeek` is a historical fact — the score it actually took to
 * survive the most recently *settled* week, and how close the team that
 * survived came to not surviving. What counts as "most recently settled"
 * depends on which side of that week the calling edition sits:
 *
 * - A **forward-looking** edition (survival preview) is about a week that has
 *   not been played yet. There is deliberately no chop line for it: it is set
 *   by scores that do not exist yet, and a number offered for it would be a
 *   guess wearing the tool's authority. The caller passes `beforeWeek: week`,
 *   so that week itself is excluded.
 * - A **backward-looking** edition (chop recap) is *about* the week that just
 *   finished, and that week's own chop is the headline fact it exists to
 *   report. The caller passes `beforeWeek: week + 1`, so that week is the one
 *   `lastCompletedWeek` describes rather than the one before it.
 *
 * Weeks at or after `beforeWeek` are dropped rather than trusted to be absent.
 * src/analysis/danger.mjs already skips a week that was never played, but a
 * week *in progress* is "played" by that test — Sunday afternoon has real
 * points on the board — and a chop line drawn under a third of a week's scores
 * would be wrong in the most convincing way available. So a week that has not
 * actually finished never sets one, however much of it Sleeper has scored —
 * which for a survival preview is the week being previewed, and for a chop
 * recap can only be a week later than the one it is reporting on.
 *
 * `floors` is the forward-looking half, and the reason ceiling is not here:
 * this format eliminates the lowest score, so the number that predicts danger
 * is the one a roster falls to on a bad week, not the one it reaches on a good
 * one. Roster ids are dropped throughout — the model reads names.
 *
 * Floors are restricted to the field still alive, for the same reason
 * survivalStandingsView removes a chopped team rather than sorting it to the
 * bottom. src/analysis/danger.mjs#rollingFloor deliberately reports every
 * roster that ever scored — a chop recap has good reason to look one up — but
 * this edition reads the list worst-first as "who is in danger this week", and
 * a chopped team's floor is the worst in the league almost by definition,
 * because it is why they went. Left in, an eliminated team heads the list of
 * teams to watch.
 *
 * `lastCompletedWeek.scoringOrder` is NOT filtered the same way: the team
 * chopped in that week belongs in that week's record, sitting on the line it
 * failed to clear. That is history, and history is not rewritten here.
 */
function dangerBoardView(dangerBoard, { beforeWeek, eliminationLedger }) {
  const completed = (dangerBoard?.weeks ?? []).filter((entry) => entry.week < beforeWeek);
  const last = completed.at(-1) ?? null;
  const eliminatedIds = new Set((eliminationLedger?.history ?? []).map((entry) => entry.rosterId));

  return {
    ...(last
      ? {
          lastCompletedWeek: {
            week: last.week,
            chopLine: last.chopLine,
            survivalMargin: last.survivalMargin,
            scoringOrder: last.teams.map((entry) => ({
              rank: entry.rank,
              team: entry.team,
              points: entry.points,
              marginAboveChopLine: entry.marginAboveChopLine,
            })),
          },
        }
      : {}),
    floors: (dangerBoard?.floors ?? [])
      .filter((entry) => !eliminatedIds.has(entry.rosterId))
      .map((entry) => ({
        team: entry.team,
        lowest: entry.lowest,
        median: entry.median,
        weeksPlayed: entry.weeksPlayed,
      })),
  };
}

/**
 * How many starters each survivor is about to lose to an NFL bye, and which
 * ones.
 *
 * src/analysis/byeExposure.mjs deals only in player ids, the same split
 * rosterView and faabMarketView already make; naming the player is this file's
 * job. The count travels alongside the names because it is the fact that
 * ranks the risk, and a model handed only a list will describe it rather than
 * compare it.
 */
function byeExposureView(byeExposure, players) {
  const describe = (id) => describePlayer(id, players[id]);
  return byeExposure.map((entry) => ({
    team: entry.team,
    // A best ball team whose starters are not known has no count, never a 0.
    ...(entry.startersUnavailable
      ? { unavailable: entry.startersUnavailable }
      : {
          weeks: entry.weeks.map((weekEntry) => ({
            week: weekEntry.week,
            startersOnBye: weekEntry.startersOnBye,
            players: weekEntry.playerIds.map(describe),
          })),
        }),
  }));
}

/**
 * A team's season so far, as the facts a contender-or-rebuilder read is made of.
 *
 * `seeds` is null where the league does not seed by wins then points for
 * (seedsByWinsThenPointsFor): the seed is then absent, and the `playoffField`
 * unavailable entry says why. `maxPointsFor` is absent where the provider
 * reports no season potential points.
 */
function teamStandingView(team, seeds, headToHead) {
  if (!team) return null;
  return {
    team: team.name,
    ...(headToHead
      ? {
          record: formatRecord(team.record),
          ...(seeds ? { currentSeed: seeds.get(team.rosterId) ?? null } : {}),
        }
      : {}),
    pointsFor: team.seasonPointsFor,
    ...(team.seasonPotentialPoints === null ? {} : { maxPointsFor: team.seasonPotentialPoints }),
  };
}

/** Current seeds where the league seeds by wins then points for, else null (not known, or no playoffs to seed). */
const seedsFor = (league, teams) => (!league.noPlayoffs && seedsByWinsThenPointsFor(league) ? currentSeeds(teams) : null);

/**
 * What a starter was ranked on. Ranked on points per rostered game (no
 * `projection` key): "14.1". Ranked on per-game average and projection:
 * "14.1/g, proj 13.2"; a player with no projection to blend says why
 * ("9.6/g, bye") and is ranked on his average alone. A contingent backup
 * reads "fill-in games not counted, proj 3.1" (or "no projection: 0"): he is
 * ranked on his projection alone.
 */
function starterValueText(starter) {
  if (starter.contingent) {
    const projection = !('projection' in starter) || starter.projection === null ? 'no projection: 0' : `proj ${starter.projection}`;
    return `fill-in games not counted, ${projection}`;
  }
  if (!('projection' in starter)) return `${starter.pointsPerGame ?? 'unscored'}`;
  const average = starter.pointsPerGame === null ? 'no games' : `${starter.pointsPerGame}/g`;
  return `${average}, ${starter.projection === null ? starter.projectionNote : `proj ${starter.projection}`}`;
}

/** A projected lineup as lines: "WR DJ Moore 14.1/g, proj 13.2", or "WR EMPTY" for a hole. */
const starterLines = (shape) =>
  shape.projectedStarters.map((starter) =>
    starter.id ? `${starter.slot} ${starter.name} ${starterValueText(starter)}` : `${starter.slot} EMPTY`,
  );

/** "QB 2, RB 4, WR 5, TE 2" — how deep the roster is at each startable position. */
const depthLine = (shape) =>
  Object.entries(shape.byPosition)
    .map(([position, { rostered }]) => `${position} ${rostered}`)
    .join(', ');

/**
 * A player's market entry, or null when FantasyCalc does not price him. Null
 * rather than absent, so "not priced" and "no market at all" read differently.
 */
function playerMarket(id, market) {
  const entry = market?.players?.[id];
  if (!entry) return null;
  return {
    value: entry.value,
    overallRank: entry.overallRank,
    positionRank: entry.positionRank === null ? null : `${entry.position ?? ''}${entry.positionRank}`,
    age: entry.age,
  };
}

/**
 * A traded pick: whose it was, how that team stands today, what the market
 * says a pick of that round is worth generically and per tier, and — for the
 * draft this season decides, when the league declares its order — where it is
 * projected to land (src/tradePicks.mjs#pickProjection).
 *
 * The market's tiers are the same for every pick of the round, so they stay as
 * context beside the projection. A pick with no projection is covered by the
 * `projectedDraftSlot` unavailable entry, which forbids guessing its slot.
 */
function pickView(pick, { teamsById, seeds, headToHead, market, draftOrder, board }) {
  const priced = market?.picks?.[`${pick.season}-${pick.round}`];
  const projection = pickProjection(pick, { draftOrder, board });
  return {
    pick: `${pick.season} round ${pick.round}`,
    originalTeam: teamsById.get(pick.originalRosterId)?.name ?? `Roster ${pick.originalRosterId}`,
    originalTeamNow: teamStandingView(teamsById.get(pick.originalRosterId), seeds, headToHead),
    ...(market ? { market: priced ? { generic: priced.generic, tiers: priced.tiers } : null } : {}),
    ...(projection ? { projection } : {}),
  };
}

/**
 * The market value of what one side received: players plus each pick at its
 * generic (untiered) value. Summed here so the model compares two numbers
 * rather than doing arithmetic, and anything unpriced is named rather than
 * counted as zero.
 *
 * `bestAsset` is the single most valuable item in the total, so a total built
 * from several middling pieces is never read as one premium piece: a market
 * pays more for one star than for the same value spread across three players.
 * Null when nothing is priced. `count` is every item on the list, priced or
 * not, so the model can say a sum is built from more pieces.
 *
 * Used for what a side received and for what it gave up.
 */
function marketTotal(received, market, { withPicks, nameOf }) {
  let value = 0;
  let bestAsset = null;
  const unpriced = [];
  const add = (item, worth) => {
    value += worth;
    if (!bestAsset || worth > bestAsset.value) bestAsset = { item, value: worth };
  };
  for (const player of received.players) {
    const entry = market.players[player.id];
    if (entry) add(nameOf(player), entry.value);
    else unpriced.push(nameOf(player));
  }
  if (withPicks) {
    for (const pick of received.picks) {
      const generic = market.picks[`${pick.season}-${pick.round}`]?.generic;
      const item = `${pick.season} round ${pick.round} pick`;
      if (Number.isFinite(generic)) add(item, generic);
      else unpriced.push(item);
    }
  }
  return {
    value,
    basis: withPicks ? 'players plus picks at their generic value' : 'players only',
    bestAsset,
    count: received.players.length + (withPicks ? received.picks.length : 0),
    unpriced,
  };
}

/**
 * A side's roster as lines: projected starters and depth before and after the
 * move, as of the week it was made. Shared by every transaction edition, so a
 * trade and a pickup describe the acquiring roster's shape identically.
 */
function sideRosterView(side) {
  if (!side.roster) return { note: side.rosterNote };
  return {
    asOfWeek: side.roster.asOfWeek,
    valueBasis: side.roster.valueBasis,
    startersBefore: starterLines(side.roster.before),
    startersAfter: starterLines(side.roster.after),
    depthBefore: depthLine(side.roster.before),
    depthAfter: depthLine(side.roster.after),
  };
}

/**
 * A history week's points: the number, or what is known when the provider
 * reported none (never 0, which would be a made-up score).
 */
const weekPointsLine = (w) => {
  if (w.points !== null) return w.points;
  return w.onBye ? 'on bye, no points' : 'no points reported';
};

/**
 * Each moved player's week-by-week points and the roster that banked them.
 * Nobody starts or benches anyone in a best ball league: a player counted, or
 * he did not.
 */
const playerHistoryView = (history, describe, { bestBall = false } = {}) => {
  const [inLineup, outOfIt] = bestBall ? ['counted', 'did not count'] : ['started', 'benched'];
  return history.map((item) => ({
    player: describe(item.id),
    weeks: item.weeks.map((w) => `week ${w.week}: ${w.team}, ${weekPointsLine(w)}, ${w.started ? inLineup : outOfIt}`),
  }));
};

/**
 * What `playerHistory` leaves out, for the model to read: a week on disk that
 * is not settled has no score and no lineup worth citing, so a player with no
 * line for it was not "scoreless" in it. Null when the history covers every
 * week on disk.
 */
const playerHistoryNote = (transaction, { bestBall = false } = {}) => {
  const left = transaction.historyLeftOut ?? [];
  if (left.length === 0) return null;
  const covers =
    transaction.historyThrough === null || transaction.historyThrough === undefined
      ? 'no week is settled yet'
      : `it covers weeks through ${transaction.historyThrough}`;
  const list = left.length === 1 ? `week ${left[0]} is` : `weeks ${left.join(', ')} are`;
  return (
    `${list} not played yet, so ${covers}. Never write that a player scored 0 or ${bestBall ? 'did not count' : 'was benched'} in a week ` +
    'that is not listed: it has not been played.'
  );
};

/**
 * Every completed waiver claim and free-agent move in the week, one entry per
 * acquiring roster, in the shape a verdict on value needs.
 *
 * Fit is computable and general standing is not, so what travels is the
 * roster's shape around the move (`startsAfter`, `startedBefore`, depth), the
 * cost against the budget and the week's rival bids (`faab`, `market`), and
 * what each player scored afterwards. Trades are not pickups and are left to
 * tradesView.
 */
function pickupsView(transactions, { league = null, teams, players, headToHead }) {
  const teamsById = new Map(teams.map((team) => [team.rosterId, team]));
  const seeds = seedsFor(league, teams);
  const describe = (id) => describePlayer(id, players[id]);

  return transactions
    .filter((transaction) => transaction.type === 'waiver' || transaction.type === 'free_agent')
    .flatMap((transaction) =>
      transaction.sides.map((side) => {
        const startsAfter = new Map((side.roster?.received ?? []).map((item) => [item.id, item.startsAfter]));
        const startedBefore = new Map((side.roster?.gaveUp ?? []).map((item) => [item.id, item.startedBefore]));
        return {
          type: transaction.type,
          week: transaction.week,
          completedAt: transaction.completedAt,
          team: side.team,
          manager: teamsById.get(side.rosterId)?.manager ?? null,
          standing: teamStandingView(teamsById.get(side.rosterId), seeds, headToHead),
          added: side.received.players.map((player) => ({
            player: describe(player.id),
            startsAfter: startsAfter.get(player.id) ?? null,
          })),
          dropped: side.gaveUp.players.map((player) => ({
            player: describe(player.id),
            startedBefore: startedBefore.get(player.id) ?? null,
          })),
          ...(side.faab ? { faab: side.faab } : {}),
          ...(side.market ? { market: side.market } : {}),
          roster: sideRosterView(side),
          playerHistory: playerHistoryView(transaction.playerHistory, describe, league ?? {}),
          ...(playerHistoryNote(transaction) ? { playerHistoryNote: playerHistoryNote(transaction, league ?? {}) } : {}),
          scoring: transaction.scoring,
        };
      }),
    );
}

/** "SWR 2" for a depth chart slot; null when there is no slot or it names neither position nor order. */
function depthChartLabel(depthChart) {
  if (!depthChart) return null;
  const label = [depthChart.position, depthChart.order].filter((part) => part !== null && part !== undefined).join(' ');
  return label || null;
}

/**
 * One season of a moved player's availability (src/analysis/availability.mjs)
 * as facts with their season. Only what is known travels: a missed week is a
 * regular starter's alone; a backup's weeks without a game say he did not
 * play, and his snap share is left out, because it measures his role.
 */
function availabilitySeasonView(season, id) {
  const base = { season: season.season, through: `week ${season.throughWeek}` };
  if (season.unavailable?.[id]) return { ...base, unavailable: season.unavailable[id] };
  const facts = season.players?.[id];
  if (!facts) return null;
  if (!facts.onRecord && !facts.missedWeeks.length) {
    return { ...base, noStatsOnRecord: `No NFL game or stats row on record for him in ${season.season}.` };
  }
  const view = {
    ...base,
    role:
      facts.role === 'starter'
        ? `regular starter (${facts.roleFrom.map((from) => (from === 'starts' ? 'started most of the games he played' : "top of his position on today's depth chart")).join('; ')})`
        : facts.role === 'backup'
          ? facts.fillInStarts
            ? 'backup (his starts this season were fill-ins: see roleAhead)'
            : 'backup'
          : 'role not known',
    gamesPlayed: facts.gamesPlayed,
    ...(facts.teamGames !== null ? { teamGames: facts.teamGames } : {}),
    gamesStarted: facts.gamesStarted,
  };
  if (facts.gamesStarted === null) view.gamesStartedUnknown = 'Starts were not reported for these games.';
  else if (facts.startsUnknown) view.gamesStartedUnknown = `Starts were not reported for ${facts.startsUnknown} of the games played.`;
  if (facts.role === 'starter') view.missedWeeks = facts.missedWeeks;
  if (facts.didNotPlayWeeks.length) {
    view.didNotPlay = {
      weeks: facts.didNotPlayWeeks,
      why:
        facts.role === 'backup'
          ? 'did not play (backup): his team played, he was not its regular starter'
          : 'did not play: whether he was a regular starter is not known',
    };
  }
  if (facts.unaccountedWeeks.length) view.weeksWithoutAGameByeUnknown = facts.unaccountedWeeks;
  if (facts.byeWeeks.length) view.byeWeeks = facts.byeWeeks;
  if (facts.snapShare !== null) {
    view.offensiveSnapShare = `${Math.round(facts.snapShare * 100)}%`;
    view.snapShareGames = facts.snapShareGames;
  }
  view.pointsPerGamePlayed = facts.pointsPerGamePlayed;
  if (facts.fillInStarts) view.pointsPerGamePlayedNote = 'Includes his fill-in starts: not his expected weekly output.';
  return view;
}

/** "weeks 7–18", or "week 7" for one week. */
const weekSpan = (from, through) => (from === through ? `week ${from}` : `weeks ${from}–${through}`);

/**
 * A rest-of-season projection (src/analysis/projectedRole.mjs) in words:
 * "about 8.2 a week (weeks 7–18)" when it is steady, "about 8.2 a week
 * through week 8, about 4.0 from week 9" where it changes level.
 */
function restOfSeasonText(segments) {
  const about = (segment) => `about ${segment.pointsPerGame.toFixed(1)} a week`;
  if (segments.length === 1) {
    const [only] = segments;
    return `${about(only)} (${weekSpan(only.fromWeek, only.throughWeek)})`;
  }
  return segments
    .map((segment, index) => {
      const when =
        index === 0
          ? `through week ${segment.throughWeek}`
          : index === segments.length - 1
            ? `from week ${segment.fromWeek}`
            : `in ${weekSpan(segment.fromWeek, segment.throughWeek)}`;
      return `${about(segment)} ${when}`;
    })
    .join(', ');
}

/**
 * Whether a moved player's starts were fill-ins, as facts: the weeks he
 * started and, for a contingent backup, who was out above him each of those
 * weeks and his average from those games, labelled as a fill-in figure.
 */
function fillInView(entry, describeAbove) {
  if (entry.contingentUnknown) return { fillInCheck: `Not known: ${entry.contingentUnknown}` };
  const role = entry.role;
  if (!role) return {};
  const view = { startsThisSeason: role.startWeeks };
  if (role.contingent) {
    const out = [...new Set(role.fillIns.flatMap((fillIn) => fillIn.outAbove))];
    return {
      ...view,
      role: 'contingent backup',
      fillIn: {
        weeks: role.fillIns.map((fillIn) => fillIn.week),
        why:
          `every start came in a week a player listed above him on today's depth chart did not play ` +
          `(${role.fillIns.map((fillIn) => `week ${fillIn.week}: ${fillIn.outAbove.map(describeAbove).join(', ')} out`).join('; ')})`,
        above: out.map(describeAbove),
        pointsPerGame: role.fillInPointsPerGame,
        note: 'A fill-in figure from those starts, not his expected weekly output.',
      },
    };
  }
  if (!role.startWeeks.length) return view;
  if (role.unknown) return { ...view, fillInCheck: `Not known: ${role.unknown}` };
  if (!entry.depthChart) {
    return { ...view, fillInCheck: 'Not known: he has no slot on today\'s depth chart.' };
  }
  return { ...view, startsWereFillIns: false };
}

/**
 * A moved player's role ahead (src/pipeline.mjs#readProjectedRoles): his
 * projected points a week for the rest of the regular season, split where the
 * projection changes level, the weeks it does not project him to play, and
 * whether his starts were fill-ins. Null when none was read at all.
 */
function roleAheadView(roles, id, describeAbove) {
  if (!roles || typeof roles.unavailable === 'string') return null;
  if (roles.restOfSeasonOver) return null;
  const entry = roles.players[id];
  if (!entry) return null;
  const projection = entry.restOfSeason;
  if (!projection) return { unavailable: roles.unavailable[id], ...fillInView(entry, describeAbove) };
  const view = {
    restOfSeason: projection.segments.length
      ? restOfSeasonText(projection.segments)
      : `no projection for ${weekSpan(projection.fromWeek, projection.throughWeek)}`,
  };
  if (projection.segments.length > 1) {
    view.restOfSeasonLevels = projection.segments.map((segment) => ({
      weeks: weekSpan(segment.fromWeek, segment.throughWeek),
      pointsPerGame: segment.pointsPerGame,
      projectedGames: segment.weeks,
    }));
  }
  if (projection.segments.length && projection.notProjectedWeeks.length) view.notProjectedWeeks = projection.notProjectedWeeks;
  if (projection.byeWeek !== null) view.byeWeek = projection.byeWeek;
  return { ...view, ...fillInView(entry, describeAbove) };
}

/**
 * Where the moved players' rest-of-season projections come from, and the
 * share a projection must change by to be split.
 */
function projectedRolesMetaView(roles) {
  return {
    source: roles.source,
    weeks: weekSpan(roles.fromWeek, roles.throughWeek),
    points: roles.points,
    splitWhenLevelChangesBy: `${Math.round(roles.share * 100)}%`,
    ...(roles.caveats?.length ? { pointsCaveats: roles.caveats } : {}),
  };
}

/**
 * The `unavailable` entries for the role ahead: no rest-of-season projections
 * (none read, or the regular season over), or no way to check fill-in starts.
 */
function projectedRolesUnavailable(roles) {
  if (!roles || typeof roles.unavailable === 'string') {
    return [
      {
        field: 'projections',
        why:
          (roles?.unavailable
            ? `Rest-of-season projections are not reported for this league: ${roles.unavailable}`
            : 'Rest-of-season projections were not read for this edition.') +
          ' A player traded recently has played only a few games for his new team.',
        instruction:
          'Do not state, estimate or recall any player\'s projection for the rest of the season, and do not say ' +
          'his role is growing or shrinking. Do not call any player a fill-in starter. Treat a game or two of ' +
          'post-trade production in `playerHistory` as a small sample, not evidence.',
      },
    ];
  }
  if (roles.restOfSeasonOver) {
    return [
      {
        field: 'projections',
        why: `The regular season ends in week ${roles.throughWeek}, so no regular-season week is left to project.`,
        instruction: 'Say nothing about any player\'s projected role for the rest of this regular season.',
      },
    ];
  }
  if (roles.contingentUnavailable) {
    return [
      {
        field: 'fillInStarts',
        why: `Whether a player's starts were fill-ins is not checked: ${roles.contingentUnavailable}`,
        instruction: 'Do not call any player a fill-in or contingent starter, and do not say his starts were his role.',
      },
    ];
  }
  return [];
}

/** A moved player's availability, this season first, one entry per season; null when none was read. */
function availabilityView(availability, id) {
  if (!availability || availability.unavailable) return null;
  return availability.seasons.map((season) => availabilitySeasonView(season, id)).filter(Boolean);
}

/**
 * Where the moved players' availability comes from: the source, the seasons
 * and weeks it covers, and the points it reports, with every way those points
 * differ from the league's own scoring (src/pipeline.mjs#playerPointsScoring).
 */
function availabilityMetaView(availability) {
  return {
    source: availability.source,
    seasons: availability.seasons.map((season) => ({ season: season.season, through: `week ${season.throughWeek}` })),
    points: availability.points,
    ...(availability.caveats.length ? { pointsCaveats: availability.caveats } : {}),
  };
}

/** The `unavailable` entries for availability: none read at all, or a season's byes unknown. */
function availabilityUnavailable(availability, context) {
  if (!availability || availability.unavailable) {
    return [
      {
        field: 'availability',
        why: availability?.unavailable
          ? `Games played, started and missed are not reported for this league: ${availability.unavailable}`
          : 'Games played, started and missed were not read for this edition.',
        instruction:
          'Do not state, estimate or recall how many games any player has played, started or missed, or his snap ' +
          'share, and do not call any player durable or fragile. Grade on the other facts, and say once that ' +
          'availability was not available.',
      },
    ];
  }
  const unaccounted = new Set();
  for (const trade of context.trades ?? []) {
    for (const side of trade.sides ?? []) {
      const backedUp = (side.lineupEffect?.depthMove?.depth ?? []).flatMap((entry) => entry.backsUp);
      for (const player of [...side.received.players, ...side.gaveUp.players, ...backedUp]) {
        for (const season of player.availability ?? []) {
          if (season.weeksWithoutAGameByeUnknown) unaccounted.add(season.season);
        }
      }
    }
  }
  const seasons = availability.seasons.filter((season) => season.byeWeeksUnavailable && unaccounted.has(season.season));
  if (!seasons.length) return [];
  return [
    {
      field: 'availabilityByeWeeks',
      why: seasons.map((season) => season.byeWeeksUnavailable).join(' '),
      instruction:
        'A week in `weeksWithoutAGameByeUnknown` may have been his bye: do not call it a missed game, and quote no ' +
        'number of team games where `teamGames` is not given.',
    },
  ];
}

/**
 * Every trade in the week, one entry per trade, in the shape a grade needs.
 *
 * Built from src/analysis/transactions.mjs#enrichTransactions — ids become
 * readable lines here, the split every other view in this file makes. Picks
 * are dropped wholesale where they are worth nothing (`withPicks` false): a
 * redraft league re-drafts from scratch and a guillotine team may not be here
 * to use one, so a pick there is not a small asset but no asset.
 */
function tradesView(
  transactions,
  {
    league = null,
    teams,
    players,
    headToHead,
    withPicks,
    market,
    draftOrder = null,
    draftRule = null,
    board = null,
    rivalriesBetween = () => [],
    availability = null,
    projectedRoles = null,
    ageCurves = null,
  },
) {
  const teamsById = new Map(teams.map((team) => [team.rosterId, team]));
  const nameOf = (rosterId) => teamsById.get(rosterId)?.name ?? `Roster ${rosterId}`;
  // Each side's change in projected weekly lineup points, and — where the
  // order is projected — its draft position and any tank signal.
  const lineupAndDraft = (side) => {
    const lineup = startingLineupPoints(side.roster);
    const position = draftOrder ? sideDraftPosition({ side, lineup, draftOrder, rule: draftRule, nameOf }) : null;
    const effect = lineupEffectView(side);
    return {
      roster: { ...sideRosterView(side), ...(lineup ? { startingLineupPoints: lineup } : {}) },
      ...(effect ? { lineupEffect: effect } : {}),
      ...(position ?? {}),
    };
  };
  // Which projected starters the trade changes; where it changes none, the
  // depth it added and the starters that depth backs up, with how often they
  // have played (src/tradeFit.mjs). In a best ball league, the received players
  // outside the projected lineup, who can score all the same.
  const lineupEffectView = (side) => {
    const effect = lineupEffect(side.roster, players, { bestBall: league?.bestBall === true });
    if (!effect) return null;
    const view = {
      startersChanged: effect.startersChanged,
      entered: effect.entered.map(describe),
      left: effect.left.map(describe),
    };
    if (effect.depthReceived) return { ...view, depthThatCanScore: effect.depthReceived.map(describe) };
    if (!effect.depthMove) return view;
    return {
      ...view,
      depthMove: {
        read:
          'No projected starter changes: nothing this side received enters its projected lineup, and nothing it ' +
          'gave up was in it. This is a depth move. It is worth what that depth covers — how often the starters ' +
          'it backs up have missed games — not the market total it took back.',
        depth: effect.depthMove.map((entry) => ({
          player: describe(entry.id),
          backsUp: entry.backsUp.map((id) => {
            const seasons = availabilityView(availability, id);
            return { starter: describe(id), ...(seasons?.length ? { availability: seasons } : {}) };
          }),
          ...(entry.backsUp.length ? {} : { note: 'No projected starter plays his position: he backs up no one directly.' }),
        })),
      },
    };
  };
  const playerName = (player) => players[player.id]?.name ?? player.name ?? `Player ${player.id}`;
  const seeds = seedsFor(league, teams);
  const describe = (id) => describePlayer(id, players[id]);
  // The depth chart is the player file's, as downloaded: today's, not the
  // chart when the trade was made, and the line says so.
  const describeMoved = (id) => {
    const slot = depthChartLabel(players[id]?.depthChart);
    return slot ? `${describe(id)}, ${slot} on today's depth chart` : describe(id);
  };
  // Dynasty only: a redraft or guillotine league passes no curves, so no stage.
  const stageOf = (id) => playerAgeStage(players[id], ageCurves);
  const ageStage = (id) => {
    if (!ageCurves) return {};
    const result = stageOf(id);
    return { ageCurve: result.stage ? { ...result, text: ageStageText(result) } : result };
  };
  const stageSummary = (side) =>
    ageCurves
      ? {
          ageCurveSummary: {
            received: ageStageSummary(side.received.players.map((player) => stageOf(player.id))),
            gaveUp: ageStageSummary(side.gaveUp.players.map((player) => stageOf(player.id))),
          },
        }
      : {};
  const available = (id) => {
    const seasons = availabilityView(availability, id);
    const roleAhead = roleAheadView(projectedRoles, id, describeMoved);
    return { ...ageStage(id), ...(seasons ? { availability: seasons } : {}), ...(roleAhead ? { roleAhead } : {}) };
  };
  const picks = (list) =>
    withPicks
      ? { picks: list.map((pick) => pickView(pick, { teamsById, seeds, headToHead, market, draftOrder, board })) }
      : {};

  // A trade the provider sent without its contents (ESPN) is the teams that
  // made it and nothing else: no sides, so nothing reads as a trade of
  // nothing. The `tradeContents` unavailable entry says why.
  const unknownContents = (trade) => ({
    week: trade.week,
    completedAt: trade.completedAt,
    teams: trade.teams,
    contentsUnknown: true,
    ...rivalriesIn(trade),
  });

  // Every declared rivalry between two of the trade's teams; a trade of
  // three or more teams can hold more than one.
  function rivalriesIn(trade) {
    const rosterIds = trade.sides?.length ? trade.sides.map((side) => side.rosterId) : (trade.rosterIds ?? []);
    const found = rivalriesBetween(rosterIds);
    return found.length ? { rivalries: found } : {};
  }

  return transactions
    .filter((transaction) => transaction.type === 'trade')
    .map((trade) => (trade.contentsUnknown ? unknownContents(trade) : {
      week: trade.week,
      completedAt: trade.completedAt,
      ...rivalriesIn(trade),
      sides: trade.sides.map((side) => {
        const startsAfter = new Map((side.roster?.received ?? []).map((entry) => [entry.id, entry.startsAfter]));
        const startedBefore = new Map((side.roster?.gaveUp ?? []).map((entry) => [entry.id, entry.startedBefore]));
        return {
          team: side.team,
          manager: teamsById.get(side.rosterId)?.manager ?? null,
          standing: teamStandingView(teamsById.get(side.rosterId), seeds, headToHead),
          received: {
            players: side.received.players.map((player) => ({
              player: describeMoved(player.id),
              startsAfter: startsAfter.get(player.id) ?? null,
              ...(market ? { market: playerMarket(player.id, market) } : {}),
              ...available(player.id),
            })),
            ...picks(side.received.picks),
            ...(side.received.faab ? { faab: side.received.faab } : {}),
          },
          gaveUp: {
            players: side.gaveUp.players.map((player) => ({
              player: describeMoved(player.id),
              startedBefore: startedBefore.get(player.id) ?? null,
              ...(market ? { market: playerMarket(player.id, market) } : {}),
              ...available(player.id),
            })),
            ...picks(side.gaveUp.picks),
            ...(side.gaveUp.faab ? { faab: side.gaveUp.faab } : {}),
          },
          ...(market
            ? {
                receivedMarketTotal: marketTotal(side.received, market, { withPicks, nameOf: playerName }),
                gaveUpMarketTotal: marketTotal(side.gaveUp, market, { withPicks, nameOf: playerName }),
              }
            : {}),
          ...stageSummary(side),
          ...lineupAndDraft(side),
        };
      }),
      playerHistory: playerHistoryView(trade.playerHistory, describe, league ?? {}),
      ...(playerHistoryNote(trade) ? { playerHistoryNote: playerHistoryNote(trade, league ?? {}) } : {}),
      scoring: trade.scoring,
    }));
}

/**
 * FantasyCalc's terms of use require its name and a link to FantasyCalc.com
 * beside its values, for non-commercial use only. The context carries the exact
 * line so the model does not paraphrase it, and src/validate.mjs checks for it.
 * The line is part of the post, so it counts toward the post-length limit.
 */
export const MARKET_CREDIT_LINE = 'Values: FantasyCalc (fantasycalc.com)';

function marketCreditView() {
  return {
    line: MARKET_CREDIT_LINE,
    instruction:
      'Any post that quotes a market value (a number from `market`, `receivedMarketTotal`, `value` or `netValue`) ' +
      `must end with this exact line on its own line: ${MARKET_CREDIT_LINE}. Leave room for it: it counts toward ` +
      'the post-length limit. A post that quotes no value needs no credit line.',
  };
}

/**
 * The team strength rating as an edition carries it. Teams by name, with no
 * roster ids, as every other view lists them; everything else is the rating
 * as src/analysis/strength.mjs built it.
 */
function strengthView(strength) {
  const { formatType, teams, ...rest } = strength;
  return {
    scale:
      'Computed by code from the facts on file, not a judgement: each team 0-100 relative to this league. Each ' +
      'component is ranked across the league and scored by rank (100 first, 0 last); the rating is the ' +
      'weighted mean of those scores. A component in `unavailable` was left out, never counted as zero.',
    ...rest,
    teams: teams.map(({ rosterId, ...team }) => team),
  };
}

/** Round to two decimals, as every score in the context is written. */
const twoDecimals = (n) => Number(n.toFixed(2));

/**
 * One declared rivalry as an edition carries it: the pair under the names they
 * go by now, the operator's name and note when they wrote one, and the
 * head-to-head record from saved history (src/analysis/rivalry.mjs#headToHead),
 * by team name with no roster ids. A pair with no saved meeting carries the
 * record's `unavailable` reason, never 0-0. `coverage` names the seasons and
 * weeks the record was read from and every season it could not be.
 * `missingWeeks` lists this season's weeks up to `through` with nothing saved
 * (absent when all are), so a record is never read as covering them.
 * `throughWeekCounted` says whether the `through` week itself is in the
 * record: a recap built before the provider has settled its week reads a
 * record that stops short of the game it is about, and must not call it current.
 */
function rivalryView({ rosterIds, teams, name, note, headToHead: record, through, missingWeeks }) {
  const nameOf = (rosterId) => (rosterId === rosterIds[0] ? teams[0] : rosterId === rosterIds[1] ? teams[1] : null);
  const score = ([a, b]) => `${teams[0]} ${twoDecimals(a)}, ${teams[1]} ${twoDecimals(b)}`;
  const coverage = {
    through: `${through.season} week ${through.week}`,
    ...(missingWeeks?.length ? { missingWeeks } : {}),
    throughWeekCounted: record.covered.some(
      ({ season, weeks }) => season === String(through.season) && weeks.includes(through.week),
    ),
    covered: record.covered.map(({ season, weeks }) => `${season}: week${weeks.length === 1 ? '' : 's'} ${weeks.join(', ')}`),
    notCovered: record.notCovered.map(({ season, reason }) => `${season}: ${reason}`),
  };
  const headToHead = record.unavailable
    ? { unavailable: record.unavailable, ...coverage }
    : {
        meetings: record.meetings,
        wins: [
          { team: teams[0], wins: record.record.wins, points: record.points[0] },
          { team: teams[1], wins: record.record.losses, points: record.points[1] },
        ],
        ties: record.record.ties,
        lastMeeting: {
          season: record.lastMeeting.season,
          week: record.lastMeeting.week,
          score: score(record.lastMeeting.points),
          winner: nameOf(record.lastMeeting.winner),
        },
        streak:
          record.streak.result === 'T'
            ? { tied: record.streak.length }
            : { team: nameOf(record.streak.holder), won: record.streak.length },
        biggestMargin: {
          season: record.biggestMargin.season,
          week: record.biggestMargin.week,
          score: score(record.biggestMargin.points),
          winner: nameOf(record.biggestMargin.winner),
          margin: record.biggestMargin.margin,
        },
        ...coverage,
      };
  return {
    teams: [...teams],
    ...(name ? { name } : {}),
    ...(note ? { note } : {}),
    headToHead,
  };
}

/**
 * Finds the declared rivalries between the given teams.
 *
 * @param rivalries  buildContext's `rivalryRecords`, or null
 * @returns `(rosterIds) => views` — every rivalry both of whose teams are in
 *   `rosterIds`, as rivalryView builds it; [] when there is none.
 */
function rivalriesAmong(rivalries) {
  if (!rivalries?.length) return () => [];
  return (rosterIds) => {
    const present = new Set(rosterIds);
    return rivalries
      .filter((rivalry) => present.has(rivalry.rosterIds[0]) && present.has(rivalry.rosterIds[1]))
      .map(rivalryView);
  };
}

/** What the market is, for the edition that quotes it. */
function marketValuesView(market) {
  return {
    source: market.source,
    settings: market.label,
    fetchedAt: market.fetchedAt,
    scale:
      'Unitless trade value; higher is worth more. Compare items to each other, not to anything outside ' +
      'this table. A `market` of null means FantasyCalc does not price that item: give it no value.',
    caveats: market.caveats ?? [],
  };
}

/**
 * `context.league.history`: `{ firstSeason, seasonNumber, source }`, or
 * `{ unavailable }` when the league's age is not known.
 */
function leagueHistoryView(history) {
  if (history.unavailable) return { unavailable: history.unavailable };
  const { firstSeason, seasonNumber, source } = history;
  return { firstSeason, seasonNumber, source };
}

/**
 * The note carried by a previous ranking that is more than one week old
 * (src/rankingGap.mjs#rankingGap): which edition the arrows measure from, the
 * weeks with no ranking in between, and the movement cap scaled by the span,
 * because `max_normal_movement` is a one-week figure.
 */
function spanNote({ from, weeksSpanned, skippedWeeks }, maxNormalMovement) {
  const edition = describeRankingEdition(from);
  const cap = Number.isFinite(maxNormalMovement)
    ? ` Scale editorial.movementGuidance.max_normal_movement by the ${weeksSpanned} weeks: ` +
      `normally keep movement within ${maxNormalMovement * weeksSpanned} spots.`
    : ` Scale editorial.movementGuidance.max_normal_movement by the ${weeksSpanned} weeks.`;
  return (
    `These arrows measure ${weeksSpanned} weeks of movement, from ${edition}. ` +
    `No ranking was recorded for ${describeWeeks(skippedWeeks)}. ` +
    `Name ${edition} as the edition the arrows measure from, and never call it last week's.` +
    cap
  );
}

/**
 * What the first-edition note says about the league itself, so "first
 * edition" is never read as "first season": `{ fact, rule }`, sentences to
 * add to the note's `why` and `instruction`, both empty when no history was
 * read. `lastSeason` and `rankedBefore` are the context's, when it has them.
 */
function leagueAgeNote(history, season, { lastSeason = null, rankedBefore = null } = {}) {
  if (!history) return { fact: '', rule: '' };
  if (history.unavailable) {
    return { fact: '', rule: ' Do not say whether the league itself is new: how long it has run is not known.' };
  }
  if (history.seasonNumber > 1) {
    return {
      fact:
        ` The league itself is not new: ${season} is its ${ordinal(history.seasonNumber)} season ` +
        `(it started in ${history.firstSeason}).`,
      rule:
        " Do not call this the league's first season and do not describe the league as new. " +
        (lastSeason
          ? 'Describe nothing from its earlier seasons beyond `lastSeason`.'
          : `Describe nothing from its earlier seasons: none of it is ${rankedBefore ? 'in this context' : 'on file'}.`),
    };
  }
  // An earlier season on file outweighs a league ID that only began this year.
  if (lastSeason || rankedBefore) return { fact: '', rule: '' };
  return { fact: ` This is also the league's first season (${season}).`, rule: '' };
}

/** A seed in words, or nothing when it is not known. */
const seedLabel = (side) => (side?.seed ? ` (seed ${side.seed})` : '');

/** A later game by its label: "the semifinal", "the fifth-place game", "the championship game". */
function gameLabel(label) {
  return /final$|^round /.test(label) ? `the ${label}` : `the ${label.replace(/ place$/, '-place')} game`;
}

/** A slot in a later game, as the team in it or the game it is filled from. */
function opponentText(opponent) {
  if (!opponent) return 'an opponent not yet decided';
  return opponent.text ?? `${opponent.name}${seedLabel(opponent)}`;
}

/** A losers-bracket game's round: "last-place game" for the one the league's declared rule makes so, else its number. */
const losersRoundLabel = (game) =>
  game.stakes.decides === 'lastPlace' ? 'last-place game' : `losers bracket, round ${game.round}`;

/** Where the lower scorer of a game on the way to the last-place game goes. */
const towardLastPlace = (stakes) => (stakes.nextDecides ? 'on to the last-place game' : 'on toward the last-place game');

/** What a losers-bracket game decides, in words; 'unknown' unless the league's declared rule says. */
function losersStakesText({ stakes }) {
  if (stakes.decides === 'lastPlace') return 'Decides last place: the lower scorer finishes last.';
  if (stakes.decides === 'towardLastPlace') return `The lower scorer goes ${towardLastPlace(stakes)}; the higher scorer does not.`;
  return 'unknown';
}

const losersGameView = (game) => ({ bracket: 'losers', round: losersRoundLabel(game), stakes: losersStakesText(game) });

/** Why nobody can be named from a played game that has to do with last place. */
const NO_OUTCOME = {
  notFinal: 'The week is not final',
  missing: 'A score is missing',
  tie: 'The game ended level',
  disagrees: "The next round of Sleeper's bracket does not follow from these scores",
};

/** Who finished last, or who goes on toward the last-place game; names nobody where the scores do not settle it. */
function losersOutcomeText({ stakes, outcome }) {
  const decides = stakes.decides === 'lastPlace';
  if (outcome.unknown) {
    return (
      `${NO_OUTCOME[outcome.unknown]}, so who ${decides ? 'finished last' : `goes ${towardLastPlace(stakes)}`} is not known. ` +
      `Report the scores and name neither team as ${decides ? 'last' : 'headed there'}.`
    );
  }
  if (decides) return `${outcome.lower.name} finished last.`;
  return `${outcome.lower.name} goes ${towardLastPlace(stakes)}; ${outcome.higher.name} does not.`;
}

/** The next round's games to name: a losers-bracket game only once Sleeper has filled both sides. */
const listedNextGames = (next) =>
  next.games.filter((game) => game.bracket === 'winners' || game.teams.every((side) => Number.isInteger(side?.rosterId)));

/**
 * `context.lastPlaceGame`: the league's own rule, in a week with a game, a bye
 * or a next-round game that has to do with last place. Null in any other week.
 */
function lastPlaceGameView(bracket) {
  if (!bracket.lastPlace) return null;
  const { next } = bracket;
  const shown = [...bracket.games, ...bracket.byes, ...(next ? [...listedNextGames(next), ...next.byes] : [])];
  const concernsIt = ({ label, stakes }) =>
    label === 'last place' || stakes?.decides === 'lastPlace' || stakes?.decides === 'towardLastPlace';
  if (!shown.some(concernsIt)) return null;
  return {
    note:
      'The league declared that its losers bracket decides last place, and that the team that scores ' +
      `${bracket.lastPlace.advances === 'lower' ? 'less' : 'more'} moves on in it. The lower scorer of the last-place ` +
      "game finishes last. This is the league's own rule: Sleeper does not report it.",
  };
}

/** Where the two totals stand, in words; `behind` and `ahead` are `{ label, points }`, or null when level or not known. */
function battleStanding(battle, { behind, ahead, recap, lastWeek }) {
  const { fromWeek, toWeek, throughWeek, final, teams, margin, decided, gaps } = battle;
  if (throughWeek === null) return 'No week that counts has been scored yet, so neither team has a total.';
  if (gaps.length) {
    return (
      `The totals are not known: a score from ${gaps.map((gap) => `week ${gap.week}`).join(' and ')} is missing. ` +
      `Give no total and do not say who is behind${recap && lastWeek ? ' or who finished last' : ''}.`
    );
  }
  if (decided) {
    return behind
      ? `${behind.label} finished last: ${behind.points} points over ${weekSpan(fromWeek, toWeek)}, ${margin} fewer than ` +
          `the ${ahead.points} of ${ahead.label}.`
      : `The totals ended level at ${teams[0].points}, so nobody has finished last. How the league breaks that tie is not known.`;
  }
  const where = behind
    ? `${behind.label} is behind ${ahead.label} by ${margin} through week ${throughWeek}: ${behind.points} to ${ahead.points}.`
    : `The two are level at ${teams[0].points} through week ${throughWeek}.`;
  return final ? where : `${where} Week ${throughWeek} is not final, so these are the totals so far and nobody has finished last.`;
}

/** What is still to come in the battle, in words, or null once every week is scored. */
function battleToCome({ toWeek, throughWeek, final, margin }, { behind, ahead, recap, week }) {
  if (week < toWeek) {
    const rest = weekSpan(week + 1, toWeek);
    const later = `${rest[0].toUpperCase()}${rest.slice(1)} still ${week + 1 === toWeek ? 'counts' : 'count'}.`;
    if (recap || !behind) return later;
    return `To go ahead this week, ${behind.label} has to outscore ${ahead.label} by more than ${margin}. ${later}`;
  }
  if (recap) return final ? null : `Week ${week} has to be scored before anyone finishes last.`;
  const last = 'This is the last week that counts';
  if (behind) {
    return (
      `${last}. To avoid finishing last, ${behind.label} has to outscore ${ahead.label} by more than ${margin}; ` +
      `by exactly ${margin}, the totals end level.`
    );
  }
  return margin === 0 || throughWeek === null ? `${last}: whichever of the two scores less finishes last.` : `${last}.`;
}

/**
 * `context.lastPlaceBattle`: the league's own rule, the two teams and their
 * totals, where the battle stands and what is still to come, in words
 * (src/analysis/lastPlaceBattle.mjs). `games` are the week's: they say whether
 * the two meet, and so which post it goes in. `underway` is a preview built
 * after its week began.
 */
function lastPlaceBattleView(battle, { task, week, games, underway = false }) {
  const { teams, behindRosterId } = battle;
  const recap = task === 'recap';
  // Only two teams that share a name need a seed to be told apart.
  const sameName = teams[0].name === teams[1].name;
  const labelled = (team) => ({ label: `${team.name}${sameName ? seedLabel(team) : ''}`, points: team.points });
  const isLevel = behindRosterId === null;
  const behind = isLevel ? null : labelled(teams.find((team) => team.rosterId === behindRosterId));
  const ahead = isLevel ? null : labelled(teams.find((team) => team.rosterId !== behindRosterId));
  const toCome = battleToCome(battle, { behind, ahead, recap, week });
  return {
    note:
      'The league declared that its two lowest regular-season teams add up their points over every playoff week ' +
      `(${weekSpan(battle.fromWeek, battle.toWeek)}), and that the lower total finishes last. A week on a bye counts ` +
      "too. This is the league's own rule: Sleeper does not report it, and no game decides it on its own.",
    totalsThroughWeek: battle.throughWeek,
    teams: teams.map((team) => ({
      team: team.name,
      seed: team.seed,
      totalPoints: team.points,
      ...(recap ? { pointsThisWeek: team.latest } : {}),
    })),
    behind: behind?.label ?? null,
    margin: battle.margin,
    standing:
      battleStanding(battle, { behind, ahead, recap, lastWeek: week === battle.toWeek }) +
      (underway ? " This week's points so far are not counted here." : ''),
    ...(toCome ? { stillToCome: toCome } : {}),
    meetThisWeek: games.some((game) => teams.every((team) => game.teams.some((side) => side.rosterId === team.rosterId))),
  };
}

/**
 * One bracket game's fields for `upcomingMatchups`: which bracket, its round
 * label, what it decides, and where its teams go next. A losers-bracket game
 * gets only its bracket and round, and `stakes: 'unknown'`: what winning or
 * losing one earns is not known (src/analysis/bracket.mjs), unless the league
 * declared that the losers bracket decides last place.
 */
function bracketGameView(game, playoff) {
  if (game.bracket === 'losers') return losersGameView(game);
  const next = playoff.waiting.find((entry) => entry.bracket === 'winners' && entry.match === game.match);
  const meets = (entry) => (entry ? `${gameLabel(entry.label)} against ${opponentText(entry.opponent)}` : null);
  const { stakes } = game;
  const said =
    stakes.decides === 'place'
      ? `Decides ${stakes.label === 'championship' ? 'the championship' : stakes.label}.`
      : `Elimination game: the winner goes on to ${meets(next?.winner) ?? 'the next round'}; the loser is out of ` +
        `the championship race${next?.loser ? ` and plays ${meets(next.loser)}` : ''}.`;
  return {
    bracket: 'winners',
    round: stakes.decides === 'place' ? gameLabel(stakes.label).replace(/^the /, '') : stakes.label,
    stakes: said,
    ...(stakes.eliminates ? { elimination: true } : {}),
    ...(next?.winner ? { winnerMeets: meets(next.winner) } : {}),
    ...(next?.loser ? { loserMeets: meets(next.loser) } : {}),
  };
}

/** `context.bracket`: the round, the byes and whom they wait for, who is out, and what is not known. */
function bracketView(playoff) {
  return {
    round: playoff.round,
    roundsTotal: playoff.roundsTotal,
    roundName: playoff.roundName,
    byes: playoff.byes.map((bye) => ({
      team: bye.name,
      bracket: bye.bracket,
      ...(bye.seed ? { seed: bye.seed } : {}),
      waitsFor:
        bye.bracket === 'winners'
          ? `${gameLabel(bye.label)} against ${opponentText(bye.opponent)}`
          : `${bye.label ? gameLabel(bye.label) : `losers-bracket round ${bye.round}`} against ${opponentText(bye.opponent)}`,
    })),
    eliminated: playoff.eliminated.map((team) => team.name),
    ...(playoff.undecided?.length ? { undecided: playoff.undecided.map((team) => team.name) } : {}),
    unknowns: playoff.unknowns,
  };
}

/** A winners-bracket game's round as said in a post: "semifinal", "fifth-place game", "championship game". */
const winnersRoundLabel = (stakes) =>
  stakes.decides === 'place' ? gameLabel(stakes.label).replace(/^the /, '') : stakes.label;

/** A place in words: champion, runner-up, then "3rd place" on. */
export const placeLabel = (place) => (place === 1 ? 'champion' : place === 2 ? 'runner-up' : `${ordinal(place)} place`);

/** A losers-bracket team's next game, named only once Sleeper has filled both sides. */
function losersNextText({ round, label, opponent }) {
  if (!Number.isInteger(opponent?.rosterId)) return `losers-bracket round ${round} against an opponent the bracket has not named yet`;
  return `${label ? gameLabel(label) : `losers-bracket round ${round}`} against ${opponent.name}`;
}

/**
 * One played bracket game's fields for `thisWeek.games`, from
 * src/analysis/bracket.mjs#bracketResults: which bracket, its round, and for
 * a winners-bracket game what the result means, in words. A losers-bracket
 * game gets no result: its scores are the whole story while its stakes are
 * unknown. One the league's declared last-place rule covers says who finished
 * last or goes on toward it.
 */
function recapGameView(game, results) {
  if (game.bracket === 'losers') {
    return { ...losersGameView(game), ...(game.outcome ? { result: losersOutcomeText(game) } : {}) };
  }
  const { stakes, result } = game;
  const routes = results.waiting.find((entry) => entry.bracket === 'winners' && entry.match === game.match);
  const meets = (entry) => (entry ? `${gameLabel(entry.label)} against ${opponentText(entry.opponent)}` : null);
  let said;
  if (!result.winner) {
    said =
      'Who won this game in the bracket is not known (bracket.unknowns says why). Report the scores; do not ' +
      'say who advances, who is out or who finished where.';
  } else if (stakes.decides === 'place') {
    said =
      stakes.place === 1
        ? `${result.winner.name} won the championship; ${result.loser.name} finished second.`
        : `${result.winner.name} finished ${ordinal(stakes.place)}; ${result.loser.name} finished ${ordinal(stakes.place + 1)}.`;
  } else {
    said =
      `${result.winner.name} advances to ${meets(routes?.winner) ?? 'the next round'}. ${result.loser.name} ` +
      (routes?.loser
        ? `is out of the championship race and plays ${meets(routes.loser)} next.`
        : 'is out of the championship race, and its season is over.');
  }
  if (result.byScores) {
    said +=
      ` The scores had ${result.byScores.name} ahead, but Sleeper's bracket records ${result.winner.name} as the ` +
      'winner: report both as they are, and do not explain the difference.';
  }
  return {
    bracket: 'winners',
    round: winnersRoundLabel(stakes),
    ...(stakes.eliminates ? { elimination: true } : {}),
    result: said,
  };
}

/**
 * `context.bracket` for a recap: the round just played, whom the teams that
 * sat it out now meet, who is out of the championship race and whose season
 * ended, the next round's games, the placings in the last round, and what is
 * not known.
 */
function recapBracketView(results) {
  const names = (list) => list.map((team) => team.name);
  const nextGame = (game) =>
    game.bracket === 'winners'
      ? { bracket: 'winners', round: winnersRoundLabel(game.stakes), teams: game.teams.map(opponentText) }
      : { bracket: 'losers', round: losersRoundLabel(game), teams: game.teams.map((side) => side.name) };
  const byeView = (bye) => ({
    team: bye.name,
    bracket: bye.bracket,
    ...(bye.seed ? { seed: bye.seed } : {}),
    meets:
      bye.bracket === 'winners'
        ? `${gameLabel(bye.label)} against ${opponentText(bye.opponent)}`
        : losersNextText(bye),
  });
  return {
    round: results.round,
    roundsTotal: results.roundsTotal,
    roundName: results.roundName,
    lastRound: results.last,
    byes: results.byes.map(byeView),
    outOfChampionshipRace: names(results.outOfTitleRace),
    seasonOver: names(results.seasonOver),
    alreadyOut: names(results.alreadyOut),
    ...(results.undecided.length ? { undecided: names(results.undecided) } : {}),
    ...(results.next
      ? {
          nextRound: {
            round: results.next.round,
            roundName: results.next.roundName,
            games: listedNextGames(results.next).map(nextGame),
            ...(results.next.byes.length ? { byes: results.next.byes.map(byeView) } : {}),
          },
        }
      : {}),
    ...(results.last
      ? { placings: results.placings.map((entry) => ({ place: entry.place, label: placeLabel(entry.place), team: entry.name })) }
      : {}),
    unknowns: results.unknowns,
  };
}

/** A playoff week's unpaired team: on a bye, out, or neither as far as the bracket says. */
function unpairedStatus(rosterId, playoff) {
  const bye = playoff.byes.find((entry) => entry.rosterId === rosterId);
  if (bye) return { status: 'bye', bracket: bye.bracket };
  if (playoff.eliminated.some((team) => team.rosterId === rosterId)) return { status: 'out' };
  if (playoff.undecided?.some((team) => team.rosterId === rosterId)) return { status: 'undecided' };
  return { status: 'unknown' };
}

/** `league.medianGame`, for a league whose records also count a weekly result against the median. */
const MEDIAN_GAME_IN_WORDS =
  "Besides its matchup, each team gets a result against the league's median score every regular-season week: a win " +
  'above it, a loss below it. A record counts two results a week, so its total is not the number of weeks or ' +
  'matchups played, and a gap of two wins can be one week.';

/**
 * `context.writtenAfterTheFact` for a past week's edition: its week, the last
 * week scored when it was built, and the moment it is written as of — the end
 * of the week, or for a preview the moment before its games.
 */
function writtenAfterTheFactView({ week, builtAfterWeek = null, forwardLooking = false }) {
  return {
    week,
    builtAfterWeek: Number.isInteger(builtAfterWeek) ? builtAfterWeek : null,
    writeAsOf: forwardLooking ? `before week ${week}'s games` : `the end of week ${week}`,
  };
}

/**
 * @param {object} input
 * @param {string} input.task one of TASKS
 * @param {object|null} input.leagueHistory from
 *        src/pipeline.mjs#readLeagueHistory: `{ firstSeason, seasonNumber,
 *        source }` or `{ unavailable }`. Null (not looked up) leaves
 *        `league.history` out of the context.
 * @param {object|null} input.lastSeason src/lastSeason.mjs#readLastSeason's
 *        view of the season before; only read by LAST_SEASON_TASKS. Null when
 *        it has no summary, or refer_to_last_season is off.
 * @param {string|null} input.earlierRankedSeason the newest earlier season with
 *        a ranking the league read (src/rankingGap.mjs#rankedInEarlierSeason);
 *        only read by a ranking with no `previousRankings`.
 * @param {boolean} input.transactionsUnavailable true when the week's
 *        transactions are unknown (captureWeek's flag), so an empty list is
 *        not reported as a quiet week.
 * @param {Array|null} input.enrichedTransactions the week's transactions from
 *        src/pipeline.mjs#readTransactions; only read by TRANSACTION_TASKS.
 * @param {object|null} input.marketValues from src/pipeline.mjs#readMarketValues:
 *        a snapshot, or `{ unavailable }` when the fetch failed.
 * @param {string|null} input.futureDraftCapitalUnavailable why a past week's
 *        pick ownership could not be rebuilt (src/pipeline.mjs#readTradedPicksAsOf);
 *        futureDraftCapital is then null and the ranking says why.
 * @param {object|null} input.eliminationLedger built by
 *        src/analysis/elimination.mjs#buildEliminationLedger; only read for a
 *        format where teams are eliminated (src/format.mjs#hasEliminations).
 * @param {object|null} input.faabMarket built by
 *        src/analysis/faab.mjs#buildFaabMarket; only read alongside
 *        eliminationLedger, for the same formats.
 * @param {object|null} input.dangerBoard built by
 *        src/analysis/danger.mjs#buildDangerBoard; the chop line and rolling
 *        floors a survival preview or a chop recap is made of.
 * @param {Array|null} input.byeExposure built by
 *        src/analysis/byeExposure.mjs#upcomingByeExposure.
 * @param {object|null} input.draftOrder from
 *        src/analysis/draftOrder.mjs#projectDraftOrder; only read by a tank watch.
 * @param {object|null} input.previousTankWatch the last tank watch before this
 *        one (store.loadPreviousTankWatch), for movement.
 * @param {object|null} input.prospectBoard the declared board for the draft
 *        class (src/config.mjs#loadProspectBoard), or null when none exists.
 * @param {object|null} input.rosterWindow from src/pipeline.mjs#readRosterWindow;
 *        only read by a future stock edition.
 * @param {object|null} input.pickCapital from src/pipeline.mjs#readPickCapital;
 *        only read by a future stock edition.
 * @param {object|null} input.strength from src/pipeline.mjs#readStrength; only
 *        read by STRENGTH_TASKS, and never for a format where teams are chopped.
 * @param {Array|null} input.rivalryRecords the declared rivalries resolved to
 *        roster ids (src/rivalries.mjs#resolveRivalries), each with
 *        `headToHead` (src/analysis/rivalry.mjs#headToHead) and `through`
 *        (`{ season, week }`, the last week the record read); only read by
 *        RIVALRY_TASKS, and only where teams meet head to head.
 * @param {Function|null} input.skippedWeekSnapshots `(week) => snapshot|null`,
 *        a week's saved snapshot; read only by a ranking whose
 *        `previousRankings` spans more than one week (`sinceLastEdition`).
 * @param {object|null} input.bracket a playoff week's bracket
 *        (src/edition.mjs#previewBracket): src/analysis/bracket.mjs#bracketWeek
 *        output, `{ unavailable }` when it could not be worked out, or null
 *        outside the playoffs; read by `preview`. A `recap` reads
 *        src/edition.mjs#recapBracket's bracketResults output instead.
 * @param {object|null} input.weekUnderway `{ scoresReadAt }` for a current-week
 *        preview whose week already has points: `upcomingAnalysis` then gives
 *        them as points so far. Null before kickoff; never read for a past week.
 * @param {object|null} input.likelyLineups src/analysis/likelyToCount.mjs's result
 *        for a current-week preview of a best ball league (`league.bestBall`);
 *        null for any other league, and for a past week.
 * @param {Set<string>} input.teamsOnBye the NFL teams with no game in `week`
 *        (src/pipeline.mjs#nflTeamsOnBye); only read with `upcomingAnalysis`.
 * @param {'short'|'full'} input.length `short` only when the edition's prompt
 *        has a short layout (hasShortLayout); sets `context.length`.
 * @param {object|null} input.asOf a past week's edition (src/asOfWeek.mjs):
 *        `{ week, otherNames, builtAfterWeek, forwardLooking }`; null for the
 *        current week. Sets `otherTeamNames` and `writtenAfterTheFact`.
 */
export function buildContext({
  task,
  config,
  league,
  teams,
  players,
  week,
  leagueHistory = null,
  lastSeason = null,
  earlierRankedSeason = null,
  weekAnalysis = null,
  upcomingAnalysis = null,
  weekUnderway = null,
  likelyLineups = null,
  teamsOnBye = new Set(),
  bracket = null,
  lastPlaceBattle = null,
  priorWeekAnalysis = null,
  previousRankings = null,
  skippedWeekSnapshots = null,
  gradedPredictions = null,
  transactions = null,
  transactionsUnavailable = false,
  futureDraftCapital = null,
  futureDraftCapitalUnavailable = null,
  eliminationLedger = null,
  faabMarket = null,
  dangerBoard = null,
  byeExposure = null,
  enrichedTransactions = null,
  marketValues = null,
  availability = null,
  projectedRoles = null,
  draftOrder = null,
  previousTankWatch = null,
  prospectBoard = null,
  rosterWindow = null,
  pickCapital = null,
  strength = null,
  rivalryRecords = null,
  fiveYearPlan = null,
  format = 'sleeper',
  length = 'full',
  asOf = null,
}) {
  // What the league's provider can supply. Third line of defence for an
  // edition it cannot support at all (src/edition.mjs refuses before and after
  // contacting it); every gap short of that is an `unavailable` entry.
  const provider = providerOf(league);
  const { capabilities } = provider;
  refuseEditionWithoutCapability(task, {
    capabilities,
    provider: provider.displayName,
    formatType: league.format?.type ?? null,
  });

  // Sleeper reports pairings for every league, including the formats that never
  // play one. Nothing below is allowed to pass one on: a matchup in the context
  // block is a fact the model is entitled to print.
  const headToHead = hasMatchups(league.format);
  // The declared rivalries between a set of teams. A rivalry is about meeting
  // someone, so a format with no matchups gets none, whatever was passed in.
  const rivalriesBetween = rivalriesAmong(RIVALRY_TASKS.includes(task) && headToHead ? rivalryRecords : null);
  /** A matchup's `rivalry` field: present only for two declared rivals. */
  const rivalryOf = (sides) => {
    const [rivalry] = rivalriesBetween(sides.map((side) => side.rosterId));
    return rivalry ? { rivalry } : {};
  };

  const voice = voiceForPrompt(config.voice);

  const context = {
    task,
    generatedAt: new Date().toISOString(),
    outputFormat: format,
    // Present only on a short edition: it chooses the prompt's length blocks.
    ...(length === 'short' ? { length } : {}),
    league: {
      name: config.leagueDisplayName || league.name,
      season: league.season,
      teamCount: teams.length,
      status: league.status,
      startingSlots: league.startingSlots,
      benchSlots: league.benchSlots,
      taxiSlots: league.taxiSlots,
      format: league.format,
      // Every edition, not just the rankings: a premium that decides who to
      // rank first also decides who is favoured in a preview and who explains
      // a recap. Empty for a league that scores ordinarily.
      positionalValue: describePositionalValue(league.format?.scoring),
      playoffTeams: league.noPlayoffs ? null : league.playoffTeams,
      playoffWeekStart: league.playoffWeekStart,
      ...(league.noPlayoffs ? { noPlayoffs: true } : {}),
      // Only where records are printed and count it: absent in any other league.
      ...(league.medianGame && headToHead ? { medianGame: MEDIAN_GAME_IN_WORDS } : {}),
      // How long the league itself has run, apart from this publication.
      // An unknown one also gets a `leagueHistory` entry in `unavailable`.
      ...(leagueHistory ? { history: leagueHistoryView(leagueHistory) } : {}),
    },
    editorial: editorialView(config, league, task, length),
    // How the league says its publication sounds, in every edition. A section of
    // system.md hangs on this field. Absent when no voice is declared.
    ...(voice ? { voice } : {}),
    week,
    // A past week's edition (src/asOfWeek.mjs) is written as of its week, and
    // the "Written after the fact" section of system.md, kept only when this
    // field is here, tells the model so. Absent for the current week.
    ...(asOf ? { writtenAfterTheFact: writtenAfterTheFactView(asOf) } : {}),
    // Lineups set themselves here: every prompt's best ball sections are kept
    // on this field. A preview replaces it with one that explains its players.
    ...(league.bestBall === true ? { bestBall: bestBallView({ task, byeExposure }) } : {}),
  };

  // Moves the league does not allow now. The sections of system.md that hang on
  // these fields stop every edition from suggesting one.
  if (league.tradesOff) {
    context.tradesOff = { note: 'Trades are switched off in this league now. A trade in this context was already made.' };
  }
  if (league.pickupsOff) {
    context.pickupsOff = {
      note: 'Waiver claims and free-agent pickups are switched off in this league now. One in this context was already made.',
    };
  }

  const ranking = RANKING_TASKS.includes(task);
  const eliminates = hasEliminations(league.format, capabilities);
  // Future picks are an asset only where the format has them and the provider's are read.
  const holdsFuturePicks = hasFutureDraftCapital(league.format, capabilities);

  // Rankings editions judge rosters, so they get the roster picture. In a
  // format where teams are chopped, that picture is the field still alive:
  // an eliminated team cannot hold a rank, because a rank is a claim about
  // this week and it has no more of them. It appears in `eliminationHistory`
  // below instead, which is the only place it belongs.
  if (ranking) {
    context.teams = (eliminates ? survivingTeams(teams, eliminationLedger) : teams).map((team) =>
      rosterView(team, players, { headToHead, taxiSlots: league.taxiSlots, bestBall: league.bestBall === true }),
    );
  }

  if (eliminates) {
    // A guillotine standing is a shrinking field ranked on points, not a
    // record — see survivalStandingsView for why record and pointsAgainst are
    // both left out entirely rather than reported as zero. A ranking edition
    // does not get one: its `teams` already carries every survivor's points,
    // and the order it publishes is the whole output, so a second ordering in
    // the context is an invitation to print that one instead.
    if (!ranking) context.standings = survivalStandingsView(teams, eliminationLedger);
    // The one number a chop recap's headline needs exactly right, stated
    // outright rather than left for a model to count off `standings` — the
    // same reason `pointsLeftOnBench` is computed here instead of asked for.
    // Falls back to the full roster when no ledger has run yet, matching
    // survivalStandingsView's own fallback (an empty history filters nothing).
    context.survivorCount = eliminationLedger?.survivorCount ?? teams.length;
    context.eliminationHistory = eliminationHistoryView(eliminationLedger);
    // Null before the season's first capture (no ledger has run yet) or in a
    // league with no waiver budget configured at all — either way, absent
    // rather than a market report with nothing in it. Absent too with pickups
    // off: nobody can spend a budget or claim a chopped team's players.
    if (faabMarket && !league.pickupsOff) context.faabMarket = faabMarketView(faabMarket, players);
    // The chop line and the bye-week cliff. For a forward-looking edition
    // (survival preview) these describe who is in danger in the week about to
    // be played; for a backward-looking one (chop recap, survival rankings)
    // `beforeWeek` shifts by one so the same call describes the week that just
    // happened instead — see dangerBoardView's own docstring for why. Absent
    // before any week has been captured.
    if (dangerBoard) {
      context.dangerBoard = dangerBoardView(dangerBoard, {
        beforeWeek: FORWARD_LOOKING_TASKS.includes(task) ? week : week + 1,
        eliminationLedger,
      });
    }
    if (byeExposure?.length) context.byeExposure = byeExposureView(byeExposure, players);
  } else if (!ranking && ![TANK_WATCH_TASK, FUTURE_STOCK_TASK, FIVE_YEAR_PLAN_TASK].includes(task)) {
    // A tank watch is left out: its draft order already carries every team's
    // record and points, and a second ordering on a different key (wins
    // first, not the rule's sort) invites the model to print that one instead.
    // A future stock edition's `teams` carries every record too, and a
    // standings table would invite ranking on this season alone. A five-year
    // plan carries its team's place (`standing`) and nothing about the rest.
    context.standings = seededTeams(teams).map((team) => ({
      team: team.name,
      manager: team.manager,
      record: formatRecord(team.record),
      pointsFor: team.seasonPointsFor,
      pointsAgainst: team.seasonPointsAgainst,
    }));
  }

  if (lastSeason && LAST_SEASON_TASKS.includes(task)) context.lastSeason = lastSeason;
  // The ranking prompts' "first edition" passage is swapped on this field. It
  // names the season and nothing in it: no arrow is measured from that ranking.
  if (ranking && !previousRankings && earlierRankedSeason) {
    context.rankedBefore = {
      season: earlierRankedSeason,
      note: `Fantasy Pressbox ranked this league in ${earlierRankedSeason}. No arrow or previous rank comes from that season.`,
    };
  }

  if (previousRankings) {
    const renamed = (previousRankings.rankings || []).some((entry) => entry.formerly);
    // Only said when it applies, like the rename note: a ranking from the
    // week before is the ordinary case and needs no comment.
    const gap = rankingGap(previousRankings, week);
    const spansWeeks = gap && gap.weeksSpanned > 1;
    context.previousRankings = {
      label: previousRankings.label ?? null,
      publishedFor: previousRankings.week ?? null,
      // Written after the fact and recorded without its week's preview: the
      // arrows measure from it, but it is no receipt (system.md).
      ...(previousRankings.notQuotable
        ? {
            writtenAfterTheFact: true,
            quoteNote:
              'This ranking was written after the fact, during a catch-up, and the league never read it ' +
              'at the time. Measure the arrows from it, but never quote it, never say what it said or ' +
              'what you got wrong in it, and never present it as a ranking you published that week.',
          }
        : {}),
      ...(spansWeeks
        ? { weeksSpanned: gap.weeksSpanned, spanNote: spanNote(gap, config.rankings?.weekly?.max_normal_movement) }
        : {}),
      // Only said when it applies: a rename is news, and a standing note about
      // renames that did not happen invites the model to look for one.
      ...(renamed
        ? {
            note:
              'Teams are listed under the names they go by now. "formerly" is the name a team ' +
              'was ranked under last time: it is the same team, renamed. Measure its movement ' +
              'from that rank, and the rename is fair game to mention.',
          }
        : {}),
      rankings: (previousRankings.rankings || []).map((entry) => ({
        rank: entry.rank,
        team: entry.team,
        ...(entry.formerly ? { formerly: entry.formerly } : {}),
      })),
    };
    // The weeks between that ranking and this one, which the arrows span but
    // nothing else in the context shows. Absent when no week was skipped.
    if (spansWeeks && ranking && skippedWeekSnapshots) {
      const nameOf = (rosterId) => teams.find((team) => team.rosterId === rosterId)?.name ?? null;
      context.sinceLastEdition = summarizeSkippedWeeks(gap.skippedWeeks, skippedWeekSnapshots, nameOf);
    }
  }

  // A past week's edition shows each team under the name it went by that
  // week. A name it went by earlier still turns up in what was published
  // then, so each is listed with the weeks it was seen: the same team, never
  // a second one. Names taken after the week are not: they had not happened.
  if (asOf?.otherNames?.length) {
    context.otherTeamNames = {
      note:
        `Every team in this edition goes by the name it had in week ${asOf.week}. ` +
        'The names below are other names the same team went by in the weeks shown. ' +
        'A name from this list is that team, never another one.',
      teams: asOf.otherNames.map(({ team, otherNames }) => ({ team, otherNames })),
    };
  }

  // A preview is about games that are not over. It needs to know who is
  // playing whom — Sleeper publishes the pairings before kickoff — but before
  // the week begins it must not be shown scores, which are zeros, and a past
  // week's preview is written as of then. Once the current week has points,
  // hiding them would have it deny a game its readers watched, so it gets them
  // as points so far: never a result, a margin, a leader or an award.
  const teamsWithoutLineup = [];
  const lineupsUnknown = [];
  const teamsWithNobodyLikely = [];
  if (upcomingAnalysis && headToHead) {
    const underway = task === 'preview' && !asOf && weekUnderway !== null;
    // Until a best ball week settles, Sleeper's starters are a placeholder, and
    // after it they are the answer to the week: a preview never prints them.
    const bestBall = task === 'preview' && league.bestBall === true;
    if (bestBall) context.bestBall = bestBallView({ likelyLineups, underway });
    if (underway) {
      context.weekUnderway = {
        scoresReadAt: weekUnderway.scoresReadAt ?? null,
        note:
          `Week ${week} has begun. \`pointsSoFar\` and the points ` +
          `${bestBall ? 'in `countingNow`' : "on a starter's line"} are partial, ` +
          'as they stood when the scores were read. No game has a result.',
      };
    }
    // In a playoff week each game says which bracket it is in and what it
    // decides, and the teams with no game say whether they wait or are done.
    const playoff = task === 'preview' && bracket && !bracket.unavailable ? bracket : null;
    const bracketGameOf = (matchupId) =>
      playoff?.games.find((entry) => entry.matchupId !== null && entry.matchupId === matchupId) ?? null;
    /** The players a side may be written about with: its lineup, or in a best ball league who is likely to count. */
    const playersOf = (side) => {
      if (side.pointsUnavailable && (underway || !bestBall)) {
        lineupsUnknown.push(`${side.team}: ${side.pointsUnavailable}`);
      }
      if (!bestBall) {
        const starters = upcomingStarters(side, teamsOnBye, { underway });
        if (!starters && !side.pointsUnavailable) teamsWithoutLineup.push(side.team);
        return starters ? { starters } : {};
      }
      const likely = likelyLineups?.lineups.get(side.rosterId) ?? [];
      const counting = underway ? countingNow(side) : null;
      if (!likely.length) teamsWithNobodyLikely.push(side.team);
      return {
        ...(likely.length ? { likelyToCount: likely.map(describeLikely) } : {}),
        ...(counting ? { countingNow: counting } : {}),
      };
    };
    context.upcomingMatchups = upcomingAnalysis.games.map((game) => {
      const inBracket = bracketGameOf(game.matchupId);
      const seedOf = (rosterId) => inBracket?.teams.find((side) => side?.rosterId === rosterId)?.seed ?? null;
      return {
        matchupId: game.matchupId,
        ...(inBracket ? bracketGameView(inBracket, playoff) : {}),
        teams: game.teams.map((side) => ({
          team: side.team,
          manager: side.manager,
          record: formatRecord(side.record),
          ...(seedOf(side.rosterId) !== null ? { seed: seedOf(side.rosterId) } : {}),
          ...(underway && side.points !== null ? { pointsSoFar: side.points } : {}),
          ...playersOf(side),
        })),
        ...rivalryOf(game.teams),
      };
    });
    if (playoff) {
      context.bracket = bracketView(playoff);
      const lastPlaceGame = lastPlaceGameView(playoff);
      if (lastPlaceGame) context.lastPlaceGame = lastPlaceGame;
      if (lastPlaceBattle && !lastPlaceBattle.unavailable) {
        context.lastPlaceBattle = lastPlaceBattleView(lastPlaceBattle, { task, week, games: upcomingAnalysis.games, underway });
      }
    }
    if (upcomingAnalysis.unpairedRosterIds?.length) {
      const nameOf = (rosterId) => teams.find((team) => team.rosterId === rosterId)?.name ?? `Roster ${rosterId}`;
      context.unpairedTeams = upcomingAnalysis.unpairedRosterIds.map((rosterId) =>
        playoff ? { team: nameOf(rosterId), ...unpairedStatus(rosterId, playoff) } : nameOf(rosterId),
      );
    }
  }

  // A week is reported as the games it contained, or — where there are none —
  // as one entry per team. The facts are the same facts either way; only the
  // thing they hang off changes, because in this format nothing happened
  // between two teams that could be described.
  if (weekAnalysis) {
    // In a scored playoff week each game says which bracket and round it was,
    // and a winners-bracket game what its result means.
    const results = task === 'recap' && headToHead && bracket && !bracket.unavailable ? bracket : null;
    const bracketGameOf = (matchupId) =>
      results?.games.find((entry) => entry.matchupId !== null && entry.matchupId === matchupId) ?? null;
    const playedGameView = (game) => {
      const inBracket = bracketGameOf(game.matchupId);
      return { ...(inBracket ? recapGameView(inBracket, results) : {}), ...gameView(game, weekAnalysis.notFinal), ...rivalryOf(game.teams) };
    };
    context.thisWeek = {
      week: weekAnalysis.week,
      ...(headToHead
        ? { games: weekAnalysis.games.map(playedGameView) }
        : {
            teams: weekAnalysis.teamWeeks.map((side) =>
              teamWeekView(side, { includeRecord: false }),
            ),
          }),
      scoringOrder: weekAnalysis.scoringOrder,
      awardFacts: awardFactsView(weekAnalysis),
    };
    if (results) {
      context.bracket = recapBracketView(results);
      const lastPlaceGame = lastPlaceGameView(results);
      if (lastPlaceGame) context.lastPlaceGame = lastPlaceGame;
      if (lastPlaceBattle && !lastPlaceBattle.unavailable) {
        context.lastPlaceBattle = lastPlaceBattleView(lastPlaceBattle, { task, week, games: weekAnalysis.games });
      }
    }
    // Best ball only (src/analysis/week.mjs): the week is not settled.
    if (weekAnalysis.notFinal) {
      context.weekNotFinal = {
        note:
          `Week ${weekAnalysis.week} is not settled. Every score, lineup, rank and award in \`thisWeek\` is as it stood ` +
          "when this was built, each team's best lineup so far, and can still change.",
      };
    }
  }

  if (priorWeekAnalysis) {
    const sideSummary = (side) => ({
      team: side.team,
      points: side.points,
      potentialPoints: side.potentialPoints,
      lineupEfficiency: side.lineupEfficiency,
    });

    context.previousWeek = {
      week: priorWeekAnalysis.week,
      ...(headToHead
        ? {
            games: priorWeekAnalysis.games.map((game) => ({
              ...outcomeView(game, priorWeekAnalysis.notFinal),
              margin: game.margin,
              teams: game.teams.map(sideSummary),
            })),
          }
        : { teams: priorWeekAnalysis.teamWeeks.map(sideSummary) }),
      awardFacts: awardFactsView(priorWeekAnalysis),
    };
    if (priorWeekAnalysis.notFinal) {
      context.previousWeekNotFinal = {
        note:
          `Week ${priorWeekAnalysis.week} is not settled. Every score and award in \`previousWeek\` is as it stood ` +
          "when this was built, each team's best lineup so far, and can still change.",
      };
    }
  }

  // Ranking editions weigh future draft capital; previews and recaps do not.
  // Nor does a format where teams are chopped: a pick for a draft you will not
  // be in is not a small asset, it is no asset, so it never reaches the
  // context and describeMissingContext says so outright.
  // A redraft league has no future picks at all, whatever Sleeper reports for
  // its own upcoming draft.
  // A provider whose traded picks are not read has no future draft capital to
  // report either: describeMissingContext says so instead.
  if (futureDraftCapital && ranking && !eliminates && holdsFuturePicks) {
    context.futureDraftCapital = futureDraftCapital;
  }

  if (gradedPredictions) context.previousPredictions = gradedPredictions;

  // A transaction edition gets the full structure instead of the readable
  // moves below. Picks travel only where they are an asset at all — the same
  // rule futureDraftCapital follows above.
  const market = marketValues && !marketValues.unavailable ? marketValues : null;
  // The part of the prospect board this edition may name: the top of the class
  // for a tank watch, the ranks around each traded pick for a trade report.
  let prize = null;
  // Every pick that changed hands in the edition's trades, once each (a pick
  // one side received is the pick the other gave up). Empty where picks are
  // no asset.
  let tradedPicks = [];
  // The projection the traded picks are placed by, whether or not any of them
  // is in its class. It is what tells "nothing is projected" from "something
  // is, just not these picks"; only the context omits it when no pick is in it.
  let tradeProjection = null;
  // Why no side carries a draft position, where one would be read.
  let tankSignalsWhy = null;
  if (task === 'trade-report') {
    const withPicks = !eliminates && holdsFuturePicks;
    const tradeEntries = (enrichedTransactions ?? []).filter((transaction) => transaction.type === 'trade');
    tradedPicks = withPicks ? tradedPicksOf(tradeEntries) : [];
    // A traded pick is valued at its projected slot only where the order can
    // be projected; the board only travels for the class that order decides.
    const projectable = withPicks ? draftOrder : null;
    const board = projectable ? prospectBoard : null;
    const trades = tradesView(tradeEntries, {
      league,
      teams,
      players,
      headToHead,
      withPicks,
      market,
      draftOrder: projectable,
      draftRule: config.rookieDraft?.order ?? null,
      board,
      rivalriesBetween,
      availability,
      projectedRoles,
      ageCurves: league.format?.type === 'dynasty' && !eliminates ? resolveAgeCurves(config.rankings) : null,
    });
    // A short edition's posts each name their trade by number: its place in
    // this list, the same number cardFacts gives it.
    if (trades.length) {
      context.trades = length === 'short' ? trades.map((trade, index) => ({ trade: index + 1, ...trade })) : trades;
    }
    // A league whose picks are an asset but whose order is not projected has
    // no draft position to read a side from, and says why. Where picks are no
    // asset (or none are read), the `draftPicks` entry already rules them out,
    // and a tank needs picks.
    if (withPicks && !projectable && trades.some((trade) => trade.sides)) {
      tankSignalsWhy = draftOrderUnprojectedReason({ rule: config.rookieDraft?.order ?? null, league });
    }
    if (trades.length && availability && !availability.unavailable) {
      context.availability = availabilityMetaView(availability);
    }
    if (trades.length && projectedRoles && typeof projectedRoles.unavailable !== 'string' && !projectedRoles.restOfSeasonOver) {
      context.restOfSeason = projectedRolesMetaView(projectedRoles);
    }
    if (market) context.marketValues = marketValuesView(market);
    if (projectable) {
      tradeProjection = draftProjectionView(projectable, {
        rule: config.rookieDraft?.order,
        teamCount: teams.length,
        playoffTeams: league.playoffTeams,
        // Sleeper reports standings only as they are now.
        asOfWeek: league.lastScoredWeek ?? week,
      });
    }
    if (projectable && tradedPicks.some((pick) => String(pick.season) === projectable.draftSeason)) {
      context.draftProjection = tradeProjection;
      prize = tradeProspectBoard(
        board,
        tradedPicks.map((pick) => pickProjection(pick, { draftOrder: projectable, board })).filter(Boolean),
      );
      if (prize) context.prospectBoard = prospectBoardView(prize);
    }
  }
  if (task === 'waiver-report') {
    const pickups = pickupsView(enrichedTransactions ?? [], { league, teams, players, headToHead });
    if (pickups.length) context.pickups = pickups;
  }

  // The readable moves only. normalizeTransactions also carries the structure
  // a trade grade is built on (sides, roster shape, FAAB cost); that is for a
  // transaction edition, and repeating it here would only bloat every other
  // edition's prompt with facts it has never been asked to use.
  // The race, the stakes and the cliff, and the prospects the top picks are
  // for. Absent without a projected order; buildPrompt refuses the edition then.
  if (task === TANK_WATCH_TASK && draftOrder) {
    context.tankWatch = tankWatchView({
      draftOrder,
      rule: config.rookieDraft?.order,
      teamCount: teams.length,
      playoffTeams: league.playoffTeams,
      previousTankWatch,
    });
    prize = tankWatchPrize(prospectBoard, draftOrder.topLine);
    if (prize) context.prospectBoard = prospectBoardView(prize);
  }

  // Every team with its roster, its age structure, where its points came from
  // and the picks it holds, in one entry, so a verdict on a team reads off one
  // place. Absent outside dynasty or without the window and the capital;
  // buildPrompt refuses the edition then.
  let futureStock = null;
  if (task === FUTURE_STOCK_TASK && rosterWindow && pickCapital && holdsFuturePicks && !eliminates) {
    futureStock = futureStockView({ teams, rosterWindow, pickCapital, draftOrder, board: prospectBoard });
    context.teams = teams.map((team) => ({
      ...rosterView(team, players, { headToHead, taxiSlots: league.taxiSlots, bestBall: league.bestBall === true }),
      ...futureStock.byRosterId.get(team.rosterId),
    }));
    context.rosterWindow = futureStock.window;
    context.draftCapital = futureStock.draftCapital;
    if (draftOrder) {
      context.draftProjection = draftProjectionView(draftOrder, {
        rule: config.rookieDraft?.order,
        teamCount: teams.length,
        playoffTeams: league.playoffTeams,
        asOfWeek: league.lastScoredWeek ?? week,
      });
    }
    prize = futureStock.prize;
    if (prize) context.prospectBoard = prospectBoardView(prize);
  }

  // One team's five seasons. Its strength rating, standing and market value
  // ride inside the plan, for that team alone: the edition is about nobody
  // else. Absent outside dynasty; buildPrompt refuses the edition then.
  if (task === FIVE_YEAR_PLAN_TASK && fiveYearPlan && holdsFuturePicks && !eliminates) {
    context.fiveYearPlan = fiveYearPlanView(fiveYearPlan);
    if (draftOrder && fiveYearPlan.bySeason.some(({ season }) => season === draftOrder.draftSeason)) {
      context.draftProjection = draftProjectionView(draftOrder, {
        rule: config.rookieDraft?.order,
        teamCount: teams.length,
        playoffTeams: league.playoffTeams,
        asOfWeek: league.lastScoredWeek ?? week,
      });
    }
  }

  // The rating the code computed. Not for a format where teams are chopped:
  // the survival rankings judge the floor, a different question.
  if (strength && STRENGTH_TASKS.includes(task) && !eliminates) context.strength = strengthView(strength);

  if (transactions?.length && !WITHOUT_TRANSACTION_COLOUR.includes(task)) {
    context.transactions = transactions.map(({ type, week: leg, teams: names, bid, moves, contentsUnknown }) =>
      // An ESPN trade sent without its items: no `moves` at all, since an
      // empty list would read as a trade of nothing. `tradeContents` says why.
      contentsUnknown
        ? { type, week: leg, teams: names, contentsUnknown: true }
        : { type, week: leg, teams: names, bid, moves },
    );
  }

  // Only an edition that actually received FantasyCalc values owes the credit.
  if (
    context.marketValues ||
    context.draftCapital?.valueSource ||
    context.strength?.valueSource ||
    (context.fiveYearPlan && planQuotesMarket(fiveYearPlan))
  ) {
    context.marketCredit = marketCreditView();
  }

  // A manager name the provider's source is not confirmed for (ESPN's
  // displayName, open question 27) never reaches the model, wherever a view
  // put one: the `managerNames` unavailable entry says why.
  // A copy: views share objects with the analysis they were built from.
  const shown = capabilities.managerNames === false ? withoutManagers(context) : context;

  shown.unavailable = describeMissingContext({
    task,
    context: shown,
    week,
    marketUnavailable: marketValues?.unavailable ?? null,
    availability,
    projectedRoles,
    prize,
    tradedPicks,
    tradeProjection,
    tankSignalsWhy,
    futureStock,
    fiveYearPlan: context.fiveYearPlan ? fiveYearPlan : null,
    pickMarketUnavailable: pickCapital?.marketUnavailable ?? null,
    transactionsUnavailable,
    futureDraftCapitalUnavailable,
    teamsWithoutLineup,
    lineupsUnknown,
    teamsWithNobodyLikely,
    likelyLineups,
    bracket: task === 'preview' || task === 'recap' ? bracket : null,
    lastPlaceBattle,
    league,
    players,
    provider,
  });
  // A past week's rosters say what the week's matchup data says, and no more.
  if (asOf && context.teams) {
    const unknownTaxi = league.taxiSlots > 0 && teams.some((team) => team.taxiIds === null);
    const unknownReserve = teams.some((team) => team.reserveIds === null);
    if (unknownTaxi || unknownReserve) {
      const lists = [unknownTaxi ? 'taxi squad' : null, unknownReserve ? 'injured reserve' : null].filter(Boolean);
      shown.unavailable.push({
        field: 'rosterSlots',
        why:
          `Each roster is as week ${asOf.week}'s matchup data lists it. That list includes any ` +
          `${lists.join(' and ')} players, and which ones is not known.`,
        instruction:
          `Do not count a whole roster list as available depth or name a player as a starter option on that basis. ` +
          `Do not say a player was on ${lists.map((list) => `a team's ${list}`).join(' or ')}.`,
      });
    }
  }

  return shown;
}

/** A copy of plain data with every `manager` key left out, at any depth. */
function withoutManagers(value) {
  if (Array.isArray(value)) return value.map(withoutManagers);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'manager')
        .map(([key, inner]) => [key, withoutManagers(inner)]),
    );
  }
  return value;
}

/**
 * States plainly what this edition does NOT know.
 *
 * A first-ever ranking has nothing to measure movement against, and a week 1
 * preview has no prior results. Left to infer that from an absent key, a model
 * will happily print "↑2" anyway — inventing exactly the kind of fact this
 * project refuses to invent. So absence is made explicit and instructions are
 * attached to it.
 */
function describeMissingContext({
  task,
  context,
  week,
  marketUnavailable = null,
  availability = null,
  projectedRoles = null,
  prize = null,
  tradedPicks = [],
  tradeProjection = null,
  tankSignalsWhy = null,
  futureStock = null,
  fiveYearPlan = null,
  pickMarketUnavailable = null,
  transactionsUnavailable = false,
  futureDraftCapitalUnavailable = null,
  teamsWithoutLineup = [],
  lineupsUnknown = [],
  teamsWithNobodyLikely = [],
  likelyLineups = null,
  bracket = null,
  lastPlaceBattle = null,
  league = null,
  players = {},
  provider = providerOf(league),
}) {
  const missing = [];
  const isRanking = RANKING_TASKS.includes(task);
  const { capabilities } = provider;
  const providerName = provider.displayName;

  // First in the list, because it is the one absence that changes what an
  // edition *is*. Every other entry says a fact is missing; this one says a
  // whole concept does not exist here, and a model that misses it writes an
  // edition about games nobody played.
  if (!hasMatchups(context.league.format)) {
    missing.push({
      field: 'matchups',
      why:
        `This is a ${context.league.format.type} league: every team scores on its own each week ` +
        'and no team plays another, so there are no games, no opponents and no results. ' +
        'Sleeper reports pairings for this league anyway; they are meaningless and have been ' +
        'discarded before reaching you.',
      instruction:
        'Matchups are not a concept in this league and no opponent exists. Never describe a game, ' +
        'a head-to-head result, a winner, a loser, a margin of victory, or who any team played. ' +
        'Do not pair teams against each other for effect. Every fact about a week is a team\'s own ' +
        'score, measured against the rest of the league.',
    });
  }

  // `base: null` means the provider listed no reception stat, which is not the
  // same as a league that pays nothing per catch. The rate stays absent from
  // the facts and the model is told not to supply one.
  if (context.league.format?.scoring?.reception?.base === null) {
    missing.push({
      field: 'receptionRate',
      why: "This league's provider did not report how much a reception is worth, so the rate is unknown.",
      instruction:
        "Do not state this league's per-catch value, and do not call it standard, half-PPR or full PPR. " +
        'Do not rank pass catchers as though receptions were worth nothing, or as though they were worth a full point.',
    });
  }

  // A league whose age is not known. Every edition: an opening line about a
  // "new league" or "year three" is a league fact like any other.
  const history = context.league.history ?? null;
  if (history?.unavailable) {
    missing.push({
      field: 'leagueHistory',
      why: history.unavailable,
      instruction:
        'Do not say how many seasons this league has run, when it started, or that this is its first season. ' +
        `Describe nothing from the league's earlier seasons${context.lastSeason ? ' beyond `lastSeason`' : ''}.`,
    });
  }

  if (isRanking && !context.previousRankings) {
    const { rankedBefore = null } = context;
    const age = leagueAgeNote(history, context.league.season, context);
    // Coverage that starts partway through the season is a different opening
    // from week 1: the season already has a record to judge.
    const midSeason = Number.isInteger(week) && week > 1;
    // The edition is built after `week` is played, so `week` weeks are in the books.
    const weeksIn = `${week} ${week === 1 ? 'week' : 'weeks'}`;
    const firstEdition = {
      field: 'previousRankings',
      why: midSeason
        ? `No earlier ranking has been published, so this is the first Fantasy Pressbox edition for this league, ` +
          `and it arrives ${weeksIn} into the season.${age.fact}`
        : `No earlier ranking has been published, so this is the first Fantasy Pressbox edition for this league.${age.fact}`,
      instruction: midSeason
        ? 'Print no movement arrows and no previous ranks. Do not write ↑, ↓ or —. ' +
          `Say in the opening that this is the first Fantasy Pressbox edition, arriving ${weeksIn} into the season, ` +
          'and introduce the publication. Do not write as though it were week 1 or as though this week alone decided the picture: ' +
          'judge the season so far from the records, points scored and the weeks on file.' +
          age.rule
        : 'Print no movement arrows and no previous ranks. Do not write ↑, ↓ or —. ' +
          'Say in the opening that this is the first Fantasy Pressbox edition and there is nothing to move from.' +
          age.rule,
    };
    // Untrue once an earlier season was ranked: then it is only this season's first.
    const firstThisSeason = rankedBefore && {
      field: 'previousRankings',
      why:
        'No ranking has been published yet this season, so there is nothing to move from.' +
        (midSeason ? ` This one arrives ${weeksIn} into the season.` : '') +
        ` It is not the publication's first for this league, which it ranked in ${rankedBefore.season}.${age.fact}`,
      instruction:
        'Print no movement arrows and no previous ranks. Do not write ↑, ↓ or —. ' +
        `Say in the opening that this is the first ranking of the ${context.league.season} season and there is ` +
        'nothing to move from yet. Do not introduce the publication as new, and never measure a team against an ' +
        'earlier season.' +
        (midSeason
          ? ' Do not write as though it were week 1 or as though this week alone decided the picture: ' +
            'judge the season so far from the records, points scored and the weeks on file.'
          : '') +
        age.rule,
    };
    missing.push(firstThisSeason || firstEdition);
  }

  // The rating rests on the weeks on disk. Fewer than the window it was
  // configured for (a league that began coverage mid-season) is a thinner sample.
  const strengthWindow = context.strength?.window;
  if (strengthWindow && strengthWindow.weeks.length < strengthWindow.lineupWeeks) {
    const held = strengthWindow.weeks.length;
    missing.push({
      field: 'strengthWindow',
      why:
        `The strength rating is meant to rest on the last ${strengthWindow.lineupWeeks} weeks, but only ${held} ` +
        `${held === 1 ? 'week is' : 'weeks are'} on file (${describeWeeks(strengthWindow.weeks)}).`,
      instruction:
        `Treat the lineup, depth and age components as a ${held}-week sample: weigh them accordingly, ` +
        'do not call them settled, and lean on records and points scored.',
    });
  }

  // A playoff week whose bracket could not be worked out: the games are
  // still covered, as games, and nothing is said about what they decide.
  if (bracket?.unavailable) {
    const recap = task === 'recap';
    missing.push({
      field: 'bracket',
      why: `This is a playoff week, and the bracket could not be read for it: ${bracket.unavailable}`,
      instruction:
        `${recap ? 'Recap' : 'Preview'} the games as games. Do not call any of them a playoff, elimination or ` +
        'losers-bracket game, name no seed, bye or round, and do not say what winning or losing any of them ' +
        `${recap ? 'decided: name no team as advancing, eliminated or finishing in a place' : 'decides'}.`,
    });
  }

  // The league settles last place by two teams' total points, and that cannot
  // be followed this week.
  if (lastPlaceBattle?.unavailable) {
    missing.push({
      field: 'lastPlaceBattle',
      why:
        "This league settles last place by its two lowest regular-season teams' total points over the playoff weeks, " +
        `but that cannot be followed this week: ${lastPlaceBattle.unavailable}`,
      instruction: 'Say nothing about last place: not who is in danger of it, who is behind or who finished there.',
    });
  }

  // The losers bracket's games are covered; what they decide is not known,
  // except where the league's declared last-place rule says.
  const losersBracket =
    context.upcomingMatchups?.some((game) => game.bracket === 'losers') ||
    context.thisWeek?.games?.some((game) => game.bracket === 'losers') ||
    context.bracket?.byes.some((bye) => bye.bracket === 'losers');
  if (losersBracket && context.lastPlaceGame) {
    missing.push({
      field: 'losersBracketStakes',
      why:
        'Sleeper does not report what a losers-bracket game decides. What is known comes from the rule the league ' +
        'declared for last place (`lastPlaceGame`), and only for the games whose `stakes` say so.',
      instruction:
        'Say what a losers-bracket game means for last place only where its `stakes` or `result` says it, and no more ' +
        'than it says. Describe one whose `stakes` is `unknown` as a game between two teams and nothing more. Never ' +
        'call the bracket a consolation bracket, a toilet bowl or a playoff, and invent no prize, punishment, payout or ' +
        'draft position that turns on it.',
    });
  } else if (losersBracket && context.lastPlaceBattle) {
    missing.push({
      field: 'losersBracketStakes',
      why:
        "Sleeper does not document whether a losers-bracket game's recorded winner is the team that scored " +
        'more or the team that advanced, so what winning or losing a losers-bracket game earns is not known. ' +
        "What is known is that none of them decides last place: the two teams' totals in `lastPlaceBattle` do.",
      instruction:
        'Describe losers-bracket games as games between two teams. Never say what winning or losing one earns or ' +
        'avoids; a team in `lastPlaceBattle` may be said to be playing for its total, and no more than that block says. ' +
        'Never call the bracket a consolation bracket, a toilet bowl or a playoff, and invent no prize, punishment, ' +
        'payout or draft position that turns on it.',
    });
  } else if (losersBracket) {
    missing.push({
      field: 'losersBracketStakes',
      why:
        "Sleeper does not document whether a losers-bracket game's recorded winner is the team that scored " +
        'more or the team that advanced, so what winning or losing a losers-bracket game earns is not known.',
      instruction:
        'Describe losers-bracket games as games between two teams and nothing more. Never say what winning or ' +
        'losing one earns or avoids, never call the bracket a consolation bracket, a toilet bowl or a playoff, ' +
        'and invent no prize, punishment, payout or draft position that turns on it.',
    });
  }

  if (task === 'preview' && !context.previousWeek) {
    missing.push({
      field: 'previousWeek',
      why:
        week <= 1
          ? context.weekUnderway
            ? 'This is the first week of the season, so there is no earlier week to report.'
            : 'This is the first week of the season, so no games have been played.'
          : 'No results for the previous week were available.',
      instruction:
        'Do not describe how any team performed last week and do not cite any score' +
        `${context.weekUnderway ? " except this week's points so far" : ''}. ` +
        `Base the previews on each team's ${context.bestBall ? '`likelyToCount` (where it has one)' : '`starters`'}, ` +
        'records and league format only.',
    });
  }

  if (teamsWithNobodyLikely.length) {
    const past = Boolean(context.writtenAfterTheFact);
    const everyTeam = past || !likelyLineups?.weeks.length;
    missing.push({
      field: 'likelyToCount',
      why: past
        ? 'Lineups set themselves in this league, so the lineups on file for this week are its result. None is given.'
        : everyTeam
          ? 'No earlier week of this season has been scored and saved, so no player has an average to go by.'
          : `Nobody on these teams both has points this season and can play this week: ${teamsWithNobodyLikely.join(', ')}.`,
      instruction:
        `Name none of the players on ${everyTeam ? 'any team' : 'these teams'}` +
        `${context.weekUnderway ? ', except one in `countingNow`,' : ''} and do not guess who will count. ` +
        'Preview their games from the records and what the context says about the teams.',
    });
  }

  if (context.bestBall && lineupsUnknown.length) {
    missing.push({
      field: 'pointsSoFar',
      why: lineupsUnknown.join(' '),
      instruction: "Say that these teams' points so far are not known. Do not estimate them and do not call them 0.",
    });
  } else if (teamsWithoutLineup.length || lineupsUnknown.length) {
    // A manager who has not set a lineup yet: there is nobody to name.
    missing.push({
      field: 'startingLineups',
      why: [
        ...(teamsWithoutLineup.length ? [`No starting lineup is set for: ${teamsWithoutLineup.join(', ')}.`] : []),
        ...lineupsUnknown,
      ].join(' '),
      instruction:
        'Name none of the players on these teams and do not guess who will start. ' +
        'Preview their side of the game from their record and what the context says about the team.',
    });
  }

  // Both elimination-only editions are built on the chop line and the waiver
  // market. Either can be genuinely missing — week 1 has no completed week
  // behind it, and a league whose earlier weeks were never fetched has
  // nothing on disk to read — and both are exactly the kind of number a model
  // will supply for itself if the absence is left implicit. The instruction
  // differs by which side of the week the edition sits on, not by which
  // edition it is: a forward-looking one has no other score to fall back on
  // (`thisWeek` does not exist at all for a week not yet played), while a
  // backward-looking one's `thisWeek` is real regardless — only the comparison
  // to a chop line is unavailable, not the scores themselves.
  if (ELIMINATION_ONLY_TASKS.includes(task) && !context.dangerBoard?.lastCompletedWeek) {
    missing.push({
      field: 'chopLine',
      why:
        week <= 1
          ? 'This is the first week of the season: no week has been completed, so nothing has set a chop line yet.'
          : 'No completed week was available, so there is no chop line on record.',
      instruction: FORWARD_LOOKING_TASKS.includes(task)
        ? 'Do not state a chop line, a survival margin, or how near anyone came to being chopped, ' +
          'and do not cite any score. Write this edition from the field still alive and the ' +
          'bye-week exposure alone.'
        : 'Do not state a chop line or a survival margin, and do not say how close anyone came ' +
          "to going out. `thisWeek` still has real scores — write from those alone, without " +
          'comparing them to a chop line that is not on record.',
    });
  }

  if (ELIMINATION_ONLY_TASKS.includes(task) && !context.faabMarket) {
    missing.push({
      field: 'faabMarket',
      why: context.pickupsOff
        ? 'Pickups are switched off in this league, so nobody can spend a budget or claim a player a chop released.'
        : 'No waiver-market figures were available for this week.',
      instruction:
        'Do not discuss FAAB balances, budgets, bids or who can afford whom. Do not say what ' +
        'any team has left to spend.',
    });
  }

  if ((task === 'recap' || task === 'chop-recap') && !context.previousPredictions) {
    missing.push({
      field: 'previousPredictions',
      why: 'No prediction was recorded for this week.',
      instruction:
        'Do not claim to have predicted anything, and do not grade yourself. ' +
        'Skip the self-grading section entirely rather than inventing a record.',
    });
  }

  if (isRanking && !context.futureDraftCapital) {
    // A dynasty league with nothing traded still has future picks — they are
    // just untraded, which is the ordinary case. A redraft league has no such
    // thing to begin with: rosters are torn up and re-drafted every season, so
    // "nothing traded" would wrongly imply picks exist and simply haven't
    // moved. The two absences need different instructions, not the same one.
    if (hasEliminations(context.league.format)) {
      missing.push({
        field: 'futureDraftCapital',
        why:
          'Teams are eliminated from this league during the season, so a pick for a draft that ' +
          'has not been held is worth nothing to a team trying to survive the week — it is only ' +
          'ever collected by somebody who is still here to use it.',
        instruction:
          'Draft capital plays no part in this ranking and has been left out of the context ' +
          'entirely. Do not discuss picks, future picks or long-term assets, and do not rank a ' +
          'team higher for what it might be worth next year. Judge every roster on what it can ' +
          'score this week.',
      });
    } else if (futureDraftCapitalUnavailable) {
      // A past week whose pick ownership cannot be rebuilt: today's would
      // count trades made after the week.
      missing.push({
        field: 'futureDraftCapital',
        why:
          `Who held which future pick at week ${week} is not known: ${futureDraftCapitalUnavailable}. ` +
          "Today's ownership includes pick trades made after this week, so it is left out.",
        instruction:
          'Give the future_draft_capital factor no weight, and do not move any team up or down for draft picks. ' +
          'Do not say which picks any team holds, has traded or has kept, and do not say that no picks have been traded.',
      });
    } else if (context.league.format?.type === 'redraft') {
      missing.push({
        field: 'futureDraftCapital',
        why: 'This is a redraft league: rosters are re-drafted every season, so there is no future draft capital.',
        instruction:
          'Draft capital is not a concept in this league and does not exist. Do not ' +
          'discuss draft picks, future picks, or "assets" of that kind at all — judge ' +
          'every roster only on the players currently on it.',
      });
    } else if (capabilityGap('futurePicks', { capabilities, provider: providerName })) {
      // A declared dynasty on a provider whose traded picks are not read: the
      // picks may exist and may have moved, so "nothing traded" would be made up.
      missing.push({
        field: 'futureDraftCapital',
        why:
          `${capabilityGap('futurePicks', { capabilities, provider: providerName })}. ` +
          'The future_draft_capital factor in `rankingWeights` cannot be scored from anything in this context.',
        instruction:
          'Give the future_draft_capital factor no weight, and do not move any team up or down for draft picks. ' +
          'Do not say which picks any team holds, has traded or has kept, and do not say that no picks have been traded.',
      });
    } else {
      missing.push({
        field: 'futureDraftCapital',
        why: 'No picks have been traded for any draft that has not yet been held.',
        instruction:
          'Every team holds its own future picks and nothing else. Do not discuss ' +
          'draft capital as a point of difference between teams, and do not mention ' +
          'picks for drafts that have already happened.',
      });
    }
  }

  missing.push(...describeProviderGaps({ context, league, players, capabilities, providerName }));

  if (task === 'trade-report') {
    missing.push(
      ...describeMissingTradeContext({
        context,
        marketUnavailable,
        tradedPicks,
        tradeProjection,
        tankSignalsWhy,
        prize,
        capabilities,
        providerName,
        availability,
        projectedRoles,
      }),
    );
  } else if (task === 'waiver-report') {
    missing.push(...describeMissingPickupContext({ providerName }));
  } else if (task === TANK_WATCH_TASK) {
    if (context.tankWatch) missing.push(...tankWatchUnavailable({ tankWatch: context.tankWatch, prize, week }));
  } else if (task === FUTURE_STOCK_TASK) {
    if (futureStock) {
      missing.push(
        ...futureStockUnavailable({
          window: futureStock.window,
          draftCapital: futureStock.draftCapital,
          heldPicks: futureStock.heldPicks,
          draftProjection: context.draftProjection ?? null,
          prize,
          marketUnavailable: pickMarketUnavailable,
        }),
      );
    }
  } else if (task === FIVE_YEAR_PLAN_TASK) {
    if (fiveYearPlan) {
      missing.push(
        ...fiveYearPlanUnavailable({
          plan: fiveYearPlan,
          draftProjection: context.draftProjection ?? null,
          marketUnavailable: pickMarketUnavailable ?? marketUnavailable,
          tradesOff: Boolean(context.tradesOff),
        }),
      );
    }
  } else if (transactionsUnavailable) {
    // Unknown, not none: the week's transactions were never on file (an ESPN
    // week imported without its transactions page).
    missing.push({
      field: 'transactions',
      why: "This week's transactions are not in the league data on file, so whether any move was made is unknown.",
      instruction:
        'Do not mention trades, waiver claims or free-agent moves, and do not say the week was quiet ' +
        'or that nobody made a move.',
    });
  } else if (!context.transactions) {
    missing.push({
      field: 'transactions',
      why: 'No completed transactions were found for this week.',
      instruction: 'Do not mention trades, waiver claims or free-agent moves.',
    });
  }

  return missing;
}

/**
 * What a verdict on a pickup cannot know. The edition is judged on roster fit,
 * which is computed; how good a player is in general is opinion a model would
 * supply from memory, so it is named here as off limits.
 */
function describeMissingPickupContext({ providerName = 'Sleeper' } = {}) {
  return [
    {
      field: 'playerQuality',
      why: 'No ranking, trade value or season-long production is included for any player, only the points each moved player scored in the weeks on disk.',
      instruction:
        'Judge every pickup on the roster shape around it, its cost and the points in `playerHistory`. ' +
        'Do not state or imply how good a player is in general, where he ranks, what he did in a previous ' +
        'season or what he is expected to do. Any claim about production that is not in the context is invented.',
    },
    {
      field: 'managerMotives',
      why: 'Nothing here records why any manager made a claim or a drop.',
      instruction:
        'Do not state a motive as fact. Inferring a plan from roster and standing is fine if it is ' +
        'clearly framed as your read.',
    },
    {
      field: 'projections',
      why: 'No player projections are included, and a player picked up this week has played at most a game for his new team.',
      instruction:
        'Do not cite projected points. Treat a game or two in `playerHistory` as a small sample, not evidence.',
    },
    injuryDetailUnavailable(providerName),
  ];
}

/** The provider's injury designations are all there is. Named for the provider, so an ESPN edition is not told they are Sleeper's. */
function injuryDetailUnavailable(providerName) {
  return {
    field: 'injuryDetail',
    why: `Only ${providerName} injury designations (in brackets after a player) are available, not injury news.`,
    instruction: 'Do not describe an injury beyond the designation shown.',
  };
}

/**
 * What a trade grade cannot know. These came out of grading a real trade by
 * hand: each one is a fact a model reached for and did not have.
 */
function describeMissingTradeContext({
  context,
  marketUnavailable,
  tradedPicks = [],
  tradeProjection = null,
  tankSignalsWhy = null,
  prize = null,
  capabilities = {},
  providerName = 'Sleeper',
  availability = null,
  projectedRoles = null,
}) {
  const missing = [];
  const formatType = context.league.format?.type;

  missing.push(...availabilityUnavailable(availability, context));
  missing.push(...projectedRolesUnavailable(projectedRoles));
  if (tankSignalsWhy) missing.push(tankSignalsUnavailable(tankSignalsWhy));

  if (!context.marketValues) {
    missing.push({
      field: 'marketValues',
      why: `No trade-value market was available for this edition${marketUnavailable ? ` (${marketUnavailable})` : ''}.`,
      instruction:
        'Do not quote, estimate or recall any trade value, ranking or "consensus" price for a player or ' +
        'pick. Grade on roster fit, production in `playerHistory` and the league standings only, and say ' +
        'once that market values were unavailable.',
    });
  } else {
    missing.push({
      field: 'marketValuesAtTradeTime',
      why: `Market values were fetched at ${context.marketValues.fetchedAt}. Values from the moment each trade was made are not available.`,
      instruction:
        'Say the values are current, not historical. Do not claim either side won or lost "at the time" ' +
        'on value grounds.',
    });
  }

  if (tradedPicks.length) {
    missing.push(
      ...tradePicksUnavailable({
        picks: tradedPicks,
        draftProjection: tradeProjection,
        board: prize,
      }),
    );
  } else if (formatType === 'redraft' || hasEliminations(context.league.format)) {
    missing.push({
      field: 'draftPicks',
      why:
        formatType === 'redraft'
          ? 'This is a redraft league: rosters are re-drafted every season, so a future pick is not an asset.'
          : 'Teams are eliminated from this league during the season, so a future pick is worth nothing to a team trying to survive the week.',
      instruction: 'Do not discuss draft picks in any grade. Judge every trade on the players alone.',
    });
  } else if (capabilityGap('futurePicks', { capabilities, provider: providerName })) {
    // Picks may have moved in these trades; none is on file, which is not the same as none traded.
    missing.push({
      field: 'draftPicks',
      why: `${capabilityGap('futurePicks', { capabilities, provider: providerName })}.`,
      instruction:
        'Do not say whether any trade included draft picks, and do not grade a trade on picks. ' +
        'Judge every trade on the players shown alone.',
    });
  }

  missing.push(
    {
      field: 'managerMotives',
      why: 'Nothing here records why any manager made a trade.',
      instruction:
        'Do not state a motive as fact. Inferring a plan from roster and standing is fine if it is ' +
        'clearly framed as your read. A `tankSignal` is evidence for such a read, not a record of what ' +
        'a manager intends: never write that a team is tanking as a fact.',
    },
    injuryDetailUnavailable(providerName),
  );

  return missing;
}

/** ESPN's playoffSeeding values in words, for the `playoffField` entry. */
const SEEDING_IN_WORDS = {
  head_to_head_record: 'head-to-head record',
  total_points_scored: 'total points scored',
  intra_division_record: 'record within the division',
  total_points_against: 'total points against',
  raw_stat: 'a statistic',
};

/**
 * What the league's provider cannot supply, one entry per gap, each telling
 * the model what not to say. Every condition is on the provider's declared
 * capabilities or on a field only a provider with the gap reports, so a
 * Sleeper league gets none of these. The wording is in docs/espn-data.md's
 * coverage matrix.
 */
function describeProviderGaps({ context, league, players, capabilities, providerName }) {
  const missing = [];

  if (capabilities.seasonPotentialPoints === false) {
    missing.push({
      field: 'seasonPotentialPoints',
      why:
        `${providerName} is not known to report a team's season potential points (what Sleeper calls max points-for), ` +
        'so no team carries one.',
      instruction:
        "Do not state or estimate any team's season potential points or max points-for, or how many points a team " +
        'has left on its bench over the season. A single week\'s `potentialPoints` and `lineupEfficiency`, where ' +
        'given, are about that week only.',
    });
  }

  if (capabilities.taxi === false) {
    missing.push({
      field: 'taxiSquad',
      why: `${providerName} leagues have no taxi squad that this version reads, so no team has one in the context.`,
      instruction: 'Do not mention a taxi squad, and do not describe any player as stashed on one.',
    });
  }

  if (context.league.format?.keeper === true) {
    missing.push({
      field: 'keeperDesignations',
      why:
        'This is a keeper league, covered as redraft: which players each team has kept or will keep is not read ' +
        'in this version.',
      instruction:
        'Do not say which players any team kept, will keep or is likely to keep, and do not value a player for ' +
        'his keeper status.',
    });
  }

  if (league?.waiverType === 'rolling') {
    missing.push({
      field: 'waiverBids',
      why:
        'This league runs rolling waivers, not a FAAB budget: a claim is won by waiver order, with no bid, ' +
        'and no team has a budget.',
      instruction:
        "Do not mention bids, FAAB, budgets or what a claim cost, and do not say what any team's waiver position is: " +
        'it is not in the context.',
    });
  }

  if (capabilities.playerAge === false && !Object.values(players ?? {}).some((p) => Number.isFinite(p?.age))) {
    missing.push({
      field: 'playerAge',
      why: `${providerName} does not supply players' ages or birth dates in this version, so no player's age is known.`,
      instruction:
        'Do not state or imply any player\'s age, and do not call a player young, old, ageing or in his prime, ' +
        'except where a FantasyCalc `market` entry gives his `age`.',
    });
  }

  // A guillotine league has no playoffs either way: its last team standing wins.
  if (league.noPlayoffs && !hasEliminations(context.league.format)) {
    missing.push({
      field: 'playoffField',
      why:
        'This league has no playoffs: every week is an ordinary week, so there is no playoff field, seed, bracket ' +
        'or title game. How it decides a champion is not known.',
      instruction:
        'Do not mention a playoff race, a playoff line, a seed, a clinched place, an elimination from the playoffs ' +
        'or a title game, and name no champion. Where the task asks about the playoffs, leave that part out.',
    });
  } else if (!seedsByWinsThenPointsFor(league)) {
    const rule = SEEDING_IN_WORDS[league.playoffSeeding];
    missing.push({
      field: 'playoffField',
      why:
        (rule
          ? `This league seeds its playoffs by ${rule}, not by wins then points for`
          : `${providerName} did not report how this league seeds its playoffs`) +
        ', so no seed and no projected playoff field is in the context.',
      instruction:
        "Do not state any team's playoff seed, whether it is in or out of the playoff places, or who would make the " +
        'playoffs if the season ended now. Any order of teams in the context is not the seeding order.',
    });
  }

  if (capabilities.managerNames === false) {
    missing.push({
      field: 'managerNames',
      why:
        `${providerName} member display names are not confirmed as a source of manager names in this version, ` +
        'so no manager is named in the context.',
      instruction:
        'Refer to every team by its team name. Do not name, guess or recall any manager, and do not invent a ' +
        'nickname for one.',
    });
  }

  if (capabilities.scoringDefaults === false) {
    missing.push({
      field: 'scoringDefaults',
      why:
        `${providerName} publishes no table of default scoring that this version reads, so which of this league's ` +
        'settings are ordinary and which are unusual is unknown. Every scored setting is listed under `nonDefault` ' +
        'for that reason, not because it differs from a default.',
      instruction:
        'Do not call any scoring setting standard, default, ordinary or unusual, and do not say this league scores ' +
        'differently from most leagues. State a setting only as the value given. (A reception `tier` names a ' +
        'per-catch value and says nothing about defaults.)',
    });
  }

  const unknownTrades = [...(context.transactions ?? []), ...(context.trades ?? [])].filter(
    (entry) => entry.contentsUnknown,
  );
  if (unknownTrades.length) {
    const teams = [...new Set(unknownTrades.flatMap((entry) => entry.teams ?? []))];
    missing.push({
      field: 'tradeContents',
      why:
        `${providerName} sent ${unknownTrades.length === 1 ? 'a completed trade' : `${unknownTrades.length} completed trades`} ` +
        `without ${unknownTrades.length === 1 ? 'its' : 'their'} contents (marked \`contentsUnknown\`` +
        (teams.length ? `, made by ${teams.join(', ')}` : '') +
        '): it often sends a trade\'s items only to the account that made it. What moved is unknown.',
      instruction:
        'Report such a trade only as a trade the teams named made, and say its contents are unknown. Do not say ' +
        'which players, picks or anything else moved, do not grade it, and never describe it as a trade of nothing, ' +
        'an empty trade or a trade where nothing changed hands.',
    });
  }

  return missing;
}

/** Editions that assume two teams played a head-to-head game. */
const MATCHUP_ONLY_TASKS = ['preview', 'recap'];

/**
 * Editions that only mean anything where teams are eliminated during the
 * season. The mirror of MATCHUP_ONLY_TASKS, and refused the same way in both
 * places: a survival preview, a chop recap or a survival ranking for a league
 * nobody can be chopped out of would be an edition about a stake that does not
 * exist.
 */
export const ELIMINATION_ONLY_TASKS = ['survival-preview', 'chop-recap', 'survival-rankings'];

/** How a catch-up label names each edition built as of a past week. */
const CATCH_UP_EDITION_NAMES = {
  rankings: 'power rankings',
  postseason: 'postseason rankings',
  preview: 'preview',
  recap: 'recap',
};

/**
 * The line posted above an edition built for a past week
 * (`context.writtenAfterTheFact`), outside what the model writes:
 * `Week 9 power rankings (catch-up edition)`. It names only the week and the
 * edition, nothing from a later week. Null for a current week's edition.
 */
export function catchUpLabel(task, context) {
  const week = context?.writtenAfterTheFact?.week;
  if (!Number.isInteger(week)) return null;
  const name = CATCH_UP_EDITION_NAMES[task] ?? task.replace(/-/g, ' ');
  return `Week ${week} ${name} (catch-up edition)`;
}

/**
 * The finished posts with the catch-up label line above them, for an edition
 * built for a past week; unchanged otherwise. A reply that already starts
 * with the label keeps it once.
 */
export function withCatchUpLabel(text, task, context) {
  const label = catchUpLabel(task, context);
  if (!label) return text;
  const body = String(text).replace(/^\s+/, '');
  return body.startsWith(label) ? body : `${label}\n\n${body}`;
}

/**
 * The prompt file's note to whoever posts the reply, for an edition built
 * for a past week: post the label line first. Addressed to the person, and
 * the model is told the line is not its to write, so the body stays written
 * as of its week (system.md's "Written after the fact").
 */
function catchUpPostingNote(task, context) {
  const label = catchUpLabel(task, context);
  if (!label) return [];
  return [
    '> **For the person posting this, not the model.** This is a catch-up edition,',
    '> written after its week. When you post the reply, post this line first, on its own:',
    '>',
    `> ${label}`,
    '>',
    '> Model: do not write that line or mention it. It is added outside your reply.',
    '',
  ];
}

/** The complete text to paste into a chat, or send to an API. */
export function buildPrompt({ task, context, assets }) {
  const file = TASK_PROMPTS[task];
  if (!file) throw new Error(`Unknown task "${task}". Known tasks: ${TASKS.join(', ')}`);

  // Second line of defence: prepareEdition (src/edition.mjs) already refuses a guillotine
  // preview/recap before any work begins, using the declared format alone.
  // This catches any other caller that reaches buildPrompt directly and skips
  // that guard — the JSON context block is authoritative, so a prompt built
  // from it must never ask a model to describe a game nobody played.
  if (MATCHUP_ONLY_TASKS.includes(task) && !hasMatchups(context.league.format)) {
    throw new Error(
      `Cannot build a ${task} for a ${context.league.format.type} league: there are no ` +
        'head-to-head matchups to describe — every team just scores on its own each week. ' +
        'This should already have been refused in src/cli.mjs; if you are calling buildPrompt ' +
        'directly, add the same guard there.',
    );
  }

  // The same guard in the other direction. prepareEdition refuses this off the
  // declared format before any work begins; this catches a caller that reaches
  // buildPrompt directly.
  if (ELIMINATION_ONLY_TASKS.includes(task) && !hasEliminations(context.league.format)) {
    throw new Error(
      `Cannot build a ${task} for a ${context.league.format.type} league: nobody is eliminated ` +
        'during the season, so there is no chop line and no team is in danger of going out. ' +
        'Run the ordinary edition for this format instead. This should already have been ' +
        'refused in src/cli.mjs; if you are calling buildPrompt directly, add the same guard there.',
    );
  }

  // And the third pairing: a ranking written for a field that never shrinks,
  // asked for by a league whose field does. Every one of these prompts tells
  // the model to rank every team from 1 to N, so building one here would rank
  // teams that are no longer in the league — and it would do it with the
  // format's own weight set, which weighs a floor these prompts never mention.
  if (FIXED_FIELD_RANKING_TASKS.includes(task) && hasEliminations(context.league.format)) {
    throw new Error(
      `Cannot build a ${task} for a ${context.league.format.type} league: teams are eliminated ` +
        'during the season, so there is no fixed field to rank from 1 to N and a chopped team ' +
        'cannot hold a rank. Run `survival-rankings` instead. This should already have been ' +
        'refused in src/cli.mjs; if you are calling buildPrompt directly, add the same guard there.',
    );
  }

  // A preview of a week with no pairings is an edition about no games: the
  // prompt asks for one post per matchup, the context lists none, and the model
  // fills the gap with games it makes up. This happens when the schedule has no
  // entries for the week (past its end, or a playoff period the provider does
  // not list).
  if (task === 'preview' && !context.upcomingMatchups?.length) {
    throw new Error(
      `Cannot build a preview for week ${context.week}: the schedule lists no matchups for that week, ` +
        'so there are no games to preview. Choose a week the schedule covers, or skip the edition.',
    );
  }

  // A trade report about no trades is an edition about nothing, and a model
  // handed one will grade a trade it makes up. The transactions command
  // refuses a quiet week first; this catches any caller that does not.
  if (task === 'trade-report' && !context.trades?.length) {
    throw new Error(
      'Cannot build a trade-report: no completed trade is in the context for this week. ' +
        (context.tradesOff ? 'This league has trades switched off. ' : '') +
        'Choose a week with a trade, or skip the edition.',
    );
  }

  // The same when every trade arrived without its contents (ESPN often sends
  // a trade's items only to the account that made it): the trades were made,
  // but there is nothing in any of them to grade, and an edition of trades the
  // model is told both to grade and not to grade invites a made-up grade.
  if (task === 'trade-report' && context.trades.every((trade) => trade.contentsUnknown)) {
    throw new Error(
      'Cannot build a trade-report: ' +
        `${context.trades.length === 1 ? 'the only trade' : 'every trade'} in the context arrived without its ` +
        'contents (`contentsUnknown`), so there is nothing to grade. ' +
        'Choose a week with a trade whose contents are known, or skip the edition.',
    );
  }

  // The same for a waiver report: a week with no pickup gives a model nothing
  // to comment on, and it will comment on one it made up.
  if (task === 'waiver-report' && !context.pickups?.length) {
    throw new Error(
      'Cannot build a waiver-report: no completed waiver or free-agent move is in the context for this week. ' +
        (context.pickupsOff ? 'This league has pickups switched off. ' : '') +
        'Choose a week with a pickup, or skip the edition.',
    );
  }

  // A tank watch is about a rookie draft, which only a dynasty league has, and
  // about a projected order, which needs a declared rule. prepareEdition refuses
  // both before any work begins; this catches a caller that reaches here
  // directly.
  if (task === TANK_WATCH_TASK) {
    const formatType = context.league.format?.type;
    if (formatType !== 'dynasty') {
      throw new Error(
        `Cannot build a tank-watch for a ${formatType} league: only a dynasty league has a rookie draft to tank for.`,
      );
    }
    if (!context.tankWatch) {
      throw new Error(
        'Cannot build a tank-watch: no projected rookie draft order is in the context. Declare the rule in ' +
          'config/rookie-draft.yml and run the edition through src/cli.mjs.',
      );
    }
  }

  // A future stock edition ranks a multi-season window, which only a dynasty
  // league has, from the roster window and the pick capital. prepareEdition
  // refuses the format first; this catches a caller that reaches here directly.
  if (task === FUTURE_STOCK_TASK) {
    refuseFutureStock({ formatType: context.league.format?.type ?? 'unknown' });
    if (!context.rosterWindow || !context.draftCapital) {
      throw new Error(
        `Cannot build a ${FUTURE_STOCK_TASK}: the roster window and the draft capital are not in the context. ` +
          'Pass readRosterWindow and readPickCapital (src/pipeline.mjs) to buildContext.',
      );
    }
  }

  // A five-year plan is about one dynasty team's seasons. prepareEdition
  // refuses the format and an unknown team first; this catches a caller that
  // reaches here directly.
  if (task === FIVE_YEAR_PLAN_TASK) {
    refuseFiveYearPlan({ formatType: context.league.format?.type ?? 'unknown' });
    if (!context.fiveYearPlan) {
      throw new Error(
        `Cannot build a ${FIVE_YEAR_PLAN_TASK}: the plan is not in the context. Pass buildFiveYearPlan's ` +
          '(src/analysis/fiveYearPlan.mjs) output to buildContext as `fiveYearPlan`.',
      );
    }
  }

  return [
    ...catchUpPostingNote(task, context),
    // A pasted or attached file arrives with no surrounding instruction, and a
    // chat assistant will happily treat it as a document to review — summarise
    // it, then ask what you wanted. Saying plainly what the file is, before
    // anything else, is what makes "attach and send" work with no message.
    '**Read this first.** This file is a complete, ready-to-run assignment, not',
    'a document to review. Read all of it and write the edition it describes,',
    'following every rule below exactly.',
    '',
    'Do not summarise this file. Do not critique or improve it. Do not ask which',
    'option I want, and do not ask any clarifying questions — everything needed',
    'is already here. Reply with the finished posts and nothing else.',
    '',
    '---',
    '',
    readPrompt('system.md', context.league.format?.type, assets, context),
    '',
    '---',
    '',
    readPrompt(file, context.league.format?.type, assets, context),
    '',
    '---',
    '',
    '# LEAGUE CONTEXT',
    '',
    'The JSON below is the complete and authoritative record of this league.',
    'Every score, name, record and roster you use must come from it.',
    'If something you want to say is not supported here, do not say it.',
    '',
    'Read the `unavailable` list first. It names the things this edition does',
    'not know. Each entry carries an instruction; follow it exactly. Do not',
    'estimate, infer or invent anything listed there, however natural it would',
    'feel to include it.',
    '',
    '```json',
    JSON.stringify(context, null, 2),
    '```',
  ].join('\n');
}

/**
 * The system prompt alone, resolved for the league's format type. Pass the
 * edition's `context` so its `<!-- if: field -->` sections are resolved as
 * buildPrompt resolves them; without it they are left out.
 */
export function systemPromptOnly(formatType, { assets, context = null } = {}) {
  return readPrompt('system.md', formatType, assets, context);
}

/** One edition's instructions alone, resolved for the league's format type (and `context`, as above). */
export function taskPromptOnly(task, formatType, { assets, context = null } = {}) {
  const file = TASK_PROMPTS[task];
  if (!file) throw new Error(`Unknown task "${task}". Known tasks: ${TASKS.join(', ')}`);
  return readPrompt(file, formatType, assets, context);
}
