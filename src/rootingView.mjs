/**
 * The rooting report (src/rooting.mjs) arranged for reading, and the one-page
 * HTML that shows it. The terminal, the saved page and the website group
 * players the same way because they all start from rootingView.
 *
 * rootingView gives each counted league a letter in order of importance (A is
 * the heaviest), puts the players on both sides first, and groups the
 * rest by how much to root: 'Most' at the heaviest counted weight or more,
 * 'Some' at half of it or more, else 'A little'. The report itself is not
 * changed.
 *
 * In a best ball league (`bestBall: true`) nobody starts anyone, so its words
 * are about rosters, and ROOTING_BEST_BALL_NOTE is said once when one is counted.
 * When every counted league is best ball, the closing line says rosters, not
 * lineups, can change until kickoff (whatCanChange).
 *
 * renderRootingHtml writes one self-contained document: inline CSS, no script,
 * no font, image or link, and a Content-Security-Policy that allows only its
 * inline style. Every name in it was written by a stranger (a league, team,
 * player or account name), so each goes through shownText and is then escaped
 * for HTML.
 *
 * Pure: no `node:` imports, no clock, no network. src/core/index.mjs exports
 * both functions.
 */
import { shownText } from './lib/safeInput.mjs';

/** Group labels, strongest first. */
export const ROOTING_GROUPS = Object.freeze(['Most', 'Some', 'A little']);

/** Said once, under the leagues, when at least one counted league is best ball. */
export const ROOTING_BEST_BALL_NOTE = 'Best ball: his points count only if he makes the best lineup.';

/**
 * What can still change until kickoff, as the page and the terminal name it:
 * 'Rosters' when at least one league is counted and all of them are best ball,
 * where nobody sets a lineup, else 'Lineups'.
 */
export function whatCanChange(leagues) {
  return leagues.length && leagues.every((league) => league.bestBall) ? 'Rosters' : 'Lineups';
}

