/**
 * What kind of league this is.
 *
 * The scoring rules (superflex, PPR, TE premium) say how points are earned.
 * The *format* says what the season is for, and it changes what coverage even
 * means: a redraft league has no dynasty assets to rank, and a guillotine
 * league has no head-to-head record to recap.
 *
 * Format has to be DECLARED as well as detected. Sleeper reports enough to
 * recognise dynasty, redraft and the guillotine leagues it runs itself
 * (Chopped). A guillotine league run by hand looks like an ordinary
 * head-to-head league, and no amount of inspecting the API will reveal
 * otherwise. So a declaration always wins, and detection is the fallback.
 *
 * This module is the taxonomy and nothing else. It knows no provider's field
 * names: detection from Sleeper lives in src/sleeper/normalize.mjs.
 */

/** Every format the publication understands. Adding one starts here. */
export const FORMAT_TYPES = ['dynasty', 'redraft', 'guillotine'];

/** How each format is named in print. */
export const FORMAT_LABELS = {
  dynasty: 'Dynasty',
  redraft: 'Redraft',
  guillotine: 'Guillotine',
};

/** One line on what each format means, for help text and error messages. */
export const FORMAT_DESCRIPTIONS = {
  dynasty: 'Rosters carry between seasons, so future draft picks are real assets.',
  redraft: 'Rosters are torn up and drafted again every season.',
  guillotine: 'No head-to-head record — the lowest scorer each week is eliminated.',
};

/**
 * The one kind of league no API can report, because a human runs it by hand.
 *
 * Error and help text print this to explain why a declaration is ever needed.
 * It is a kind of league, not a format: a guillotine league the provider runs
 * itself is detected.
 */
export const UNDETECTABLE_LEAGUE = 'a guillotine league run by hand';

/**
 * Formats in which no team ever plays another.
 *
 * Sleeper can pair teams in a league that plays no matchups (a guillotine league
 * run by hand looks head-to-head there), so this is the taxonomy's answer to
 * "are those pairings real?". It is asked by the analysis and by the prompt
 * builder, which is why it lives here rather than as a `=== 'guillotine'` check
 * repeated in both.
 */
export const FORMATS_WITHOUT_MATCHUPS = ['guillotine'];

/** Does this format play head-to-head games at all? */
export function hasMatchups(format) {
  return !FORMATS_WITHOUT_MATCHUPS.includes(format?.type);
}

/**
 * Formats where teams are removed from the league during the season.
 *
 * In every other format the set of teams is fixed from the draft to the final
 * week, so "who is still in this league" is not a question anything needs to
 * ask. In a guillotine league it is the only question that matters.
 * src/analysis/elimination.mjs answers it, from the operator's file, from the
 * weeks Sleeper reports for a league it runs as Chopped, or from the scores.
 */
export const FORMATS_WITH_ELIMINATION = ['guillotine'];

/**
 * Are teams knocked out of this format as the season goes on?
 *
 * `capabilities` are the league provider's (src/providers.mjs). A provider
 * that cannot run a guillotine league has no eliminations, whatever the
 * format says. Omitted, only the format decides.
 */
export function hasEliminations(format, capabilities = null) {
  if (capabilities && capabilities.guillotine === false) return false;
  return FORMATS_WITH_ELIMINATION.includes(format?.type);
}

/**
 * Formats in which a draft pick is not an asset that carries over.
 *
 * A redraft league re-drafts every roster each season, so there is no future
 * draft capital to hold or trade. Sleeper may still report traded picks for the
 * league's own upcoming draft, so callers must branch on the format rather than
 * on whether that data happens to be empty.
 */
export const FORMATS_WITHOUT_FUTURE_PICKS = ['redraft'];

/**
 * Do picks for future drafts exist as tradeable assets in this format?
 *
 * `capabilities` are the league provider's (src/providers.mjs): a provider
 * that reports no traded future picks has no future draft capital, whatever
 * the format says. Omitted, only the format decides.
 */
export function hasFutureDraftCapital(format, capabilities = null) {
  if (capabilities && capabilities.futurePicks === false) return false;
  return !FORMATS_WITHOUT_FUTURE_PICKS.includes(format?.type);
}

/**
 * The provider capability each edition cannot be written without, by edition
 * name. An edition not listed needs none. Named here, not in the edition
 * modules, so the taxonomy answers "can this league have that edition?" in one
 * place, the way hasEliminations and hasFutureDraftCapital do.
 */
export const EDITION_CAPABILITIES = Object.freeze({
  'tank-watch': 'futurePicks',
  'future-stock': 'futurePicks',
  'five-year-plan': 'futurePicks',
  'survival-preview': 'guillotine',
  'chop-recap': 'guillotine',
  'survival-rankings': 'guillotine',
});

/**
 * Why a provider without a capability cannot support what needs it, as a
 * clause naming the provider. Each one says what this version does not read
 * or support, never that the platform lacks the thing: the sources do not
 * settle that (ESPN may trade some picks: docs/espn-data.md, open question 25).
 */
