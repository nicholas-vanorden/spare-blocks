import { expect, test } from 'vitest';
import { positionKey, type Level, type Position, type Tile } from './level.ts';
import { initialState, move, type Block, type Direction, type GameEvent, type State } from './rules.ts';

/** A `size` by `size` board of plain tiles, with the start in the middle and the goal in the bottom right corner. */
function board({
  size = 9,
  blocks = 1,
  startLength = 2,
  goalLength = 2,
  empty = [] as Position[],
  looseCubes = [] as Position[],
} = {}): Level {
  const middle = Math.floor(size / 2);
  const tiles = new Map<string, Tile>();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) tiles.set(positionKey(x, y), { x, y, type: 'plain' });
  tiles.set(positionKey(middle, middle), { x: middle, y: middle, type: 'start' });
  tiles.set(positionKey(size - 1, size - 1), { x: size - 1, y: size - 1, type: 'goal', length: goalLength });
  for (const { x, y } of empty) tiles.delete(positionKey(x, y));
  return {
    id: 'board', name: 'Board', tip: 'Roll.', blocks, startLength, width: size, height: size,
    start: { x: middle, y: middle }, tiles, looseCubes,
  };
}

function play(level: Level, moves: string) {
  let state = initialState(level);
  let events: readonly GameEvent[] = [];
  for (const direction of moves) {
    const result = move(level, state, direction as Direction);
    if (!result) throw new Error(`${direction} was refused`);
    ({ state, events } = result);
  }
  return { state, events };
}

test('the first block stands on the start', () => {
  expect(initialState(board({ blocks: 3 }))).toEqual<State>({
    block: { x: 4, y: 4, orientation: 'standing', length: 2 },
    blocksLeft: 3,
    looseCubes: [],
    status: 'playing',
  });
});

test('the first block has the starting length of the level', () => {
  expect(initialState(board({ startLength: 3 })).block?.length).toBe(3);
});

// The start is at 4, 4. A lying block's position is its lowest x and y.
test.each<[string, number, Block]>([
  ['R', 2, { x: 5, y: 4, orientation: 'x', length: 2 }],
  ['L', 2, { x: 2, y: 4, orientation: 'x', length: 2 }],
  ['D', 2, { x: 4, y: 5, orientation: 'y', length: 2 }],
  ['U', 2, { x: 4, y: 2, orientation: 'y', length: 2 }],
  ['RR', 2, { x: 7, y: 4, orientation: 'standing', length: 2 }],
  ['LL', 2, { x: 1, y: 4, orientation: 'standing', length: 2 }],
  ['DD', 2, { x: 4, y: 7, orientation: 'standing', length: 2 }],
  ['UU', 2, { x: 4, y: 1, orientation: 'standing', length: 2 }],
  ['RD', 2, { x: 5, y: 5, orientation: 'x', length: 2 }],
  ['RU', 2, { x: 5, y: 3, orientation: 'x', length: 2 }],
  ['DR', 2, { x: 5, y: 5, orientation: 'y', length: 2 }],
  ['DL', 2, { x: 3, y: 5, orientation: 'y', length: 2 }],
  ['U', 3, { x: 4, y: 1, orientation: 'y', length: 3 }],
  ['LL', 3, { x: 0, y: 4, orientation: 'standing', length: 3 }],
  ['R', 1, { x: 5, y: 4, orientation: 'standing', length: 1 }],
  ['RU', 1, { x: 5, y: 3, orientation: 'standing', length: 1 }],
])('rolling %s with a length of %i', (moves, startLength, expected) => {
  const { state, events } = play(board({ startLength }), moves);
  expect(state).toEqual({ block: expected, blocksLeft: 1, looseCubes: [], status: 'playing' });
  expect(events).toEqual([]);
});

const corner = (length: number): Partial<State> => ({
  block: { x: 8, y: 8, orientation: 'standing', length },
});

test('standing a block of the right length on the goal wins', () => {
  const { state, events } = play(board({ size: 7 }), 'RRDD'); // From 3, 3 to 6, 6.
  const block: Block = { x: 6, y: 6, orientation: 'standing', length: 2 };
  expect(state).toEqual({ block, blocksLeft: 1, looseCubes: [], status: 'won' });
  expect(events).toEqual([{ type: 'won', block }]);
});

