import { expect, test } from 'vitest';
import {
  coinsEarned,
  countCoins,
  describeLock,
  firstToPlay,
  formatProgress,
  formatTime,
  hintsLeft,
  isCompleted,
  levelLock,
  listPages,
  makeMove,
  mergeProgress,
  NEW_ATTEMPT,
  NO_PROGRESS,
  pageLock,
  pageToShow,
  pageOf,
  pause,
  readProgress,
  resume,
  secondsLeft,
  shouldWarnBeforeHint,
  solvePublishedLevel,
  takeHint,
  timeUsed,
  undoMove,
  whatFollows,
  whatFollowsPublished,
  winCoreLevel,
  type Coin,
  type Page,
  type Progress,
} from './progression.ts';
import type { Hint } from './solver.ts';

const LEVEL = { id: 'a', timeLimit: 30, fewestMoves: 8 };
/** A time, in milliseconds, that is over the limit of every level here. */
const SLOW = 99_000;

/** The progress after winning levels, each in some number of moves and some time. */
const after = (...wins: [level: { id: string; timeLimit?: number; fewestMoves?: number }, moves: number, time?: number][]): Progress =>
  wins.reduce((progress, [level, moves, time = SLOW]) => winCoreLevel(progress, level, { moves, time, hinted: false }).progress, NO_PROGRESS);

const coins = (progress: Progress, id: string) => [...(progress.coreLevels.get(id)?.coins ?? [])];

test('completing a level earns its completion coin', () => {
  const { progress, coins: won } = winCoreLevel(NO_PROGRESS, LEVEL, { moves: 9, time: SLOW, hinted: false });
  expect(coins(progress, 'a')).toEqual(['completion']);
  expect([...won.new]).toEqual(['completion']);
});

test('completing a level in the fewest moves earns that coin too', () => {
  const { progress, coins: won } = winCoreLevel(NO_PROGRESS, LEVEL, { moves: 8, time: SLOW, hinted: false });
  expect(coins(progress, 'a')).toEqual(['completion', 'fewest-moves']);
  expect([...won.new]).toEqual(['completion', 'fewest-moves']);
});

test.each([
  ['well within', 12_345, true],
  ['in exactly', 30_000, true],
  ['just over', 30_001, false],
])('completing a level %s its time limit', (_, time, earned) => {
  const { progress, coins: won } = winCoreLevel(NO_PROGRESS, LEVEL, { moves: 9, time, hinted: false });
  expect(coins(progress, 'a')).toEqual(earned ? ['completion', 'time'] : ['completion']);
  expect(won.new.has('time')).toBe(earned);
});

test('one win can earn all three coins', () => {
  expect(coins(after([LEVEL, 8, 20_000]), 'a')).toEqual(['completion', 'time', 'fewest-moves']);
});

test('coins earned in different wins add up', () => {
  const progress = after([LEVEL, 12, 20_000], [LEVEL, 8, 40_000]);
  expect(coins(progress, 'a').sort()).toEqual(['completion', 'fewest-moves', 'time']);
  expect(countCoins(progress)).toBe(3);
});

test('a later win can add the coin that is missing', () => {
  const { progress, coins: won } = winCoreLevel(after([LEVEL, 12]), LEVEL, { moves: 8, time: SLOW, hinted: false });
  expect(coins(progress, 'a')).toEqual(['completion', 'fewest-moves']);
  expect([...won.new]).toEqual(['fewest-moves']);
  expect([...won.earned]).toEqual(['completion', 'fewest-moves']);
});

test('a worse win later loses nothing', () => {
  const { progress, coins: won } = winCoreLevel(after([LEVEL, 8]), LEVEL, { moves: 20, time: SLOW, hinted: false });
  expect(progress).toEqual(after([LEVEL, 8]));
  expect([...won.new]).toEqual([]);
});

test('a coin is kept when the level changes so that fewer moves are possible', () => {
  expect(coins(after([LEVEL, 8], [{ id: 'a', fewestMoves: 6 }, 8]), 'a')).toEqual(['completion', 'fewest-moves']);
});

