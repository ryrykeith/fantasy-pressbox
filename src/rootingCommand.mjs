/**
 * The `rooting` command's words: reading --leagues, reading the order typed
 * at the prompt, and printing the report (src/rooting.mjs) as plain text.
 * The command itself (asking, fetching, saving) is in src/cli.mjs.
 *
 * Every name from Sleeper (player, league, team, manager) is printed through
 * shownText (src/lib/safeInput.mjs): control and format characters removed,
 * and cut at its limit, as other commands print text a stranger wrote.
 *
 * Pure: no `node:` imports, no clock, no network.
 */
import { shownText } from './lib/safeInput.mjs';
import { ROOTING_BEST_BALL_NOTE, rootingBuiltAtText, rootingView, whatCanChange } from './rootingView.mjs';

/** A name from Sleeper as it may be printed, or `fallback` when it has none. */
export const shownName = (name, fallback) => {
  const text = name === null || name === undefined ? '' : shownText(name).trim();
  return text || fallback;
};

/** Why a league is not counted when --leagues leaves it out. */
export const NOT_LISTED = Object.freeze({
  code: 'not-listed',
  reason: 'You did not name it in --leagues, so it is not counted.',
});

/**
 * --leagues, read before anything is fetched. Each part, joined by commas:
 *
 *   <id>            in order of importance, most important first
 *   <id>:<weight>   the person's own weight, 0 or more (0 ignores the league)
 *   <id>@<roster>   either form, naming the person's team by roster id
 *
 * Either every part has a weight or none does.
 *
 * @returns `{ weighted, leagues: [{ leagueId, weight, rosterId }] }`, weight
 *   null in order mode, rosterId null when not named
 * @throws naming the part that is wrong: an empty one, a repeated ID, a
 *   weight that is not a number of 0 or more, a mix of the two forms
 */
export function parseRootingLeagues(text) {
  const raw = String(text ?? '').trim();
  if (!raw) throw new Error('--leagues needs league IDs, e.g. --leagues 111,222 or --leagues 111:3,222:1');
  const parts = raw.split(',').map((part) => part.trim());
  const seen = new Set();
  const leagues = parts.map((part, index) => {
    if (!part) throw new Error(`--leagues: part ${index + 1} is empty. Join league IDs with single commas.`);
    const [idAndTeam, weightText, ...extra] = part.split(':');
    if (extra.length) throw new Error(`--leagues: "${shownText(part)}" has more than one ":". Write <id>:<weight>.`);
    const [idText, rosterText, ...more] = idAndTeam.split('@');
    const leagueId = idText.trim();
    if (more.length) throw new Error(`--leagues: "${shownText(part)}" has more than one "@". Write <id>@<roster id>.`);
    if (!/^\d+$/.test(leagueId)) {
      throw new Error(`--leagues: "${shownText(leagueId || part)}" is not a Sleeper league ID (a long number).`);
    }
    if (seen.has(leagueId)) throw new Error(`--leagues: league ${leagueId} is listed twice.`);
    seen.add(leagueId);
    let rosterId = null;
    if (rosterText !== undefined) {
      if (!/^\d+$/.test(rosterText.trim()) || Number(rosterText) < 1) {
        throw new Error(`--leagues: "${shownText(rosterText)}" after league ${leagueId}'s "@" is not a roster id (1, 2, 3, ...).`);
      }
      rosterId = Number(rosterText);
    }
    let weight = null;
    if (weightText !== undefined) {
      const trimmed = weightText.trim();
      weight = trimmed === '' ? Number.NaN : Number(trimmed);
      if (!Number.isFinite(weight)) {
        throw new Error(`--leagues: league ${leagueId}'s weight "${shownText(weightText)}" is not a number.`);
      }
      if (weight < 0) throw new Error(`--leagues: league ${leagueId}'s weight ${trimmed} is below 0. Use 0 to ignore a league.`);
      weight += 0; // -0 is 0
    }
    return { leagueId, weight, rosterId };
  });
  const weighted = leagues.filter((league) => league.weight !== null).length;
  if (weighted && weighted !== leagues.length) {
    const unweighted = leagues.find((league) => league.weight === null);
    throw new Error(
      `--leagues: league ${unweighted.leagueId} has no weight, but others do. ` +
        'Give every league a weight (<id>:<weight>), or none and list them in order of importance.',
    );
  }
  return { weighted: weighted > 0, leagues };
}

