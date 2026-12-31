#!/usr/bin/env node
/**
 * Fantasy Pressbox command line.
 *
 * Every command follows the same shape: work out which week we mean, fetch and
 * snapshot that week, build a prompt, and either write it out for you to paste
 * into a chat or send it to a model for you.
 */
import { writeFileSync, mkdirSync, readFileSync, existsSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { askUntil } from './ask.mjs';
import { applyNextSeason, planNextSeason } from './nextSeason.mjs';
import { SeasonSummaryError, buildSeasonSummary, describeSeasonSummary } from './seasonSummary.mjs';
import { NEXT_SEASON_ENV_KEYS, folderChanges, planSeasonLine, readFolderToMove, writeFolderChanges } from './nextSeasonFolder.mjs';
import { findManagerLeagues, getProvider, leagueTeams, loadRootingReport, providerDisplayName, sleeperSeason } from './providers.mjs';
import { buildRootingReport, weightsFromOrder } from './rooting.mjs';
import {
  NOT_LISTED,
  describeRootingReport,
  parseOrderAnswer,
  parseRootingLeagues,
  ROOTING_PAGE_WARNING,
  rootingPageName,
  rootingRepeatCommand,
  shownName,
  withLeaguesLeftOut,
} from './rootingCommand.mjs';
import { renderRootingHtml, rootingBuiltAtText, rootingView } from './rootingView.mjs';
import { createDiskPlayerCache, userCacheDir } from './diskPlayerCache.mjs';
import { ESPN_COOKIE_HELP } from './init.mjs';
import {
  LEAGUE_ID_KEYS,
  loadConfig,
  loadDiskAssets,
  loadProspectBoard,
  PACKAGE_ROOT,
  describePromptOverrides,
  rankEmoji,
  rankEmojiOf,
  resolveRankingChoice,
  resolveWorkspaceRoot,
  WORKSPACE_ENV_VAR,
  workspaceConfigDir,
  workspaceIsPackage,
} from './config.mjs';
import { copyLeagueWorkspace, isLeagueWorkspace, requireLeagueWorkspace } from './workspace.mjs';
import { describeFormat, hasFutureDraftCapital, UNDETECTABLE_LEAGUE } from './format.mjs';
import { describeScoringSummary, describeUnmodelledScoring } from './scoringReport.mjs';
import { describeLastPlace } from './lastPlace.mjs';
import { describeVoice } from './voice.mjs';
import { describeEliminationLedger, describeProviderChops } from './eliminationReport.mjs';
import { describeDraftOrder } from './rookieDraft.mjs';
import { describeProspectBoard } from './prospectBoard.mjs';
import {
  resolveWeek,
  captureWeek,
  catchUpWeeks,
  lastCompletedWeek,
  importSavedFiles,
  readEliminationLedger,
} from './pipeline.mjs';
import { FUTURE_STOCK_TASK } from './futureStock.mjs';
import { FIVE_YEAR_PLAN_TASK } from './fiveYearPlan.mjs';
import { describeInspection, inspectLeague } from './inspect.mjs';
import { PACKAGE_NAME, PACKAGE_VERSION } from './version.mjs';
import {
  catchUpLabel,
  hasShortLayout,
  promptFileFor,
  systemPromptOnly,
  taskPromptOnly,
  withCatchUpLabel,
} from './promptContext.mjs';
import {
  CATCH_UP_EDITIONS,
  DEFAULT_CATCH_UP_EDITIONS,
  describeWeekList,
  missedEditionWeeks,
  parseCatchUpEditions,
  parseCatchUpWeeks,
  planCatchUp,
} from './catchUp.mjs';
import { generate, describeProvider, detectProvider } from './generate.mjs';
import { checkPosts, looksCollapsed, stripJsonBlock } from './validate.mjs';
import { gradePredictions } from './rankingGrades.mjs';
import { createStore } from './store.mjs';
import {
  leagueFileFromWorkspace,
  leagueFileName,
  parseLeagueFile,
  serializeLeagueFile,
  workspaceFromLeagueFile,
} from './leagueFile.mjs';
import { readLeagueFolder, writeLeagueFolder } from './leagueFolder.mjs';
import { LEAGUE_JSON_LIMITS } from './lib/safeInput.mjs';
import { AS_OF_TASKS } from './asOfWeek.mjs';
import {
  EDITIONS,
  OPTIONS,
  SAVED_REPLY_TASKS,
  chosenValue,
  editionForCommand,
  editionNamed,
  editionOptions,
  optionUsage,
  parseArgs,
  weeklyEditions,
} from './options.mjs';
import {
  openLeagueOnSurface,
  prepareEdition,
  recordEdition,
  refuseMultiWeekMatchup,
  refuseOrdinaryEditionInGuillotineLeague as refuseOrdinaryEditionFor,
  refuseSurvivalEditionWithoutEliminations as refuseSurvivalEditionFor,
  describeMultiWeekMatchup,
  editionFileStem,
  promptWrittenAfterTheFact,
  teamIdentityFor,
} from './edition.mjs';

// The edition steps live in src/edition.mjs, shared with the website. These
// stay importable from here, where they used to be defined.
export {
  describeMultiWeekMatchup,
  describeQuietTransactionWeek,
  recordBlock,
  refuseEditionForProvider,
  refuseMultiWeekMatchup,
  summarizeTransactionWeek,
} from './edition.mjs';
export { parseArgs };
import { TANK_WATCH_TASK } from './tankWatch.mjs';
import { banner, cliCommand, displayPath, gettingStarted, weeklyRoutine } from './welcome.mjs';

/** The league folder's file store: the CLI's history lives under its data/. */
const fileStore = (config) => createStore({ dataDir: config.dataDir });
// The shipped prompts and defaults, read from disk; a workspace's own prompts shadow them.
const diskAssets = (config) => loadDiskAssets({ promptsDir: config.promptsDir });
/**
 * Opens the league with the folder's store and the shipped assets (prompts and
 * the bye-week table). Every command opens through this, so none can open a
 * league without the table that captureWeek needs.
 */
const openFolderLeague = (config, options = {}) =>
  openLeagueOnSurface(config, { surface: 'cli', store: fileStore(config), assets: diskAssets(config), ...options });

/**
 * This CLI as a command typed from the current folder: the installed
 * `fantasy-pressbox`, `npx fantasy-pressbox`, or node and a path, whichever
 * works for how the package got here (src/welcome.mjs). A league folder can
 * live anywhere, so advice cannot assume `node src/cli.mjs` resolves.
 */
const CLI_COMMAND = cliCommand({ packageRoot: PACKAGE_ROOT });
const INIT_COMMAND = `${CLI_COMMAND} init`;

/** Who files a reply from this command line, as a league file names its writer. */
const CLI_WRITTEN_BY = Object.freeze({ package: PACKAGE_NAME, version: PACKAGE_VERSION, surface: 'cli' });

/**
 * The same command typed from inside a league folder, for the getting-started
 * steps, which `cd` there before running anything.
 */
const LEAGUE_FOLDER_COMMAND = cliCommand({ packageRoot: PACKAGE_ROOT, from: join(homedir(), 'leagues', 'my-league') });

/**
 * The commands that build no edition, as `--help` lists them: the setup
 * commands before the editions, the rest after. Every edition's own line comes
 * from EDITIONS (src/options.mjs).
 */
const SETUP_COMMANDS = [
  ['init', 'Set up a league folder (run this first)'],
  ['doctor', 'Check that everything is configured and reachable'],
  ['migrate <folder>', 'Copy this league into a new folder; nothing is removed'],
  ['export-league [file]', "Save this league's history and settings as one league file"],
  ['import-league <file>', 'Turn a league file into a league folder'],
  [
    'next-season [<league ID>]',
    [
      'Move this league folder to its next season, once the old one is over',
      "(Sleeper: give the new season's league ID; it shows the changes, then asks)",
    ],
  ],
  ['season-summary', "Print and save a finished season's facts (next-season does this too)"],
];
const OTHER_COMMANDS = [
  [
    'record <file>',
    "Save any finished edition you pasted back from a chat (copy it with the chat's copy button, not by highlighting)",
  ],
  ['grade', "Score last week's predictions against what happened"],
  ['check <file>', "Check a file of finished posts against the league's post length limit"],
  ['fetch', 'Download and save a week of league data'],
  [
    'catch-up',
    [
      'Save every completed week not on disk yet (mid-season start, missed week),',
      'then build the missed rankings, previews and recaps you choose, oldest first',
    ],
  ],
  [
    'import-espn [--week <n>] <files>',
    [
      'ESPN leagues: import pages you saved from ESPN in your browser',
      '(run it with no files to see the addresses to save)',
    ],
  ],
  [
    'rooting --username <name>',
    [
      'Who to root for this week across all your Sleeper leagues',
      '(no league folder needed, and no AI: asks which leagues matter most)',
    ],
  ],
];

/** The groups of editions `--help` lists, in order, each its own block. */
const EDITION_GROUPS = ['weekly', 'dynasty', 'guillotine'];

const HELP_COLUMN = 30;

/** One `--help` row: the usage, then its text in the column, on later lines when the usage is too long. */
function helpRow(usage, text) {
  const [first, ...more] = Array.isArray(text) ? text : [text];
  const indent = ' '.repeat(HELP_COLUMN + 2);
  const lines =
    usage.length < HELP_COLUMN ? [`  ${usage.padEnd(HELP_COLUMN)}${first}`] : [`  ${usage}`, `${indent}${first}`];
  return [...lines, ...more.map((line) => `${indent}${line}`)];
}

/** `--help`'s Commands block: the setup commands, every edition with a command, then the rest. */
export function describeCommands() {
  const blocks = [SETUP_COMMANDS.flatMap(([usage, text]) => helpRow(usage, text))];
  for (const group of EDITION_GROUPS) {
    blocks.push(
      EDITIONS.filter((edition) => edition.command && edition.group === group).flatMap((edition) =>
        helpRow(edition.command, edition.summary),
      ),
    );
  }
  blocks.push(OTHER_COMMANDS.flatMap(([usage, text]) => helpRow(usage, text)));
  return blocks.map((block) => block.join('\n')).join('\n\n');
}

/** `--help`'s Options block: every option OPTIONS gives a flag, in its order. */
export function describeOptions() {
  return OPTIONS.filter((option) => option.flag)
    .flatMap((option) => helpRow(optionUsage(option), option.help))
    .join('\n');
}

export function helpText(cli = CLI_COMMAND) {
  return `
Fantasy Pressbox — AI league coverage from your Sleeper or ESPN data

Usage
  ${cli} <command> [options]

Each league lives in its own folder, holding its .env, config, data and
output. Run commands from inside that folder, or point at it with --workspace.

Getting started
${gettingStarted(LEAGUE_FOLDER_COMMAND).join('\n')}

Every week, from the league folder
${weeklyRoutine(LEAGUE_FOLDER_COMMAND).join('\n')}

Commands
${describeCommands()}

Options
${describeOptions()}

Examples
  ${cli} doctor --workspace ~/leagues/my-league
  ${cli} preview --week 3
  ${cli} recap --format imessage --generate
  ${cli} record output/week2.txt --task preview
  ${cli} survival-preview --week 3
  ${cli} transactions --week 3 --generate
  ${cli} tank-watch --week 9
  ${cli} future-stock --week 9 --generate
  ${cli} five-year-plan --team 3
`;
}

/**
 * What a bare run prints: the banner, then the next thing to do from here.
 * Outside a league folder that is init; inside one, the week's commands.
 */
function welcomeText(workspaceRoot) {
  const lines = ['', banner({ title: bold }), ''];
  if (isLeagueWorkspace(workspaceRoot)) {
    let formatType = null;
    try {
      formatType = loadConfig({ workspaceRoot }).leagueFormat ?? null;
    } catch {
      // A folder that does not load still gets its routine; doctor names the problem.
    }
    lines.push(`League folder: ${displayPath(workspaceRoot)}`, '', 'This week');
    lines.push(...weeklyRoutine(CLI_COMMAND, formatType));
    lines.push('', `Something not working?  ${CLI_COMMAND} doctor`);
  } else {
    lines.push(`No league here yet: ${displayPath(workspaceRoot)} has no .env.`, '', 'Getting started');
    lines.push(...gettingStarted(LEAGUE_FOLDER_COMMAND));
    lines.push('', 'Already have a league folder? Run commands from inside it, or add --workspace <folder>.');
  }
  lines.push(`Every command and option:  ${CLI_COMMAND} --help`, '');
  return lines.join('\n');
}

const say = (...parts) => console.log(...parts);
const warn = (...parts) => console.warn(...parts);
const bold = (text) => (process.stdout.isTTY ? `\x1b[1m${text}\x1b[0m` : text);

/** The league's prospect board for a draft class, from its workspace — never the package. */
function loadLeagueProspectBoard(config, draftYear) {
  return loadProspectBoard({ draftYear: Number(draftYear), configDir: workspaceConfigDir(config.workspaceRoot) });
}

/**
 * Every command that reads or writes a league starts here. The folder decides
 * the league: outside a league folder nothing runs, even with a league ID in
 * the shell, so one league's history can never be written somewhere else.
 */
function requireLeague(config) {
  requireLeagueWorkspace(config.workspaceRoot, { initCommand: INIT_COMMAND });
  if (config.leagueId) return;
  throw new Error(
    `No ${LEAGUE_ID_KEYS[config.league.provider]} found in ${join(config.workspaceRoot, '.env')}.\n` +
      `Run init to set the league up: ${INIT_COMMAND}\n` +
      'Or add the ID to .env by hand.',
  );
}

/** How a refusal names a command to run instead: this CLI, then the command. */
const cliCommandFor = (name) => `${CLI_COMMAND} ${name}`;

/**
 * The guillotine refusals (src/edition.mjs), naming this CLI's commands.
 * These read the declared format; prepareEdition runs its own on the resolved
 * one as well. Exported for the tests.
 */
export const refuseOrdinaryEditionInGuillotineLeague = (config, task) =>
  refuseOrdinaryEditionFor(config, task, { commandFor: cliCommandFor });
export const refuseSurvivalEditionWithoutEliminations = (config, task) =>
  refuseSurvivalEditionFor(config, task, { commandFor: cliCommandFor });

function writeOutput(config, name, body) {
  mkdirSync(config.outputDir, { recursive: true });
  const path = join(config.outputDir, name);
  writeFileSync(path, body.endsWith('\n') ? body : `${body}\n`);
  return path;
}

/* ---------------------------------------------------------------- commands */

/**
 * Where each league setting was read from, and which shipped defaults this
 * workspace overrides — so a confusing output can be traced to a local file.
 */
function describeLocalSettings(config) {
  const { sources } = config;
  const from = (path) => (path ? `read from ${path}` : 'not found — nothing declared');
  const lines = [
    `  League settings    .env ${sources.env ? `read from ${sources.env}` : 'not found'}`,
    `                     rookie-draft.yml ${from(sources.rookieDraft)}`,
    `                     guillotine.yml ${from(sources.guillotine)}`,
    `                     rivalries.yml ${from(sources.rivalries)}`,
  ];
  if (sources.storylines) lines.push(`                     storylines.yml ${from(sources.storylines)}`);
  if (sources.seasons) lines.push(`                     seasons.yml ${from(sources.seasons)}`);
  if (sources.voice) lines.push(`                     voice.md ${from(sources.voice)}`);
  lines.push(`  ${describeVoice(config.voice)}`);
  const overrides = [];
  if (sources.editorialOverride) overrides.push(`config/editorial.yml (${sources.editorialOverride})`);
  if (sources.rankingsOverride) overrides.push(`config/rankings.yml (${sources.rankingsOverride})`);
  const { overridden, unmatched } = describePromptOverrides(config.promptsDir);
  for (const file of overridden) overrides.push(`prompts/${file} (${join(config.promptsDir, file)})`);
  lines.push(
    overrides.length
      ? `  Local overrides    ${overrides.join('\n                     ')}`
      : '  Local overrides    none — using the shipped defaults',
  );
  for (const file of unmatched) {
    lines.push(`                     ✗ ${join(config.promptsDir, file)} matches no shipped prompt, so it is never read`);
  }
  return lines;
}

async function commandDoctor(config) {
  say('Fantasy Pressbox check\n');
  const major = Number.parseInt(process.versions.node.split('.')[0], 10);
  say(`  Node.js            ${process.versions.node} ${major >= 22 ? '✓' : '✗ needs 22 or newer'}`);
  const inLeague = isLeagueWorkspace(config.workspaceRoot);
  say(`  League ID          ${config.leagueId || `✗ not set — run ${INIT_COMMAND}`}`);
  say(`  AI provider        ${describeProvider(config.ai)}`);
  say(
    `  Workspace          ${config.workspaceRoot}` +
      (inLeague ? '' : ` ✗ not a league folder (no .env) — run ${INIT_COMMAND}`),
  );
  say(`  Data folder       ${config.dataDir}`);
  say(`  Output folder      ${config.outputDir}`);
  say(`  ${providerDisplayName(config.league.provider)} post limit ${config.editorial.output.sleeper_max_chars} characters`);

  const missingPrompts = ['system.md', 'weekly-preview.md', 'weekly-recap.md', 'weekly-power-rankings.md']
    .filter((file) => {
      const path = join(PACKAGE_ROOT, 'prompts', file);
      return !existsSync(path) || readFileSync(path, 'utf8').trim() === '';
    });
  say(`  Prompt files       ${missingPrompts.length ? `✗ empty or missing: ${missingPrompts.join(', ')}` : '✓'}`);
  for (const line of describeLocalSettings(config)) say(line);

  // Every set in config/rankings.yml was already checked to sum to 1.0 when
  // config was loaded — loadConfig throws before doctor gets this far if one
  // does not, naming the offending set and its actual sum. Reaching here means
  // that check already passed for all of them.
  const definedWeightSets = Object.keys(config.rankings.weights ?? {});
  say(
    `  Ranking weights    ✓ ${definedWeightSets.length ? `${definedWeightSets.join(', ')} each sum to 1.0` : 'no sets defined'}`,
  );

  // Outside a league folder doctor stops here even with a league ID exported
  // in the shell, as every league command does.
  if (!inLeague || !config.leagueId) return 1;

  // ESPN only: its route and, on the fetch route, which cookies are set.
  // Sleeper's output has no such lines.
  const espnRoute = describeEspnRoute(config);
  for (const line of espnRoute.lines) say(line);

  // The import route never contacts the platform: doctor reads saved files.
  if (!espnRoute.imported) say(`\n  Contacting ${providerDisplayName(config.league.provider)}...`);
  // A stale saved league page is opened here only to report it: every
  // edition refuses it (reportSavedPages).
  let ctx;
  let week;
  let source;
  try {
    ctx = await openFolderLeague(config, { allowStaleLeague: true });
    ({ week, source } = await resolveWeek({ client: ctx.client, league: ctx.league, config }));
  } catch (error) {
    // Nothing imported yet on the import route: the same addresses and notes a
    // successful open prints, with no weeks. No request is made.
    if (espnRoute.imported && error?.name === 'EspnImportError' && /has not been imported yet/.test(error.message)) {
      say(`\n  ✗ ${error.message.split('\n')[0]}`);
      for (const line of describeImportToSave(config, { season: config.league.season, weeks: [] })) say(line);
      return 1;
    }
    const explained = explainEspnError(error, config);
    if (!explained) throw error;
    say(`\n  ✗ ${explained.join('\n    ')}`);
    return 1;
  }
  const { league, teams } = ctx;
  say(`  League             ${league.name} (${league.season})`);
  say(`  Teams              ${teams.length}`);
  say(`  Format             ${describeFormat(league.format, { provider: providerDisplayName(league.provider), bestBall: league.bestBall })}`);
  if (league.format.source === 'detected') {
    const handRun = league.format.type === 'guillotine' ? '' : ` (${UNDETECTABLE_LEAGUE} can only be declared)`;
    say(`                     Set LEAGUE_FORMAT in .env if that is wrong${handRun}`);
  }
  const chops = describeProviderChops(league, { provider: providerDisplayName(league.provider) });
  if (chops) say(`                     ${chops}`);
  try {
    const { preset, weights } = resolveRankingChoice(config.rankings, league.format.type);
    const chosenBy = preset ? `the ${preset} preset` : 'the league\'s own weights';
    say(`  Weights for league ✓ ${chosenBy} for ${league.format.type} (${Object.keys(weights).length} factors)`);
  } catch (error) {
    say(`  Weights for league ✗ ${error.message}`);
  }
  for (const line of describeScoringSummary(league.format.scoring)) say(`  ${line}`);
  for (const line of describeUnmodelledScoring(league.format.scoring, { provider: providerDisplayName(league.provider) })) say(`  ${line}`);
  // The status report (src/inspect.mjs). The import route has no live state:
  // its week comes from the saved pages and is reported as such, never as live.
  const report = inspectLeague({
    // The fetch route's context holds no store: read the folder's own.
    store: ctx.store ?? fileStore(config),
    provider: league.provider,
    leagueId: config.leagueId,
    seasonIds: config.seasonIds,
    season: league.season,
    declaredFormat: config.leagueFormat ?? null,
    displayName: config.leagueDisplayName ?? null,
    weekOverride: config.week ?? null,
    espnRoute: league.provider === 'espn' ? config.league.route : null,
    live: espnRoute.imported ? null : { league, week, source },
    // Declared in config/rivalries.yml; checked against the teams doctor just opened.
    rivalries: config.rivalries,
    teams,
  });
  const status = describeInspection(report);
  for (const line of status.seasons) say(line);
  if (league.status === 'complete') {
    const newId = getProvider(league.provider).keepsLeagueId ? '' : ' <new league ID>';
    say(`  Season over        ${league.season} is complete. Once the next season's league exists, move this folder to it:`);
    say(`                     ${CLI_COMMAND} next-season${newId}`);
  }
  for (const line of status.week) say(line);
  const staleLeaguePage = reportSavedPages(ctx);
  for (const line of [...status.coverage, ...status.recaps, ...status.rivalries, ...status.next]) say(line);
  const mismatch = report.problems.find((problem) => problem.code === 'league-mismatch');
  if (mismatch) say(`  League ID          ✗ ${mismatch.message}`);
  if (espnRoute.imported) for (const line of describeImportToSave(config, { season: league.season, weeks: savedWeeks(ctx) })) say(line);

  // Who is still in the league, for the formats where that changes. Built from
  // the weeks already fetched, so doctor stays a cheap check — a league with no
  // saved weeks yet simply has nothing to report.
  for (const line of describeEliminationLedger(readEliminationLedger({ ...ctx, throughWeek: week }))) {
    say(`  ${line}`);
  }

  // How the league decides last place, when it declares that (LAST_PLACE).
  const lastPlace = describeLastPlace(config.lastPlace, { league, provider: providerDisplayName(league.provider) });
  if (lastPlace) say(`  ${lastPlace}`);

  // The declared rookie draft order, for the formats where picks carry over.
  // Sleeper cannot report this rule, so doctor says plainly what was declared
  // — or that nothing was, which means no draft order can be projected.
  if (hasFutureDraftCapital(league.format)) {
    for (const line of describeDraftOrder(config.rookieDraft.order, {
      teamCount: teams.length,
      playoffTeams: league.playoffTeams,
      noPlayoffs: league.noPlayoffs,
      rounds: config.rookieDraft.rounds ?? null,
    })) {
      say(`  ${line}`);
    }
  }

  // The prospect board for the coming rookie class, in the same formats. An
  // invalid file is reported here rather than aborting the rest of doctor.
  if (hasFutureDraftCapital(league.format)) {
    const draftYear = Number.parseInt(league.season, 10) + 1;
    try {
      for (const line of describeProspectBoard(loadLeagueProspectBoard(config, draftYear), { draftYear })) {
        say(`  ${line}`);
      }
    } catch (error) {
      say(`  Prospect board ✗ ${error.message}`);
    }
  }

  reportRankEmoji(config, teams.length);

  if (staleLeaguePage) {
    say(`\nThe league page is out of date.\n${staleLeaguePage}`);
    return 1;
  }
  if (mismatch) return 1;

  say(
    `\nEverything looks good. Try: ${CLI_COMMAND} preview` +
      (workspaceIsPackage(config.workspaceRoot) ? '' : ` --workspace ${config.workspaceRoot}`),
  );
  return 0;
}

/**
 * Doctor's lines about an ESPN league's route, or none for any other provider.
 * `imported` is true on the import route, where doctor makes no request.
 * Cookies are reported as present or missing, never by value, and only on the
 * fetch route: under import they are never read (src/config.mjs).
 */
function describeEspnRoute(config) {
  const { provider, route, secrets = {} } = config.league;
  if (provider !== 'espn') return { lines: [], imported: false };
  const lines = [];
  if (getProvider(provider).experimental) {
    lines.push(
      `  Provider           ${providerDisplayName(provider)} — experimental: built from public descriptions of an ` +
        'unofficial API, not yet checked against a live league (docs/espn-data.md)',
    );
  }
  if (route === 'fetch') {
    lines.push(
      "  ESPN route         fetch — automated access you opted into under ESPN's terms of use (Disney Terms of Use §2.B(x))",
    );
    const status = (key) => (secrets[key] ? 'present' : 'missing');
    lines.push(
      `  ESPN cookies       ESPN_S2 ${status('ESPN_S2')}, ESPN_SWID ${status('ESPN_SWID')}` +
        (secrets.ESPN_S2 ? '' : ' (needed only for a private league)'),
    );
    return { lines, imported: false };
  }
  lines.push('  ESPN route         import — doctor never contacts ESPN; it reports from the files you imported');
  return { lines, imported: true };
}

/** What to save on the import route, and which weeks are saved already. */
function savedWeeks(ctx) {
  return (ctx.provider.savedPages?.()?.weeks ?? []).map((w) => w.week);
}

function describeImportToSave(config, { season, weeks, linkWeeks = weeks }) {
  const links = getProvider(config.league.provider).importLinks({ leagueId: config.league.id, season, weeks: linkWeeks });
  const lines = [
    `  Imported weeks     ${weeks.length ? weeks.join(', ') : 'none yet'}`,
    "  Addresses to save  Open each in a browser signed in to ESPN and save the page in this league's folder,",
    "                     then import it. This is your own manual, personal use under ESPN's terms.",
    "                     Whether a private league's page shows on a plain signed-in visit is unverified.",
    `                     league          ${links.league}`,
  ];
  for (const { week, matchups, transactions } of links.weeks) {
    lines.push(
      `                     week ${week} matchups      ${matchups}`,
      `                     week ${week} transactions  ${transactions}`,
    );
  }
  return lines;
}

/**
 * The explanation for an ESPN failure doctor can name, as lines, or null for
 * any other error (which is then rethrown unchanged). Matched by error name and
 * status so the CLI never imports a provider's own modules.
 */
function explainEspnError(error, config) {
  if (config.league.provider !== 'espn') return null;
  if (error?.name === 'EspnError' && error.status === 401) {
    return [
      'private league: add ESPN_S2 and ESPN_SWID to .env (or refresh them if they worked before)',
      ...ESPN_COOKIE_HELP,
    ];
  }
  if (error?.name === 'EspnShapeError') {
    return [
      `ESPN's ${error.view} response does not match the documented shape: ${error.path}.`,
      'ESPN may have changed its API. See docs/espn-data.md.',
    ];
  }
  return null;
}

/**
 * Doctor's report on saved pages, for a provider with an import route (ESPN
 * under ESPN_ROUTE=import): the scoring period each saved page is from, and a
 * flag on a league page older than the latest one. A provider that fetches
 * has nothing to report.
 *
 * → the stale-league notice to print (the addresses and the command), or null.
 */
function reportSavedPages(ctx) {
  const pages = ctx.provider.savedPages?.();
  if (!pages) return null;
  const period = (p) => (p === null ? 'unknown' : `scoring period ${p}`);
  const flag = pages.stale ? ` ✗ behind the latest saved page (${period(pages.latestPeriod)})` : ' ✓';
  say(`  Saved pages        league page: ${pages.league ? `${period(pages.league.period)}${flag}` : 'not imported'}`);
  for (const { week, matchupsPeriod, transactionsPeriod } of pages.weeks) {
    say(
      `                     week ${week}: matchups ${period(matchupsPeriod)}, transactions ` +
        (transactionsPeriod === null ? 'not imported' : period(transactionsPeriod)),
    );
  }
  return pages.stale ? ctx.provider.staleLeagueNotice() : null;
}

/**
 * Shows the emoji each rank will actually print.
 *
 * Editing config/editorial.yml without being able to see the result is the
 * kind of thing people try once and give up on, so doctor prints the finished
 * table against the real number of teams in the league.
 */
function reportRankEmoji(config, teamCount) {
  const { mode, table } = rankEmojiOf(config);
  if (mode === 'none') {
    say('\n  Rank emoji         none (INCLUDE_EMOJI is false)');
    say('                     Turn them on in config/editorial.yml or .env');
    return;
  }

  const defined = Object.keys(table)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  const highest = defined.length ? defined.at(-1) : 0;

  const line = Array.from({ length: teamCount }, (_, index) => {
    const rank = index + 1;
    return `${rank}${rankEmoji(config, rank)}`;
  }).join('  ');

  say(`\n  Rank emoji         ${mode}: ${line}`);
  say('                     Edit these in config/editorial.yml');

  if (highest < teamCount) {
    say(
      `                     Note: only ${highest} defined for ${teamCount} teams, ` +
        `so ranks ${highest + 1}-${teamCount} reuse the last one.`,
    );
  }
}

async function commandFetch(config, args) {
  requireLeague(config);
  const ctx = await openFolderLeague(config, { refreshPlayers: args.refreshPlayers });
  const { week } = await resolveWeek({ ...ctx, config, requested: args.week });
  const result = await captureWeek({ ...ctx, week });
  reportCapture(result, week, ctx);
  return 0;
}

/**
 * Saves every completed week that has no settled snapshot yet
 * (src/pipeline.mjs#catchUpWeeks), then offers the editions those weeks
 * missed (catchUpEditions). On ESPN's import route nothing is fetched: the
 * weeks whose pages are not saved are listed with the addresses to save, and
 * no edition is built until they are.
 */
async function commandCatchUp(config, args) {
  requireLeague(config);
  if (args.through !== undefined && !(Number.isInteger(args.through) && args.through > 0)) {
    throw new Error('--through must be a week number (1, 2, 3, ...).');
  }
  // Read before anything is fetched, so a typo costs nothing.
  chosenValue('length', args);
  const choice = {
    editions: args.editions === undefined ? null : parseCatchUpEditions(args.editions),
    weeks: args.weeks === undefined ? null : parseCatchUpWeeks(args.weeks),
  };
  if (args.generate && !detectProvider(config.ai)) {
    throw new Error(
      'You asked for --generate, but no AI provider is configured.\n' +
        `Run init again (${INIT_COMMAND}) and choose Claude or ChatGPT, or drop --generate and paste\n` +
        'each prompt file into a chat instead.',
    );
  }
  const ctx = await openFolderLeague(config, { refreshPlayers: args.refreshPlayers });
  if (typeof ctx.provider.savedPages === 'function') {
    const { missing, last } = await reportCatchUpImports(config, ctx, args.through);
    if (missing.length) return 0;
    return catchUpEditions(config, args, ctx, { lastCompleted: last, choice });
  }

  const lines = {
    saved: (week) => `Week ${week} saved.`,
    settled: (week) => `Week ${week} already settled, kept as it is.`,
    'not-played': (week) => `Week ${week} saved, but not played yet (all scores are zero).`,
    'not-completed': (week) => `Week ${week} is not played yet, so it was not fetched.`,
  };
  const { weeks, lastCompleted } = await catchUpWeeks({
    ...ctx,
    through: args.through,
    onWeek: ({ week, status }) => say(lines[status](week)),
  });
  if (weeks.length === 0) {
    say(`No week has been completed yet (last completed week: ${lastCompleted}), so there is nothing to save.`);
    return 0;
  }
  const written = weeks.filter(({ status }) => status === 'saved' || status === 'not-played');
  if (written.length === 0) {
    if (weeks.some(({ status }) => status === 'settled')) say('\nEvery completed week is already settled; nothing was fetched.');
  } else {
    say(
      `\nWeeks ${written.map(({ week }) => week).join(', ')} carry today's team names and records, ` +
        `because ${providerDisplayName(ctx.league.provider ?? 'sleeper')} keeps no history of them.`,
    );
  }
  return catchUpEditions(config, args, ctx, { lastCompleted, choice });
}

/**
 * The second half of catch-up: lists the completed weeks with no recorded
 * ranking, no recorded preview and no recap (src/catchUp.mjs), asks which
 * editions and how many weeks (or reads --editions and --weeks, and asks
 * nothing when either is given or no one is at a terminal), then builds them
 * oldest first. Rankings chain, so without --generate only the oldest missing
 * one is built; with it, each is written and recorded before the next.
 */
async function catchUpEditions(config, args, ctx, { lastCompleted, choice }) {
  const { league, store } = ctx;
  const through = Number.isInteger(args.through) ? Math.min(args.through, lastCompleted) : lastCompleted;
  if (!(through >= 1) || (choice.editions && choice.editions.length === 0)) return 0;
  // The league is open, so this is its resolved format, declared or not.
  if (league.format.type === 'guillotine') {
    say(
      '\nNo missed editions are built for a guillotine league: its survival editions are not built as of a past week. ' +
        'Build one at a time with --week if you want them.',
    );
    return 0;
  }

  const recapPromptExists = (week) =>
    existsSync(join(config.outputDir, `${editionFileStem({ task: 'recap', season: league.season, week })}-prompt.md`));
  const missed = missedEditionWeeks({ store, league, throughWeek: through, hasRecap: recapPromptExists });
  if (CATCH_UP_EDITIONS.every((edition) => missed[edition].length === 0)) {
    say(`\nEvery completed week through week ${through} has its rankings, preview and recap.`);
    return 0;
  }
  say(`\nMissed editions through week ${through}:`);
  for (const edition of [...CATCH_UP_EDITIONS].reverse()) {
    const weeks = missed[edition];
    say(`  ${edition.padEnd(9)} ${weeks.length ? `week${weeks.length === 1 ? '' : 's'} ${describeWeekList(weeks)}` : 'none missed'}`);
  }

  const asks = choice.editions === null && choice.weeks === null && Boolean(process.stdin.isTTY);
  const { editions, weeks } = asks
    ? await askCatchUpChoices()
    : { editions: choice.editions ?? [...DEFAULT_CATCH_UP_EDITIONS], weeks: choice.weeks ?? { all: true } };
  const { builds, rankingsHeldBack } = planCatchUp({ missed, editions, weeks, generate: Boolean(args.generate) });
  if (builds.length === 0) {
    say(`\nNothing to build: no ${editions.join(', ') || 'edition'} is missed in the weeks chosen.`);
    return 0;
  }
  say(`\nBuilding ${builds.length} edition${builds.length === 1 ? '' : 's'}, oldest week first.`);

  // Each build opens the league again; the player list was refreshed above if asked.
  const buildArgs = { ...args, refreshPlayers: false };
  let failed = 0;
  let rankingsStopped = false;
  const rankingsBuilt = [];
  for (const { week, task } of builds) {
    if (task === 'rankings' && rankingsStopped) continue;
    say(`\n— Week ${week} ${task} —`);
    try {
      const result = await buildCliEdition(config, buildArgs, task, week, { fromCatchUp: true });
      if (task === 'rankings') rankingsBuilt.push(week);
      if (task === 'rankings' && args.generate && !result.recorded) {
        rankingsStopped = true;
        warn(`Week ${week}'s ranking was not recorded, so no later ranking is built: each measures from the one before.`);
      }
    } catch (error) {
      failed += 1;
      warn(`Week ${week}'s ${task} was not built: ${error.message}`);
      if (task === 'rankings') {
        rankingsStopped = true;
        warn('No later ranking is built: each measures from the one before.');
      }
    }
  }

  if (!args.generate && rankingsBuilt.length) {
    const [week] = rankingsBuilt;
    say(
      `\nRecord week ${week}'s ranking once you have the reply ` +
        `(${CLI_COMMAND} record <file> --task rankings --week ${week}), then run catch-up again` +
        (rankingsHeldBack.length ? ` for week ${rankingsHeldBack[0]}: each week's arrows measure from the week before.` : '.'),
    );
    if (rankingsHeldBack.length) say('Or add --generate to write, record and build them all in one run.');
  }
  return failed ? 1 : 0;
}

/**
 * Asks, the way init does, which editions to build and how many weeks, each
 * with a default that Enter keeps. A wrong answer is asked again.
 */
async function askCatchUpChoices() {
  say('');
  const editions = await askUntil(
    `Which editions? ${CATCH_UP_EDITIONS.join(', ')} or none, joined by commas [${DEFAULT_CATCH_UP_EDITIONS.join(',')}]: `,
    (answer) => (answer.trim() === '' ? [...DEFAULT_CATCH_UP_EDITIONS] : parseCatchUpEditions(answer)),
  );
  if (editions.length === 0) return { editions, weeks: { all: true } };
  const weeks = await askUntil('How many weeks, oldest first? A number, a range (8-10) or all [all]: ', parseCatchUpWeeks);
  return { editions, weeks };
}

/**
 * catch-up on the import route: the weeks still to save, and where to save
 * them from. Fetches nothing. → `{ missing, last }`.
 */
async function reportCatchUpImports(config, ctx, through) {
  const last = await lastCompletedWeek(ctx);
  const upTo = Number.isInteger(through) ? Math.min(through, last) : last;
  const have = new Set(savedWeeks(ctx));
  const missing = Array.from({ length: upTo }, (_, index) => index + 1).filter((week) => !have.has(week));
  if (missing.length === 0) {
    say(`Every completed week${upTo > 0 ? ` (1-${upTo})` : ''} has its pages saved. Nothing to import.`);
    return { missing, last };
  }
  say(`Weeks without saved pages: ${missing.join(', ')}. Nothing was requested from ESPN.`);
  for (const line of describeImportToSave(config, { season: ctx.league.season, weeks: [...have], linkWeeks: missing })) say(line);
  say("\nSave each week's pages, then import them one week at a time:");
  say(`  ${CLI_COMMAND} import-espn --week <n> <the saved files>`);
  return { missing, last };
}

/** What fetch and import-espn print about a captured week. */
function reportCapture(result, week, ctx) {
  say(
    result.kept
      ? `Week ${week} is settled: its snapshot was saved after ${providerDisplayName(ctx.league.provider ?? 'sleeper')} ` +
        'scored it, and is kept as it is.'
      : `Week ${week} saved.`,
  );
  say(`  raw data   ${result.rawPath}`);
  say(`  snapshot   ${result.snapshotPath}`);
  const multiWeek = describeMultiWeekMatchup(result, week);
  say(
    `  status     ${
      multiWeek
        ? 'no single week\'s score (multi-week matchup period)'
        : result.played
          ? 'scores are in'
          : 'not played yet (all scores are zero)'
    }`,
  );
  if (multiWeek) say(`  ${multiWeek}`);
  if (result.transactionsUnavailable) {
    say(`  moves      unavailable: week ${week}'s transactions page was not imported`);
    const provider = getProvider(ctx.league.provider);
    if (provider.importInstructions) {
      say(`\nTo add them, save and import week ${week}'s transactions page:`);
      say(provider.importInstructions({ leagueId: ctx.config.league.id, season: ctx.config.league.season, week }));
    }
  }
}

/** Is `path` the folder `root` or inside it? Both are real paths. */
const isInsideFolder = (root, path) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);

