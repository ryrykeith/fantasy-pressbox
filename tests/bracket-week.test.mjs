import test from 'node:test';
import assert from 'node:assert/strict';

import { bracketWeek, roundName } from '../src/analysis/bracket.mjs';
import { normalizeBrackets, normalizeLeague, normalizeWeekRosters } from '../src/sleeper/normalize.mjs';
import {
  LEAGUE,
  LOSERS_BRACKET,
  PLAYOFF_WEEK_START,
  TEAMS,
  WINNERS_BRACKET,
  bracketsAfterRound1,
  week15Bundle,
  week15Matchups,
} from './fixtures/playoff-league.mjs';

/**
 * bracketWeek: one playoff week read off the brackets, for a made-up 12-team
 * league with a 6-team field (tests/fixtures/playoff-league.mjs).
 */

function week15(overrides = {}) {
  return bracketWeek({
    brackets: normalizeBrackets(week15Bundle()),
    league: LEAGUE,
    week: PLAYOFF_WEEK_START,
    teams: TEAMS,
    rosters: normalizeWeekRosters(week15Matchups()),
    ...overrides,
  });
}

const namesOf = (sides) => sides.map((side) => side.name);

test('playoff_round_type is normalized onto the league beside playoffTeams', () => {
  const league = normalizeLeague({ settings: { playoff_teams: 6, playoff_week_start: 15, playoff_round_type: 0 } });
  assert.equal(league.playoffRoundType, 0);
  assert.equal(normalizeLeague({ settings: {} }).playoffRoundType, null);
});

test('before the playoffs there is no bracket week, and the reason says so', () => {
  const result = week15({ week: PLAYOFF_WEEK_START - 1 });
  assert.match(result.unavailable, /Week 14 is before the playoffs, which start in week 15/);
  assert.equal('games' in result, false);
});

