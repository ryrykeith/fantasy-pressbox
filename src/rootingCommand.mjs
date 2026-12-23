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

/** A name from Sleeper as it may be printed, or `fallback` when it has none. */
export const shownName = (name, fallback) => {
  const text = name === null || name === undefined ? '' : shownText(name).trim();
  return text || fallback;
};

/** Why a league is not counted when --leagues leaves it out. */
export const NOT_LISTED = Object.freeze({
  code: 'not-listed',
  reason: 'It is not in --leagues, so it is not counted.',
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

/** A score with its sign: +5, -2, 0. */
const scoreText = (score) => (score > 0 ? `+${weightText(score)}` : weightText(score));

/** "QB, BUF" or "QB, free agent", from what Sleeper knows. */
function playerDetail(row) {
  const position = row.position ? shownText(row.position) : 'position unknown';
  const team = row.team ? shownText(row.team) : 'no NFL team';
  return `${position}, ${team}`;
}

const leagueName = (league) => shownName(league.name, `League ${league.leagueId}`);

/** Which leagues decide a player: "Quill Cup (yours, 3); Ink Bowl (theirs, 1)". */
function decidingLeagues(row) {
  return row.leagues
    .map((entry) => `${leagueName(entry)} (${entry.side === 'mine' ? 'yours' : 'theirs'}, ${weightText(entry.weight)})`)
    .join('; ');
}

function playerBlock(title, rows) {
  const lines = [`${title} (${rows.length})`];
  if (!rows.length) return [...lines, '  nobody'];
  for (const row of rows) {
    lines.push(`  ${scoreText(row.score).padStart(4)}  ${shownName(row.name, `Player ${row.playerId}`)} (${playerDetail(row)})`);
    lines.push(`        ${decidingLeagues(row)}`);
  }
  return lines;
}

/**
 * The report as plain text: Root for, Root against and Neutral, strongest
 * first; the leagues counted, with weights and opponents; the leagues left
 * out and why; when it was built; then the command that repeats it.
 *
 * @param {object} report        buildRootingReport's output, `leftOut` already holding every league
 * @param {object} [options]
 * @param {string|null} [options.who]       whose report it is (a display name)
 * @param {string|null} [options.repeat]    the command that repeats it without questions
 * @param {string[]} [options.notes]        lines printed before the report (how the order was chosen)
 */
export function describeRootingReport(report, { who = null, repeat = null, notes = [] } = {}) {
  const lines = [];
  const whose = who ? ` for ${shownName(who, 'this manager')}` : '';
  lines.push(`Rooting report${whose}: ${report.season ? `${report.season} ` : ''}week ${report.week}`);
  for (const note of notes) lines.push(note);
  lines.push('');
  lines.push(...playerBlock('Root for', report.players.for));
  lines.push('');
  lines.push(...playerBlock('Root against', report.players.against));
  lines.push('');
  lines.push(...playerBlock('Neutral', report.players.neutral));
  lines.push('');
  lines.push(`Leagues counted (${report.leagues.length})`);
  if (!report.leagues.length) lines.push('  none');
  for (const league of report.leagues) {
    const team = shownName(league.team, 'your team');
    const opponent = shownName(league.opponent, 'their opponent');
    const race = league.titleRace === false ? ' [out of the title race]' : '';
    lines.push(`  ${leagueName(league)}, weight ${weightText(league.weight)}${race}`);
    lines.push(`    ${team} against ${opponent}`);
  }
  lines.push('');
  lines.push(`Leagues left out (${report.leftOut.length})`);
  if (!report.leftOut.length) lines.push('  none');
  for (const league of report.leftOut) lines.push(`  ${leagueName(league)}: ${league.reason}`);
  lines.push('');
  lines.push(`Built ${report.builtAt}. Lineups can change until kickoff, so run it again before the games.`);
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
 * names it).
 */
export function rootingRepeatCommand({ cli, username = null, week, leagues }) {
  const parts = leagues.map(
    ({ leagueId, rosterId = null, weight }) => `${leagueId}${!username && rosterId !== null ? `@${rosterId}` : ''}:${weightText(weight)}`,
  );
  const who = username ? ` --username ${quoteForShell(username)}` : '';
  return `${cli} rooting${who} --week ${week} --leagues ${parts.join(',')}`;
}

/** A word as a shell reads it back: quoted when it holds anything but plain characters. */
function quoteForShell(word) {
  const text = String(word);
  return /^[A-Za-z0-9_.-]+$/.test(text) ? text : `'${text.split("'").join(`'\\''`)}'`;
}