test('a win remembers the fewest moves used so far', () => {
  expect(after([LEVEL, 12], [LEVEL, 10], [LEVEL, 11]).coreLevels.get('a')?.fewestMovesUsed).toBe(10);
});

test('a win with a hint earns only the completion coin, and no bests', () => {
  const { progress, coins: won } = winCoreLevel(NO_PROGRESS, LEVEL, { moves: 8, time: 20_000, hinted: true });
  expect(progress.coreLevels.get('a')).toEqual({ coins: new Set(['completion']), bestTime: undefined, fewestMovesUsed: undefined });
  expect([...won.new]).toEqual(['completion']);
});

test('a win with a hint changes nothing earned or saved before', () => {
  const before = after([LEVEL, 12, 40_000]);
  expect(winCoreLevel(before, LEVEL, { moves: 8, time: 20_000, hinted: true }).progress).toEqual(before);
});

test('the coins earned in a level are known, even if there are none', () => {
  expect(coinsEarned(after([LEVEL, 8]), 'a')).toEqual(new Set(['completion', 'fewest-moves']));
  expect(coinsEarned(after([LEVEL, 8]), 'b')).toEqual(new Set());
});

test('a win remembers the best time so far', () => {
  expect(after([LEVEL, 8, 45_000], [LEVEL, 9, 31_000], [LEVEL, 8, 38_000]).coreLevels.get('a')?.bestTime).toBe(31_000);
});

test('a core level is completed once it has its completion coin', () => {
  expect(isCompleted(after([LEVEL, 12]), 'a')).toBe(true);
  expect(isCompleted(after([LEVEL, 12]), 'b')).toBe(false);
  expect(isCompleted(solvePublishedLevel(NO_PROGRESS, 'b'), 'b')).toBe(false);
});

test('the total counts every coin in every level', () => {
  expect(countCoins(NO_PROGRESS)).toBe(0);
  expect(countCoins(after([LEVEL, 8], [{ id: 'b', fewestMoves: 5 }, 7], [LEVEL, 8]))).toBe(3);
});

test('a published level is remembered as solved, and earns no coins', () => {
  const progress = solvePublishedLevel(after([LEVEL, 8]), 'online');
  expect([...progress.solvedPublished]).toEqual(['online']);
  expect(progress.coreLevels).toEqual(after([LEVEL, 8]).coreLevels);
  expect(countCoins(progress)).toBe(2);
});

test.each<[string, Progress]>([
  ['no progress', NO_PROGRESS],
  ['progress in both kinds of level', solvePublishedLevel(after([LEVEL, 8, 20_000], [{ id: 'b', fewestMoves: 5 }, 7]), 'online')],
  ['a level with an unusual ID', solvePublishedLevel(after([{ id: '__proto__', fewestMoves: 8 }, 8]), '__proto__')],
])('%s is the same after saving and reading it', (_, progress) => {
  expect(readProgress(formatProgress(progress))).toEqual(progress);
});

test('saved progress has a version, so that a later format can be told apart', () => {
  expect(JSON.parse(formatProgress(after([LEVEL, 8, 20_000])))).toEqual({
    version: 1,
    coreLevels: { a: { coins: ['completion', 'time', 'fewest-moves'], bestTime: 20_000, fewestMovesUsed: 8 } },
    solvedPublished: [],
  });
});

test.each([
  ['nothing saved', null],
  ['text that is not JSON', '{'],
  ['something that is not an object', '["a"]'],
  ['null', 'null'],
  ['no version', '{"coreLevels":{"a":{"coins":["completion"],"fewestMovesUsed":9}}}'],
  ['another version', '{"version":2,"coreLevels":{"a":{"coins":["completion"],"fewestMovesUsed":9}}}'],
  ['parts of the wrong type', '{"version":1,"coreLevels":[],"solvedPublished":"online"}'],
])('%s reads as no progress', (_, text) => {
  expect(readProgress(text)).toEqual(NO_PROGRESS);
});

