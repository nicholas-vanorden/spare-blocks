import { expect, test } from 'vitest';
import { positionKey, type Level, type Position, type Tile } from './level.ts';
import { initialState, move, type Block, type Direction, type GameEvent, type State } from './rules.ts';

/** A `size` by `size` board of plain tiles, with the start in the middle and the goal in the bottom right corner. */
function board({ size = 9, blocks = 1, startLength = 2, goalLength = 2, empty = [] as Position[], elevations = {} as Record<string, number> } = {}): Level {
  const middle = Math.floor(size / 2);
  const tiles = new Map<string, Tile>();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) tiles.set(positionKey(x, y), { x, y, type: 'plain', elevation: 0 });
  tiles.set(positionKey(middle, middle), { x: middle, y: middle, type: 'start' });
  tiles.set(positionKey(size - 1, size - 1), { x: size - 1, y: size - 1, type: 'goal', length: goalLength });
  for (const { x, y } of empty) tiles.delete(positionKey(x, y));
  for (const [key, elevation] of Object.entries(elevations)) {
    const { x, y } = tiles.get(key)!;
    tiles.set(key, { x, y, type: 'plain', elevation });
  }
  return {
    id: 'board', name: 'Board', tip: 'Roll.', blocks, startLength, width: size, height: size,
    start: { x: middle, y: middle }, tiles,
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
    elevations: {},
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
  expect(state).toEqual({ block: expected, blocksLeft: 1, elevations: {}, status: 'playing' });
  expect(events).toEqual([]);
});

const corner = (length: number): Partial<State> => ({
  block: { x: 8, y: 8, orientation: 'standing', length },
});

test('standing a block of the right length on the goal wins', () => {
  const { state, events } = play(board({ size: 7 }), 'RRDD'); // From 3, 3 to 6, 6.
  const block: Block = { x: 6, y: 6, orientation: 'standing', length: 2 };
  expect(state).toEqual({ block, blocksLeft: 1, elevations: {}, status: 'won' });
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
  expect(state).toEqual({ block: null, blocksLeft: 0, elevations: {}, status: 'out-of-blocks' });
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
    elevations: {},
    status: 'playing',
  });
  expect(events).toEqual([
    { type: 'lost', block: { x: 1, y: 2, orientation: 'y', length: 3 } },
    { type: 'spawned' },
  ]);
});

test.each([
  ['a roll', board(), 'R'],
  ['losing a block', board({ size: 3, blocks: 2 }), 'R'],
  ['winning', board({ size: 7 }), 'RRDD'],
  ['sinking a block', board({ blocks: 2, elevations: { '7,4': -2 } }), 'RR'],
])('%s does not change the state it was given', (_, level, moves) => {
  const before = play(level, moves.slice(0, -1)).state;
  const copy = structuredClone(before);
  move(level, before, moves.at(-1) as Direction);
  expect(before).toEqual(copy);
});

test('the first state has the elevation of every pit, but not of raised tiles', () => {
  const level = board({ elevations: { '1,1': -2, '2,1': 1, '3,1': -1 } });
  expect(initialState(level).elevations).toEqual({ '1,1': -2, '3,1': -1 });
});

// From 4, 4 a block of length 2 lies on 5, 4 and 6, 4 after R, and stands on 7, 4 after RR.
test.each<[string, string, Record<string, number>, Record<string, number>]>([
  ['a standing block fills a pit as deep as its length', 'RR', { '7,4': -2 }, { '7,4': 0 }],
  ['a standing block leaves a deeper pit open', 'RR', { '7,4': -3 }, { '7,4': -1 }],
  ['a standing block sticks up out of a shallower pit', 'RR', { '7,4': -1 }, { '7,4': 1 }],
  ['a lying block fills pits of depth 1', 'R', { '5,4': -1, '6,4': -1 }, { '5,4': 0, '6,4': 0 }],
  ['a lying block rests on the higher of two pits', 'R', { '5,4': -4, '6,4': -2 }, { '5,4': -1, '6,4': -1 }],
  ['a lying block fills both pits if one has depth 1', 'D', { '4,5': -1, '4,6': -3 }, { '4,5': 0, '4,6': 0 }],
])('%s', (_, moves, elevations, expected) => {
  const { state, events } = play(board({ blocks: 2, elevations: { '1,1': -1, ...elevations } }), moves);
  expect(state.elevations).toEqual({ '1,1': -1, ...expected });
  expect(state).toMatchObject({ block: { x: 4, y: 4, orientation: 'standing' }, blocksLeft: 1, status: 'playing' });
  expect(events).toMatchObject([{ type: 'sunk', block: { length: 2 } }, { type: 'spawned' }]);
});

test('a sunk block is reported where it landed', () => {
  const { events } = play(board({ blocks: 2, elevations: { '7,4': -2 } }), 'RR');
  expect(events[0]).toEqual({ type: 'sunk', block: { x: 7, y: 4, orientation: 'standing', length: 2 } });
});

test.each([
  ['a flush tile', { '5,4': -1 }],
  ['a filled pit', { '5,4': -1, '6,4': -1 }],
])('a lying block partly over a pit and partly over %s bridges it', (name, elevations) => {
  const level = board({ elevations });
  const before = initialState(level);
  // Fill the pit under one end first.
  const state = name === 'a filled pit' ? { ...before, elevations: { ...elevations, '6,4': 0 } } : before;
  const result = move(level, state, 'R');
  expect(result).toEqual({
    state: { ...state, block: { x: 5, y: 4, orientation: 'x', length: 2 } },
    events: [],
  });
});

test('sinking the last block ends the level, and still fills the pit', () => {
  const { state, events } = play(board({ elevations: { '7,4': -2 } }), 'RR');
  expect(state).toEqual({ block: null, blocksLeft: 0, elevations: { '7,4': 0 }, status: 'out-of-blocks' });
  expect(events).toMatchObject([{ type: 'sunk' }]);
});

test('a block over a pit and empty space is lost, and the pit stays open', () => {
  const { state, events } = play(board({ blocks: 2, empty: [{ x: 6, y: 4 }], elevations: { '5,4': -1 } }), 'R');
  expect(state.elevations).toEqual({ '5,4': -1 });
  expect(events).toMatchObject([{ type: 'lost' }, { type: 'spawned' }]);
});

test('a filled pit can be rolled on', () => {
  const { state } = play(board({ blocks: 2, elevations: { '7,4': -2 } }), 'RRRR');
  expect(state).toMatchObject({ block: { x: 7, y: 4, orientation: 'standing' }, blocksLeft: 1, status: 'playing' });
});

test('a block that sticks up out of a pit refuses a roll', () => {
  const level = board({ blocks: 2, elevations: { '7,4': -1 } });
  expect(move(level, play(level, 'RRR').state, 'R')).toBeNull();
});

test.each([
  ['standing on', { startLength: 1, elevations: { '5,4': 1 } }],
  ['lying partly on', { elevations: { '6,4': 1 } }],
  ['lying on', { elevations: { '5,4': 3, '6,4': 1 } }],
])('a roll that would end %s a raised tile is refused', (_, options) => {
  const level = board(options);
  expect(move(level, initialState(level), 'R')).toBeNull();
});