const CAPABILITY_GAPS = {
  futurePicks: (provider) =>
    `${provider} traded picks are not read in this version, so who holds which future draft pick is not known`,
  guillotine: (provider) => `guillotine leagues are not supported on ${provider} in this version (v1)`,
  playerStats: (provider) =>
    `${provider} player stats (games played, games started, snaps, weekly points) are not read in this version`,
  playerProjections: (provider) => `${provider} player projections are not read in this version`,
};

/** The reason a provider lacks `capability`, or null when it has it (or the capability is not one of the gaps). */
export function capabilityGap(capability, { capabilities = null, provider = 'Sleeper' } = {}) {
  if (!capabilities || capabilities[capability] !== false) return null;
  return CAPABILITY_GAPS[capability]?.(provider) ?? null;
}

/**
 * Refuses an edition the league's provider cannot support, naming the reason.
 *
 * Runs twice in prepareEdition (src/edition.mjs), like refuseTankWatch: with the configured
 * provider and the declared format before the provider is contacted, and with
 * the opened league's. A declared guillotine on a provider that cannot run one
 * refuses every edition, since no edition of that league can be written.
 *
 * @param task         the edition
 * @param capabilities the provider's (src/providers.mjs)
 * @param provider     its display name
 * @param formatType   the declared or resolved format type, or null when not yet known
 */
export function refuseEditionWithoutCapability(task, { capabilities = null, provider = 'Sleeper', formatType = null } = {}) {
  const needed = EDITION_CAPABILITIES[task] ?? (formatType === 'guillotine' ? 'guillotine' : null);
  const reason = needed ? capabilityGap(needed, { capabilities, provider }) : null;
  if (!reason) return;
  throw new Error(`\`${task}\` cannot be built for this ${provider} league: ${reason}.`);
}

/** Where a resolved format came from. */
export const FORMAT_SOURCES = ['declared', 'detected'];

/**
 * Reads an operator's declared format, or refuses it.
 *
 * Silently falling back to a default on a typo is the worst outcome available:
 * the run succeeds, the wrong weights are applied, and nothing says so. A
 * misspelling stops the command instead, and the message lists what was meant.
 *
 * An empty or absent value is not a typo — it means "work it out", and returns
 * null so detection can take over.
 */
export function parseDeclaredFormatType(value, { source = 'LEAGUE_FORMAT in .env', provider = 'Sleeper' } = {}) {
  if (value === undefined || value === null) return null;
  const text = String(value).trim().toLowerCase();
  if (text === '') return null;
  if (FORMAT_TYPES.includes(text)) return text;

  const valid = FORMAT_TYPES.map((type) => `  ${type}  — ${FORMAT_DESCRIPTIONS[type]}`).join('\n');
  throw new Error(
    `${source} is "${String(value).trim()}", which is not a league format.\n\n` +
      `Use one of:\n${valid}\n\n` +
      `Or leave it empty and Fantasy Pressbox will work it out from ${provider}. It can ` +
      `miss one kind: ${UNDETECTABLE_LEAGUE} looks like an ordinary league there, so declare that one yourself.`,
  );
}

/**
 * The warning an edition prints when a declared format overrides a guillotine
 * league the provider reports, or null. The declaration still wins; this names
 * both. No other difference is reported: a guillotine league run by hand is
 * always declared as something the provider does not say.
 */
export function describeOverriddenGuillotine(format, { provider = 'Sleeper' } = {}) {
  if (format?.source !== 'declared' || format.detectedType !== 'guillotine' || format.type === 'guillotine') return null;
  return (
    `LEAGUE_FORMAT is ${format.type}, but ${provider} reports a guillotine league. ` +
    `This edition is written as ${format.type}, as declared.`
  );
}

/**
 * Settles on one format and records how we got there.
 *
 * `source` matters downstream: doctor can tell a user whether the tool was told
 * this or guessed it, which is the difference between a setting to trust and a
 * setting to check.
 */
export function resolveFormatType({ declared = null, detected = null } = {}) {
  if (declared) return { type: declared, source: 'declared' };
  if (detected) return { type: detected, source: 'detected' };

  // Detection is total — every league Sleeper reports is at least redraft — so
  // arriving here means a caller skipped it, not that a league is unknowable.
  throw new Error(
    'Cannot resolve a league format from nothing: pass a declared type, a detected type, or both.',
  );
}

/**
 * "Dynasty (detected from Sleeper)" — one phrase, used wherever format is shown.
 * `provider` is the platform's display name (providerDisplayName), Sleeper by default.
 * `bestBall` is the league's own flag, not part of the format: "Redraft, best ball (declared)".
 */
export function describeFormat(format, { provider = 'Sleeper', bestBall = false } = {}) {
  if (!format?.type) return 'unknown';
  const label = `${FORMAT_LABELS[format.type] ?? format.type}${bestBall ? ', best ball' : ''}`;
  if (format.source === 'declared') return `${label} (declared)`;
  return `${label} (detected from ${provider})`;
}