test('a round of more than one week is not guessed at', () => {
  const result = week15({ league: { ...LEAGUE, playoffRoundType: 1 } });
  assert.match(result.unavailable, /not one week each \(Sleeper's playoff_round_type is 1\)/);
  assert.match(week15({ league: { ...LEAGUE, playoffRoundType: null } }).unavailable, /does not report how many weeks/);
});

test('no saved bracket, or a week past the last round, has no bracket week', () => {
  assert.match(week15({ brackets: null }).unavailable, /No winners bracket was saved with week 15/);
  assert.match(week15({ week: PLAYOFF_WEEK_START + 3 }).unavailable, /after the last playoff round \(round 3\)/);
});

test('round 1 of a 6-team field: two winners-bracket elimination games with seeds', () => {
  const result = week15();
  assert.equal(result.round, 1);
  assert.equal(result.roundsTotal, 3);
  assert.equal(result.roundName, 'quarterfinal');
  const winners = result.games.filter((game) => game.bracket === 'winners');
  assert.deepEqual(
    winners.map((game) => game.teams.map((side) => side.seed)),
    [[3, 6], [4, 5]],
  );
  assert.deepEqual(namesOf(winners[0].teams), ['Bench Mob', 'Bye Week Blues']);
  for (const game of winners) {
    assert.deepEqual(game.stakes, { label: 'quarterfinal', decides: 'advance', eliminates: true });
  }
});

test('seeds 1 and 2 have byes, each naming the game its opponent comes from', () => {
  const byes = week15().byes.filter((bye) => bye.bracket === 'winners');
  assert.deepEqual(
    byes.map((bye) => [bye.name, bye.seed, bye.round, bye.label, bye.opponent.text]),
    [
      ['Rebuild Szn', 1, 2, 'semifinal', 'the winner of match 2 (Sunday Scaries vs Taco Tuesday)'],
      ['Punt Intended', 2, 2, 'semifinal', 'the winner of match 1 (Bench Mob vs Bye Week Blues)'],
    ],
  );
});

test("each winners game says whom its winner and its loser meet next", () => {
  const result = week15();
  const match1 = result.waiting.find((entry) => entry.bracket === 'winners' && entry.match === 1);
  assert.equal(match1.winner.label, 'semifinal');
  assert.equal(match1.winner.opponent.name, 'Punt Intended');
  assert.equal(match1.winner.opponent.seed, 2);
  assert.equal(match1.loser.label, 'fifth place');
  assert.equal(match1.loser.opponent.text, 'the loser of match 2 (Sunday Scaries vs Taco Tuesday)');
});

test('every bracket game is tied to its Sleeper matchup_id by its pair of rosters', () => {
  const ids = week15().games.map((game) => [game.bracket, game.match, game.matchupId]);
  assert.deepEqual(ids, [
    ['winners', 1, 3],
    ['winners', 2, 1],
    ['losers', 1, 4],
    ['losers', 2, 2],
  ]);
});

test('a bracket game with no matching matchup is kept and reported, not dropped', () => {
  const rosters = normalizeWeekRosters(week15Matchups()).map((roster) =>
    roster.rosterId === 1 ? { ...roster, pairingKey: null } : roster,
  );
  const result = week15({ rosters });
  const game = result.games.find((entry) => entry.bracket === 'winners' && entry.match === 1);
  assert.equal(game.matchupId, null);
  assert.ok(result.unknowns.some((line) => /Winners-bracket match 1 has no matching game in week 15/.test(line)));
  // The other half of that pairing is now a matchup in neither bracket.
  assert.ok(result.unknowns.some((line) => /Matchup 3 \(Bench Mob\) is in neither bracket/.test(line)));
});

test('losers-bracket games are reported with seeds from 7 on and stakes unknown', () => {
  const result = week15();
  const losers = result.games.filter((game) => game.bracket === 'losers');
  assert.deepEqual(
    losers.map((game) => game.teams.map((side) => side.seed)),
    [[7, 10], [8, 9]],
  );
  for (const game of losers) assert.equal(game.stakes, 'unknown');
  assert.ok(result.unknowns.some((line) => /What a losers-bracket game decides is not known/.test(line)));
});

test('losers-bracket byes name their next game without saying what it takes to reach it', () => {
  const result = week15();
  const byes = result.byes.filter((bye) => bye.bracket === 'losers');
  assert.deepEqual(
    byes.map((bye) => [bye.name, bye.seed, bye.opponent.text]),
    [
      ['Hail Mary Heroes', 12, 'one of Pick Six Appeal or The Waiver Wire (from losers match 1)'],
      ['Kickoff Kings', 11, 'one of Sack Lunch or Lowered Expectations (from losers match 2)'],
    ],
  );
  assert.equal('label' in byes[0], false);
  const routes = result.waiting.find((entry) => entry.bracket === 'losers' && entry.match === 1);
  assert.deepEqual(Object.keys(routes).sort(), ['bracket', 'l', 'match', 'w']);
});

test('which way the losers byes lean is recorded without a conclusion', () => {
  const line = week15().unknowns.find((entry) => /losers bracket's byes/.test(entry));
  assert.match(line, /seeds 11 and 12, the lowest 2 seeds in it/);
  assert.match(line, /does not settle whether its teams advance by winning or by losing/);
});

test('no line of the result calls the losers bracket a consolation or a toilet bowl', () => {
  const text = JSON.stringify(week15());
  assert.doesNotMatch(text, /consolation|toilet/i);
  assert.match(text, /\(p\)/);
});

test('round 1 has no eliminated team: every team plays or waits', () => {
  assert.deepEqual(week15().eliminated, []);
});

test('in the last round, the teams in no game are out', () => {
  // Round 2 played: winners 7 and 2 reached the final, 9 and 4 play for third,
  // 1 and 11 played for fifth and are done.
  const played = WINNERS_BRACKET.map((row) => ({ ...row }));
  Object.assign(played[0], { w: 9, l: 1 });
  Object.assign(played[1], { w: 4, l: 11 });
  Object.assign(played[2], { t2: 4, w: 7, l: 4 });
  Object.assign(played[3], { t2: 9, w: 2, l: 9 });
  Object.assign(played[4], { t1: 1, t2: 11, w: 1, l: 11 });
  Object.assign(played[5], { t1: 7, t2: 2 });
  Object.assign(played[6], { t1: 4, t2: 9 });
  const result = bracketWeek({
    brackets: normalizeBrackets({ winnersBracket: played, losersBracket: LOSERS_BRACKET }),
    league: LEAGUE,
    week: PLAYOFF_WEEK_START + 2,
    teams: TEAMS,
    rosters: [
      { rosterId: 7, pairingKey: 1 },
      { rosterId: 2, pairingKey: 1 },
      { rosterId: 4, pairingKey: 2 },
      { rosterId: 9, pairingKey: 2 },
    ],
  });
  assert.equal(result.roundName, 'final');
  const [final, third] = result.games.filter((game) => game.bracket === 'winners');
  assert.deepEqual(final.stakes, { label: 'championship', decides: 'place', place: 1, eliminates: false });
  assert.equal(third.stakes.label, 'third place');
  assert.ok(namesOf(result.eliminated).includes('Bye Week Blues'));
  assert.ok(namesOf(result.eliminated).includes('Taco Tuesday'));
  assert.equal(namesOf(result.eliminated).includes('Rebuild Szn'), false);
});

test('round 2 with slots Sleeper has not filled: those teams are undecided, never out', () => {
  const { winners, losers } = bracketsAfterRound1({ filled: false });
  const result = bracketWeek({
    brackets: normalizeBrackets({ winnersBracket: winners, losersBracket: losers }),
    league: LEAGUE,
    week: PLAYOFF_WEEK_START + 1,
    teams: TEAMS,
    rosters: [],
  });
  assert.deepEqual(result.eliminated, []);
  assert.deepEqual(namesOf(result.undecided).sort(), [
    'Bench Mob', 'Bye Week Blues', 'Lowered Expectations', 'Pick Six Appeal', 'Sack Lunch', 'Sunday Scaries',
    'Taco Tuesday', 'The Waiver Wire',
  ]);
  assert.ok(result.unknowns.some((line) => /has not filled the next game for .*Bench Mob.*reported as undecided/.test(line)));
  // The byes' teams are in half-filled games, so they play.
  assert.equal(namesOf(result.undecided).includes('Rebuild Szn'), false);
});

test('round 2 with every slot filled has nobody undecided and nobody out', () => {
  const { winners, losers } = bracketsAfterRound1({ filled: true });
  const result = bracketWeek({
    brackets: normalizeBrackets({ winnersBracket: winners, losersBracket: losers }),
    league: LEAGUE,
    week: PLAYOFF_WEEK_START + 1,
    teams: TEAMS,
    rosters: [],
  });
  assert.deepEqual(result.eliminated, []);
  assert.deepEqual(result.undecided, []);
});

test('seeds are withheld when the records count playoff games', () => {
  const teams = TEAMS.map((team) => ({ ...team, record: { ...team.record, wins: team.record.wins + 1 } }));
  const result = week15({ teams });
  assert.ok(result.games.every((game) => game.teams.every((side) => side.seed === null)));
  assert.ok(result.unknowns.some((line) => /more than the 14 regular-season games/.test(line)));
});

test("seeds are withheld when the standings put a team in the other bracket than Sleeper's", () => {
  // Swap seed 6 and seed 7's records: the standings now seed Pick Six Appeal in.
  const teams = TEAMS.map((team) =>
    team.rosterId === 1 ? { ...team, record: { wins: 7, losses: 7, ties: 0 }, seasonPointsFor: 1600 }
      : team.rosterId === 5 ? { ...team, record: { wins: 8, losses: 6, ties: 0 } } : team,
  );
  const result = week15({ teams });
  assert.equal(result.games[0].teams[0].seed, null);
  assert.ok(result.unknowns.some((line) => /other bracket than Sleeper's bracket does/.test(line)));
});

test('roundName counts back from the last round', () => {
  assert.equal(roundName(3, 3), 'final');
  assert.equal(roundName(2, 3), 'semifinal');
  assert.equal(roundName(1, 3), 'quarterfinal');
  assert.equal(roundName(1, 4), 'round 1');
});

test('the fixture brackets are the 7-row, 3-round shape observed', () => {
  assert.equal(WINNERS_BRACKET.length, 7);
  assert.equal(LOSERS_BRACKET.length, 7);
});