test('the parts of saved progress that can be used are kept', () => {
  const saved = {
    version: 1,
    coreLevels: {
      good: { coins: ['completion', 'shiny', 'time', 'completion'], bestTime: 0, fewestMovesUsed: 8 },
      noBests: { coins: ['completion'] },
      badBests: { coins: ['completion'], bestTime: -1, fewestMovesUsed: -3 },
      wrongTypes: { coins: ['completion'], bestTime: '20', fewestMovesUsed: [8] },
      noCoins: { coins: [], fewestMovesUsed: 8 },
      badCoins: { coins: 'completion', fewestMovesUsed: 8 },
      nothing: null,
    },
    solvedPublished: ['online', 7, null],
  };
  const progress = readProgress(JSON.stringify(saved));
  expect([...progress.coreLevels]).toEqual([
    ['good', { coins: new Set(['completion', 'time']), bestTime: 0, fewestMovesUsed: 8 }],
    ['noBests', { coins: new Set(['completion']), bestTime: undefined, fewestMovesUsed: undefined }],
    ['badBests', { coins: new Set(['completion']), bestTime: undefined, fewestMovesUsed: undefined }],
    ['wrongTypes', { coins: new Set(['completion']), bestTime: undefined, fewestMovesUsed: undefined }],
  ]);
  expect([...progress.solvedPublished]).toEqual(['online']);
});

test('merging keeps the coins and the fewer moves of both sides', () => {
  const one = solvePublishedLevel(after([LEVEL, 12], [{ id: 'b', fewestMoves: 5 }, 5]), 'online-1');
  const other = solvePublishedLevel(after([LEVEL, 8], [{ id: 'c', fewestMoves: 5 }, 9]), 'online-2');
  const both = solvePublishedLevel(
    solvePublishedLevel(after([LEVEL, 8], [{ id: 'b', fewestMoves: 5 }, 5], [{ id: 'c', fewestMoves: 5 }, 9]), 'online-1'),
    'online-2',
  );
  expect(mergeProgress(one, other)).toEqual(both);
  expect(mergeProgress(other, one)).toEqual(both);
});

test('merging keeps the better time and the fewer moves, even from different sides', () => {
  const quick = after([LEVEL, 12, 20_000]);
  const short = after([LEVEL, 8, 40_000]);
  const best = { coins: new Set(['completion', 'time', 'fewest-moves']), bestTime: 20_000, fewestMovesUsed: 8 };
  expect(mergeProgress(quick, short).coreLevels.get('a')).toEqual(best);
  expect(mergeProgress(short, quick).coreLevels.get('a')).toEqual(best);
});

test('merging keeps a best time and a move count that only one side has', () => {
  const unknown = readProgress('{"version":1,"coreLevels":{"a":{"coins":["fewest-moves"]}}}');
  const merged = { coins: new Set(['completion', 'fewest-moves']), bestTime: SLOW, fewestMovesUsed: 12 };
  expect(mergeProgress(unknown, after([LEVEL, 12])).coreLevels.get('a')).toEqual(merged);
  expect(mergeProgress(after([LEVEL, 12]), unknown).coreLevels.get('a')).toEqual(merged);
});

test('the time starts with the first move', () => {
  expect(timeUsed(NEW_ATTEMPT, 5_000)).toBe(0);
  const attempt = makeMove(NEW_ATTEMPT, 5_000, false);
  expect(timeUsed(attempt, 5_000)).toBe(0);
  expect(timeUsed(attempt, 7_500)).toBe(2_500);
});

test('later moves don’t restart the time', () => {
  const attempt = makeMove(makeMove(NEW_ATTEMPT, 1_000, false), 4_000, false);
  expect(timeUsed(attempt, 6_000)).toBe(5_000);
});

test('the time stops with the winning move', () => {
  const attempt = makeMove(makeMove(NEW_ATTEMPT, 1_000, false), 4_000, true);
  expect(timeUsed(attempt, 60_000)).toBe(3_000);
});

test('undoing gives back no time', () => {
  const attempt = undoMove(makeMove(NEW_ATTEMPT, 1_000, false), 3_000);
  expect(timeUsed(attempt, 6_000)).toBe(5_000);
});

test('undoing a win resumes the time from where it stopped', () => {
  const won = makeMove(makeMove(NEW_ATTEMPT, 1_000, false), 4_000, true);
  const attempt = undoMove(won, 50_000);
  expect(timeUsed(attempt, 50_000)).toBe(3_000);
  expect(timeUsed(makeMove(attempt, 52_000, true), 90_000)).toBe(5_000);
});