/**
 * The order typed at the prompt: numbers from the list shown, most important
 * first, joined by commas or spaces. Enter (nothing typed) keeps the order
 * shown; numbers left out follow the ones given, in the order shown.
 *
 * @returns the 0-based indexes in the chosen order
 */
export function parseOrderAnswer(answer, count) {
  const text = String(answer ?? '').trim();
  const shown = Array.from({ length: count }, (_, index) => index);
  if (!text) return shown;
  const picked = [];
  for (const token of text.split(/[\s,]+/).filter(Boolean)) {
    if (!/^\d+$/.test(token) || Number(token) < 1 || Number(token) > count) {
      throw new Error(`"${shownText(token)}" is not one of the numbers shown (1-${count}).`);
    }
    const index = Number(token) - 1;
    if (picked.includes(index)) throw new Error(`${token} is given twice.`);
    picked.push(index);
  }
  return [...picked, ...shown.filter((index) => !picked.includes(index))];
}

/** A weight as typed and printed: 3, 0.5. */
const weightText = (weight) => String(Number(weight.toFixed(6)));

const leagueName = (league) => shownName(league.name, `League ${league.leagueId}`);
const playerName = (row) => shownName(row.name, `Player ${row.playerId}`);

/** "QB KC": the position, then the NFL team; '-' when the position is unknown, FA with no team. */
const playerDetail = (row) => `${shownName(row.position, '-')} ${shownName(row.team, 'FA')}`;

/** The letters of the leagues where a player is on one side: "A, C". */
const lettersOn = (row, side) =>
  row.leagues
    .filter((entry) => entry.side === side)
    .map((entry) => entry.letter ?? '?')
    .join(', ');

const VERDICT_WORDS = Object.freeze({ for: 'root for', against: 'root against', neutral: 'neutral' });

/** The widest a name column grows for alignment; a longer name pushes only its own line. */
const NAME_COLUMN = 24;

/**
 * Player lines in aligned columns: name, position and team, (verdict,) 'yours A, B', 'theirs C'.
 * Widths are taken over every player in the report so all sections line up.
 */
function playerColumns(allRows) {
  const widest = (texts, cap = Infinity) => Math.min(cap, texts.reduce((most, text) => Math.max(most, text.length), 0));
  const yoursOf = (row) => (lettersOn(row, 'mine') ? `yours ${lettersOn(row, 'mine')}` : '');
  const widths = {
    name: widest(allRows.map(playerName), NAME_COLUMN),
    detail: widest(allRows.map(playerDetail)),
    verdict: widest(Object.values(VERDICT_WORDS)),
    yours: widest(allRows.map(yoursOf)),
  };
  return (row, { verdict = null } = {}) => {
    const theirs = lettersOn(row, 'opponent') ? `theirs ${lettersOn(row, 'opponent')}` : '';
    const cells = [playerName(row).padEnd(widths.name), playerDetail(row).padEnd(widths.detail)];
    if (verdict) cells.push(VERDICT_WORDS[verdict].padEnd(widths.verdict));
    cells.push(yoursOf(row).padEnd(widths.yours), theirs);
    return cells.join('  ').trimEnd();
  };
}

/**
 * The report as plain text, grouped as the page is (rootingView): the leagues
 * counted, each with its letter, weight and matchup, and one note when any is
 * best ball (ROOTING_BEST_BALL_NOTE); the players on both sides; Root for and
 * Root against by group; Neutral; the leagues left out and why; when it was
 * built; then the command that repeats it. One line per player, leagues only by
 * letter, no score and no colour codes.
 *
 * @param {object} report        buildRootingReport's output, `leftOut` already holding every league
 * @param {object} [options]
 * @param {string|null} [options.who]       whose report it is (a display name)
 * @param {string|null} [options.repeat]    the command that repeats it without questions
 * @param {string[]} [options.notes]        lines printed before the report (how the order was chosen)
 * @param {string} [options.timeZone]       the reader's time zone (default: the runtime's)
 */
