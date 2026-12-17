// Sleeper per-player stats bodies for a depth chart where a third-string
// quarterback is on the active list most weeks and takes no snap. Modelled on
// the response observed 2026-10-24 (docs/sleeper-data.md): such a week has
// `gms_active` and the team's snap counts and no `gp`, `gs`, `off_snp` or
// `pts_*`. Every player, id and team here is invented; the NYJ bye is week 13
// in 2026 (config/bye-weeks.2026.yml).

/** An active week with no snap, as observed. */
export const activeNoPlay = (week, team = 'NYJ') => ({
  week,
  season: '2026',
  team,
  category: 'stat',
  stats: { gms_active: 1, tm_off_snp: 62, tm_def_snp: 58, tm_st_snp: 31, pos_rank_std: 41, pos_rank_half_ppr: 41 },
});

/** A game played. */
export const game = (week, { team = 'NYJ', gs = 1, points = 10, snaps = 60 } = {}) => ({
  week,
  season: '2026',
  team,
  category: 'stat',
  stats: { gp: 1, gs, off_snp: snaps, tm_off_snp: 62, pts_std: points, pts_half_ppr: points, pts_ppr: points },
});

/** The depth chart: three quarterbacks and a receiver, all NYJ. */
export const PLAYERS = {
  qb1: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 1 } },
  qb2: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 2 } },
  qb3: { team: 'NYJ', position: 'QB', depthChart: { position: 'QB', order: 3 } },
  wr: { team: 'NYJ', position: 'WR', depthChart: { position: 'LWR', order: 1 } },
};

/** Weeks 1-7. The third-stringer is active all but weeks 4 and 5, which he started with qb1 out. */
export const BACKUP_QB3 = {
  1: activeNoPlay(1),
  2: activeNoPlay(2),
  3: activeNoPlay(3),
  4: game(4, { points: 17, snaps: 62 }),
  5: game(5, { points: 13, snaps: 62 }),
  6: activeNoPlay(6),
  7: activeNoPlay(7),
};

/** The regular starter: out weeks 3-5, one of them an active week with no snap. */
export const STARTER_QB1 = {
  1: game(1),
  2: game(2),
  3: activeNoPlay(3),
  4: null,
  5: null,
  6: game(6),
  7: game(7),
};

/** A second quarterback who played every week. */
export const BACKUP_QB2 = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((week) => [week, game(week, { gs: 0, points: 2, snaps: 4 })]));

/** A receiver who played six weeks and was active without a snap in week 3. */
export const RECEIVER = {
  1: game(1),
  2: game(2),
  3: activeNoPlay(3),
  4: game(4),
  5: game(5),
  6: game(6),
  7: game(7),
};

/**
 * An inactive week, as observed 2026-10-24: a stat row for his team's game with
 * only the team snap counts and rank placeholders, and neither `gp` nor
 * `gms_active` (Sleeper omits zero-valued fields).
 */
export const inactiveNoPlay = (week, team = 'NYJ') => ({
  week,
  season: '2026',
  team,
  opponent: 'NE',
  game_id: `2026${String(week).padStart(2, '0')}0000000`,
  category: 'stat',
  stats: { tm_off_snp: 58, tm_def_snp: 65, tm_st_snp: 30, pos_rank_std: 999, pos_rank_half_ppr: 999, pos_rank_ppr: 999 },
});

/** A rookie whose only non-null week is an inactive stat row. */
export const ROOKIE_INACTIVE = { 1: null, 2: inactiveNoPlay(2), 3: null, 4: null, 5: null, 6: null, 7: null };

/** A regular starter who was inactive in week 3. */
export const STARTER_INACTIVE = {
  1: game(1),
  2: game(2),
  3: inactiveNoPlay(3),
  4: game(4),
  5: game(5),
  6: game(6),
  7: game(7),
};
