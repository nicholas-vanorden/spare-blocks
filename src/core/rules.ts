import { comparePositions, hasBladeBetween, positionKey, tileAt, type Level, type Position } from './level.ts';

const DIRECTIONS = ['U', 'D', 'L', 'R'] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** A roll, or a swap to another piece straight after a cut. */
export const MOVES = [...DIRECTIONS, 'swap'] as const;
export type Move = (typeof MOVES)[number];

const STEPS: Readonly<Record<Direction, Position>> = {
  U: { x: 0, y: -1 },
  D: { x: 0, y: 1 },
  L: { x: -1, y: 0 },
  R: { x: 1, y: 0 },
};

/** `x` and `y` are the lowest it covers. A lying block's orientation is the axis it lies along. */
export interface Block extends Position {
  readonly orientation: 'standing' | 'x' | 'y';
  readonly length: number;
}

export interface State {
  /** The block in play, or null once the last one is lost. */
  readonly block: Block | null;
  /** Includes the block in play. */
  readonly blocksLeft: number;
  /**
   * The current elevation of each pit, keyed by `positionKey`. A sunk block raises it: 0 is filled, and above 0 is an
   * obstacle. Always has every pit in the same order, so that equal states also look the same as JSON.
   */
  readonly elevations: Readonly<Record<string, number>>;
  /** Always sorted by y and then x, so that equal states look the same. */
  readonly looseCubes: readonly Position[];
  /** The switch groups whose gates have opened. Always sorted, so that equal states look the same. */
  readonly openGroups: readonly string[];
  /**
   * The pieces that the player can swap to, next one first. Empty except straight after a cut. Their cubes are also in
   * `looseCubes`.
   */
  readonly swapPieces: readonly Block[];
  /** The start is blocked if a block was lost and something is on the start, so that the next can't appear. */
  readonly status: 'playing' | 'won' | 'out-of-blocks' | 'start-blocked';
}

/** What happened in a move, in order. */
export type GameEvent =
  /** One or more blades cut the block. */
  | { readonly type: 'cut' }
  | { readonly type: 'won'; readonly block: Block }
  /** The block, or a piece cut off it, was over empty space. */
  | { readonly type: 'lost'; readonly block: Block }
  /** The block, or a piece cut off it, sank into the pits under it. */
  | { readonly type: 'sunk'; readonly block: Block }
  /** A loose cube, which was at `position`, joined the block. */
  | { readonly type: 'attached'; readonly position: Position }
  /** The next block appeared on the start. */
  | { readonly type: 'spawned' }
  /** All the switches in a group were down together, so its gates opened for good. */
  | { readonly type: 'opened'; readonly group: string }
  /** The player took another piece. */
  | { readonly type: 'swapped' };

/** Why a roll is refused. An obstacle is a raised tile, a closed gate or a loose cube. */
export type RefusalReason = 'blade' | 'obstacle' | 'low-ceiling';

export interface MoveResult {
  readonly state: State;
  readonly events: readonly GameEvent[];
}

const blockOnStart = ({ start, startLength }: Level): Block => ({
  ...start,
  orientation: 'standing',
  length: startLength,
});

function pitElevations(level: Level): State['elevations'] {
  const elevations: Record<string, number> = {};
  for (const [key, tile] of level.tiles) if (tile.type === 'plain' && tile.elevation < 0) elevations[key] = tile.elevation;
  return elevations;
}

export const initialState = (level: Level): State => ({
  block: blockOnStart(level),
  blocksLeft: level.blocks,
  elevations: pitElevations(level),
  looseCubes: level.looseCubes,
  openGroups: [],
  swapPieces: [],
  status: 'playing',
});

function rolled({ x, y, orientation, length }: Block, direction: Direction): Block {
  const axis = direction === 'L' || direction === 'R' ? 'x' : 'y';
  // A block lying across the direction of the roll keeps its orientation.
  let next: Block['orientation'] = orientation;
  if (length === 1 || orientation === axis) next = 'standing';
  else if (orientation === 'standing') next = axis;

  const forward = orientation === axis ? length : 1;
  const back = next === axis ? length : 1;
  const step = direction === 'R' || direction === 'D' ? forward : -back;
  return { x: axis === 'x' ? x + step : x, y: axis === 'y' ? y + step : y, orientation: next, length };
}

/** Every position the block covers. */
export const positionsUnder = ({ x, y, orientation, length }: Block): Position[] =>
  orientation === 'standing'
    ? [{ x, y }]
    : Array.from({ length }, (_, i) => (orientation === 'x' ? { x: x + i, y } : { x, y: y + i }));

function isOnGoal(level: Level, block: Block): boolean {
  const tile = tileAt(level, block.x, block.y);
  return block.orientation === 'standing' && tile?.type === 'goal' && tile.length === block.length;
}