/** The letter for the league at `index`: A … Z, then AA, AB … */
export function leagueLetter(index) {
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** Which group a score falls in, given the heaviest counted weight. */
export function rootingGroup(score, heaviest) {
  const size = Math.abs(score);
  if (size >= heaviest) return 'Most';
  if (size >= heaviest / 2) return 'Some';
  return 'A little';
}

/**
 * When a report was built, as its reader reads a time: 'Dec 23, 2026, 5:12 PM CST', in
 * the reader's own time zone (the runtime's, or `timeZone` when given). A builtAt that
 * is not a time comes back as it was, kept to printable characters.
 */
export function rootingBuiltAtText(builtAt, { timeZone } = {}) {
  const date = new Date(builtAt ?? '');
  if (builtAt === null || builtAt === undefined || Number.isNaN(date.getTime())) return printable(builtAt ?? '');
  const text = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
  // Newer ICU puts a narrow no-break space before AM/PM; a terminal and a file want a plain one.
  return text.replace(/[\u202f\u00a0]/g, ' ');
}

const verdictOf = (score) => (score > 0 ? 'for' : score < 0 ? 'against' : 'neutral');

/**
 * The report arranged for reading.
 *
 * @param {object} report  buildRootingReport's output
 * @returns `{ season, week, builtAt, leagues, bothSides, for, against, neutral, leftOut }`:
 *   leagues    the counted leagues in report order, each with `letter`
 *   bothSides  players with a 'mine' and an 'opponent' league, in report order (for, against,
 *              neutral), each with `verdict`, `yours` and `against` (lists of letters)
 *   for, against  `[{ label, players }]`, label 'Most' | 'Some' | 'A little', empty groups dropped
 *   neutral    a flat list of players
 *   Every player keeps its fields; each of its leagues gains `letter`.
 */
export function rootingView(report) {
  if (!report || typeof report !== 'object') throw new TypeError('rootingView needs a rooting report.');
  const leagues = (report.leagues ?? []).map((league, index) => ({ ...league, letter: leagueLetter(index) }));
  const letterOf = new Map(leagues.map((league) => [league.leagueId, league.letter]));
  const heaviest = leagues.reduce((most, league) => Math.max(most, league.weight), 0);

  const withLetters = (row) => ({
    ...row,
    leagues: (row.leagues ?? []).map((entry) => ({ ...entry, letter: letterOf.get(entry.leagueId) ?? null })),
  });
  const players = report.players ?? {};
  const forRows = (players.for ?? []).map(withLetters);
  const againstRows = (players.against ?? []).map(withLetters);
  const neutralRows = (players.neutral ?? []).map(withLetters);

  const grouped = (rows) =>
    ROOTING_GROUPS.map((label) => ({ label, players: rows.filter((row) => rootingGroup(row.score, heaviest) === label) })).filter(
      (group) => group.players.length,
    );

  const lettersOn = (row, side) => row.leagues.filter((entry) => entry.side === side).map((entry) => entry.letter);
  const bothSides = [...forRows, ...againstRows, ...neutralRows]
    .filter((row) => row.leagues.some((entry) => entry.side === 'mine') && row.leagues.some((entry) => entry.side === 'opponent'))
    .map((row) => ({ ...row, verdict: verdictOf(row.score), yours: lettersOn(row, 'mine'), against: lettersOn(row, 'opponent') }));

  return {
    season: report.season ?? null,
    week: report.week,
    builtAt: report.builtAt,
    leagues,
    bothSides,
    for: grouped(forRows),
    against: grouped(againstRows),
    neutral: neutralRows,
    leftOut: (report.leftOut ?? []).map((league) => ({ ...league })),
  };
}

// ---------------------------------------------------------------------------
// The page

/** Text escaped for HTML text and for a quoted attribute. */
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A stranger's name as the page shows it: shownText, a fallback when empty, then escaped. */
function nameHtml(name, fallback) {
  const text = name === null || name === undefined ? '' : shownText(name).trim();
  return escapeHtml(text || fallback);
}

const leagueNameHtml = (league) => nameHtml(league.name, `League ${league.leagueId}`);
const playerNameHtml = (row) => nameHtml(row.name, `Player ${row.playerId}`);

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** What being on one side means: a start, or in a best ball league a place on the roster. */
const SIDE_WORDS = Object.freeze({
  mine: { lineup: 'starts for you', bestBall: 'on your roster' },
  opponent: { lineup: 'starts for your opponent', bestBall: "on your opponent's roster" },
});

const sideWords = ({ side, bestBall }) => SIDE_WORDS[side === 'mine' ? 'mine' : 'opponent'][bestBall ? 'bestBall' : 'lineup'];

/** What a side's chip means across the counted leagues, for the key. */
function chipMeaning(side, leagues) {
  const { lineup, bestBall } = SIDE_WORDS[side];
  if (!leagues.some((league) => league.bestBall)) return lineup;
  if (leagues.every((league) => league.bestBall)) return bestBall;
  return `${lineup}, or in best ball is ${bestBall}`;
}

/** A league chip: filled when the player is yours, outlined when he is your opponent's. */
function chipHtml(entry, leagueById) {
  const league = leagueById.get(entry.leagueId) ?? entry;
  const kind = entry.side === 'mine' ? 'mine' : 'theirs';
  return (
    `<span class="chip ${kind}"><span aria-hidden="true">${escapeHtml(entry.letter ?? '?')}</span>` +
    `<span class="sr"> ${leagueNameHtml(league)}: ${escapeHtml(sideWords(entry))}</span></span>`
  );
}

/** "WR · GB", leaving out what is not known. */
function detailHtml(row) {
  const parts = [row.position, row.team].filter((part) => part !== null && part !== undefined && String(part).trim());
  return parts.map((part) => nameHtml(part, '')).join(' · ');
}

function playerRowHtml(row, leagueById) {
  const detail = detailHtml(row);
  const chips = row.leagues.map((entry) => chipHtml(entry, leagueById)).join('');
  return (
    `<li class="player"><span class="name">${playerNameHtml(row)}</span>` +
    (detail ? `<span class="detail">${detail}</span>` : '') +
    `<span class="chips">${chips}</span></li>`
  );
}

function columnHtml(kind, title, groups, leagueById) {
  const count = groups.reduce((sum, group) => sum + group.players.length, 0);
  const body = groups.length
    ? groups
        .map(
          (group) =>
            `<h3>${escapeHtml(group.label)} <span class="count">(${group.players.length})</span></h3>` +
            `<ul class="players">${group.players.map((row) => playerRowHtml(row, leagueById)).join('')}</ul>`,
        )
        .join('')
    : '<p class="empty">Nobody this week.</p>';
  return `<section class="column ${kind}"><h2>${title} <span class="count">(${count})</span></h2>${body}</section>`;
}

const VERDICT_WORDS = { for: 'root for', against: 'root against', neutral: 'neutral' };

function bothSidesHtml(rows) {
  if (!rows.length) return '';
  const items = rows
    .map(
      (row) =>
        `<li class="both"><span class="name">${playerNameHtml(row)}</span>` +
        `<span class="verdict ${row.verdict}">${VERDICT_WORDS[row.verdict]}</span>` +
        `<span class="where">yours in ${row.yours.map(escapeHtml).join(', ')}, against you in ${row.against.map(escapeHtml).join(', ')}</span></li>`,
    )
    .join('');
  return `<section class="both-sides"><h2>On both sides <span class="count">(${rows.length})</span></h2><ul>${items}</ul></section>`;
}

function keyHtml(leagues) {
  const lines = leagues
    .map((league) => {
      const team = nameHtml(league.team, 'your team');
      const opponent = nameHtml(league.opponent, 'your opponent');
      const marks = [league.bestBall ? 'best ball' : null, league.titleRace === false ? 'out of the title race' : null].filter(Boolean);
      const race = marks.length ? ` <span class="race">${marks.join(', ')}</span>` : '';
      return (
        `<li class="league"><span class="chip key" aria-hidden="true">${escapeHtml(league.letter)}</span>` +
        `<span class="league-name">${leagueNameHtml(league)}</span>` +
        `<span class="matchup">${team} vs ${opponent}</span>${race}</li>`
      );
    })
    .join('');
  const bestBallNote = leagues.some((league) => league.bestBall) ? `<p class="note">${escapeHtml(ROOTING_BEST_BALL_NOTE)}</p>` : '';
  return (
    `<section class="key"><ul>${lines}</ul>` +
    '<p class="note">Most important first. ' +
    `<span class="chip mine" aria-hidden="true">A</span> filled: ${escapeHtml(chipMeaning('mine', leagues))}. ` +
    `<span class="chip theirs" aria-hidden="true">A</span> outlined: ${escapeHtml(chipMeaning('opponent', leagues))}.</p>` +
    `${bestBallNote}</section>`
  );
}

function neutralHtml(rows, leagueById) {
  if (!rows.length) return '';
  return (
    `<section class="neutral"><h2>Neutral <span class="count">(${rows.length})</span></h2>` +
    `<ul class="players">${rows.map((row) => playerRowHtml(row, leagueById)).join('')}</ul></section>`
  );
}

function leftOutHtml(leagues) {
  if (!leagues.length) return '';
  const items = leagues
    .map((league) => `<li class="left-out"><span class="league-name">${leagueNameHtml(league)}</span> <span class="reason">${escapeHtml(league.reason ?? '')}</span></li>`)
    .join('');
  return `<section class="left-out-list"><h2>Leagues left out <span class="count">(${leagues.length})</span></h2><ul>${items}</ul></section>`;
}

const STYLE = `
:root{--bg:#ffffff;--fg:#1a1a1a;--muted:#555555;--line:#d6d6d6;--box:#f4f4f4;--for:#11632f;--for-fg:#ffffff;--against:#a3161b;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#121212;--fg:#ececec;--muted:#b4b4b4;--line:#3a3a3a;--box:#1e1e1e;--for:#6fd68f;--for-fg:#0b0b0b;--against:#ff8a8a}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:960px;margin:0 auto;padding:24px 16px}
h1{font-size:1.6rem;margin:0 0 4px}
h2{font-size:1.15rem;margin:24px 0 8px}
h3{font-size:1rem;margin:16px 0 4px;color:var(--muted)}
.sub{margin:0 0 16px;color:var(--muted)}
ul{list-style:none;margin:0;padding:0}
li{padding:4px 0;border-bottom:1px solid var(--line);break-inside:avoid;page-break-inside:avoid}
.key{background:var(--box);border:1px solid var(--line);border-radius:8px;padding:12px 16px}
.key li{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline}
.key .note{margin:8px 0 0;color:var(--muted);font-size:.9rem}
.league-name{font-weight:600}
.matchup,.detail,.where,.reason{color:var(--muted)}
.race{font-style:italic;color:var(--muted)}
.player,.both{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline}
.name{font-weight:600}
.chips{display:inline-flex;gap:4px;margin-left:auto}
.chip{display:inline-block;min-width:1.7em;padding:0 5px;border:2px solid var(--fg);border-radius:6px;text-align:center;font-weight:700;font-size:.85rem;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.chip.key{background:transparent;color:var(--fg)}
.chip.mine{background:var(--for);border-color:var(--for);color:var(--for-fg)}
.chip.theirs{background:transparent;border-color:var(--against);color:var(--against)}
.both-sides ul{display:grid;grid-template-columns:1fr 1fr;column-gap:24px}
.columns{display:grid;grid-template-columns:1fr 1fr;gap:24px}
.column.for h2{color:var(--for)}
.column.against h2{color:var(--against)}
.verdict{font-weight:600}
.verdict.for{color:var(--for)}
.verdict.against{color:var(--against)}
.count{font-weight:400;color:var(--muted)}
.empty{color:var(--muted)}
footer{margin-top:32px;color:var(--muted);font-size:.9rem}
.sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media (max-width:679px){.columns,.both-sides ul{grid-template-columns:1fr}}
@media print{:root{--bg:#ffffff;--fg:#000000;--muted:#444444;--line:#cccccc;--box:#ffffff;--for:#11632f;--for-fg:#ffffff;--against:#a3161b}body{background:#ffffff;color:#000000}main{max-width:none}section{break-inside:auto}h2,h3{break-after:avoid;page-break-after:avoid}}
`.trim();

const CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";

/**
 * The view as one complete HTML document.
 *
 * @param {object} view  rootingView's output
 * @param {object} [options]
 * @param {string} [options.who]          the account the report is for
 * @param {string} [options.builtAtText]  when the facts were read, as the reader should see it
 *   (default: 'Built ' and rootingBuiltAtText of view.builtAt)
 * @param {string} [options.timeZone]     the reader's time zone for that default
 * @returns {string}
 */
export function renderRootingHtml(view, { who = null, builtAtText = null, timeZone } = {}) {
  if (!view || typeof view !== 'object') throw new TypeError('renderRootingHtml needs a rooting view.');
  const leagueById = new Map((view.leagues ?? []).map((league) => [league.leagueId, league]));
  const title = `Who to root for in week ${escapeHtml(view.week)}`;
  const whoHtml = nameHtml(who, 'You');
  const leagueCount = plural((view.leagues ?? []).length, 'Sleeper league', 'Sleeper leagues');
  const fallback = view.builtAt ? `Built ${rootingBuiltAtText(view.builtAt, { timeZone })}` : '';
  const built = printable(builtAtText ?? fallback);
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    `<title>${title}</title>`,
    `<style>${STYLE}</style>`,
    '</head>',
    '<body>',
    '<main>',
    `<h1>${title}</h1>`,
    `<p class="sub">${whoHtml}, across ${leagueCount}</p>`,
    keyHtml(view.leagues ?? []),
    bothSidesHtml(view.bothSides ?? []),
    '<div class="columns">',
    columnHtml('for', 'Root for', view.for ?? [], leagueById),
    columnHtml('against', 'Root against', view.against ?? [], leagueById),
    '</div>',
    neutralHtml(view.neutral ?? [], leagueById),
    leftOutHtml(view.leftOut ?? []),
    `<footer>${built ? `<p>${escapeHtml(built)}</p>` : ''}<p>${whatCanChange(view.leagues ?? [])} can change until kickoff.</p></footer>`,
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** builtAtText as the footer shows it: our own words, still kept to printable characters. */
function printable(text) {
  return String(text).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim();
}