/**
 * One saved file, read for import-espn. Refused, naming the file, when it
 * does not exist, is not a file, is larger than the import reads, or lies
 * inside the package folder: saved pages are a league's own data and belong
 * in its league folder, never in the installed package.
 */
function readSavedFile(path, { maxBytes, workspaceRoot }) {
  const full = resolve(path);
  if (!existsSync(full)) throw new Error(`${path} does not exist.`);
  const real = realpathSync(full);
  if (isInsideFolder(realpathSync(PACKAGE_ROOT), real)) {
    throw new Error(
      `${path} is inside the Fantasy Pressbox package folder (${PACKAGE_ROOT}), so it was not read. ` +
        `A saved ESPN page is your league's data: keep it in the league folder (${workspaceRoot}).`,
    );
  }
  const stats = statSync(real);
  if (!stats.isFile()) throw new Error(`${path} is not a file.`);
  if (stats.size > maxBytes) {
    throw new Error(
      `${path} is larger than ${maxBytes / (1024 * 1024)} MB, so it was not read. ` +
        'A saved ESPN league or week is far smaller: check that this is the right file.',
    );
  }
  return { file: path, text: readFileSync(real, 'utf8') };
}

/**
 * Imports pages the operator saved from ESPN in their own browser (the
 * default ESPN route): the league page, and for `--week <n>` that week's
 * matchups and transactions pages. Nothing is requested from ESPN, and no
 * cookie is read. Every file is checked before any is saved, then the week
 * is captured exactly as fetch captures one.
 */