test('no time passes during a pause', () => {
  const paused = pause(makeMove(NEW_ATTEMPT, 1_000, false), 3_000);
  expect(timeUsed(paused, 40_000)).toBe(2_000);
  expect(timeUsed(resume(paused, 40_000), 41_000)).toBe(3_000);
});

test('pausing or resuming twice makes no difference', () => {
  const paused = pause(pause(makeMove(NEW_ATTEMPT, 1_000, false), 3_000), 8_000);
  expect(timeUsed(resume(resume(paused, 10_000), 11_000), 12_000)).toBe(4_000);
});

test('a pause before the first move doesn’t start the time', () => {
  const attempt = resume(pause(NEW_ATTEMPT, 1_000), 2_000);
  expect(timeUsed(attempt, 9_000)).toBe(0);
});

test('a pause after a win doesn’t resume the time', () => {
  const won = makeMove(makeMove(NEW_ATTEMPT, 1_000, false), 4_000, true);
  expect(timeUsed(resume(pause(won, 5_000), 6_000), 9_000)).toBe(3_000);
});

test('a move that was still waiting when the pause began doesn’t end the pause', () => {
  const attempt = makeMove(pause(NEW_ATTEMPT, 1_000), 1_200, false);
  expect(timeUsed(attempt, 9_000)).toBe(0);
  expect(timeUsed(resume(attempt, 9_000), 9_500)).toBe(500);
});

test.each([
  [0, 30],
  [1, 30],
  [1_000, 29],
  [29_999, 1],
  [30_000, 0],
  [95_000, 0],
])('after %i ms of a 30 second limit, %i seconds are left', (time, seconds) => {
  expect(secondsLeft(30, time)).toBe(seconds);
});

test.each([
  [0, '0:00'],
  [9, '0:09'],
  [60, '1:00'],
  [125, '2:05'],
])('%i seconds are shown as %s', (seconds, text) => {
  expect(formatTime(seconds)).toBe(text);
});

const MOVE_HINT: Hint = { type: 'move', move: 'R', movesLeft: 3 };

test.each<[string, Hint, number]>([
  ['a move', MOVE_HINT, 4],
  ['a number of moves to undo', { type: 'undo', moves: 2, exact: true }, 4],
  ['that the level can’t be solved', { type: 'unsolvable' }, 4],
  ['no hint available', { type: 'unknown' }, 5],
])('after the answer is %s', (_, hint, left) => {
  expect(hintsLeft(takeHint(NEW_ATTEMPT, hint))).toBe(left);
});

test('asking again without having moved doesn’t use up a hint', () => {
  const attempt = takeHint(NEW_ATTEMPT, MOVE_HINT);
  expect(attempt.hint).toEqual(MOVE_HINT);
  expect(hintsLeft(takeHint(attempt, MOVE_HINT))).toBe(4);
});

test('a hint is only for the position it was given in', () => {
  const hinted = takeHint(NEW_ATTEMPT, MOVE_HINT);
  expect(makeMove(hinted, 1_000, false).hint).toBeUndefined();
  expect(undoMove(hinted, 1_000).hint).toBeUndefined();
  expect(pause(hinted, 1_000).hint).toEqual(MOVE_HINT);
});

test('a hint after each move uses up all five, and undoing gives none back', () => {
  let attempt = NEW_ATTEMPT;
  for (const left of [4, 3, 2, 1, 0]) {
    attempt = makeMove(takeHint(attempt, MOVE_HINT), 1_000, false);
    expect(hintsLeft(attempt)).toBe(left);
  }
  expect(hintsLeft(undoMove(attempt, 2_000))).toBe(0);
  expect(hintsLeft(takeHint(attempt, MOVE_HINT))).toBe(0);
});

test.each<[string, Coin[], boolean]>([
  ['no coins', [], true],
  ['only the completion coin', ['completion'], true],
  ['no coin for time', ['completion', 'fewest-moves'], true],
  ['no coin for the fewest moves', ['completion', 'time'], true],
  ['every coin', ['completion', 'time', 'fewest-moves'], false],
])('with %s, whether the first hint needs a warning', (_, earned, warn) => {
  expect(shouldWarnBeforeHint(NEW_ATTEMPT, new Set(earned))).toBe(warn);
});

