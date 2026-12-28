import { expect, test } from 'vitest';
import { positionKey, type Blade, type Level, type Position, type Tile } from './level.ts';
import { initialState, move, refusalReason, type Block, type Direction, type GameEvent, type State } from './rules.ts';

/** A `size` by `size` board of plain tiles, with the start in the middle and the goal in the bottom right corner. */
function board({
  size = 9,
  blocks = 1,
  startLength = 2,
  goalLength = 2,
  empty = [] as Position[],
  elevations = {} as Record<string, number>,
  looseCubes = [] as Position[],
  lowCeilings = [] as Position[],
  blades = [] as Blade[],
  switchGroups = {} as Record<string, Position[]>,
  gates = {} as Record<string, Position>,
} = {}): Level {
  const middle = Math.floor(size / 2);
  const tiles = new Map<string, Tile>();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) tiles.set(positionKey(x, y), { x, y, type: 'plain', elevation: 0 });
  tiles.set(positionKey(middle, middle), { x: middle, y: middle, type: 'start' });
  tiles.set(positionKey(size - 1, size - 1), { x: size - 1, y: size - 1, type: 'goal', length: goalLength });
  for (const { x, y } of empty) tiles.delete(positionKey(x, y));
  for (const { x, y } of lowCeilings) tiles.set(positionKey(x, y), { x, y, type: 'low-ceiling' });
  for (const [group, switches] of Object.entries(switchGroups))
    for (const { x, y } of switches) tiles.set(positionKey(x, y), { x, y, type: 'switch', group });
  for (const [group, { x, y }] of Object.entries(gates)) tiles.set(positionKey(x, y), { x, y, type: 'gate', group });
  for (const [key, elevation] of Object.entries(elevations)) {
    const { x, y } = tiles.get(key)!;
    tiles.set(key, { x, y, type: 'plain', elevation });
  }
  return {
    id: 'board', name: 'Board', tip: 'Roll.', blocks, startLength, width: size, height: size,
    start: { x: middle, y: middle }, tiles, blades, looseCubes,
    switchGroups: new Map(Object.entries(switchGroups)),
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
    looseCubes: [],
    openGroups: [],
    swapPieces: [],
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
  expect(state).toEqual({ block: expected, blocksLeft: 1, elevations: {}, looseCubes: [], openGroups: [], swapPieces: [], status: 'playing' });
  expect(events).toEqual([]);
});

const corner = (length: number): Partial<State> => ({
  block: { x: 8, y: 8, orientation: 'standing', length },
});

test('standing a block of the right length on the goal wins', () => {
  const { state, events } = play(board({ size: 7 }), 'RRDD'); // From 3, 3 to 6, 6.
  const block: Block = { x: 6, y: 6, orientation: 'standing', length: 2 };
  expect(state).toEqual({ block, blocksLeft: 1, elevations: {}, looseCubes: [], openGroups: [], swapPieces: [], status: 'won' });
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
  expect(state).toEqual({ block: null, blocksLeft: 0, elevations: {}, looseCubes: [], openGroups: [], swapPieces: [], status: 'out-of-blocks' });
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
    looseCubes: [],
    openGroups: [],
    swapPieces: [],
    status: 'playing',
  });
  expect(events).toEqual([
    { type: 'lost', block: { x: 1, y: 2, orientation: 'y', length: 3 } },
    { type: 'spawned' },
  ]);
});