async function commandImportEspn(config, args) {
  requireLeague(config);
  const { provider, id, season, route } = config.league;
  if (provider !== 'espn') {
    throw new Error(
      `import-espn reads pages saved from ESPN, and this league folder is a ${providerDisplayName(provider)} league ` +
        '(LEAGUE_PROVIDER in .env).',
    );
  }
  if (route !== 'import') {
    throw new Error(
      'ESPN_ROUTE is fetch in .env, so this league is read from ESPN, not imported. ' +
        'To import saved pages instead, set ESPN_ROUTE=import, or remove the line (import is the default).',
    );
  }
  if (!season) throw new Error('No ESPN season configured. Set LEAGUE_SEASON in .env (a four-digit year).');
  const week = args.week === undefined ? null : args.week;
  if (week !== null && !(Number.isInteger(week) && week > 0)) {
    throw new Error('--week must be a week number (1, 2, 3, ...).');
  }

  const espn = getProvider('espn');
  const paths = args._.slice(1);
  if (paths.length === 0) {
    throw new Error(
      `Usage: ${CLI_COMMAND} import-espn [--week <n>] <saved files>\n\n` +
        espn.importInstructions({ leagueId: id, season, week }),
    );
  }

  const files = paths.map((path) => readSavedFile(path, { maxBytes: espn.importMaxBytes, workspaceRoot: config.workspaceRoot }));
  const imported = importSavedFiles(config, { store: fileStore(config), files, week });
  say('Imported from pages you saved (nothing was requested from ESPN):');
  for (const [kind, file] of Object.entries(imported.files)) say(`  ${kind.padEnd(13)}${file}`);
  if (imported.leaguePath) say(`  league saved ${imported.leaguePath}`);

  // Opened even when the league page is now behind the week pages, only to
  // say so: nothing is captured from it then (a settled snapshot is kept as
  // it is, so stale standings must never reach one).
  const ctx = await openFolderLeague(config, { allowStaleLeague: true });
  say(`\n${ctx.league.name}: ${ctx.teams.length} teams, current week ${ctx.league.currentWeek ?? 'unknown'} (the latest saved page).`);
  const stale = ctx.provider.staleLeagueNotice?.({ week: imported.week }) ?? null;
  if (stale) {
    say(`\nThe league page is out of date.\n${stale}`);
    if (imported.week !== null) {
      say(`\nWeek ${imported.week}'s pages are saved, and the week is read once the league page is imported again.`);
    }
    return 0;
  }
  if (imported.week === null) return 0;

  say('');
  const captured = await captureWeek({ ...ctx, week: imported.week });
  reportCapture(captured, imported.week, ctx);
  return 0;
}