export function describeRootingReport(report, { who = null, repeat = null, notes = [], timeZone } = {}) {
  const view = rootingView(report);
  const lines = [];
  const whose = who ? ` for ${shownName(who, 'this manager')}` : '';
  lines.push(`Rooting report${whose}: ${view.season ? `${view.season} ` : ''}week ${view.week}`);
  for (const note of notes) lines.push(note);
  lines.push('');
  lines.push(`Leagues counted (${view.leagues.length}), most important first`);
  if (!view.leagues.length) lines.push('  none');
  for (const league of view.leagues) {
    const team = shownName(league.team, 'your team');
    const opponent = shownName(league.opponent, 'your opponent');
    const race = league.titleRace === false ? ', out of the title race' : '';
    const bestBall = league.bestBall ? ', best ball' : '';
    lines.push(`  ${league.letter.padEnd(2)} ${leagueName(league)} (weight ${weightText(league.weight)}${bestBall}): ${team} vs ${opponent}${race}`);
  }
  if (view.leagues.some((league) => league.bestBall)) lines.push(`  ${ROOTING_BEST_BALL_NOTE}`);

  const groupedRows = (groups) => groups.flatMap((group) => group.players);
  const line = playerColumns([...view.bothSides, ...groupedRows(view.for), ...groupedRows(view.against), ...view.neutral]);
  if (view.bothSides.length) {
    lines.push('');
    lines.push(`On both sides (${view.bothSides.length})`);
    for (const row of view.bothSides) lines.push(`  ${line(row, { verdict: row.verdict })}`);
  }
  for (const [title, groups] of [
    ['Root for', view.for],
    ['Root against', view.against],
  ]) {
    lines.push('');
    lines.push(`${title} (${groupedRows(groups).length})`);
    if (!groups.length) lines.push('  nobody');
    for (const group of groups) {
      lines.push(`  ${group.label} (${group.players.length})`);
      for (const row of group.players) lines.push(`    ${line(row)}`);
    }
  }
  lines.push('');
  lines.push(`Neutral (${view.neutral.length})`);
  if (!view.neutral.length) lines.push('  nobody');
  for (const row of view.neutral) lines.push(`  ${line(row)}`);
  lines.push('');
  lines.push(`Leagues left out (${view.leftOut.length})`);
  if (!view.leftOut.length) lines.push('  none');
  for (const league of view.leftOut) lines.push(`  ${leagueName(league)}: ${league.reason}`);
  lines.push('');
  lines.push(`Built ${rootingBuiltAtText(view.builtAt, { timeZone })}.`);
  lines.push(`${whatCanChange(view.leagues)} can change until kickoff, so run it again before the games.`);
  if (repeat) {
    lines.push('');
    lines.push('To build it again without questions:');
    lines.push(`  ${repeat}`);
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Leagues not read for the report (not countable, or not listed), added to
 * its leftOut. Sorted by name, then ID, after the ones the report left out.
 */
export function withLeaguesLeftOut(report, extra) {
  // Code-unit order, the same in every runtime (localeCompare is not).
  const key = (league) => `${leagueName(league).toLowerCase()}\u0000${league.leagueId}`;
  const byName = (a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  const added = extra
    .filter((league) => !report.leftOut.some((entry) => entry.leagueId === league.leagueId))
    .map(({ leagueId, name, reason, code }) => ({ leagueId, name, reason, code }))
    .sort(byName);
  return { ...report, leftOut: [...report.leftOut, ...added] };
}

/**
 * The command that builds the same report again without a question: the
 * week, and every league with its weight (and the team, when no username
 * names it), and --html and --out as they were given, so the same file is saved again.
 */
export function rootingRepeatCommand({ cli, username = null, week, leagues, html = false, out = null }) {
  const parts = leagues.map(
    ({ leagueId, rosterId = null, weight }) => `${leagueId}${!username && rosterId !== null ? `@${rosterId}` : ''}:${weightText(weight)}`,
  );
  const who = username ? ` --username ${quoteForShell(username)}` : '';
  const page = html ? ' --html' : '';
  const file = out ? ` --out ${quoteForShell(out)}` : '';
  return `${cli} rooting${who} --week ${week} --leagues ${parts.join(',')}${page}${file}`;
}

/** The file --html saves to when --out names none: in the current folder. */
export const rootingPageName = (week) => `rooting-week-${week}.html`;

/** Said once, beside the saved page's path. */
export const ROOTING_PAGE_WARNING = 'The page shows your Sleeper username and your league and team names, so think before sharing it.';

/** A word as a shell reads it back: quoted when it holds anything but plain characters. */
function quoteForShell(word) {
  const text = String(word);
  return /^[A-Za-z0-9_./-]+$/.test(text) ? text : `'${text.split("'").join(`'\\''`)}'`;
}