test('a block of the wrong length can stand on the goal without winning', () => {
  const { state, events } = play(board({ startLength: 3 }), 'RRDD'); // From 4, 4 to 8, 8.
  expect(state).toMatchObject({ ...corner(3), status: 'playing' });
  expect(events).toEqual([]);
});

test('lying across the goal does not win', () => {
  const { state } = play(board({ size: 5, startLength: 1, goalLength: 2 }), 'RRDD');
  expect(state.status).toBe('playing');
  expect(play(board({ size: 5 }), 'DRR').state).toMatchObject({
    block: { x: 4, y: 3, orientation: 'y' }, // Covers the goal at 4, 4.
    status: 'playing',
  });
});

test('no move is possible after winning', () => {
  const level = board({ size: 7 });
  expect(move(level, play(level, 'RRDD').state, 'L')).toBeNull();
});

test('a block partly over the edge is lost, and losing the last one ends the level', () => {
  const { state, events } = play(board({ size: 3 }), 'R'); // Covers 2, 1 and 3, 1.
  expect(state).toEqual({ block: null, blocksLeft: 0, looseCubes: [], status: 'out-of-blocks' });
  expect(events).toEqual([{ type: 'lost', block: { x: 2, y: 1, orientation: 'x', length: 2 } }]);
});

test('a block over a gap in the board is lost', () => {
  expect(play(board({ empty: [{ x: 6, y: 4 }] }), 'R').state.status).toBe('out-of-blocks');
});

test('a standing block over empty space is lost', () => {
  expect(play(board({ size: 3, startLength: 1 }), 'UU').state.status).toBe('out-of-blocks');
});

test('no move is possible after the last block is lost', () => {
  const level = board({ size: 3 });
  expect(move(level, play(level, 'R').state, 'L')).toBeNull();
});

test('when blocks are left, the next one appears on the start', () => {
  const { state, events } = play(board({ size: 3, blocks: 2, startLength: 3 }), 'D');
  expect(state).toEqual({
    block: { x: 1, y: 1, orientation: 'standing', length: 3 },
    blocksLeft: 1,
    looseCubes: [],
    status: 'playing',
  });
  expect(events).toEqual([
    { type: 'lost', block: { x: 1, y: 2, orientation: 'y', length: 3 } },
    { type: 'spawned' },
  ]);
});

// The start is at 4, 4.
test.each<[string, string, number, Position[], Block, Position[]]>([
  ['at its right end', 'R', 2, [{ x: 7, y: 4 }], { x: 5, y: 4, orientation: 'x', length: 3 }, [{ x: 7, y: 4 }]],
  ['at its left end', 'L', 2, [{ x: 1, y: 4 }], { x: 1, y: 4, orientation: 'x', length: 3 }, [{ x: 1, y: 4 }]],
  ['at its bottom end', 'D', 2, [{ x: 4, y: 7 }], { x: 4, y: 5, orientation: 'y', length: 3 }, [{ x: 4, y: 7 }]],
  ['at its top end', 'U', 2, [{ x: 4, y: 1 }], { x: 4, y: 1, orientation: 'y', length: 3 }, [{ x: 4, y: 1 }]],
  [
    'at both ends',
    'RD',
    2,
    [{ x: 4, y: 5 }, { x: 7, y: 5 }],
    { x: 4, y: 5, orientation: 'x', length: 4 },
    [{ x: 7, y: 5 }, { x: 4, y: 5 }],
  ],
  [
    'in a row, until none touch',
    'R',
    2,
    [{ x: 7, y: 4 }, { x: 8, y: 4 }],
    { x: 5, y: 4, orientation: 'x', length: 4 },
    [{ x: 7, y: 4 }, { x: 8, y: 4 }],
  ],
])('a lying block attaches loose cubes %s', (_, moves, startLength, looseCubes, block, attached) => {
  const { state, events } = play(board({ startLength, looseCubes }), moves);
  expect(state).toEqual({ block, blocksLeft: 1, looseCubes: [], status: 'playing' });
  expect(events).toEqual(attached.map((position) => ({ type: 'attached', position })));
});