/**
 * Previews, recaps, rankings and every other edition: the shared steps
 * (src/edition.mjs#prepareEdition) build the prompt, and the CLI writes it
 * out, then optionally has it written and files what comes back.
 */
async function commandEdition(config, args, task) {
  requireLeague(config);
  await buildCliEdition(config, args, task, args.week, { offerCatchUp: catchUpOfferFor(config, args) });
  return 0;
}

/**
 * The y/N offer to run catch-up before the requested edition: only in a
 * terminal and never with --generate (nothing is asked of an unattended run).
 * Null when no offer can be made. Default is No.
 */
export function catchUpOfferFor(config, args, { isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY), ask = askYesNo } = {}) {
  if (args.generate || !isTTY) return null;
  return async () => {
    if (!(await ask('Run catch-up first? [y/N] '))) return false;
    await commandCatchUp(config, { ...args, week: undefined, through: undefined, editions: undefined, weeks: undefined });
    say('\nContinuing with the edition you asked for.');
    return true;
  };
}

async function askYesNo(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(question)).trim());
  } finally {
    rl.close();
  }
}

/** The editions the weekly routine (src/welcome.mjs) already shows how to save. */
const ROUTINE_TASKS = [
  ...[null, 'guillotine'].flatMap((formatType) => weeklyEditions(formatType).map((edition) => edition.task)),
  'trade-report',
];

/**
 * One edition, built as the edition commands build it: the prompt written to
 * output/, and with --generate the posts written and the reply saved. An
 * edition built for a past week gets its catch-up label line (catchUpLabel):
 * named in the console for a pasted reply, prepended to generated posts.
 *
 * → `{ built, recorded, label }`, `recorded` as recordEdition returns it.
 */