test('only the first hint of an attempt needs a warning', () => {
  const none = new Set<Coin>();
  expect(shouldWarnBeforeHint(takeHint(NEW_ATTEMPT, { type: 'unknown' }), none)).toBe(true);
  expect(shouldWarnBeforeHint(undoMove(makeMove(takeHint(NEW_ATTEMPT, MOVE_HINT), 1_000, false), 2_000), none)).toBe(false);
});

/** The IDs of 24 core levels: level 1 is `1`, and so on. */
const IDS = Array.from({ length: 24 }, (_, i) => `${i + 1}`);

/** Progress with this many coins in each level, by the level's number. */
const withCoins = (coins: Record<number, number>): Progress => ({
  ...NO_PROGRESS,
  coreLevels: new Map(
    Object.entries(coins).map(([id, count]) => [
      id,
      { coins: new Set((['completion', 'time', 'fewest-moves'] as const).slice(0, count)), bestTime: undefined, fewestMovesUsed: undefined },
    ]),
  ),
});

/** Progress with the same number of coins in each of the first 12 levels. */
const firstPage = (count: number) => withCoins(Object.fromEntries(IDS.slice(0, 12).map((id) => [id, count])));

/** What the level with this number says when it is locked, if it is. */
function lockText(progress: Progress, number: number, ids: readonly (string | undefined)[] = IDS): string | undefined {
  const lock = levelLock(progress, ids, number - 1);
  return lock && describeLock(lock);
}

/** The IDs, with these levels unavailable. */
const without = (...numbers: number[]) => IDS.map((id, i) => (numbers.includes(i + 1) ? undefined : id));

test('at first, only the first level is open', () => {
  expect(lockText(NO_PROGRESS, 1)).toBeUndefined();
  expect(lockText(NO_PROGRESS, 2)).toBe('Earn a coin in level 1 to unlock this level.');
  expect(lockText(NO_PROGRESS, 5)).toBe('Earn a coin in level 4 to unlock this level.');
});

test('one coin in a level opens the next one only', () => {
  expect(lockText(withCoins({ 1: 1 }), 2)).toBeUndefined();
  expect(lockText(withCoins({ 1: 3 }), 3)).toBe('Earn a coin in level 2 to unlock this level.');
});

test('an unavailable level is passed over', () => {
  expect(lockText(withCoins({ 3: 1 }), 5, without(4))).toBeUndefined();
  expect(lockText(NO_PROGRESS, 5, without(3, 4))).toBe('Earn a coin in level 2 to unlock this level.');
  expect(lockText(NO_PROGRESS, 3, without(1, 2))).toBeUndefined();
});

test('a level with a coin is open, whatever comes before it', () => {
  expect(lockText(withCoins({ 7: 1 }), 7)).toBeUndefined();
  expect(lockText(withCoins({ 20: 1 }), 20)).toBeUndefined();
});

test('the second page needs 24 coins', () => {
  const progress = mergeProgress(firstPage(1), withCoins({ 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 2 })); // 23 coins.
  expect(countCoins(progress)).toBe(23);
  expect(lockText(progress, 13)).toBe('Earn 24 coins to unlock these levels. You have 23.');
  expect(lockText(withCoins({ 1: 1 }), 24)).toBe('Earn 24 coins to unlock these levels. You have 1.');
  expect(lockText(firstPage(2), 13)).toBeUndefined();
  expect(lockText(firstPage(2), 14)).toBe('Earn a coin in level 13 to unlock this level.');
});

test('level 13 also needs a coin in level 12', () => {
  const progress = withCoins({ 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 3, 7: 3, 8: 3 });
  expect(lockText(progress, 13)).toBe('Earn a coin in level 12 to unlock this level.');
});

test('only pages after the first can be locked', () => {
  expect(pageLock(NO_PROGRESS, 0)).toBeUndefined();
  expect(pageLock(NO_PROGRESS, 1)).toBeDefined();
  expect(pageLock(firstPage(2), 1)).toBeUndefined();
});