// The start is at 4, 4.
test.each<[string, string, Position[], Block, Position[]]>([
  ['at its right end', 'R', [{ x: 7, y: 4 }], { x: 5, y: 4, orientation: 'x', length: 3 }, [{ x: 7, y: 4 }]],
  ['at its left end', 'L', [{ x: 1, y: 4 }], { x: 1, y: 4, orientation: 'x', length: 3 }, [{ x: 1, y: 4 }]],
  ['at its bottom end', 'D', [{ x: 4, y: 7 }], { x: 4, y: 5, orientation: 'y', length: 3 }, [{ x: 4, y: 7 }]],
  ['at its top end', 'U', [{ x: 4, y: 1 }], { x: 4, y: 1, orientation: 'y', length: 3 }, [{ x: 4, y: 1 }]],
  [
    'at both ends',
    'RD',
    [{ x: 4, y: 5 }, { x: 7, y: 5 }],
    { x: 4, y: 5, orientation: 'x', length: 4 },
    [{ x: 7, y: 5 }, { x: 4, y: 5 }],
  ],
  [
    'in a row, until none touch',
    'R',
    [{ x: 7, y: 4 }, { x: 8, y: 4 }],
    { x: 5, y: 4, orientation: 'x', length: 4 },
    [{ x: 7, y: 4 }, { x: 8, y: 4 }],
  ],
])('a lying block attaches loose cubes %s', (_, moves, looseCubes, block, attached) => {
  const { state, events } = play(board({ looseCubes }), moves);
  expect(state).toEqual({ block, blocksLeft: 1, elevations: {}, looseCubes: [], openGroups: [], swapPieces: [], status: 'playing' });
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
  ['sinking a block', board({ blocks: 2, elevations: { '7,4': -2 } }), 'RR'],
  ['attaching a loose cube', board({ looseCubes: [{ x: 7, y: 4 }] }), 'R'],
  [
    'cutting a block',
    board({ startLength: 3, elevations: { '5,4': -1 }, blades: [{ x: 5, y: 4, side: 'right' }, { x: 6, y: 4, side: 'right' }] }),
    'R',
  ],
  ['opening a group', board({ switchGroups: { a: [{ x: 7, y: 4 }], b: [{ x: 5, y: 4 }] } }), 'RR'],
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
  ['a flush tile', { '5,4': -1 }, { '5,4': -1 }],
  ['a filled pit', { '5,4': -1, '6,4': -1 }, { '5,4': -1, '6,4': 0 }],
])('a lying block partly over a pit and partly over %s bridges it', (_, original, elevations) => {
  const level = board({ elevations: original });
  const state = { ...initialState(level), elevations };
  const result = move(level, state, 'R');
  expect(result).toEqual({
    state: { ...state, block: { x: 5, y: 4, orientation: 'x', length: 2 } },
    events: [],
  });
});