/** Raises the pits under a block that sinks. Returns null if the block doesn't sink. */
function sink(state: State, block: Block): State['elevations'] | null {
  const keys = positionsUnder(block).map(({ x, y }) => positionKey(x, y));
  const current = keys.map((key) => state.elevations[key] ?? 0);
  // Anything flush under the block holds it up, so it bridges the rest.
  if (current.some((elevation) => elevation >= 0)) return null;
  const raised = Math.max(...current) + (block.orientation === 'standing' ? block.length : 1);
  return { ...state.elevations, ...Object.fromEntries(keys.map((key) => [key, raised])) };
}

/** Loses or sinks a block, or a piece cut off it. Returns null if it comes to rest instead. */
function remove(level: Level, state: State, block: Block): MoveResult | null {
  if (positionsUnder(block).some(({ x, y }) => !tileAt(level, x, y))) return { state, events: [{ type: 'lost', block }] };
  const elevations = sink(state, block);
  return elevations && { state: { ...state, elevations }, events: [{ type: 'sunk', block }] };
}

/** Uses up the block in play, and puts the next one on the start if there is one and it fits. */
function useUpBlock(level: Level, state: State): MoveResult {
  const blocksLeft = state.blocksLeft - 1;
  if (blocksLeft > 0 && !isSolid(level, state, level.start))
    return { state: { ...state, block: blockOnStart(level), blocksLeft }, events: [{ type: 'spawned' }] };
  const status = blocksLeft > 0 ? 'start-blocked' : 'out-of-blocks';
  return { state: { ...state, block: null, blocksLeft, status }, events: [] };
}

/** Divides a block at every blade it lies across. The pieces are in order, lowest x or y first. */
function divide(level: Level, block: Block): Block[] {
  const pieces: Block[] = [];
  let last: Position | undefined;
  for (const position of positionsUnder(block)) {
    const piece = pieces.at(-1);
    if (piece && last && !hasBladeBetween(level, last, position))
      pieces[pieces.length - 1] = { ...piece, orientation: block.orientation, length: piece.length + 1 };
    else pieces.push({ ...position, orientation: 'standing', length: 1 });
    last = position;
  }
  return pieces;
}

/**
 * Cuts a block that has just landed. `block` is the piece the player keeps, or all of it if there was no cut. It still
 * has to settle, so `state` has the block as it was before the roll.
 */
function cut(level: Level, state: State, landed: Block): MoveResult & { readonly block: Block } {
  const pieces = landed.orientation === 'standing' ? [landed] : divide(level, landed);
  const before = { ...state, swapPieces: [] };
  if (pieces.length === 1) return { block: landed, state: before, events: [] };

  const block = pieces.reduce((longest, piece) => (piece.length > longest.length ? piece : longest));
  let after: State = before;
  const events: GameEvent[] = [{ type: 'cut' }];
  for (const piece of pieces) {
    if (piece === block) continue;
    const removed = remove(level, after, piece);
    if (removed) {
      after = removed.state;
      events.push(...removed.events);
    } else {
      const looseCubes = [...after.looseCubes, ...positionsUnder(piece)].sort(comparePositions);
      after = { ...after, looseCubes, swapPieces: [...after.swapPieces, piece] };
    }
  }
  return { block, state: after, events };
}

/** The positions next to the block where it attaches a loose cube, each with the block that results. */
function attachPoints(level: Level, block: Block): { position: Position; grown: Block }[] {
  const { x, y, orientation } = block;
  const length = block.length + 1;
  const near = { x, y };
  const far = positionsUnder(block).at(-1)!;
  const points: { end: Position; position: Position; grown: Block }[] = [];
  if (orientation === 'x' || block.length === 1)
    points.push(
      { end: far, position: { x: far.x + 1, y }, grown: { x, y, orientation: 'x', length } },
      { end: near, position: { x: x - 1, y }, grown: { x: x - 1, y, orientation: 'x', length } },
    );
  if (orientation === 'y' || block.length === 1)
    points.push(
      { end: far, position: { x, y: far.y + 1 }, grown: { x, y, orientation: 'y', length } },
      { end: near, position: { x, y: y - 1 }, grown: { x, y: y - 1, orientation: 'y', length } },
    );
  return points.filter(({ end, position }) => !hasBladeBetween(level, end, position));
}

const isAt = ({ x, y }: Position) => (other: Position): boolean => other.x === x && other.y === y;

/** Joins loose cubes to a block that has come to rest, until none touch it where it can attach them. */
function attach(level: Level, state: State, block: Block): MoveResult {
  const point = attachPoints(level, block).find(({ position }) => state.looseCubes.some(isAt(position)));
  if (!point) return { state: { ...state, block }, events: [] };
  const isAttached = isAt(point.position);
  const looseCubes = state.looseCubes.filter((cube) => !isAttached(cube));
  const rest = attach(level, { ...state, looseCubes }, point.grown);
  return { state: rest.state, events: [{ type: 'attached', position: point.position }, ...rest.events] };
}

