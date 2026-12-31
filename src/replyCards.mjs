/**
 * Reads a short edition's reply and returns the image cards it makes
 * (docs/plans/image-cards.md is the contract).
 *
 * The words come from the reply and are never cut or corrected. Every number
 * comes from `cardFacts` or the reply's JSON block, never from its prose; a
 * trade's letter grade is the one value read from it. What could not be read is
 * null, with a note saying so.
 *
 * The reply is a stranger's text. Nothing here takes more than linear time on
 * it, names from it are looked up in Maps and never used as object keys, and a
 * note's reason never quotes it.
 *
 * Pure: no `node:` imports. Backticks (\x60) and lone opening brackets (\x5b,
 * \x7b) are escaped in patterns, because tests/espn-coverage-matrix.test.mjs
 * matches the braces in source files.
 */
import { catchUpLabel } from './promptContext.mjs';
import { withMovement } from './rankingGrades.mjs';
import { findJsonBlock, looksCollapsed, marketCreditFor, splitPosts } from './validate.mjs';

/** The editions that have cards. */
const READERS = { rankings: rankingsCards, preview: previewCards, recap: recapCards, 'trade-report': tradeCards };

/** The most characters each part may run to, counted as checkPosts counts. */
const LIMITS = {
  rankings: { headline: 70, body: 200, verdict: 60 },
  preview: { body: 170 },
  recap: { headline: 30, body: 280, verdict: 60 },
  gameCover: { headline: 70 },
  awards: { verdict: 60 },
  deal: { headline: 30, decidedBy: 100, body: 130, wouldChange: 90 },
  side: { reason: 150, body: 200, verdict: 60 },
};

/** The labels a game's post carries, which a picks, awards or byes post does not. */
const GAME_LABELS = { preview: ['watch', 'prediction'], recap: ['headline', 'verdict'] };

/**
 * @param {string} reply  the whole reply, JSON block included
 * @param {object} edition  `task`, and the `context` and `cardFacts` that
 *        prepareEdition returned for it
 * @returns `{ status, label, cards, notes }`: status is `ready`, `none` or
 *          `unsupported`; label is the catch-up line, or null; each note is
 *          `{ code, post, field, reason }`
 */
export function replyCards(reply, { task, context, cardFacts } = {}) {
  const short = context?.length === 'short' && context.outputFormat !== 'imessage';
  if (!Object.hasOwn(READERS, task) || !short || cardFacts?.task !== task) {
    return { status: 'unsupported', label: null, cards: [], notes: [] };
  }
  const label = catchUpLabel(task, context);
  const { posts, block } = readReply(reply, label);
  const notes = [];
  const note = (code, post, field, reason) => notes.push({ code, post, field, reason });
  if (looksCollapsed(posts.map((post) => post.text))) {
    note('collapsed', null, null, 'The reply has no blank lines, as when it is highlighted and copied. Use the copy button.');
  }
  const cards = READERS[task]({ posts, block, context, cardFacts, note });
  return { status: cards.length ? 'ready' : 'none', label, cards, notes };
}

/* ------------------------------------------------------------ the reply */

/** A line that is only a code fence, with or without a language. */
const FENCE_LINE = /^\x60{3,}[a-z]*$/i;

/**
 * The posts, numbered as splitPosts numbers them without the JSON block, and
 * the block: `{ status: 'found', value }`, or `none` or `unreadable`.
 */
function readReply(reply, label) {
  const found = findJsonBlock(reply ?? '');
  const block = isBlock(found) ? found : { status: 'none' };
  const text = block.status === 'none' ? found.text : found.text.slice(0, found.start) + found.text.slice(found.end);
  const posts = splitPosts(text).map((post, index) => ({
    post: index + 1,
    text: post,
    lines: contentLines(post, index === 0 ? label : null),
  }));
  return { posts, block };
}

/** Is the fence findJsonBlock chose really the block? A post in a fence of its own is not. */
function isBlock(found) {
  if (found.status === 'none') return false;
  if (found.status === 'found') return typeof found.value === 'object' && found.value !== null;
  const [opener, ...rest] = found.text.slice(found.start, found.end).trimStart().split('\n');
  return /json/i.test(opener) || /^[\x5b\x7b]/.test(rest.join('\n').trimStart());
}

/** A post's lines without blank or fence lines at either end, or the catch-up label at the top. */
function contentLines(text, label) {
  const lines = text.split('\n');
  const isWrapping = (line) => line === '' || FENCE_LINE.test(line);
  let start = 0;
  let end = lines.length;
  while (start < end && (isWrapping(lines[start].trim()) || lines[start].trim() === label)) start += 1;
  while (end > start && isWrapping(lines[end - 1].trim())) end -= 1;
  return lines.slice(start, end);
}

/**
 * Takes each label's line out of `lines`: its value is the rest of that line,
 * or null when the label is missing or empty. A label's second line stays in
 * the body, so no text is lost.
 */
function readParts(lines, labels) {
  const parts = Object.fromEntries(labels.map((name) => [name, null]));
  const taken = new Set();
  const body = lines.filter((line) => {
    const colon = line.indexOf(':');
    const name = colon === -1 || colon > 40 ? null : line.slice(0, colon).trim().toLowerCase();
    if (!labels.includes(name) || taken.has(name)) return true;
    taken.add(name);
    parts[name] = line.slice(colon + 1).trim() || null;
    return false;
  });
  return { ...parts, body: body.join('\n').trim() || null };
}

/** Notes a part that is missing or over its limit. `decidedBy` is the field of the DECIDED BY label. */
function checkPart(field, text, limit, post, note) {
  const name = field === 'body' ? 'The body' : field.replace(/[A-Z]/g, ' $&').toUpperCase();
  if (text === null) {
    note('missing_label', post, field, `${name} is missing.`);
    return;
  }
  const length = [...text].length;
  if (length > limit) note('over_length', post, field, `${name} is ${length} characters; the limit is ${limit}.`);
}