test('sinking the last block ends the level, and still fills the pit', () => {
  const { state, events } = play(board({ elevations: { '7,4': -2 } }), 'RR');
  expect(state).toEqual({ block: null, blocksLeft: 0, elevations: { '7,4': 0 }, looseCubes: [], openGroups: [], swapPieces: [], status: 'out-of-blocks' });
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

test('a block that sinks does not attach a loose cube next to it', () => {
  const looseCubes = [{ x: 7, y: 4 }];
  const { state, events } = play(board({ blocks: 2, elevations: { '5,4': -1, '6,4': -1 }, looseCubes }), 'R');
  expect(state).toMatchObject({ elevations: { '5,4': 0, '6,4': 0 }, looseCubes, block: { length: 2 } });
  expect(events).toMatchObject([{ type: 'sunk' }, { type: 'spawned' }]);
});

test('a block that bridges a pit attaches a loose cube at its end', () => {
  const { state } = play(board({ elevations: { '5,4': -1 }, looseCubes: [{ x: 7, y: 4 }] }), 'R');
  expect(state).toMatchObject({ block: { x: 5, y: 4, length: 3 }, elevations: { '5,4': -1 }, looseCubes: [] });
});

// From 4, 4 a block of length 2 lies on 5, 4 and 6, 4 after R, and stands on 7, 4 after RR.
test.each<[string, string, Position]>([
  ['stands up under a low ceiling', 'RR', { x: 7, y: 4 }],
  ['tips over with its near end under one', 'R', { x: 5, y: 4 }],
  ['tips over with its far end under one', 'R', { x: 6, y: 4 }],
])('a roll in which the block %s is refused', (_, moves, ceiling) => {
  const level = board({ lowCeilings: [ceiling] });
  expect(move(level, play(level, moves.slice(0, -1)).state, moves.at(-1) as Direction)).toBeNull();
});

test('a block lying partly under a low ceiling cannot stand up beyond it', () => {
  const level = board({ lowCeilings: [{ x: 4, y: 4 }] });
  const block: Block = { x: 4, y: 4, orientation: 'x', length: 2 };
  expect(move(level, { ...initialState(level), block }, 'R')).toBeNull();
});

test('a lying block can roll sideways under low ceilings and out again', () => {
  const lowCeilings = [{ x: 5, y: 5 }, { x: 5, y: 6 }];
  expect(play(board({ lowCeilings }), 'DR').state.block).toEqual({ x: 5, y: 5, orientation: 'y', length: 2 });
  expect(play(board({ lowCeilings }), 'DRR').state.block).toEqual({ x: 6, y: 5, orientation: 'y', length: 2 });
});

test('a block of length 1 is not restricted by low ceilings', () => {
  const level = board({ startLength: 1, lowCeilings: [{ x: 5, y: 4 }, { x: 6, y: 4 }] });
  expect(play(level, 'RRR').state.block).toEqual({ x: 7, y: 4, orientation: 'standing', length: 1 });
});

const nearCeiling = { x: 5, y: 4 };
test.each<[string, string | null, Parameters<typeof board>[0]]>([
  ['clear floor', null, {}],
  ['empty space', null, { size: 3 }],
  ['a low ceiling', 'low-ceiling', { lowCeilings: [nearCeiling] }],
  ['a raised tile', 'obstacle', { elevations: { '6,4': 1 } }],
  ['a loose cube', 'obstacle', { looseCubes: [{ x: 6, y: 4 }] }],
  ['a raised tile as well as a low ceiling', 'obstacle', { lowCeilings: [nearCeiling], elevations: { '6,4': 1 } }],
  ['a loose cube as well as a low ceiling', 'obstacle', { lowCeilings: [nearCeiling], looseCubes: [{ x: 6, y: 4 }] }],
])('a roll onto %s has the refusal reason %s, and is refused only if there is one', (_, reason, options) => {
  const level = board(options);
  expect(refusalReason(level, initialState(level), 'R')).toBe(reason);
  expect(move(level, initialState(level), 'R') === null).toBe(reason !== null);
});

// From 4, 4. After R a block of length 2 lies on 5, 4 and 6, 4, and after D on 4, 5 and 4, 6.
test.each<[string, string, Blade]>([
  ['right', 'R', { x: 4, y: 4, side: 'right' }],
  ['left', 'L', { x: 3, y: 4, side: 'right' }],
  ['down', 'D', { x: 4, y: 4, side: 'bottom' }],
  ['up', 'U', { x: 4, y: 3, side: 'bottom' }],
  ['right from lying', 'RR', { x: 6, y: 4, side: 'right' }],
  ['sideways, with a blade beside its near end', 'RD', { x: 5, y: 4, side: 'bottom' }],
  ['sideways, with a blade beside its far end', 'RU', { x: 6, y: 3, side: 'bottom' }],
])('a roll %s through a blade is refused', (_, moves, blade) => {
  const level = board({ blades: [blade] });
  const { state } = play(level, moves.slice(0, -1));
  const last = moves.at(-1) as Direction;
  expect(refusalReason(level, state, last)).toBe('blade');
  expect(move(level, state, last)).toBeNull();
});

test('blades on the other sides of a block do not stop it', () => {
  const blades: Blade[] = [
    { x: 3, y: 4, side: 'right' },
    { x: 4, y: 3, side: 'bottom' },
    { x: 4, y: 4, side: 'bottom' },
  ];
  expect(play(board({ blades }), 'R').state.block).toEqual({ x: 5, y: 4, orientation: 'x', length: 2 });
});

test('a blade is the reason for a refusal before an obstacle or a low ceiling', () => {
  const level = board({
    blades: [{ x: 4, y: 4, side: 'right' }],
    lowCeilings: [{ x: 5, y: 4 }],
    looseCubes: [{ x: 6, y: 4 }],
  });
  expect(refusalReason(level, initialState(level), 'R')).toBe('blade');
});

test.each<[string, string, Position, Blade]>([
  ['right', 'R', { x: 7, y: 4 }, { x: 6, y: 4, side: 'right' }],
  ['left', 'L', { x: 1, y: 4 }, { x: 1, y: 4, side: 'right' }],
  ['bottom', 'D', { x: 4, y: 7 }, { x: 4, y: 6, side: 'bottom' }],
  ['top', 'U', { x: 4, y: 1 }, { x: 4, y: 1, side: 'bottom' }],
])('a blade at the %s end of a block prevents attaching', (_, moves, cube, blade) => {
  const { state, events } = play(board({ looseCubes: [cube], blades: [blade] }), moves);
  expect(state).toMatchObject({ block: { length: 2 }, looseCubes: [cube] });
  expect(events).toEqual([]);
});

const cube = (x: number, y: number): Block => ({ x, y, orientation: 'standing', length: 1 });
/** Blades on the right side of positions in row 4, where the block lies after rolling right from the start. */
const bladesRightOf = (...columns: number[]): Blade[] => columns.map((x) => ({ x, y: 4, side: 'right' }));

// From 4, 4 a block of length 4 covers 5, 4 to 8, 4 after R.
test.each<[string, number, Blade[], Block, Position[], Block[]]>([
  ['keeps the longest piece', 3, bladesRightOf(5), { x: 6, y: 4, orientation: 'x', length: 2 }, [{ x: 5, y: 4 }], [cube(5, 4)]],
  ['keeps the piece with the lowest x in a tie', 2, bladesRightOf(5), cube(5, 4), [{ x: 6, y: 4 }], [cube(6, 4)]],
  [
    'at two blades leaves two pieces',
    4,
    bladesRightOf(5, 6),
    { x: 7, y: 4, orientation: 'x', length: 2 },
    [{ x: 5, y: 4 }, { x: 6, y: 4 }],
    [cube(5, 4), cube(6, 4)],
  ],
])('a cut %s', (_, startLength, blades, block, looseCubes, swapPieces) => {
  const level = board({ blades, startLength });
  expect(play(level, 'R')).toEqual({
    state: { block, blocksLeft: 1, elevations: {}, looseCubes, openGroups: [], swapPieces, status: 'playing' },
    events: [{ type: 'cut' }],
  });
});

test('a cut-off piece longer than 1 becomes several loose cubes', () => {
  // From 5, 4 the block rolls left onto 0, 4 to 4, 4.
  const level = board({ blades: bladesRightOf(2) });
  const block: Block = { x: 5, y: 4, orientation: 'standing', length: 5 };
  expect(move(level, { ...initialState(level), block }, 'L')!.state).toMatchObject({
    block: { x: 0, y: 4, orientation: 'x', length: 3 },
    looseCubes: [{ x: 3, y: 4 }, { x: 4, y: 4 }],
    swapPieces: [{ x: 3, y: 4, orientation: 'x', length: 2 }],
  });
});

test('a cut down the board keeps the piece with the lowest y in a tie', () => {
  const { state } = play(board({ blades: [{ x: 4, y: 5, side: 'bottom' }] }), 'D');
  expect(state).toMatchObject({ block: cube(4, 5), looseCubes: [{ x: 4, y: 6 }], swapPieces: [cube(4, 6)] });
});

test('loose cubes stay sorted after a cut', () => {
  const looseCubes = [{ x: 0, y: 0 }, { x: 0, y: 8 }];
  const { state } = play(board({ looseCubes, blades: bladesRightOf(5) }), 'R');
  expect(state.looseCubes).toEqual([{ x: 0, y: 0 }, { x: 6, y: 4 }, { x: 0, y: 8 }]);
});

test('a block lying beside a blade is not cut', () => {
  const { state, events } = play(board({ blades: [{ x: 5, y: 4, side: 'bottom' }] }), 'R');
  expect(state.block?.length).toBe(2);
  expect(events).toEqual([]);
});

test('a cut-off piece over empty space is lost without using up a block', () => {
  const { state, events } = play(board({ startLength: 3, empty: [{ x: 7, y: 4 }], blades: bladesRightOf(6) }), 'R');
  expect(state).toMatchObject({ block: { x: 5, y: 4, length: 2 }, blocksLeft: 1, looseCubes: [], swapPieces: [] });
  expect(events).toEqual([{ type: 'cut' }, { type: 'lost', block: cube(7, 4) }]);
});

test('a cut-off piece over a pit sinks without using up a block', () => {
  const { state, events } = play(board({ startLength: 3, elevations: { '7,4': -1 }, blades: bladesRightOf(6) }), 'R');
  expect(state).toMatchObject({ block: { x: 5, y: 4, length: 2 }, blocksLeft: 1, looseCubes: [], swapPieces: [] });
  expect(state.elevations).toEqual({ '7,4': 0 });
  expect(events).toEqual([{ type: 'cut' }, { type: 'sunk', block: cube(7, 4) }]);
});

test('a cut-off piece that bridges a pit rests', () => {
  const { state } = play(board({ startLength: 4, elevations: { '8,4': -1 }, blades: bladesRightOf(6) }), 'R');
  expect(state).toMatchObject({ elevations: { '8,4': -1 }, looseCubes: [{ x: 7, y: 4 }, { x: 8, y: 4 }] });
});

test.each<[string, Parameters<typeof board>[0]]>([
  ['lost', { empty: [{ x: 5, y: 4 }] }],
  ['sunk', { elevations: { '5,4': -1 } }],
])('when the piece the player keeps is %s it uses up a block, and the others stay', (type, options) => {
  const { state, events } = play(board({ blocks: 2, blades: bladesRightOf(5), ...options }), 'R');
  expect(state).toMatchObject({
    block: { x: 4, y: 4, length: 2 }, blocksLeft: 1, looseCubes: [{ x: 6, y: 4 }], openGroups: [], swapPieces: [], status: 'playing',
  });
  expect(events).toEqual([{ type: 'cut' }, { type, block: cube(5, 4) }, { type: 'spawned' }]);
});

test('a block cut to the right length on the goal wins', () => {
  const level = board({ goalLength: 1, blades: [{ x: 8, y: 8, side: 'bottom' }] });
  const block: Block = { x: 8, y: 7, orientation: 'standing', length: 2 };
  expect(move(level, { ...initialState(level), block }, 'D')).toMatchObject({
    state: { block: cube(8, 8), status: 'won' },
    events: [{ type: 'cut' }, { type: 'lost', block: cube(8, 9) }, { type: 'won', block: cube(8, 8) }],
  });
});

test('the piece the player keeps attaches a loose cube, but not across the blade', () => {
  const { state, events } = play(board({ startLength: 3, looseCubes: [{ x: 8, y: 4 }], blades: bladesRightOf(5) }), 'R');
  expect(state).toMatchObject({ block: { x: 6, y: 4, length: 3 }, looseCubes: [{ x: 5, y: 4 }], swapPieces: [cube(5, 4)] });
  expect(events).toEqual([{ type: 'cut' }, { type: 'attached', position: { x: 8, y: 4 } }]);
});

test('swapping takes the other piece, and leaves the current one as loose cubes', () => {
  const level = board({ startLength: 3, blades: bladesRightOf(5) });
  const kept: Block = { x: 6, y: 4, orientation: 'x', length: 2 };
  expect(move(level, play(level, 'R').state, 'swap')).toEqual({
    state: {
      block: cube(5, 4),
      blocksLeft: 1,
      elevations: {},
      looseCubes: [{ x: 6, y: 4 }, { x: 7, y: 4 }],
      openGroups: [],
      swapPieces: [kept],
      status: 'playing',
    },
    events: [{ type: 'swapped' }],
  });
});

test('repeated swaps cycle through every piece', () => {
  const level = board({ startLength: 4, blades: bladesRightOf(5, 6) });
  const { state: afterCut } = play(level, 'R');
  let state = afterCut;
  const taken = [1, 2, 3].map(() => {
    state = move(level, state, 'swap')!.state;
    return state.block;
  });
  expect(taken).toEqual([cube(5, 4), cube(6, 4), { x: 7, y: 4, orientation: 'x', length: 2 }]);
  expect(state).toEqual(afterCut);
});

test('swapping is refused without a cut', () => {
  const level = board();
  expect(move(level, initialState(level), 'swap')).toBeNull();
});

test('swapping is refused once the block rolls after a cut', () => {
  const level = board({ startLength: 3, blades: bladesRightOf(5) });
  const { state } = play(level, 'RD');
  expect(state).toMatchObject({ block: { x: 6, y: 5 }, looseCubes: [{ x: 5, y: 4 }], swapPieces: [] });
  expect(move(level, state, 'swap')).toBeNull();
});

test('swapping is refused once the level has ended', () => {
  const level = board();
  expect(move(level, { ...initialState(level), swapPieces: [cube(1, 1)], status: 'won' }, 'swap')).toBeNull();
});

test('a piece attaches loose cubes when the player takes it, and then swapping ends', () => {
  const level = board({ startLength: 3, looseCubes: [{ x: 5, y: 3 }], blades: bladesRightOf(5) });
  const { state, events } = move(level, play(level, 'R').state, 'swap')!;
  expect(state).toMatchObject({
    block: { x: 5, y: 3, orientation: 'y', length: 2 },
    looseCubes: [{ x: 6, y: 4 }, { x: 7, y: 4 }],
    swapPieces: [],
  });
  expect(events).toEqual([{ type: 'swapped' }, { type: 'attached', position: { x: 5, y: 3 } }]);
});

test('swapping does not change the state it was given', () => {
  const level = board({ startLength: 3, looseCubes: [{ x: 5, y: 3 }], blades: bladesRightOf(5) });
  const before = play(level, 'R').state;
  const copy = structuredClone(before);
  move(level, before, 'swap');
  expect(before).toEqual(copy);
});

// From 3, 4 a block of length 3 covers 4, 4 to 6, 4 after R. The blade leaves a cube on the start, at 4, 4.
test.each<[string, number, Partial<State>]>([
  ['with blocks left, a loose cube on the start ends the level', 2, { block: null, blocksLeft: 1, status: 'start-blocked' }],
  ['the last block is lost, so a loose cube on the start makes no difference', 1, { block: null, blocksLeft: 0, status: 'out-of-blocks' }],
])('%s', (_, blocks, expected) => {
  const level = board({ blocks, empty: [{ x: 6, y: 4 }], blades: bladesRightOf(4) });
  const block: Block = { x: 3, y: 4, orientation: 'standing', length: 3 };
  const { state, events } = move(level, { ...initialState(level), block }, 'R')!;
  expect(state).toMatchObject({ ...expected, looseCubes: [{ x: 4, y: 4 }], swapPieces: [] });
  expect(events).toMatchObject([{ type: 'cut' }, { type: 'lost', block: { x: 5, y: 4, length: 2 } }]);
  expect(move(level, state, 'R')).toBeNull();
});

test('every gate is closed at first, even if loose cubes cover all its switches', () => {
  const level = board({ looseCubes: [{ x: 1, y: 1 }], switchGroups: { a: [{ x: 1, y: 1 }] }, gates: { a: { x: 7, y: 4 } } });
  expect(initialState(level).openGroups).toEqual([]);
  // The first roll opens it, wherever the block goes.
  expect(play(level, 'R')).toMatchObject({ state: { openGroups: ['a'] }, events: [{ type: 'opened', group: 'a' }] });
});

// From 4, 4 a block of length 2 lies on 5, 4 and 6, 4 after R, and stands on 7, 4 after RR.
test.each<[string, string, Position[], Position[]]>([
  ['a standing block', 'RR', [{ x: 7, y: 4 }], []],
  ['a lying block', 'R', [{ x: 5, y: 4 }, { x: 6, y: 4 }], []],
  ['a block and a loose cube together', 'RR', [{ x: 7, y: 4 }, { x: 1, y: 1 }], [{ x: 1, y: 1 }]],
  ['a block that attached the loose cube on one', 'R', [{ x: 5, y: 4 }, { x: 7, y: 4 }], [{ x: 7, y: 4 }]],
])('%s covering every switch in a group opens it', (_, moves, switches, looseCubes) => {
  const { state, events } = play(board({ looseCubes, switchGroups: { a: switches } }), moves);
  expect(state.openGroups).toEqual(['a']);
  expect(events.at(-1)).toEqual({ type: 'opened', group: 'a' });
});

test('covering only some switches in a group does not open it', () => {
  const { state, events } = play(board({ switchGroups: { a: [{ x: 5, y: 4 }, { x: 7, y: 4 }] } }), 'RR'); // One after the other.
  expect(state.openGroups).toEqual([]);
  expect(events).toEqual([]);
});

test('a group stays open once its switches are up again, and opens only once', () => {
  const level = board({ switchGroups: { a: [{ x: 5, y: 4 }] } });
  const { state, events } = play(level, 'RD');
  expect(state.openGroups).toEqual(['a']);
  expect(events).toEqual([]);
  expect(play(level, 'RDU').events).toEqual([]);
});

test('groups open separately, and are listed in the same order whichever opened first', () => {
  const level = board({ switchGroups: { a: [{ x: 7, y: 4 }], b: [{ x: 5, y: 4 }] } });
  expect(play(level, 'R').state.openGroups).toEqual(['b']);
  expect(play(level, 'RR').state.openGroups).toEqual(['a', 'b']);
});

test('pieces cut off a block hold switches down', () => {
  const switches = [{ x: 5, y: 4 }, { x: 7, y: 4 }];
  const { state, events } = play(board({ startLength: 3, blades: bladesRightOf(5), switchGroups: { a: switches } }), 'R');
  expect(state).toMatchObject({ looseCubes: [{ x: 5, y: 4 }], openGroups: ['a'] });
  expect(events).toEqual([{ type: 'cut' }, { type: 'opened', group: 'a' }]);
});

// The block is cut after 5, 4. The piece the player keeps, on 5, 4, is gone, and the other rests on the switch at 6, 4.
test.each<[string, Parameters<typeof board>[0]]>([
  ['lost', { empty: [{ x: 5, y: 4 }] }],
  ['sunk', { elevations: { '5,4': -1 } }],
])('a group can open when the block is %s', (type, options) => {
  const switchGroups = { a: [{ x: 6, y: 4 }] };
  for (const [blocks, next] of [[2, [{ type: 'spawned' }]], [1, []]] as const) {
    const { state, events } = play(board({ blocks, blades: bladesRightOf(5), switchGroups, ...options }), 'R');
    expect(state.openGroups).toEqual(['a']);
    expect(events).toMatchObject([{ type: 'cut' }, { type }, ...next, { type: 'opened', group: 'a' }]);
  }
});

test('a block that is lost or sunk does not hold switches down', () => {
  const lost = board({ blocks: 2, empty: [{ x: 6, y: 4 }], switchGroups: { a: [{ x: 5, y: 4 }] } });
  expect(play(lost, 'R').state.openGroups).toEqual([]);
});

// From 4, 4 a block of length 2 lies on 5, 4 and 6, 4 after R, and stands on 7, 4 after RR.
test.each<[string, string, Position]>([
  ['standing on', 'RR', { x: 7, y: 4 }],
  ['lying partly on', 'R', { x: 6, y: 4 }],
])('a roll that would end %s a gate is refused until its group opens', (_, moves, gate) => {
  const level = board({ switchGroups: { a: [{ x: 1, y: 1 }], b: [{ x: 2, y: 1 }] }, gates: { a: gate } });
  const { state } = play(level, moves.slice(0, -1));
  const last = moves.at(-1) as Direction;
  for (const openGroups of [[], ['b']]) {
    expect(refusalReason(level, { ...state, openGroups }, last)).toBe('obstacle');
    expect(move(level, { ...state, openGroups }, last)).toBeNull();
  }
  expect(refusalReason(level, { ...state, openGroups: ['a'] }, last)).toBeNull();
  expect(move(level, { ...state, openGroups: ['a'] }, last)!.state.block).toMatchObject({ x: moves === 'R' ? 5 : 7, y: 4 });
});

test('there is no reason for a refusal once the level has ended', () => {
  const level = board({ size: 7, lowCeilings: [{ x: 6, y: 5 }] });
  const block: Block = { x: 6, y: 6, orientation: 'standing', length: 2 };
  expect(refusalReason(level, { ...initialState(level), block, status: 'won' }, 'U')).toBeNull();
});