test('a lying block does not attach loose cubes beside it, and leaves them where they are', () => {
  const looseCubes = [{ x: 5, y: 3 }, { x: 6, y: 5 }, { x: 8, y: 4 }];
  const { state, events } = play(board({ looseCubes }), 'R');
  expect(state).toMatchObject({ block: { length: 2 }, looseCubes });
  expect(events).toEqual([]);
});

// Rolling right from 4, 4 puts a block of length 1 on 5, 4.
test.each<[string, Position, Block]>([
  ['right', { x: 6, y: 4 }, { x: 5, y: 4, orientation: 'x', length: 2 }],
  ['left', { x: 4, y: 4 }, { x: 4, y: 4, orientation: 'x', length: 2 }],
  ['bottom', { x: 5, y: 5 }, { x: 5, y: 4, orientation: 'y', length: 2 }],
  ['top', { x: 5, y: 3 }, { x: 5, y: 3, orientation: 'y', length: 2 }],
])('a block of length 1 attaches a loose cube on its %s side', (_, cube, block) => {
  const level = board({ startLength: 1 });
  const result = move(level, { ...initialState(level), looseCubes: [cube] }, 'R');
  expect(result?.state).toMatchObject({ block, looseCubes: [] });
});

test('a block of length 1 that attached a cube then only attaches at its ends', () => {
  const looseCubes = [{ x: 5, y: 3 }, { x: 6, y: 4 }, { x: 7, y: 4 }];
  expect(play(board({ startLength: 1, looseCubes }), 'R').state).toMatchObject({
    block: { x: 5, y: 4, orientation: 'x', length: 3 },
    looseCubes: [{ x: 5, y: 3 }],
  });
});

test('a standing block longer than 1 never attaches', () => {
  // The roll onto 7, 4 passes over 5, 4 and 6, 4.
  const looseCubes = [{ x: 7, y: 3 }, { x: 8, y: 4 }, { x: 7, y: 5 }];
  const { state, events } = play(board({ looseCubes }), 'RR');
  expect(state).toMatchObject({ block: { x: 7, y: 4, orientation: 'standing', length: 2 }, looseCubes });
  expect(events).toEqual([]);
});

test.each([
  ['lying partly on', { x: 6, y: 4 }, ''],
  ['standing on', { x: 7, y: 4 }, 'R'],
])('a roll that would end %s a loose cube is refused', (_, cube, movesBefore) => {
  const level = board({ startLength: 2 });
  const before = { ...play(level, movesBefore).state, looseCubes: [cube] };
  expect(move(level, before, 'R')).toBeNull();
});

test('a block that has just appeared on the start does not attach until it moves', () => {
  // The first block falls off the left edge, and the next has length 1 and a loose cube on its right.
  const level = board({ size: 3, blocks: 2, startLength: 1, looseCubes: [{ x: 2, y: 1 }] });
  const beforeLoss: State = { ...initialState(level), block: { x: 0, y: 0, orientation: 'standing', length: 1 } };
  const lost = move(level, beforeLoss, 'L')!;
  expect(lost.state).toMatchObject({ block: { x: 1, y: 1, length: 1 }, looseCubes: [{ x: 2, y: 1 }] });
  expect(move(level, lost.state, 'U')!.state).toMatchObject({ block: { x: 1, y: 0, length: 1 } });
});

test.each([
  ['a roll', board(), 'R'],
  ['losing a block', board({ size: 3, blocks: 2 }), 'R'],
  ['winning', board({ size: 7 }), 'RRDD'],
  ['attaching a loose cube', board({ looseCubes: [{ x: 7, y: 4 }] }), 'R'],
])('%s does not change the state it was given', (_, level, moves) => {
  const before = play(level, moves.slice(0, -1)).state;
  const copy = structuredClone(before);
  move(level, before, moves.at(-1) as Direction);
  expect(before).toEqual(copy);
});