async function buildCliEdition(config, args, task, requestedWeek, { fromCatchUp = false, offerCatchUp = null } = {}) {
  const assets = diskAssets(config);
  const prepared = await prepareEdition({
    task,
    week: requestedWeek,
    options: editionOptions(task, args),
    settings: config,
    store: fileStore(config),
    assets,
    prospectBoardFor: (draftYear) => loadLeagueProspectBoard(config, draftYear),
    surface: 'cli',
    commandFor: cliCommandFor,
    log: { say, warn },
    weekSource: fromCatchUp ? 'catch-up' : null,
    offerCatchUp,
  });
  if (!prepared.built) {
    say(prepared.message);
    return { built: false, recorded: false, label: null };
  }
  const { week, format, prompt, context, fileStem, league, teams, store, previousRankings, tankWatchPath } = prepared;
  const label = catchUpLabel(task, context);

  const promptPath = writeOutput(config, `${fileStem}-prompt.md`, prompt);
  say(`\nPrompt written to ${promptPath}`);
  if (customPromptBuiltFull({ task, args, format, context })) {
    say(`Built full length: your league folder's own prompts/${promptFileFor(task)} has no short layout.`);
  }
  if (tankWatchPath) say(`Projection saved for the next tank watch → ${tankWatchPath}`);

  if (!args.generate) {
    if (!detectProvider(config.ai)) {
      say('Open that file, copy all of it, and paste it into ChatGPT or Claude.');
    } else {
      say('Paste that file into a chat, or re-run with --generate to have it written for you.');
    }
    if (!ROUTINE_TASKS.includes(task)) {
      say(`Then save the reply: ${CLI_COMMAND} record <reply file> --task ${task} --week ${week}`);
    }
    if (label) say(`This is a catch-up edition. When you post the reply, post this line first:\n  ${label}`);
    return { built: true, recorded: false, label };
  }

  if (!detectProvider(config.ai)) {
    throw new Error(
      'You asked for --generate, but no AI provider is configured.\n' +
        `Run init again (${INIT_COMMAND}) and choose Claude or ChatGPT, or drop --generate and paste\n` +
        `the prompt file into a chat instead: ${promptPath}`,
    );
  }

  say(`Generating with ${describeProvider(config.ai)}...`);
  const result = await generate({
    ai: config.ai,
    system: systemPromptOnly(context.league.format?.type, { assets, context }),
    user: [taskPromptOnly(task, context.league.format?.type, { assets, context }),'', '# LEAGUE CONTEXT', '', '```json', JSON.stringify(context, null, 2), '```'].join('\n'),
  });

  // A past week's posts carry their catch-up label line, outside what the model wrote.
  const body = withCatchUpLabel(stripJsonBlock(result.text), task, context);
  const outPath = writeOutput(config, `${fileStem}-${format}.txt`, body);
  say(`Posts written to ${outPath}`);
  if (label) say(`It starts with its catch-up label line: ${label}`);

  // Saved as the model wrote it, any block included.
  const recorded = recordEdition({
    task,
    week,
    text: result.text,
    store,
    league,
    teams,
    previousRankings,
    from: 'generated',
    writtenBy: CLI_WRITTEN_BY,
    writtenAfterTheFact: Boolean(context.writtenAfterTheFact),
    log: { say, warn },
  });

  reportLengths(body, config, format, context);
  return { built: true, recorded, label };
}

/**
 * Whether a short edition was asked for and built full because of the league
 * folder's own prompt file: the shipped prompt has a short layout, that one not.
 */
function customPromptBuiltFull({ task, args, format, context }) {
  return (
    editionOptions(task, args).length !== 'full' &&
    format !== 'imessage' &&
    context.length !== 'short' &&
    hasShortLayout(task, context.league.format.type, { assets: loadDiskAssets() })
  );
}

function reportLengths(body, config, format, context = null) {
  if (format !== 'sleeper') return;
  const max = config.editorial.output.sleeper_max_chars;
  const report = checkPosts(body, { maxChars: max, context });
  say(`\n${report.count} post(s), limit ${max} characters.`);
  if (looksCollapsed(report.posts)) {
    warn('These posts have no blank lines, which usually means the reply was highlighted and copied.');
    warn("Copy the reply with the chat's copy button instead, and the blank lines come through.");
  }
  if (report.allOk) {
    say('All posts are within the limit.');
    return;
  }
  const tooLong = report.violations.filter((post) => post.overBy > 0);
  if (tooLong.length) {
    warn('Some posts are too long for Sleeper and were NOT shortened:');
    for (const post of tooLong) {
      warn(`  post ${post.index}: ${post.length} chars (${post.overBy} over) — ${post.firstLine}`);
    }
    warn('Edit those posts down before sending, or raise POST_MAX_LENGTH in .env.');
  }
  if (report.creditMissing.length) {
    warn("FantasyCalc's terms require its credit beside its values. These posts quote values without it:");
    for (const post of report.creditMissing) warn(`  post ${post.index} — ${post.firstLine}`);
    warn(`Add "${report.creditLine}" to the end of each.`);
  }
}

/**
 * Reads back an edition you generated in a chat window, saves the reply and
 * files its results, if it has any.
 *
 * Without this, the copy-and-paste workflow has no memory: rankings would
 * never show movement, predictions would never be graded, and what a recap or
 * a report said would be lost.
 */
async function commandRecord(config, args) {
  requireLeague(config);
  const file = args._[1];
  if (!file) throw new Error(`Usage: ${CLI_COMMAND} record <file> --task <${SAVED_REPLY_TASKS.join('|')}> [--week <n>]`);
  if (!existsSync(file)) throw new Error(`No such file: ${file}`);

  const task = args.task;
  if (!SAVED_REPLY_TASKS.includes(task ?? '')) {
    throw new Error(`Pass --task followed by one of: ${SAVED_REPLY_TASKS.join(', ')}.`);
  }

  const ctx = await openFolderLeague(config);
  const { forwardLooking, recordable } = editionNamed(task);
  const offset = forwardLooking ? 0 : -1;
  const { week, source } = await resolveWeek({ ...ctx, config, requested: args.week, offset });
  if (!recordable && source !== '--week') {
    say(`No --week given: this ${task} is filed under week ${week} (from ${source}).`);
  }

  const text = readFileSync(file, 'utf8');

  // Whether the edition was written after the fact is what its own prompt says,
  // not how late the reply is pasted. Without that prompt, the week test decides.
  const promptFile = join(
    config.outputDir,
    `${editionFileStem({ task, season: ctx.league.season, week })}-prompt.md`,
  );
  // Not asked of a reply that is only saved and whose edition is never built as of a past week.
  const canBeLate = recordable || AS_OF_TASKS.includes(task);
  const promptSays =
    canBeLate && existsSync(promptFile) ? promptWrittenAfterTheFact(readFileSync(promptFile, 'utf8')) : null;
  if (canBeLate && promptSays === null) {
    say(
      `No saved prompt for this ${task} (${promptFile}): deciding from the week whether it was written after the fact.`,
    );
  }
  const recorded = recordEdition({
    task,
    week,
    text,
    store: ctx.store,
    league: ctx.league,
    teams: ctx.teams,
    from: 'pasted',
    writtenBy: CLI_WRITTEN_BY,
    ...(promptSays === null ? {} : { writtenAfterTheFact: promptSays }),
    log: { say, warn },
  });
  reportLengths(stripJsonBlock(text), config, 'sleeper');
  return recorded ? 0 : 1;
}

function commandCheck(config, args) {
  const file = args._[1];
  if (!file) throw new Error(`Usage: ${CLI_COMMAND} check <file>`);
  if (!existsSync(file)) throw new Error(`No such file: ${file}`);
  // The machine-readable tail is not a post and must not be counted as one.
  reportLengths(stripJsonBlock(readFileSync(file, 'utf8')), config, 'sleeper');
  return 0;
}

async function commandGrade(config, args) {
  requireLeague(config);
  const ctx = await openFolderLeague(config);
  const { week } = await resolveWeek({ ...ctx, config, requested: args.week, offset: -1 });
  const captured = await captureWeek({ ...ctx, week });
  refuseMultiWeekMatchup(captured, { week, edition: 'grade' });
  const saved = ctx.store.loadPredictions(ctx.league.season, week);
  const graded = gradePredictions(saved?.predictions, captured.analysis, {
    identity: teamIdentityFor(ctx),
    eliminationLedger: captured.elimination ?? null,
  });
  if (!graded) {
    say(`No saved predictions for week ${week}.`);
    say('Predictions are filed when you run preview --generate, or when you run');
    say('record on a preview you pasted back from a chat.');
    return 0;
  }
  const lastScored = ctx.league.lastScoredWeek;
  if (Number.isInteger(lastScored) && week > lastScored) {
    warn(`Week ${week} is still being played — these scores are not final.\n`);
  }

  say(`Week ${week} predictions: ${graded.correct}/${graded.total} correct (${graded.accuracy}%)\n`);
  for (const row of graded.results) {
    // An ungraded row is reported, not skipped. In a guillotine league it is
    // the ordinary Monday state — the scores are in but the chop has not been
    // processed — and a prediction that silently vanished from its own grading
    // would read as one that was never made.
    if (!row.graded) {
      say(`  · not scored yet: ${row.reason}`);
      continue;
    }
    if (row.actual_chop !== undefined) {
      say(
        `  ${row.correct ? '✓' : '✗'} called ${row.predicted_chop} for the chop; ` +
          `${row.actual_chop} went (${row.chop_source})`,
      );
      continue;
    }
    say(
      `  ${row.correct ? '✓' : '✗'} picked ${row.predicted_winner}; ` +
        `${row.team_a} ${row.actual_score_a} — ${row.team_b} ${row.actual_score_b}`,
    );
  }
  return 0;
}

/**
 * Sets up a league folder: makes the folder it is pointed at (--workspace, or
 * PRESSBOX_WORKSPACE, else the current folder) and runs the guided setup there,
 * which writes the league's .env and its data/ and output/ folders.
 */