/** Whether a roll starts by going through a blade. A block never rests across one, so any it meets are ahead of it. */
function hitsBlade(level: Level, block: Block, direction: Direction): boolean {
  const step = STEPS[direction];
  return positionsUnder(block).some((position) =>
    hasBladeBetween(level, position, { x: position.x + step.x, y: position.y + step.y }),
  );
}

/** Whether something at a position stops a block from landing there. */
function isSolid(level: Level, state: State, position: Position): boolean {
  const { x, y } = position;
  const tile = tileAt(level, x, y);
  if (tile?.type === 'gate' && !state.openGroups.includes(tile.group)) return true;
  const isRaised = tile?.type === 'plain' && (state.elevations[positionKey(x, y)] ?? tile.elevation) > 0;
  return isRaised || state.looseCubes.some(isAt(position));
}

/** Whether a roll involves standing under a low ceiling, where only a block of length 1 fits. */
function hitsCeiling(level: Level, before: Block, after: Block): boolean {
  if (before.length === 1 || (before.orientation !== 'standing' && after.orientation !== 'standing')) return false;
  return [...positionsUnder(before), ...positionsUnder(after)].some(({ x, y }) => tileAt(level, x, y)?.type === 'low-ceiling');
}

/** Returns why a roll is refused, or null if it is allowed or the level has ended. A blade comes first, then an obstacle. */
export function refusalReason(level: Level, state: State, direction: Direction): RefusalReason | null {
  if (state.status !== 'playing' || !state.block) return null;
  if (hitsBlade(level, state.block, direction)) return 'blade';
  const block = rolled(state.block, direction);
  if (positionsUnder(block).some((position) => isSolid(level, state, position))) return 'obstacle';
  return hitsCeiling(level, state.block, block) ? 'low-ceiling' : null;
}

/** What happens to a block once any cut is made. */
function settle(level: Level, state: State, block: Block): MoveResult {
  const withoutSwap = { ...state, swapPieces: [] };
  if (isOnGoal(level, block))
    return { state: { ...withoutSwap, block, status: 'won' }, events: [{ type: 'won', block }] };
  const removed = remove(level, withoutSwap, block);
  if (!removed) return attach(level, state, block);
  const next = useUpBlock(level, removed.state);
  return { state: next.state, events: [...removed.events, ...next.events] };
}

/** Every position under the block or a loose cube, where a switch is held down. */
export const coveredPositions = ({ block, looseCubes }: State): Position[] => [
  ...(block ? positionsUnder(block) : []),
  ...looseCubes,
];

/** Opens every group whose switches are all covered, now that everything has come to rest. */
function openCoveredGroups(level: Level, state: State): MoveResult {
  const down = coveredPositions(state);
  const opened = [...level.switchGroups]
    .filter(([group, switches]) => !state.openGroups.includes(group) && switches.every((at) => down.some(isAt(at))))
    .map(([group]) => group);
  if (opened.length === 0) return { state, events: [] };
  return {
    state: { ...state, openGroups: [...state.openGroups, ...opened].sort() },
    events: opened.map((group) => ({ type: 'opened', group })),
  };
}

/** Takes the next piece, and leaves the block in play as loose cubes. Returns null if there is no piece to take. */
function swap(level: Level, state: State, current: Block): MoveResult | null {
  const [taken, ...others] = state.swapPieces;
  if (!taken) return null;
  const isTaken = positionsUnder(taken).map(isAt);
  const looseCubes = [
    ...state.looseCubes.filter((cube) => !isTaken.some((test) => test(cube))),
    ...positionsUnder(current),
  ].sort(comparePositions);
  const result = attach(level, { ...state, looseCubes }, taken);
  const swapPieces = result.events.length > 0 ? [] : [...others, current]; // Attaching ends swapping.
  return { state: { ...result.state, swapPieces }, events: [{ type: 'swapped' }, ...result.events] };
}

/** Returns the outcome of a move, or null if it is refused. */
export function move(level: Level, state: State, chosen: Move): MoveResult | null {
  if (state.status !== 'playing' || !state.block) return null;
  if (chosen === 'swap') return swap(level, state, state.block);
  if (refusalReason(level, state, chosen)) return null;
  const landed = cut(level, state, rolled(state.block, chosen));
  const settled = settle(level, landed.state, landed.block);
  // Only a roll can open a group. A swap leaves the same positions covered.
  const after = settled.state.status === 'won' ? { state: settled.state, events: [] } : openCoveredGroups(level, settled.state);
  return { state: after.state, events: [...landed.events, ...settled.events, ...after.events] };
}
