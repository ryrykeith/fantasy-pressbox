// The browser-safe entry: `import ... from 'fantasy-pressbox/core'`.
//
// Re-exports only. Everything reachable from this file must stay free of
// `node:` imports, `process` and `import.meta.url`, and must never reach
// generate.mjs (the AI call). tests/core-purity.test.mjs walks the static
// import graph and fails when that stops being true.
//
// ESPN is supported on the import route only: saved pages are parsed here,
// the cookie fetch (src/espn/client.mjs) stays CLI-only and is not exported.

// League file
export {
  LEAGUE_FILE_SCHEMA_VERSION,
  newLeagueFile,
  parseLeagueFile,
  serializeLeagueFile,
  leagueFileFromWorkspace,
} from '../leagueFile.mjs';
export { createMemoryStore } from '../storeCore.mjs';
// The finished weeks a build fetched, kept in the league's own store
export { keepSettledWeeks } from '../keepWeeks.mjs';

// The move to the league's next season
export { planNextSeason, applyNextSeason, NextSeasonError } from '../nextSeason.mjs';

// A finished season's summary, built from a league file's store
export { buildSeasonSummary, SeasonSummaryError } from '../seasonSummary.mjs';

// Settings
export { OPTIONS, EDITIONS } from '../options.mjs';
export { resolveSettings, rankEmoji } from '../settings.mjs';

// Editions
// openLeague is edition.mjs's surface-checked one: off the command line it
// refuses ESPN_ROUTE=fetch before any client exists (refuseCliOnly).
export { openLeagueOnSurface as openLeague, prepareEdition, recordEdition } from '../edition.mjs';
export { resolveWeek } from '../pipeline.mjs';
export { buildPrompt } from '../promptContext.mjs';

// Replies
export {
  splitPosts,
  checkPosts,
  extractJsonBlock,
  stripJsonBlock,
  formatPost,
  looksCollapsed,
} from '../validate.mjs';
export { gradePredictions } from '../rankingGrades.mjs';
export { replyCards } from '../replyCards.mjs';

// Status
export { inspectLeague } from '../inspect.mjs';

// Assets
export { loadAssets } from '../assets.mjs';

// ESPN import route (saved pages only; nothing here fetches from ESPN)
export {
  readSavedFiles,
  classifySaved,
  parseSavedFile,
  importedWeekBundle,
  leaguePageFreshness,
  staleLeagueNotice,
  EspnImportError,
  EspnStaleLeagueError,
  EspnShapeError,
  espnImportLinks,
} from '../providers.mjs';

// Rooting report (Sleeper only). Arithmetic: no AI call and no prompt. The
// person's leagues and teams, the default weights, the report itself, and the
// note a page that draws its own says once when a counted league is best ball.
export { weightsFromOrder, buildRootingReport } from '../rooting.mjs';
export { rootingView, renderRootingHtml, rootingBuiltAtText, ROOTING_BEST_BALL_NOTE } from '../rootingView.mjs';
export { findManagerLeagues, leagueTeams, loadRootingReport } from '../providers.mjs';