function commandInit(args) {
  const workspaceRoot = resolveWorkspaceRoot({ flag: args.workspace, create: true });
  const result = spawnSync(process.execPath, [join(PACKAGE_ROOT, 'setup.mjs')], {
    stdio: 'inherit',
    env: { ...process.env, [WORKSPACE_ENV_VAR]: workspaceRoot },
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

/**
 * Copies the league in this workspace into a new folder: its .env, league
 * config, data and output (src/workspace.mjs#copyLeagueWorkspace). Nothing
 * here is removed — the operator checks the new folder, then deletes the old
 * one by hand.
 */
function commandMigrate(config, args) {
  const destination = args._[1];
  if (!destination) {
    throw new Error(
      `Usage: ${CLI_COMMAND} migrate <folder>\n` +
        'Copies this league into <folder>, which must be new or empty. Nothing here is removed.',
    );
  }
  requireLeagueWorkspace(config.workspaceRoot, { initCommand: INIT_COMMAND });
  const target = resolve(destination);
  const copied = copyLeagueWorkspace({
    source: config.workspaceRoot,
    destination: target,
    dataDir: config.dataDir,
    outputDir: config.outputDir,
    fromPackage: workspaceIsPackage(config.workspaceRoot),
  });
  say(`Copied the league in ${config.workspaceRoot} to ${target}:`);
  for (const { what, to } of copied) say(`  ${what.padEnd(28)} → ${to}`);
  say(`\nNothing in ${config.workspaceRoot} was removed. Check the new folder first:`);
  say(`  ${CLI_COMMAND} doctor --workspace ${target}`);
  say('then run every command from there, and delete the old copies by hand once you are happy.');
  return 0;
}

/**
 * Writes this league as one league file (src/leagueFile.mjs): its history
 * under data/ and its settings from .env and config/, through the same
 * mapping the website uses. An AI key, the ESPN cookies and the other .env
 * lines a league file never holds are dropped as the .env is read.
 */
function commandExportLeague(config, args) {
  requireLeague(config);
  const { entries, unread } = readLeagueFolder({
    workspaceRoot: config.workspaceRoot,
    dataDir: config.dataDir,
    fromPackage: workspaceIsPackage(config.workspaceRoot),
  });
  const { leagueFile, skipped, ignoredEnvKeys } = leagueFileFromWorkspace(entries, { surface: 'cli' });
  const text = serializeLeagueFile(leagueFile);

  const target = resolve(args._[1] ?? join(config.outputDir, leagueFileName(leagueFile)));
  if (isInsideFolder(resolve(config.dataDir), target)) {
    throw new Error(`${target} is inside the league's data folder, which holds only its history. Choose another place.`);
  }
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);

  say(`League file written to ${target} (${formatBytes(Buffer.byteLength(text))}).`);
  for (const [season, kinds] of Object.entries(leagueFile.seasons)) {
    const counts = Object.entries(kinds)
      .filter(([, files]) => Object.keys(files).length)
      .map(([kind, files]) => `${kind} ${Object.keys(files).length}`);
    say(`  ${season}: ${counts.join(', ') || 'no history'}`);
  }
  if (ignoredEnvKeys.length) {
    say(`Left out of the file from .env: ${ignoredEnvKeys.join(', ')}. A league file never holds a key or a cookie.`);
  }
  const notRead = [...new Set([...unread, ...skipped])];
  if (notRead.length) say(`Not read: ${notRead.join(', ')}`);
  return 0;
}

/**
 * Turns a league file into a league folder: the workspace (--workspace,
 * PRESSBOX_WORKSPACE or this folder) gets the .env, config files and data/
 * the file describes. Refused when the folder already holds a league, or any
 * file the import would write.
 */
function commandImportLeague(args) {
  const file = args._[1];
  if (!file) {
    throw new Error(
      `Usage: ${CLI_COMMAND} import-league <file> [--workspace <folder>]\n` +
        'Writes the league in <file> into a new league folder (this folder, or the one --workspace names).',
    );
  }
  const workspaceRoot = resolveWorkspaceRoot({ flag: args.workspace, create: true });
  if (isInsideFolder(realpathSync(PACKAGE_ROOT), realpathSync(workspaceRoot))) {
    throw new Error(
      `${workspaceRoot} is inside the Fantasy Pressbox package folder (${PACKAGE_ROOT}). ` +
        'A league lives in its own folder: name one with --workspace <folder>.',
    );
  }
  if (isLeagueWorkspace(workspaceRoot)) {
    throw new Error(
      `${workspaceRoot} is already a league folder (it has a .env). ` +
        'Import into a new or empty folder with --workspace <folder>, so no two histories are mixed.',
    );
  }

  const path = resolve(file);
  if (!existsSync(path)) throw new Error(`${file} does not exist.`);
  const stats = statSync(path);
  if (!stats.isFile()) throw new Error(`${file} is not a file.`);
  if (stats.size > LEAGUE_JSON_LIMITS.maxBytes) {
    throw new Error(`${file} is larger than ${formatBytes(LEAGUE_JSON_LIMITS.maxBytes)}, the most a league file may be, so it was not read.`);
  }
  const leagueFile = parseLeagueFile(readFileSync(path, 'utf8'), { name: file });
  const written = writeLeagueFolder({ workspaceRoot, entries: workspaceFromLeagueFile(leagueFile) });

  const { writtenBy, writtenAt, league } = leagueFile;
  say(`Imported the ${providerDisplayName(league.provider)} league ${league.leagueId ?? '(no league ID yet)'} into ${workspaceRoot}`);
  say(`  written by ${writtenBy.package} ${writtenBy.version} (${writtenBy.surface}) at ${writtenAt}; ${written.length} file(s).`);
  if (!league.leagueId) say(`Add the league ID to ${join(workspaceRoot, '.env')} before running anything.`);
  say(`\nCheck it with: ${CLI_COMMAND} doctor --workspace ${workspaceRoot}`);
  say('A league file never holds an AI key: add yours to .env again if you use --generate.');
  return 0;
}

/**
 * Moves this league folder to the league's next season: the checks and the
 * move are src/nextSeason.mjs's, the files src/nextSeasonFolder.mjs's. No
 * file under data/ or output/ is changed, except that an unfinished season is
 * caught up first, through the ID the folder still has, and the season that
 * ended gets its summary, just before the folder moves.
 *
 * Nothing is asked with --yes or without a terminal (`ask` is null then): an
 * unfinished season stops the command, and the move itself needs --yes.
 * `ask(question)` answers true or false; the tests give their own.
 */
export async function commandNextSeason(
  config,
  args,
  { ask = !args.yes && process.stdin.isTTY && process.stdout.isTTY ? askNextSeason : null } = {},
) {
  requireLeague(config);
  if (args._.length > 2) throw new Error(`Usage: ${CLI_COMMAND} next-season [<new league ID>] [--recreated] [--yes]`);
  const { keepsLeagueId, displayName: name } = getProvider(config.league.provider);
  const leagueId = args._[1] ?? null;
  if (!leagueId && !keepsLeagueId) {
    throw new Error(
      `${name} gives a league a new ID every season, so name it: ${CLI_COMMAND} next-season <new league ID>\n` +
        "Copy the number from the new season's league web address.",
    );
  }
  const inShell = NEXT_SEASON_ENV_KEYS.filter((key) => process.env[key]);
  if (inShell.length) {
    throw new Error(
      `${inShell.join(', ')} ${inShell.length === 1 ? 'is' : 'are'} set in your shell, which overrides this folder's .env, ` +
        'so a move written there would not take effect. Unset it, then run this again. Nothing was changed.',
    );
  }

  let found = await readNextSeason(config, args, leagueId);
  if (found.already) {
    say(`${found.already}\nNothing was changed.`);
    return 0;
  }
  // A league the provider no longer has cannot be caught up; the notes say so.
  const gone = !keepsLeagueId && found.plan.notes.some(({ code }) => code === 'current-not-read');
  if (found.plan.unfinished.weeks.length && !gone) {
    const { from, unfinished, notes } = found.plan;
    say(`The ${from.season} season is not finished on file.`);
    for (const { code, message } of notes) if (code === 'unfinished-weeks' || code === 'season-not-over') say(`  - ${message}`);
    const canCatchUp = ask && config.league.route !== 'import' && hasWeekToSave(unfinished);
    if (!canCatchUp || !(await ask(`Run catch-up now, through league ${from.leagueId}? [y/N] `))) {
      return stopForUnfinished(config, args, found);
    }
    await commandCatchUp(config, { _: ['catch-up'], editions: 'none' });
    found = await readNextSeason(config, args, leagueId);
    if (found.plan.unfinished.weeks.length) return stopForUnfinished(config, args, found);
  }

  const { folder, plan } = found;
  const { from, to } = plan;
  if (keepsLeagueId && !folder.startedFrom && !folder.file.seasons[from.season]) {
    throw new Error(
      `Nothing is saved for ${from.season}, so there is no season to move on from. ` +
        `To cover ${to.season} instead, set LEAGUE_SEASON in .env. Nothing was changed.`,
    );
  }
  const changes = folderChanges({ folder, after: applyNextSeason({ file: folder.file, plan }), season: from.season });
  if (folder.startedFrom) say('An earlier move of this folder was not finished. This finishes it.');
  say(`\nMove this ${name} league to its next season`);
  say(`  From   ${from.season}, league ${from.leagueId}`);
  say(`  To     ${to.season}, league ${to.leagueId}${plan.recreated ? ' (made again, as you said)' : ''}`);
  say('\nWhat changes');
  for (const line of changes.lines) say(`  ${line}`);
  say(`  data/season-summary/${from.season}/summary.json: added, the ${from.season} season's summary, when it can be built.`);
  say('  Nothing else under data/ or output/: every saved week stays as it is.');
  if (plan.notes.length) {
    say('\nBefore you go on');
    for (const { message } of plan.notes) say(`  - ${message.split('\n').join('\n    ')}`);
  }
  say('');
  if (!args.yes) {
    if (!ask) {
      say('Nothing was changed: there is no terminal to ask in. Run the same command with --yes to go on.');
      return 1;
    }
    if (!(await ask(`Move this league to ${to.season}? [y/N] `))) {
      say('Nothing was changed.');
      return 0;
    }
  }
  await summariseEndedSeason(config, args, { season: from.season, opened: found.opened, gone });
  writeFolderChanges({ workspaceRoot: config.workspaceRoot, ...changes });
  say(`This folder is now on the ${to.season} season, league ${to.leagueId}.`);
  say(`Check it with: ${CLI_COMMAND} doctor${workspaceFlag(config, args)}`);
  return 0;
}

const askNextSeason = (question) => askUntil(question, (answer) => /^y(es)?$/i.test(answer.trim()));

/** The --workspace a follow-up command needs, when this one was given it. */
const workspaceFlag = (config, args) => (args.workspace ? ` --workspace ${config.workspaceRoot}` : '');

/**
 * The folder and the plan to move it, for next-season: `{ folder, plan, opened }`
 * (`opened` only on ESPN's fetch route), or `{ already }` when the folder is on
 * that season now. A refused plan throws.
 */
async function readNextSeason(config, args, leagueId) {
  const folder = readFolderToMove({
    workspaceRoot: config.workspaceRoot,
    dataDir: config.dataDir,
    fromPackage: workspaceIsPackage(config.workspaceRoot),
  });
  const { file, startedFrom } = folder;
  const { season } = file.settings;
  // A provider that keeps a league's ID has no second one to compare, so a
  // folder just moved would move again. A season with nothing saved is not over.
  const justMoved =
    getProvider(config.league.provider).keepsLeagueId &&
    !startedFrom &&
    season !== null &&
    !file.seasons[season] &&
    Object.keys(file.seasons).some((year) => year < season);
  if (justMoved) return { already: `This folder is already on the ${season} season, and nothing is saved for it yet.` };

  const opened = config.league.route === 'fetch' ? await openForNextSeason(config) : null;
  const plan = await planNextSeason({ file, leagueId, recreated: Boolean(args.recreated), opened });
  if (plan.refusal?.code === 'same-league') return { already: plan.refusal.message };
  if (plan.refusal) {
    const how = plan.refusal.code === 'not-linked' ? ' Here that is --recreated.' : '';
    throw new Error(`${plan.refusal.message}${how}\nNothing was changed.`);
  }
  return { folder, plan, opened };
}

/**
 * Builds and saves the ended season's summary, for next-season. It never stops
 * the move: when it cannot be built, one line says why and how to build it
 * later. `gone` is a league its provider no longer has, whose next season exists.
 */
async function summariseEndedSeason(config, args, { season, opened, gone }) {
  try {
    const store = fileStore(config);
    const asked = gone ? null : (opened ?? (await lookupSeason(config, store, season)));
    const { path } = saveSeasonSummary(config, store, { season, asked, over: gone ? true : null });
    say(`The ${season} season's summary is saved in ${path}`);
  } catch (error) {
    say(
      `The ${season} season's summary was not built (${error.message.split('\n')[0]}) ` +
        `Build it later with: ${CLI_COMMAND} season-summary --season ${season}${workspaceFlag(config, args)}`,
    );
  }
}

/** The league as `season` had it, `{ league, brackets }`, or null: asked of Sleeper, read from ESPN's saved pages. */
const lookupSeason = (config, store, season) =>
  getProvider(config.league.provider).lookupSeason({
    store,
    leagueId: config.leagueId,
    season,
    declaredFormatType: config.leagueFormat ?? null,
  });

/**
 * Builds one season's summary (src/seasonSummary.mjs) and files it: `{ summary, path }`.
 * `formatType` is the declared format, null for a season read as Sleeper has it.
 */
function saveSeasonSummary(config, store, { season, asked, over, formatType = config.leagueFormat ?? null }) {
  const summary = buildSeasonSummary({
    store,
    season,
    league: asked?.league ?? null,
    brackets: asked?.brackets ?? null,
    over,
    formatType,
    rivalries: config.rivalries,
    storylines: config.storylines[season] ?? [],
  });
  return { summary, path: store.saveSeasonSummary(season, summary) };
}

/**
 * Prints and saves one finished season's summary. Only the season the league
 * is on now is asked about: whether it is over, and its bracket. An earlier
 * season is read from the folder alone, unless --fetch asks for it
 * (fetchEarlierSeason).
 */
export async function commandSeasonSummary(config, args) {
  requireLeague(config);
  if (args._.length > 1) throw new Error(`Usage: ${CLI_COMMAND} season-summary [--season <year> [--fetch]]`);
  const store = fileStore(config);
  const fetched = args.fetch ? await fetchEarlierSeason(config, args, store) : null;
  const onFile = store.snapshotSeasons();
  const target = fetched ?? (await seasonToSummarise(config, { store, onFile, wanted: args.season ?? null }));
  let built;
  try {
    built = saveSeasonSummary(config, store, target);
  } catch (error) {
    const earlier = onFile.findLast((season) => season < target.season);
    if (!(error instanceof SeasonSummaryError) || args.season || !earlier) throw error;
    throw new Error(
      `${error.message}\nFor an earlier season on file: ${CLI_COMMAND} season-summary --season ${earlier}${workspaceFlag(config, args)}`,
      { cause: error },
    );
  }
  for (const line of describeSeasonSummary(built.summary)) say(line);
  say(`\nSaved in ${built.path}`);
  return 0;
}

/**
 * Saves the weeks of an earlier season that are not on file, fetched through
 * the league ID that season had, for `season-summary --season <year> --fetch`.
 *
 * It writes that season's raw weeks and snapshots, then its line in
 * config/seasons.yml when it has none, and nothing else (the player list is
 * cached as for every command). catchUpWeeks does the saving, so a settled week
 * is neither fetched nor changed, and a run cut short is finished by the next.
 *
 * → `{ season, asked, over, formatType }`, as saveSeasonSummary takes it.
 */
async function fetchEarlierSeason(config, args, store) {
  const provider = getProvider(config.league.provider);
  const name = provider.displayName;
  const where = workspaceFlag(config, args);
  const wanted = args.season ?? null;
  if (typeof provider.lookupEarlierSeason !== 'function') {
    throw new Error(
      `Fetching an earlier season is not available for an ${name} league. ` +
        `For a season already on file, leave out --fetch: ${CLI_COMMAND} season-summary --season <year>${where}`,
    );
  }
  if (wanted === null) throw new Error('--fetch needs the season to fetch, e.g. --season 2025 --fetch');
  if (!/^\d{4}$/.test(wanted)) throw new Error('--season needs a year, e.g. --season 2025');

  const known = config.seasonIds[wanted] ?? null;
  const { current, leagueId, seasons, unavailable } = await provider.lookupEarlierSeason({
    leagueId: config.leagueId,
    season: wanted,
    knownId: known,
  });
  if (!current) throw new Error(`${name} has no league ${config.leagueId}, so its earlier seasons cannot be found.`);
  const now = String(current.season);
  if (wanted === now) {
    throw new Error(
      `${wanted} is the season this league is on, so --fetch is not for it. Save its weeks with: ${CLI_COMMAND} catch-up${where}`,
    );
  }
  if (wanted > now) throw new Error(`League ${config.leagueId} is on its ${now} season, so there is no ${wanted} season to fetch.`);
  if (!leagueId) {
    if (unavailable) throw new Error(`The league ID of the ${wanted} season was not found. ${unavailable}`);
    const has = [...new Set([...seasons.map(String), ...Object.keys(config.seasonIds)])].sort();
    throw new Error(
      `This league has no ${wanted} season on ${name} or in config/seasons.yml. The seasons it has: ${has.join(', ')}.\n` +
        `If it ran under another league ID that year, add that to config/seasons.yml: ${wanted}: "<league ID>"`,
    );
  }

  const source = known ? 'config/seasons.yml' : `${name}'s chain of seasons`;
  const asked = await provider.lookupSeason({ store, leagueId, season: wanted });
  if (!asked) throw new Error(`${source} says ${wanted} was league ${leagueId}, and ${name} has no league with that ID.`);
  const { league } = asked;
  if (String(league.season) !== wanted) {
    throw new Error(`${source} says ${wanted} was league ${leagueId}, but ${name} has that league as the ${league.season} season. Nothing was saved.`);
  }
  if (provider.seasonIsOver(league) !== true || !(league.lastScoredWeek > 0)) {
    throw new Error(`${name} does not say that the ${wanted} season, league ${leagueId}, was played to its end, so nothing was fetched.`);
  }
  // Worked out before anything is fetched, so a file that cannot be edited costs nothing.
  const seasonLine = planSeasonLine({ workspaceRoot: config.workspaceRoot, season: wanted, leagueId });

  say(`Fetching the ${wanted} season from ${name}, league ${leagueId}.`);
  const declared = config.leagueFormat ?? null;
  const { type } = league.format;
  if (declared && declared !== type) {
    say(`${name} has ${wanted} as a ${type} league, not ${declared} as LEAGUE_FORMAT says of this season, so it is read as ${type}.`);
  }
  const lines = {
    saved: (week) => `Week ${week} saved.`,
    settled: (week) => `Week ${week} already settled, kept as it is.`,
    'not-played': (week) => `Week ${week} saved, with no scores in it.`,
  };
  try {
    const ctx = await openFolderLeague(earlierSeasonConfig(config, leagueId));
    await catchUpWeeks({ ...ctx, afterSeason: true, onWeek: ({ week, status }) => say(lines[status](week)) });
  } catch (error) {
    throw new Error(
      `${error.message}\nThe ${wanted} season is not all saved. Every week saved so far is kept: run the same command again for the rest.`,
      { cause: error },
    );
  }
  writeFolderChanges({ workspaceRoot: config.workspaceRoot, ...seasonLine });
  if (seasonLine.writes.length) say(`config/seasons.yml now says ${wanted} was league ${leagueId}.`);
  say('');
  return { season: wanted, asked, over: true, formatType: null };
}

/**
 * The folder's settings for opening an earlier season's league by its own ID.
 * What .env and config/ say of the current season is left out, because it would
 * shape the old one wrongly: its format, season, week and first season, the
 * declared eliminations, and the rookie draft order.
 */
const earlierSeasonConfig = (config, leagueId) => ({
  ...config,
  league: { ...config.league, id: leagueId, season: null },
  leagueId,
  season: null,
  week: null,
  leagueFormat: null,
  leagueFirstSeason: null,
  guillotine: { ...config.guillotine, eliminations: [] },
  rookieDraft: null,
});

/** Which season a season-summary is about, and what its provider says of it: `{ season, asked, over }`. */
async function seasonToSummarise(config, { store, onFile, wanted }) {
  const { keepsLeagueId, displayName: name } = getProvider(config.league.provider);
  if (wanted !== null) {
    if (!/^\d{4}$/.test(wanted)) throw new Error('--season needs a year, e.g. --season 2025');
    if (!onFile.includes(wanted)) {
      throw new Error(`No week of ${wanted} is saved. ${onFile.length ? `Seasons on file: ${onFile.join(', ')}.` : 'No season is on file yet.'}`);
    }
    // ESPN's league page is a saved file, so reading an earlier season's asks nobody.
    const isEarlier = wanted in config.seasonIds || [config.season, ...onFile].some((season) => season && season > wanted);
    if (isEarlier) return { season: wanted, asked: keepsLeagueId ? await lookupSeason(config, store, wanted) : null, over: true };
  }

  const asked =
    config.league.route === 'fetch' ? await openForNextSeason(config) : await lookupSeason(config, store, config.season ?? wanted);
  if (!asked) {
    throw new Error(
      keepsLeagueId
        ? `The ${config.season ?? 'current'} league page is not saved, so whether that season is over is not known. Import it with import-espn.`
        : `${name} has no league ${config.leagueId}, so whether its season is over is not known.`,
    );
  }
  const current = String(asked.league.season);
  if (wanted === null || wanted === current) return { season: current, asked, over: null };
  if (wanted < current) return { season: wanted, asked: null, over: true };
  throw new Error(`League ${config.leagueId} is on its ${current} season, so ${wanted} is not over.`);
}

/** Whether catch-up could save any of the unfinished weeks: one the provider has already scored. */
const hasWeekToSave = ({ known, lastCompletedWeek, weeks }) => !known || weeks.some((week) => week <= lastCompletedWeek);

/** The current season as ESPN's fetch route gives it. The player list is not cached, so nothing is saved. */
async function openForNextSeason(config) {
  try {
    const { league, teams } = await openFolderLeague({ ...config, playerCache: null });
    return { league, teams };
  } catch (error) {
    const explained = explainEspnError(error, config);
    if (!explained) throw error;
    throw new Error(explained.join('\n'), { cause: error });
  }
}

/** Says how to finish the old season, for next-season. The folder has not been moved. */
function stopForUnfinished(config, args, { folder, plan }) {
  const { from, unfinished } = plan;
  const where = workspaceFlag(config, args);
  say('\nThis folder was not moved: finish the old season first.');
  if (config.league.route === 'import') {
    const weeks = Object.keys(folder.file.seasons[from.season]?.raw ?? {}).map((entry) => Number(entry.replace('week-', '')));
    for (const line of describeImportToSave(config, { season: from.season, weeks, linkWeeks: unfinished.weeks })) say(line);
    say("\nSave the league page and each week's pages, import them one week at a time, then run this again:");
    say(`  ${CLI_COMMAND} import-espn --week <n> <the saved files>${where}`);
  } else if (!hasWeekToSave(unfinished)) {
    say(`Not scored yet: week ${unfinished.weeks.join(', ')}. Run this again once the season is over.`);
  } else {
    say('Save its weeks through the league ID this folder has now, then run this again:');
    say(`  ${CLI_COMMAND} catch-up --editions none${where}`);
  }
  return 1;
}

/** A byte count as people read it: 812 bytes, 41.3 KB, 2.4 MB. */
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * The rooting report (src/rooting.mjs): who to root for this week across
 * every Sleeper league a person plays in. Arithmetic only: no AI provider,
 * no prompt. It needs no league folder: no .env is read, nothing is written
 * to the current folder (the player list is cached in the OS cache folder)
 * unless asked: --out saves the plain text, and --html saves the page
 * (renderRootingHtml) to --out or rooting-week-<n>.html, printing its path
 * and the repeat command instead of the report. Nothing is opened.
 *
 * In a terminal it asks what it was not told (the order of importance, or
 * which team is theirs in each league); without one it uses Sleeper's order,
 * and says so, or refuses when a team cannot be known. Everything typed is
 * checked before the report is built. It ends with the command that builds
 * the same report again without a question.
 */
async function commandRooting(args, { isTTY = Boolean(process.stdin.isTTY && process.stdout.isTTY) } = {}) {
  for (const option of OPTIONS) {
    if (!option.flag || option.name === 'help' || args[option.name] === undefined) continue;
    if (!option.commands.includes('rooting')) {
      throw new Error(`rooting does not take ${option.flag}. It reads only Sleeper, and calls no AI.`);
    }
  }
  if (args._.length > 1) throw new Error(`rooting takes no "${shownName(args._[1], '')}". Options start with --; try --help.`);
  if (args.week !== undefined && !(Number.isInteger(args.week) && args.week > 0)) {
    throw new Error('--week must be a week number (1, 2, 3, ...).');
  }
  const listed = args.leagues === undefined ? null : parseRootingLeagues(args.leagues);
  const username = typeof args.username === 'string' && args.username.trim() ? args.username.trim() : null;
  if (!username && !listed) {
    throw new Error(
      `rooting needs a Sleeper username: ${CLI_COMMAND} rooting --username <name>\n` +
        'Or name the leagues with --leagues <id>,<id> and pick your team in each.',
    );
  }

  const plan = username
    ? await planRootingByUsername(username, listed, { isTTY })
    : await planRootingByLeagueIds(listed, { isTTY });

  const playerCache = createDiskPlayerCache({ cacheDir: userCacheDir() });
  const week = args.week ?? null;
  let report;
  if (plan.leagues.length) {
    report = await loadRootingReport({ leagues: plan.leagues, week, playerCache });
  } else {
    const theWeek = week ?? plan.week;
    if (!theWeek) throw new Error('Sleeper did not say which week it is; pass --week <n>.');
    report = buildRootingReport({ season: plan.season, week: theWeek, builtAt: new Date().toISOString(), leagues: [] });
  }
  report = withLeaguesLeftOut(report, plan.leftOut);

  const html = args.html === true;
  const out = typeof args.out === 'string' && args.out ? args.out : null;
  const repeat = rootingRepeatCommand({ cli: CLI_COMMAND, username, week: report.week, leagues: plan.leagues, html, out });
  if (html) {
    const path = resolve(out ?? rootingPageName(report.week));
    writeFileSync(path, renderRootingHtml(rootingView(report), { who: plan.who, builtAtText: `Built ${rootingBuiltAtText(report.builtAt)}.` }));
    const counted = report.players.for.length + report.players.against.length + report.players.neutral.length;
    const lines = [
      `Rooting report${plan.who ? ` for ${shownName(plan.who, 'this manager')}` : ''}: ${report.season ? `${report.season} ` : ''}week ${report.week}`,
      ...plan.notes,
      '',
      `Saved the page (${counted} ${counted === 1 ? 'player' : 'players'}, ${report.leagues.length} of ${report.leagues.length + report.leftOut.length} leagues counted) to`,
      `  ${path}`,
      ROOTING_PAGE_WARNING,
      '',
      'To save it again without questions:',
      `  ${repeat}`,
    ];
    say(`\n${lines.join('\n')}`);
    return 0;
  }
  const text = describeRootingReport(report, { who: plan.who, repeat, notes: plan.notes });
  say(`\n${text.trimEnd()}`);
  if (out) {
    const path = resolve(args.out);
    writeFileSync(path, text);
    say(`Saved to ${path}`);
  }
  return 0;
}

/**
 * The leagues of a username, and their weights: from --leagues, from the
 * order typed at the prompt, or (no terminal) Sleeper's order. Every league
 * the person has ends up in `leagues` (read for the report) or `leftOut`
 * (with its reason). An ID in --leagues that is not theirs is refused.
 */
async function planRootingByUsername(username, listed, { isTTY }) {
  const found = await findManagerLeagues({ username });
  const who = found.account.displayName;
  const shownWho = shownName(who, username);
  const all = found.leagues;
  const notes = [];
  const reasonOf = (league) => ({ leagueId: league.leagueId, name: league.name, reason: league.reason, code: league.code });

  if (listed) {
    for (const entry of listed.leagues) {
      if (!all.some((league) => league.leagueId === entry.leagueId)) {
        throw new Error(
          `--leagues: league ${entry.leagueId} is not one of ${shownWho}'s Sleeper leagues in ${found.season}.` +
            (all.length ? ` Theirs are ${all.map((league) => league.leagueId).join(', ')}.` : ' Sleeper lists none.'),
        );
      }
      if (entry.rosterId !== null) {
        throw new Error(`--leagues: "@${entry.rosterId}" names a team, which is only for use without --username.`);
      }
    }
    const weights = listed.weighted
      ? new Map(listed.leagues.map((entry) => [entry.leagueId, entry.weight]))
      : weightsFromOrder(listed.leagues.map((entry) => entry.leagueId));
    const leagues = [];
    const leftOut = [];
    for (const entry of listed.leagues) {
      const league = all.find((candidate) => candidate.leagueId === entry.leagueId);
      if (league.canCount) leagues.push({ leagueId: league.leagueId, rosterId: league.rosterId, weight: weights.get(league.leagueId) });
      else leftOut.push(reasonOf(league));
    }
    for (const league of all.filter((candidate) => !weights.has(candidate.leagueId))) {
      leftOut.push(league.canCount ? { leagueId: league.leagueId, name: league.name, ...NOT_LISTED } : reasonOf(league));
    }
    return { who, season: found.season, week: found.week, leagues, leftOut, notes };
  }

  const countable = all.filter((league) => league.canCount);
  const leftOut = all.filter((league) => !league.canCount).map(reasonOf);
  let ordered = countable;
  if (countable.length > 1) {
    if (isTTY) {
      ordered = await askLeagueOrder({ who: shownWho, season: found.season, countable, leftOut });
    } else {
      notes.push('No terminal to ask in, so the leagues count in the order Sleeper returned them: first is heaviest.');
      notes.push('Choose the order with --leagues <id>,<id>, or give your own weights with --leagues <id>:<weight>.');
    }
  }
  const weights = weightsFromOrder(ordered.map((league) => league.leagueId));
  const leagues = ordered.map((league) => ({ leagueId: league.leagueId, rosterId: league.rosterId, weight: weights.get(league.leagueId) }));
  return { who, season: found.season, week: found.week, leagues, leftOut, notes };
}

/** Lists the leagues numbered and asks their order of importance. Enter keeps the order shown. */
async function askLeagueOrder({ who, season, countable, leftOut }) {
  say(`\n${who}'s Sleeper leagues in ${season}:`);
  countable.forEach((league, index) => {
    const teams = Number.isInteger(league.teams) ? ` (${league.teams} teams)` : '';
    say(`  ${index + 1}. ${shownName(league.name, `League ${league.leagueId}`)}${teams}`);
  });
  if (leftOut.length) {
    say('Not counted:');
    for (const league of leftOut) say(`  ${shownName(league.name, `League ${league.leagueId}`)}: ${league.reason}`);
  }
  const answer = await askUntil(
    'Order of importance, most important first: the numbers joined by commas ' +
      `[${countable.map((_, index) => index + 1).join(',')}]: `,
    (text) => parseOrderAnswer(text, countable.length),
  );
  return answer.map((index) => countable[index]);
}

/**
 * League IDs without a username: each league is looked up (an unknown ID is
 * refused), and the person's team in each is the one named with @<roster id>
 * or, in a terminal, the one they pick. Without a terminal and without the
 * team named, a username is needed.
 */
async function planRootingByLeagueIds(listed, { isTTY }) {
  const weights = listed.weighted
    ? new Map(listed.leagues.map((entry) => [entry.leagueId, entry.weight]))
    : weightsFromOrder(listed.leagues.map((entry) => entry.leagueId));
  // A league ID from another season (a dynasty league's ID changes every year)
  // is not asked about: loadRootingReport leaves it out as 'wrong-season'.
  const now = await sleeperSeason();
  const wrongSeason = (info) => now.season !== null && info.season !== null && info.season !== now.season;
  const looked = [];
  for (const entry of listed.leagues) {
    const info = await leagueTeams({ leagueId: entry.leagueId });
    if (wrongSeason(info)) {
      looked.push({ entry: { ...entry, rosterId: null }, info, past: true });
      continue;
    }
    if (entry.rosterId !== null && !info.teams.some((team) => team.rosterId === entry.rosterId)) {
      throw new Error(
        `--leagues: ${shownName(info.name, `league ${entry.leagueId}`)} (${entry.leagueId}) has no roster ${entry.rosterId}; ` +
          `its roster ids are ${info.teams.map((team) => team.rosterId).join(', ')}.`,
      );
    }
    looked.push({ entry, info, past: false });
  }
  const unnamed = looked.filter(({ entry, past }) => !past && entry.rosterId === null && weights.get(entry.leagueId) > 0);
  if (unnamed.length && !isTTY) {
    throw new Error(
      'A Sleeper username is needed to know which team is yours: add --username <name>, ' +
        `or name your team in each league as <id>@<roster id> (league ${unnamed[0].entry.leagueId} names none).`,
    );
  }
  const leagues = [];
  for (const { entry, info, past } of looked) {
    let rosterId = entry.rosterId;
    if (!past && rosterId === null && weights.get(entry.leagueId) > 0) rosterId = await askTeam(info);
    leagues.push({ leagueId: entry.leagueId, rosterId, weight: weights.get(entry.leagueId) });
  }
  return { who: null, season: now.season, week: now.week, leagues, leftOut: [], notes: [] };
}

/** Lists a league's teams by roster id and asks which is theirs. */
async function askTeam(info) {
  say(`\nWhich team is yours in ${shownName(info.name, `league ${info.leagueId}`)}?`);
  for (const team of info.teams) {
    const manager = team.manager ? ` (${shownName(team.manager, '')})` : '';
    say(`  ${team.rosterId}. ${shownName(team.team, `Roster ${team.rosterId}`)}${manager}`);
  }
  return askUntil('Your team\'s number: ', (text) => {
    const rosterId = Number(text.trim());
    if (!info.teams.some((team) => team.rosterId === rosterId)) throw new Error('Type one of the numbers shown.');
    return rosterId;
  });
}

/* -------------------------------------------------------------------- main */

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];

  if (args.help) {
    say(helpText().trim());
    return 0;
  }
  if (!command) {
    say(welcomeText(resolveWorkspaceRoot({ flag: args.workspace })));
    return 0;
  }

  // Before any config is read: the folder init sets up may not exist yet, and
  // neither may the one a league file is imported into.
  if (command === 'init') return commandInit(args);
  if (command === 'import-league') return commandImportLeague(args);
  // No league folder: no .env, so no AI provider setting, is ever read.
  if (command === 'rooting') return commandRooting(args);

  const config = loadConfig({ workspaceRoot: resolveWorkspaceRoot({ flag: args.workspace }) });

  switch (command) {
    case 'migrate':
      return commandMigrate(config, args);
    case 'export-league':
      return commandExportLeague(config, args);
    case 'next-season':
      return commandNextSeason(config, args);
    case 'season-summary':
      return commandSeasonSummary(config, args);
    case 'doctor':
      return commandDoctor(config);
    case 'fetch':
      return commandFetch(config, args);
    case 'catch-up':
      return commandCatchUp(config, args);
    case 'import-espn':
      return commandImportEspn(config, args);
    // Every command EDITIONS names (src/options.mjs); tests/options.test.mjs
    // checks this list and that one agree.
    case 'preview':
    case 'survival-preview':
    case 'recap':
    case 'chop-recap':
    case 'rankings':
    case 'survival-rankings':
    case 'preseason-rankings':
    case 'transactions':
    case TANK_WATCH_TASK:
    case FUTURE_STOCK_TASK:
    case FIVE_YEAR_PLAN_TASK:
      return commandEdition(config, args, editionForCommand(command).name);
    case 'record':
      return commandRecord(config, args);
    case 'check':
      return commandCheck(config, args);
    case 'grade':
      return commandGrade(config, args);
    default:
      throw new Error(`Unknown command "${command}". Run with --help to see the list.`);
  }
}

/**
 * Whether this file is the program being run, rather than a module a test
 * imported (to reach exports like refuseOrdinaryEditionInGuillotineLeague)
 * without wanting main() to call process.exit() out from under the runner.
 *
 * Both sides are compared as real paths. The installed `fantasy-pressbox` bin
 * is a symlink npm puts on the PATH: argv[1] is the link, while
 * import.meta.url is the file it points at, so comparing them as given made
 * the installed command print nothing and exit zero
 * (tests/installed-bin.test.mjs). argv[1] is absent under `node -e`, a REPL
 * or an embedder, and none of those is a real run.
 */
function isRunAsProgram() {
  const entry = process.argv[1];
  if (typeof entry !== 'string' || !existsSync(entry)) return false;
  return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
}

if (isRunAsProgram()) {
  main()
    .then((code) => process.exit(code ?? 0))
    .catch((error) => {
      console.error(`\nError: ${error.message}\n`);
      if (process.env.DEBUG === 'true') console.error(error.stack);
      process.exit(1);
    });
}
