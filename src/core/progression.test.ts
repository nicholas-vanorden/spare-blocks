import { expect, test } from 'vitest';
import {
  countCoins,
  formatProgress,
  isCompleted,
  mergeProgress,
  NO_PROGRESS,
  readProgress,
  solvePublishedLevel,
  winCoreLevel,
  type Progress,
} from './progression.ts';

const LEVEL = { id: 'a', fewestMoves: 8 };

/** The progress after winning levels, each in some number of moves. */
const after = (...wins: [level: { id: string; fewestMoves?: number }, moves: number][]): Progress =>
  wins.reduce((progress, [level, moves]) => winCoreLevel(progress, level, moves).progress, NO_PROGRESS);

const coins = (progress: Progress, id: string) => [...(progress.coreLevels.get(id)?.coins ?? [])];

test('completing a level earns its completion coin', () => {
  const { progress, coins: won } = winCoreLevel(NO_PROGRESS, LEVEL, 9);
  expect(coins(progress, 'a')).toEqual(['completion']);
  expect([...won.new]).toEqual(['completion']);
});

test('completing a level in the fewest moves earns both coins at once', () => {
  const { progress, coins: won } = winCoreLevel(NO_PROGRESS, LEVEL, 8);
  expect(coins(progress, 'a')).toEqual(['completion', 'fewest-moves']);
  expect([...won.new]).toEqual(['completion', 'fewest-moves']);
});

test('a later win can add the coin that is missing', () => {
  const { progress, coins: won } = winCoreLevel(after([LEVEL, 12]), LEVEL, 8);
  expect(coins(progress, 'a')).toEqual(['completion', 'fewest-moves']);
  expect([...won.new]).toEqual(['fewest-moves']);
  expect([...won.earned]).toEqual(['completion', 'fewest-moves']);
});

test('a worse win later loses nothing', () => {
  const { progress, coins: won } = winCoreLevel(after([LEVEL, 8]), LEVEL, 20);
  expect(progress).toEqual(after([LEVEL, 8]));
  expect([...won.new]).toEqual([]);
});

test('a coin is kept when the level changes so that fewer moves are possible', () => {
  expect(coins(after([LEVEL, 8], [{ id: 'a', fewestMoves: 6 }, 8]), 'a')).toEqual(['completion', 'fewest-moves']);
});

test('a win remembers the fewest moves used so far', () => {
  expect(after([LEVEL, 12], [LEVEL, 10], [LEVEL, 11]).coreLevels.get('a')?.fewestMovesUsed).toBe(10);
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
  ['progress in both kinds of level', solvePublishedLevel(after([LEVEL, 8], [{ id: 'b', fewestMoves: 5 }, 7]), 'online')],
  ['a level with an unusual ID', solvePublishedLevel(after([{ id: '__proto__', fewestMoves: 8 }, 8]), '__proto__')],
])('%s is the same after saving and reading it', (_, progress) => {
  expect(readProgress(formatProgress(progress))).toEqual(progress);
});

test('saved progress has a version, so that a later format can be told apart', () => {
  expect(JSON.parse(formatProgress(after([LEVEL, 8])))).toEqual({
    version: 1,
    coreLevels: { a: { coins: ['completion', 'fewest-moves'], fewestMovesUsed: 8 } },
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
      good: { coins: ['completion', 'shiny', 'fewest-moves', 'completion'], fewestMovesUsed: 8 },
      noMoves: { coins: ['completion'] },
      badMoves: { coins: ['completion'], fewestMovesUsed: -3 },
      noCoins: { coins: [], fewestMovesUsed: 8 },
      badCoins: { coins: 'completion', fewestMovesUsed: 8 },
      nothing: null,
    },
    solvedPublished: ['online', 7, null],
  };
  const progress = readProgress(JSON.stringify(saved));
  expect([...progress.coreLevels]).toEqual([
    ['good', { coins: new Set(['completion', 'fewest-moves']), fewestMovesUsed: 8 }],
    ['noMoves', { coins: new Set(['completion']), fewestMovesUsed: undefined }],
    ['badMoves', { coins: new Set(['completion']), fewestMovesUsed: undefined }],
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

test('merging keeps a move count that only one side has', () => {
  const unknown = readProgress('{"version":1,"coreLevels":{"a":{"coins":["fewest-moves"]}}}');
  const merged = { coins: new Set(['completion', 'fewest-moves']), fewestMovesUsed: 12 };
  expect(mergeProgress(unknown, after([LEVEL, 12])).coreLevels.get('a')).toEqual(merged);
  expect(mergeProgress(after([LEVEL, 12]), unknown).coreLevels.get('a')).toEqual(merged);
});