test('a page has 12 levels', () => {
  expect([1, 12, 13, 24].map((number) => pageOf(number - 1))).toEqual([0, 0, 1, 1]);
});

test.each<[string, Progress, readonly (string | undefined)[], number | undefined]>([
  ['the first level, at first', NO_PROGRESS, IDS, 1],
  ['the first level that loaded', NO_PROGRESS, without(1, 2), 3],
  ['the level after the last one completed', withCoins({ 1: 1, 2: 1 }), IDS, 3],
  ['a level that was passed over', withCoins({ 1: 1, 3: 1 }), IDS, 2],
  ['the second page once it is open', firstPage(2), IDS, 13],
  ['no level, if the rest are locked', firstPage(1), IDS, undefined],
  ['no level, if all are completed', firstPage(1), IDS.slice(0, 12), undefined],
  ['no level, if none loaded', NO_PROGRESS, [undefined, undefined], undefined],
])('the game opens on %s', (_, progress, ids, number) => {
  expect(firstToPlay(progress, ids)).toBe(number === undefined ? undefined : number - 1);
});

test.each<[string, Progress, number, readonly (string | undefined)[], ReturnType<typeof whatFollows>]>([
  ['the next level', withCoins({ 1: 1 }), 1, IDS, { type: 'level', index: 1 }],
  ['the next level that loaded', withCoins({ 1: 1 }), 1, without(2, 3), { type: 'level', index: 3 }],
  ['the second page once it is open', firstPage(2), 12, IDS, { type: 'level', index: 12 }],
  ['the locked second page', firstPage(1), 12, IDS, { type: 'levels', page: { kind: 'core', index: 1 } }],
  ['the last level’s own page', firstPage(2), 24, IDS, { type: 'levels', page: { kind: 'core', index: 1 } }],
  ['the last level’s own page, if later ones are unavailable', firstPage(1), 11, without(12).slice(0, 12), { type: 'levels', page: { kind: 'core', index: 0 } }],
])('a win is followed by %s', (_, progress, number, ids, expected) => {
  expect(whatFollows(progress, ids, number - 1)).toEqual(expected);
});

test.each<[string, number, readonly (string | undefined)[], ReturnType<typeof whatFollowsPublished>]>([
  ['the next one', 1, IDS, { type: 'level', index: 1 }],
  ['the next one that loaded', 1, without(2, 3), { type: 'level', index: 3 }],
  ['the next one on a later page, however few coins the player has', 12, IDS, { type: 'level', index: 12 }],
  ['its own page, if it is the last', 24, IDS, { type: 'levels', page: { kind: 'published', index: 1 } }],
  ['its own page, if later ones are unavailable', 12, without(13).slice(0, 13), { type: 'levels', page: { kind: 'published', index: 0 } }],
])('a win in a published level is followed by %s', (_, number, ids, expected) => {
  expect(whatFollowsPublished(ids, number - 1)).toEqual(expected);
});

test.each([
  ['only core levels', 10, 0, ['core 0']],
  ['a page of each', 12, 1, ['core 0', 'published 0']],
  ['several pages of each', 24, 13, ['core 0', 'core 1', 'published 0', 'published 1']],
  ['only published levels', 0, 12, ['published 0']],
])('the published levels have their own pages after the core ones: %s', (_, core, published, expected) => {
  expect(listPages(core, published).map(({ kind, index }) => `${kind} ${index}`)).toEqual(expected);
});

test.each<[string, number, number, Page, Page | undefined]>([
  ['the chosen page', 24, 13, { kind: 'published', index: 1 }, { kind: 'published', index: 1 }],
  ['the last page of its kind, if there are fewer now', 12, 5, { kind: 'published', index: 1 }, { kind: 'published', index: 0 }],
  ['the first page, if there are none of its kind', 24, 0, { kind: 'published', index: 1 }, { kind: 'core', index: 0 }],
  ['no page, if there are no levels', 0, 0, { kind: 'core', index: 0 }, undefined],
])('the Levels screen shows %s', (_, core, published, chosen, expected) => {
  expect(pageToShow(listPages(core, published), chosen)).toEqual(expected);
});