/* -------------------------------------------------- which team a line names */

/** A name or line as it is compared: case, quote style, spacing and emoji variation selectors do not count. */
function fold(text) {
  return String(text)
    .normalize('NFC')
    .replace(/[\ufe0e\ufe0f\u200b\u2060\ufeff]/g, '')
    .replace(/[\u2018\u2019\u201a\u201b\u2032\u02bc]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
    // Up, then down: a name printed in capitals may not lower to itself (ß is SS).
    .toUpperCase()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** The most a header line can hold around a team name: rank, emoji, record, seed, score, arrow. */
const MAX_AROUND_NAME = 120;

/** "vs." between two teams, on a line of its own or beside a name. */
const VERSUS = /(?:^|\s)(?:vs?\.?|versus)(?=\s|$)/gi;

/**
 * Finds teams by name: `inLine` in a post's header line, `inMatchup` in a line
 * that may hold both teams of a game, `named` for a name on its own.
 */
function teamFinder(teams) {
  const byFolded = new Map();
  const byExact = new Map();
  const add = (map, key, rosterId) => map.set(key, [...(map.get(key) ?? []), rosterId]);
  for (const { rosterId, team } of teams) {
    if (!team || !fold(team)) continue;
    add(byFolded, fold(team), rosterId);
    add(byExact, team, rosterId);
  }
  const longest = Math.max(0, ...[...byFolded.keys()].map((name) => name.length));
  const answer = (rosterIds) => {
    if (!rosterIds) return { status: 'unknown' };
    return rosterIds.length === 1 ? { status: 'found', rosterId: rosterIds[0] } : { status: 'ambiguous' };
  };

  const inLine = (line) => {
    if (line.length > 2 * (longest + MAX_AROUND_NAME)) return { status: 'unknown' };
    const folded = fold(line);
    if (folded.length > longest + MAX_AROUND_NAME) return { status: 'unknown' };
    const hits = [...byFolded.keys()].flatMap((name) => placesNamed(folded, name));
    const names = new Set(withoutOverruled(hits).map((hit) => hit.name));
    if (names.size > 1) return { status: 'ambiguous' };
    return answer(byFolded.get([...names][0]));
  };

  return {
    /** Spelled exactly as the league has it first, so two names that differ only by case are still told apart. */
    named: (name) => {
      if (typeof name !== 'string' && typeof name !== 'number') return answer();
      const exact = answer(byExact.get(name));
      return exact.status === 'found' ? exact : answer(byFolded.get(fold(name)));
    },
    inLine,
    /** The teams a line names, at most two. The whole line is tried first: a name may hold a "vs." itself. */
    inMatchup: (line) => {
      const whole = inLine(line);
      if (whole.status !== 'unknown') return [whole];
      if (line.length > 4 * (longest + MAX_AROUND_NAME)) return [];
      let most = [];
      for (const { index, 0: versus } of line.matchAll(VERSUS)) {
        const teams = [line.slice(0, index), line.slice(index + versus.length)]
          .map(inLine)
          .filter((team) => team.status !== 'unknown');
        if (teams.length > most.length) most = teams;
      }
      return most;
    },
  };
}

/** Everywhere `name` stands in the line whole, with only a header's other parts around it. */
function placesNamed(line, name) {
  const hits = [];
  for (let start = line.indexOf(name); start !== -1; start = line.indexOf(name, start + 1)) {
    const end = start + name.length;
    const before = line.slice(0, start);
    const after = line.slice(end);
    if (isWhole(name, before, after) && isBeforeName(before) && isAfterName(after, name)) {
      hits.push({ name, start, end, rankEmoji: !hasWords(name) && !hasWords(before) });
    }
  }
  return hits;
}

/**
 * The hits left once a longer name overrules one inside it ("Bench Mob" in
 * "Bench Mob (and co)"), and an emoji that opens the line gives way to a name
 * after it, being that team's rank emoji.
 */
function withoutOverruled(hits) {
  return hits.filter(
    (hit) =>
      !hits.some(
        (other) =>
          (other.name.length > hit.name.length && other.start < hit.end && hit.start < other.end) ||
          (hit.rankEmoji && other.start >= hit.end),
      ),
  );
}

const hasWords = (text) => /[\p{L}\p{N}]/u.test(text);

/** False when the match is only part of a longer word, number or emoji. */
function isWhole(name, before, after) {
  if (/^[\p{L}\p{N}]/u.test(name) && /[\p{L}\p{N}]$/u.test(before)) return false;
  if (/[\p{L}\p{N}]$/u.test(name) && /^[\p{L}\p{N}\p{M}]/u.test(after)) return false;
  if (/^\p{N}/u.test(name) && /\p{N}[.,/-]$/u.test(before)) return false;
  if (/\p{N}$/u.test(name) && /^[.,/-]\p{N}/u.test(after)) return false;
  return !/\u200d$/.test(before) && !/^[\u200d\u20e3\u{1f3fb}-\u{1f3ff}]/u.test(after);
}

/** Header parts that may stand on either side of a name: a seed, a record, a keycap emoji. */
const withoutSeedAndRecord = (text) =>
  text
    .replace(/[\d#*]\u20e3/g, ' ')
    .replace(/#?\b\d{1,2}(?:st|nd|rd|th)? seed\b|\bseed #?\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}[-\u2013]\d{1,2}(?:[-\u2013]\d{1,2})?\b/g, ' ');

/** Before a name: at most one number, its rank, and no words. */
const isBeforeName = (text) => /^[^\p{L}\p{N}]*(?:\d{1,3}[^\p{L}\p{N}]*)?$/u.test(withoutSeedAndRecord(text));

/** After a name: its arrow and at most one number, its score, and no words. */
function isAfterName(text, name) {
  // "10. 7": the 10 is a rank, and the name is still to come.
  if (/\p{N}$/u.test(name) && /^[.):] *\S/u.test(text)) return false;
  const rest = withoutSeedAndRecord(text)
    .replace(/[\u2191\u2193\u25b2\u25bc\u2b06\u2b07\u{1f53c}\u{1f53d}+-] ?\d{1,2}\b/gu, ' ')
    .replace(/\bnew\b/g, ' ')
    .replace(/(\d) ?(?:so far|points|pts)\b/g, '$1 ');
  // An emoji with a bare number after it is a rank emoji and its rank.
  const score = hasWords(name) ? /^[^\p{L}\p{N}]*(?:\d{1,3}(?:\.\d{1,2})?[^\p{L}\p{N}]*)?$/u : /^[^\p{L}\p{N}]*$/u;
  return score.test(rest);
}

/** "POWER RANKINGS • 2/13", "WEEK 7 RECAP": the edition's own header, by its words or its counter. */
const isEditionHeader = (line) => {
  const text = line.trim();
  return text.length <= 100 && (/\b(?:rankings|preview|recap|trade report)\b/i.test(text) || /(?:^|\D)\d{1,3} ?\/ ?\d{1,3}$/.test(text));
};

/**
 * The team a post is about, from its first line that is not the edition header
 * or a rule of dashes. No later line is tried: a team named in the body is not
 * whose post it is. `rest` is every line after the header.
 */
function postTeam(lines, finder) {
  for (const [index, line] of lines.entries()) {
    const team = finder.inLine(line);
    if (team.status !== 'unknown') return { ...team, rest: lines.slice(index + 1) };
    if (hasWords(line) && !isEditionHeader(line)) break;
  }
  return { status: 'unknown' };
}

/**
 * The last published ranking as a card may quote it: its week, and each team's
 * rank. One written after the fact was never read by the league, so it gives
 * neither.
 */
function quotedRanking({ lastRanking }) {
  const ranking = lastRanking?.quotable ? lastRanking : null;
  const ranks = new Map((ranking?.order ?? []).map(({ rosterId, rank }) => [rosterId, rank]));
  return { rankedWeek: ranking?.week ?? null, rankOf: (rosterId) => ranks.get(rosterId) ?? null };
}

/* -------------------------------------------------------------- rankings */

function rankingsCards({ posts, block, cardFacts, note }) {
  if (!Array.isArray(block.value) || !block.value.length) {
    const reason =
      block.status === 'none' ? 'The reply has no JSON block.' : 'The JSON block could not be read as a list of ranks.';
    note('missing_block', null, null, reason);
    return [];
  }
  const finder = teamFinder(cardFacts.teams);
  const order = rankingOrder(block.value, cardFacts, finder, note);
  const rowOf = new Map(order.map((row) => [row.rosterId, row]));

  const read = posts
    .filter((post) => post.lines.length)
    .map((post) => ({ ...post, team: postTeam(post.lines, finder) }));
  const unmatched = read.filter((post) => post.team.status === 'unknown');
  const opening =
    unmatched.find((post) => readParts(post.lines, ['headline']).headline !== null) ??
    unmatched.find((post) => post === read[0]);

  const cards = [];
  if (opening) cards.push(coverCard(opening, order, cardFacts, note));
  else note('missing_label', null, 'headline', 'The opening post is missing, so there is no cover.');

  const covered = new Set();
  for (const { post, team } of read) {
    if (post === opening?.post) continue;
    if (team.status === 'ambiguous') {
      note('ambiguous_team', post, 'team', 'More than one team could be the one this post names.');
    } else if (team.status === 'unknown') {
      note('unknown_team', post, 'team', "The post's header line does not name a team in the league.");
    } else if (covered.has(team.rosterId)) {
      note('unknown_team', post, 'team', 'An earlier post is already about this team.');
    } else {
      covered.add(team.rosterId);
      cards.push(teamCard(post, team.rest, rowOf.get(team.rosterId), note));
    }
  }
  for (const { rosterId, team } of cardFacts.teams) {
    if (!covered.has(rosterId) && finder.named(team).status === 'found') {
      note('unknown_team', null, 'team', `No post was matched to ${team}.`);
    }
  }
  return cards;
}

/**
 * Every team's row for the cover, best rank first. A team the block leaves
 * out, or gives a rank that cannot be used, comes last with a null rank.
 */
function rankingOrder(block, { teams, movementBasis }, finder, note) {
  const ranksOf = new Map(teams.map(({ rosterId }) => [rosterId, []]));
  const timesUsed = new Map();
  block.forEach((entry, index) => {
    const team = finder.named(entry?.team);
    if (team.status !== 'found') {
      const [code, why] =
        team.status === 'ambiguous'
          ? ['ambiguous_team', 'names a team that shares its name with another']
          : ['unknown_team', 'does not name a team in the league'];
      note(code, null, 'team', `Entry ${index + 1} of the JSON block ${why}.`);
      return;
    }
    const rank = usableRank(entry.rank, teams.length);
    ranksOf.get(team.rosterId).push(rank);
    if (rank !== null) timesUsed.set(rank, (timesUsed.get(rank) ?? 0) + 1);
  });

  const rows = teams.map(({ rosterId, team, record }) => {
    const ranks = ranksOf.get(rosterId);
    const rank = ranks.length === 1 && timesUsed.get(ranks[0]) === 1 ? ranks[0] : null;
    if (rank === null) {
      const why = !ranks.length
        ? 'leaves out'
        : ranks.length > 1
          ? 'lists more than once'
          : ranks[0] === null
            ? `gives no rank from 1 to ${teams.length} to`
            : 'repeats the rank of';
      note('invalid_value', null, 'rank', `The JSON block ${why} ${team}.`);
    }
    return { rank, rosterId, team, record };
  });
  const ranked = rows.filter((row) => row.rank !== null).sort((a, b) => a.rank - b.rank);
  const moved = withMovement(ranked, { rankings: movementBasis?.ranks ?? [] });
  return [
    ...moved.map(({ rank, rosterId, team, record, movement }) => ({ rank, rosterId, team, record, movement })),
    ...rows.filter((row) => row.rank === null).map((row) => ({ ...row, movement: null })),
  ];
}

/** A rank as a whole number from 1 to `count`, also when the block has it as text; otherwise null. */
function usableRank(value, count) {
  const rank = typeof value === 'string' && /^\d{1,3}$/.test(value) ? Number(value) : value;
  return Number.isInteger(rank) && rank >= 1 && rank <= count ? rank : null;
}

function coverCard({ post, lines }, order, cardFacts, note) {
  const { headline } = readParts(lines, ['headline']);
  checkPart('headline', headline, LIMITS.rankings.headline, post, note);
  const movements = order.map((row) => row.movement ?? 0);
  const movedBy = (movement) =>
    movement === 0
      ? []
      : order
          .filter((row) => row.movement === movement)
          .map(({ rosterId, team }) => ({ rosterId, team, movement }));
  return {
    kind: 'rankings-cover',
    post,
    week: cardFacts.week,
    leagueName: cardFacts.leagueName,
    headline,
    firstEdition: cardFacts.movementBasis === null,
    weeksSpanned: cardFacts.movementBasis?.weeksSpanned ?? null,
    climbs: movedBy(Math.max(0, ...movements)),
    falls: movedBy(Math.min(0, ...movements)),
    order,
  };
}

function teamCard(post, lines, { rank, rosterId, team, record, movement }, note) {
  const { body, verdict } = readParts(lines, ['verdict']);
  checkPart('body', body, LIMITS.rankings.body, post, note);
  checkPart('verdict', verdict, LIMITS.rankings.verdict, post, note);
  return { kind: 'rankings-team', post, rank, rosterId, team, record, movement, body, verdict };
}

/* ------------------------------------------------------- previews and recaps */

/** Lines of words that may stand above a game's teams: a bracket's header, a rivalry's name. */
const MAX_LINES_ABOVE_TEAMS = 2;

/**
 * The teams a game's post is about: the first two its lines name, together,
 * above any label. `rest` is every line after them. A line of words above them
 * is passed over only in a post that carries one of the edition's labels; a
 * picks or awards post lists teams under its title too.
 */
function gameHeader(lines, finder, labels, hasLabel) {
  const teams = [];
  let rest = lines;
  let above = 0;
  for (const [index, line] of lines.entries()) {
    if (labels.includes(line.slice(0, 40).split(':')[0].trim().toLowerCase())) break;
    const named = finder.inMatchup(line);
    if (named.length) {
      teams.push(...named);
      rest = lines.slice(index + 1);
      if (teams.length >= 2) break;
    } else if (hasWords(line.replace(VERSUS, ' ')) && !(isEditionHeader(line) && !teams.length)) {
      above += 1;
      if (teams.length || !hasLabel || above > MAX_LINES_ABOVE_TEAMS) break;
    }
  }
  return { teams: teams.slice(0, 2), rest };
}

/** The game between two teams, whichever is given first, or undefined. */
const gameBetween = (games, a, b) =>
  a === b ? undefined : games.find(({ teams }) => [a, b].every((id) => teams.some((side) => side.rosterId === id)));

/**
 * What each post is about: `game` when it is the first post on one of the
 * week's games, with the `teams` it names and `rest`, its lines after them.
 * `found` is how many of a game's labels it carries.
 */
function matchPosts({ task, posts, cardFacts, finder }) {
  const labels = GAME_LABELS[task];
  const covered = new Set();
  return posts.map(({ post, lines }) => {
    const parts = readParts(lines, labels);
    const found = labels.filter((label) => parts[label] !== null).length;
    const { teams, rest } = gameHeader(lines, finder, labels, found > 0);
    const [a, b] = teams.map((team) => team.rosterId);
    const ambiguous = teams.some((team) => team.status === 'ambiguous');
    const game = ambiguous || teams.length < 2 ? undefined : gameBetween(cardFacts.games, a, b);
    const isRepeat = game !== undefined && covered.has(game);
    if (game) covered.add(game);
    return { post, lines, found, teams, rest, ambiguous, isRepeat, game: isRepeat ? undefined : game };
  });
}

/**
 * The opening post, or undefined. It stands above the first post matched to a
 * game: the first one there with a HEADLINE, unless it carries every label of a
 * game's post, as a recap's does when a team in it is misspelled. Without one,
 * it is the reply's first post, when that has none of a game's labels.
 */
function findOpening(matched, task) {
  const written = matched.filter((entry) => entry.lines.length);
  const above = written.slice(0, written.findIndex((entry) => entry.game));
  const isGames = ({ found }) => found === GAME_LABELS[task].length;
  return (
    above.find((entry) => !isGames(entry) && readParts(entry.lines, ['headline']).headline !== null) ??
    above.slice(0, 1).find(({ found }) => found === 0)
  );
}

/** Were these facts saved with what a cover and an awards card say? Those from before 0.7.0 were not. */
const hasCoverFacts = (cardFacts) => Object.hasOwn(cardFacts, 'roundName');

/**
 * The cover, from `makeCover(post, headline)`, then one card for each post
 * about a game, from `makeCard(game, post, rest)`. That game's `teams` are in
 * the order the post names them.
 *
 * Only a post matched to a game says the reply is about this week, so without
 * one there is no cover, and no note about it. Nor is there with `cardFacts`
 * saved before 0.7.0, which lack what a cover says.
 *
 * The opening, picks, awards and byes posts are not about one game, and get no
 * unknown_team note. So a post gets one only when its labels say it is a
 * game's; a game that is left without a card always gets one.
 */
function gameCards({ task, posts, cardFacts, finder, note }, makeCover, makeCard) {
  const labels = GAME_LABELS[task];
  const idle = new Set((cardFacts.withoutGame ?? []).map((team) => team.rosterId));
  const matched = matchPosts({ task, posts, cardFacts, finder });
  const cards = [];

  const canCover = hasCoverFacts(cardFacts) && matched.some((entry) => entry.game);
  const opening = canCover ? findOpening(matched, task) : undefined;
  if (opening) {
    const { headline } = readParts(opening.lines, ['headline']);
    checkPart('headline', headline, LIMITS.gameCover.headline, opening.post, note);
    cards.push(makeCover(opening.post, headline));
  } else if (canCover) {
    note('missing_label', null, 'headline', 'The opening post is missing, so there is no cover.');
  }

  const covered = new Set();
  for (const entry of matched) {
    const { post, found, teams, rest, ambiguous, isRepeat, game } = entry;
    if (entry === opening) continue;
    if (game) {
      covered.add(game);
      const inOrder = teams.map((team) => game.teams.find((side) => side.rosterId === team.rosterId));
      cards.push(makeCard({ ...game, teams: inOrder }, post, rest));
      continue;
    }
    // Without a team in its header, a post is a game's only when it has every label.
    if (teams.length ? !found : found < labels.length) continue;
    if (ambiguous) {
      note('ambiguous_team', post, 'team', 'More than one team could be the one this post names.');
    } else if (isRepeat) {
      note('unknown_team', post, 'team', 'An earlier post is already about this game.');
    } else if (!teams.length) {
      note('unknown_team', post, 'team', "The post's header does not name two teams in the league.");
    } else if (teams.length === 1) {
      if (!idle.has(teams[0].rosterId)) note('unknown_team', post, 'team', "The post's header names only one team in the league.");
    } else {
      note('unknown_team', post, 'team', 'The two teams this post names do not play each other this week.');
    }
  }
  for (const game of cardFacts.games) {
    if (covered.has(game) || !game.teams.every((side) => finder.named(side.team).status === 'found')) continue;
    note('unknown_team', null, 'team', `No post was matched to ${game.teams.map((side) => side.team).join(' and ')}.`);
  }
  return cards;
}

/**
 * Every game of the week as a cover lists them, each with its `label`:
 * winners-bracket games (the championship first), losers-bracket games, then
 * the rest, otherwise in the order of `cardFacts.games`.
 */
function coverGames({ games, gameLabels }) {
  const labels = new Map(gameLabels.map(({ matchupId, label }) => [matchupId, label]));
  const place = ({ bracket, label }) => {
    if (bracket === 'winners') return label === 'championship' ? 0 : 1;
    return bracket === 'losers' ? 2 : 3;
  };
  return games
    .map((game) => ({ ...game, label: labels.get(game.matchupId) ?? null }))
    .sort((a, b) => place(a) - place(b));
}

/** A cover's battle for last place; null too with facts an earlier build saved without the key. */
const battleOf = (cardFacts) => cardFacts.lastPlaceBattle ?? null;

function previewCards({ posts, block, cardFacts, note }) {
  const finder = teamFinder(cardFacts.teams);
  const predictions = predictionsByGame(block, cardFacts.games, finder, note);
  const { rankedWeek, rankOf } = quotedRanking(cardFacts);

  const makeCover = (post, headline) => ({
    kind: 'preview-cover',
    post,
    week: cardFacts.week,
    leagueName: cardFacts.leagueName,
    roundName: cardFacts.roundName,
    underway: cardFacts.underway,
    headline,
    games: coverGames(cardFacts).map(({ matchupId, bracket, label, rivalry, teams }) => ({
      matchupId,
      bracket,
      label,
      rivalry,
      teams: teams.map(({ rosterId, team, record, seed }) => ({ rosterId, team, record, seed })),
    })),
    byes: cardFacts.byes,
    lastPlaceBattle: battleOf(cardFacts),
  });

  return gameCards({ task: 'preview', posts, cardFacts, finder, note }, makeCover, (game, post, rest) => {
    const { body, watch } = readParts(rest, GAME_LABELS.preview);
    checkPart('body', body, LIMITS.preview.body, post, note);
    const watched = watchedStarters(watch, game.teams, post, note);
    return {
      kind: 'preview',
      post,
      week: cardFacts.week,
      bracket: game.bracket,
      rivalry: game.rivalry,
      underway: cardFacts.underway,
      rankedWeek,
      teams: game.teams.map((side, index) => ({
        rosterId: side.rosterId,
        team: side.team,
        record: side.record,
        rank: rankOf(side.rosterId),
        seed: side.seed,
        pointsPerGame: side.pointsPerGame,
        lastWeek: side.lastWeek,
        pointsSoFar: side.pointsSoFar,
        watch: watched[index],
      })),
      body,
      prediction: predictions && gamePrediction(predictions.get(game.teams[0].rosterId), game.teams, finder, post, note),
    };
  });
}

/**
 * The player WATCH names on each side, as the league data spells him, or null.
 * Each team's `starters` are the players the prompt listed for it: its lineup,
 * or in a best ball league the ones likely to count.
 *
 * Two names go to the two teams in order. A name that is not listed there is
 * tried on the other team, since the writer may leave a team out or swap them;
 * it is used only where one team alone could be meant.
 */
function watchedStarters(text, sides, post, note) {
  const names = (text ?? '').split('/').map(fold).filter(Boolean);
  const rosters = sides.map(
    ({ starters }) => new Map((starters ?? []).filter(({ name }) => name).map(({ name }) => [fold(name), name])),
  );
  const watched = [null, null];
  const unused = new Set(names.keys());
  const use = (side, index) => {
    watched[side] = rosters[side].get(names[index]);
    unused.delete(index);
  };
  if (names.length === 2) {
    names.forEach((name, index) => {
      if (rosters[index].has(name)) use(index, index);
    });
  }
  for (const index of [...unused]) {
    const fits = [0, 1].filter((side) => watched[side] === null && rosters[side].has(names[index]));
    if (fits.length === 1) use(fits[0], index);
  }

  const without = [0, 1].filter((side) => watched[side] === null && rosters[side].size);
  if (unused.size) {
    const whose = without.length === 1 ? `a player listed for ${sides[without[0]].team}` : 'a player listed for either team';
    note('unknown_player', post, 'watch', `WATCH has a name that could not be matched to ${whose}.`);
  } else if (without.length) {
    note('missing_label', post, 'watch', `WATCH names no player for ${without.map((side) => sides[side].team).join(' or ')}.`);
  }
  return watched;
}

/** The block's entries for each game, by the roster id of either team in it; null when there is no usable block. */
function predictionsByGame(block, games, finder, note) {
  if (!Array.isArray(block.value) || !block.value.length) {
    const reason =
      block.status === 'none' ? 'The reply has no JSON block.' : 'The JSON block could not be read as a list of predictions.';
    note('missing_block', null, null, reason);
    return null;
  }
  const entriesOf = new Map();
  for (const { teams } of games) {
    const entries = [];
    for (const side of teams) entriesOf.set(side.rosterId, entries);
  }
  block.value.forEach((entry, index) => {
    const teams = [finder.named(entry?.team_a), finder.named(entry?.team_b)];
    const [a, b] = teams.map((team) => team.rosterId);
    if (teams.every((team) => team.status === 'found') && gameBetween(games, a, b)) {
      entriesOf.get(a).push({ entry, firstRosterId: a });
    } else if (teams.some((team) => team.status === 'ambiguous')) {
      note('ambiguous_team', null, 'team', `Entry ${index + 1} of the JSON block names a team that shares its name with another.`);
    } else {
      note('unknown_team', null, 'team', `Entry ${index + 1} of the JSON block does not name a game this week.`);
    }
  });
  return entriesOf;
}

/** A game's predicted winner and scores, the scores in the order of `sides`. */
function gamePrediction(entries, sides, finder, post, note) {
  const invalid = (reason) => note('invalid_value', post, 'prediction', reason);
  if (entries.length !== 1) {
    invalid(`The JSON block ${entries.length ? 'predicts this game more than once' : 'leaves out this game'}.`);
    return null;
  }
  const [{ entry, firstRosterId }] = entries;
  const called = finder.named(entry.predicted_winner);
  const winner = called.status === 'found' ? sides.findIndex((side) => side.rosterId === called.rosterId) : -1;
  if (winner === -1) invalid('The predicted winner is not one of the two teams.');

  const given = [usableScore(entry.predicted_score_a), usableScore(entry.predicted_score_b)];
  const inOrder = sides[0].rosterId === firstRosterId ? given : [given[1], given[0]];
  const scores = given.includes(null) ? null : inOrder;
  if (!scores) invalid('A predicted score is missing or is not a usable number.');

  let margin = null;
  if (scores && winner !== -1) {
    const lead = Number((scores[winner] - scores[1 - winner]).toFixed(2));
    if (lead > 0) margin = lead;
    else invalid('The predicted winner does not have the higher predicted score.');
  }
  return { winnerRosterId: sides[winner]?.rosterId ?? null, winner: sides[winner]?.team ?? null, scores, margin };
}

/** A score from 0 to 999, also when the block has it as text; otherwise null. */
function usableScore(value) {
  const score = typeof value === 'string' && /^\d{1,3}(?:\.\d{1,2})?$/.test(value) ? Number(value) : value;
  return typeof score === 'number' && score >= 0 && score <= 999 ? score : null;
}

/** A line that says only AWARDS, or AWARDS SO FAR. Case, emoji and punctuation do not count. */
const isAwardsLine = (line) => {
  const words = fold(line)
    .replace(/[\d#*]\u20e3/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return words === 'awards' || words === 'awards so far';
};

/**
 * Is AWARDS the first line of words under the edition header? A line that names
 * a team is not one, so a team called Awards keeps its game's post.
 */
function isAwardsPost({ lines }, finder) {
  const namesTeam = (line) => finder.inMatchup(line).length > 0;
  const first = lines.find((line) => namesTeam(line) || (hasWords(line) && !isEditionHeader(line)));
  return first !== undefined && isAwardsLine(first) && !namesTeam(first);
}

/**
 * The awards card, or null with no awards post. Only `verdict` is read from the
 * post: its award lines stay as text, and the awards come from the league data.
 */
function awardsCard(awardsPost, { week, notFinal, awards, nextRound }, note) {
  if (!awardsPost) {
    if (awards.length) note('missing_label', null, 'verdict', 'The awards post is missing, so there is no awards card.');
    return null;
  }
  const { post, lines } = awardsPost;
  const { verdict } = readParts(lines, ['verdict']);
  checkPart('verdict', verdict, LIMITS.awards.verdict, post, note);
  return { kind: 'recap-awards', post, week, notFinal, verdict, awards, nextRound };
}

/**
 * The cover, the games' cards, then the awards card.
 *
 * An awards post lists teams, and its VERDICT would make it read as a game's
 * post, so every one is taken out before posts are matched to games. The last
 * one is the card's. Like a cover, the card needs a post matched to a game.
 */
function recapCards({ posts, cardFacts, note }) {
  const finder = teamFinder(cardFacts.teams);
  const awardsPosts = new Set(hasCoverFacts(cardFacts) ? posts.filter((post) => isAwardsPost(post, finder)) : []);
  const otherPosts = posts.filter((post) => !awardsPosts.has(post));
  const makeCover = (post, headline) => ({
    kind: 'recap-cover',
    post,
    week: cardFacts.week,
    leagueName: cardFacts.leagueName,
    roundName: cardFacts.roundName,
    lastRound: cardFacts.lastRound,
    notFinal: cardFacts.notFinal,
    headline,
    games: coverGames(cardFacts).map(({ matchupId, bracket, tie, winnerRosterId, margin, teams }) => ({
      matchupId,
      bracket,
      tie,
      winnerRosterId,
      margin,
      teams: teams.map(({ rosterId, team, score }) => ({ rosterId, team, score })),
    })),
    byes: cardFacts.byes,
    picks: cardFacts.picks,
    placings: cardFacts.placings,
    lastPlaceBattle: battleOf(cardFacts),
  });

  const cards = gameCards({ task: 'recap', posts: otherPosts, cardFacts, finder, note }, makeCover, (game, post, rest) => {
    const { headline, body, verdict } = readParts(rest, GAME_LABELS.recap);
    checkPart('headline', headline, LIMITS.recap.headline, post, note);
    checkPart('body', body, LIMITS.recap.body, post, note);
    checkPart('verdict', verdict, LIMITS.recap.verdict, post, note);
    return {
      kind: 'recap',
      post,
      week: cardFacts.week,
      bracket: game.bracket,
      rivalry: game.rivalry,
      tie: game.tie,
      winnerRosterId: game.winnerRosterId,
      margin: game.margin,
      teams: game.teams,
      headline,
      body,
      verdict,
      topScorers: game.topScorers,
      pick: game.pick,
    };
  });
  if (!hasCoverFacts(cardFacts) || !cards.some((card) => card.kind === 'recap')) return cards;
  const awards = awardsCard([...awardsPosts].at(-1), cardFacts, note);
  return awards ? [...cards, awards] : cards;
}

/* ----------------------------------------------------------------- trades */

const DEAL_LABELS = ['headline', 'decided by', 'would change'];
const SIDE_LABELS = ['grade', 'reason', 'verdict'];

/** The grades, best first. One place along the list is one step. */
const GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F'];

/**
 * A deal card and a card for each side, for every two-team trade.
 *
 * The deal's result comes from the grades in the side posts, which follow it,
 * so every post is matched and every grade read before a card is made.
 */
function tradeCards({ posts, context, cardFacts, note }) {
  const finder = teamFinder(cardFacts.teams);
  const creditFor = marketCreditFor(context);
  const ranking = quotedRanking(cardFacts);
  const trades = new Map(cardFacts.trades.map((trade) => [trade.trade, trade]));

  const unsupported = new Set();
  const noteUnsupported = ({ trade, contentsUnknown }, post) => {
    if (unsupported.has(trade)) return;
    unsupported.add(trade);
    const why = contentsUnknown ? 'has contents that are not known' : 'is not between two teams';
    note('unsupported_trade', post, 'trade', `Trade ${trade} ${why}, so it has no cards.`);
  };

  const matched = [];
  const covered = new Set();
  const grades = new Map();
  for (const { post, text, lines } of posts) {
    const { number, isDeal, hasParts, rosterIds, ambiguous, rest } = readTradePost(lines, finder);
    const trade = trades.get(number);
    if (trade && !hasTwoSides(trade)) {
      noteUnsupported(trade, post);
      continue;
    }
    // A line of chat before or after the report is not about a trade.
    if (number === null && !hasParts) continue;
    const problem = tradePostProblem({ number, isDeal, rosterIds, ambiguous }, trade);
    if (problem) {
      note(problem.code, post, 'team', problem.reason);
      continue;
    }
    const key = isDeal ? dealKey(trade) : sideKey(trade, rosterIds[0]);
    if (covered.has(key)) {
      note('unknown_team', post, 'team', `An earlier post is already ${isDeal ? 'the deal' : "this team's"} in this trade.`);
      continue;
    }
    covered.add(key);
    const creditLine = creditFor(text);
    // The card has the credit in a field of its own.
    const own = creditLine ? rest.filter((line) => line.trim() !== creditLine) : rest;
    if (!isDeal) grades.set(key, usableGrade(readParts(own, SIDE_LABELS).grade));
    matched.push({ post, trade, rest: own, creditLine, side: isDeal ? null : trade.sides.find((side) => side.rosterId === rosterIds[0]) });
  }

  const gradeOf = (trade, side) => grades.get(sideKey(trade, side.rosterId)) ?? null;
  const cards = matched.map((entry) => {
    const { trade, side } = entry;
    if (side) return tradeSideCard(entry, gradeOf(trade, side), ranking, note);
    const result = tradeResult(trade.sides, trade.sides.map((each) => gradeOf(trade, each)));
    return tradeDealCard(entry, result, cardFacts, note);
  });

  for (const trade of trades.values()) {
    if (!hasTwoSides(trade)) {
      noteUnsupported(trade, null);
      continue;
    }
    const isNamed = (side) => finder.named(side.team).status === 'found';
    if (!covered.has(dealKey(trade)) && trade.sides.every(isNamed)) {
      note('unknown_team', null, 'team', `No deal post was matched to trade ${trade.trade}.`);
    }
    for (const side of trade.sides) {
      if (covered.has(sideKey(trade, side.rosterId)) || !isNamed(side)) continue;
      note('unknown_team', null, 'team', `No post was matched to ${side.team} in trade ${trade.trade}.`);
    }
  }
  return cards;
}

const hasTwoSides = ({ contentsUnknown, sides }) => !contentsUnknown && sides?.length === 2;
const dealKey = ({ trade }) => `${trade}`;
const sideKey = ({ trade }, rosterId) => `${trade}/${rosterId}`;

/** The number on a line that is only "TRADE 1", or null. */
function tradeNumber(line) {
  if (line.length > 40) return null;
  const found = /^[^\p{L}\p{N}]*trade #?(\d{1,3})[^\p{L}\p{N}]*$/iu.exec(line);
  return found ? Number(found[1]) : null;
}

/**
 * What a trade post says it is about: its trade `number` (null without one),
 * whether it is the deal post or a side's, and the teams it names. `hasParts`
 * is whether it carries any of the layout's labels, and `rest` is its lines
 * without the header, TRADE, GET and team lines.
 */
function readTradePost(lines, finder) {
  const at = lines.findIndex((line) => tradeNumber(line) !== null);
  const number = at === -1 ? null : tradeNumber(lines[at]);
  const others = lines.filter((line, index) => index !== at && !(index < at && isEditionHeader(line)));

  const labels = [...DEAL_LABELS, ...SIDE_LABELS];
  const parts = readParts(others, labels);
  const has = (names) => names.some((name) => parts[name] !== null);
  const getters = others.map((line) => getLineTeam(line, finder));
  const gets = getters.filter(Boolean).length;
  const namedGets = getters.filter((team) => team && team.status !== 'unknown').length;
  // "They get: nothing" in the body of a graded post does not make it the deal.
  const isDeal = has(['grade']) ? namedGets >= 2 : gets > 0 || has(DEAL_LABELS);
  const hasParts = gets > 0 || has(labels);

  if (!isDeal) {
    const { status, rosterId, rest = others } = postTeam(others, finder);
    const rosterIds = status === 'found' ? [rosterId] : [];
    return { number, isDeal, hasParts, rosterIds, ambiguous: status === 'ambiguous', rest };
  }
  const rosterIds = new Set();
  const rest = others.filter((line, index) => {
    const team = getters[index];
    if (team?.status !== 'found' || rosterIds.has(team.rosterId)) return true;
    rosterIds.add(team.rosterId);
    return false;
  });
  const ambiguous = getters.some((team) => team?.status === 'ambiguous');
  return { number, isDeal, hasParts, rosterIds: [...rosterIds], ambiguous, rest };
}

/** The team a "<TEAM> GET:" line names, as teamFinder answers; null for any other line. */
function getLineTeam(line, finder) {
  let team = null;
  for (const { index } of line.matchAll(/\sgets?:/gi)) {
    team = finder.inLine(line.slice(0, index));
    // A team's own name may hold a "get:", so a later one is tried too.
    if (team.status !== 'unknown') break;
  }
  return team;
}

/** Why a post has no card, as `{ code, reason }`; null when it and its trade agree. */
function tradePostProblem({ number, isDeal, rosterIds, ambiguous }, trade) {
  const unknown = (reason) => ({ code: 'unknown_team', reason });
  if (number === null) return unknown('The post has no TRADE line to say which trade it is about.');
  if (!trade) return unknown("The post's TRADE number is not one of this week's trades.");
  if (ambiguous) return { code: 'ambiguous_team', reason: 'More than one team could be the one this post names.' };
  const isInTrade = (rosterId) => trade.sides.some((side) => side.rosterId === rosterId);
  if (isDeal) {
    if (rosterIds.length === 2 && rosterIds.every(isInTrade)) return null;
    return unknown(`The GET lines do not name the two teams in trade ${number}.`);
  }
  if (!rosterIds.length) return unknown("The post's team line does not name a team in the league.");
  return isInTrade(rosterIds[0]) ? null : unknown(`The team this post names is not in trade ${number}.`);
}

/** A grade from the list, or null. A minus typed as a dash is still a minus. */
function usableGrade(text) {
  const grade = text?.replace(/[\u2010-\u2013\u2212]$/, '-');
  return GRADES.includes(grade) ? grade : null;
}

/** Who won and by how much, from the gap between the two grades; null unless both were read. */
function tradeResult(sides, grades) {
  if (grades.includes(null)) return null;
  const [a, b] = grades.map((grade) => GRADES.indexOf(grade));
  const gapSteps = Math.abs(a - b);
  const size = gapSteps < 2 ? 'even' : gapSteps === 2 ? 'narrow' : 'clear';
  const winner = size === 'even' ? null : sides[a < b ? 0 : 1];
  return { winnerRosterId: winner?.rosterId ?? null, winner: winner?.team ?? null, size, gapSteps };
}

function tradeDealCard({ post, trade, rest, creditLine }, result, cardFacts, note) {
  const { headline, body, 'decided by': decidedBy, 'would change': wouldChange } = readParts(rest, DEAL_LABELS);
  checkPart('headline', headline, LIMITS.deal.headline, post, note);
  checkPart('decidedBy', decidedBy, LIMITS.deal.decidedBy, post, note);
  checkPart('body', body, LIMITS.deal.body, post, note);
  checkPart('wouldChange', wouldChange, LIMITS.deal.wouldChange, post, note);
  return {
    kind: 'trade-deal',
    post,
    trade: trade.trade,
    week: cardFacts.week,
    sides: trade.sides.map(({ rosterId, team, gets }) => ({ rosterId, team, gets })),
    headline,
    decidedBy,
    body,
    wouldChange,
    result,
    creditLine,
  };
}

function tradeSideCard({ post, trade, side, rest, creditLine }, grade, { rankedWeek, rankOf }, note) {
  const { grade: written, reason, body, verdict } = readParts(rest, SIDE_LABELS);
  if (written === null) note('missing_label', post, 'grade', 'GRADE is missing.');
  else if (grade === null) note('invalid_value', post, 'grade', 'GRADE is not a letter from A+ to D-, or F.');
  checkPart('reason', reason, LIMITS.side.reason, post, note);
  checkPart('body', body, LIMITS.side.body, post, note);
  checkPart('verdict', verdict, LIMITS.side.verdict, post, note);
  return {
    kind: 'trade-side',
    post,
    trade: trade.trade,
    rosterId: side.rosterId,
    team: side.team,
    record: side.record,
    rank: rankOf(side.rosterId),
    rankedWeek,
    grade,
    reason,
    body,
    verdict,
    projectedLineup: side.projectedLineup,
    creditLine,
  };
}
