import { tileAt, type Level, type Position } from './level.ts';

export const DIRECTIONS = ['U', 'D', 'L', 'R'] as const;
export type Direction = (typeof DIRECTIONS)[number];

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
  /** Always sorted by y and then x, so that equal states look the same. */
  readonly looseCubes: readonly Position[];
  readonly status: 'playing' | 'won' | 'out-of-blocks';
}

/** What happened when a roll landed, in order. */
export type GameEvent =
  | { readonly type: 'won'; readonly block: Block }
  | { readonly type: 'lost'; readonly block: Block }
  /** A loose cube, which was at `position`, joined the block. */
  | { readonly type: 'attached'; readonly position: Position }
  /** The next block appeared on the start. */
  | { readonly type: 'spawned' };

export interface MoveResult {
  readonly state: State;
  readonly events: readonly GameEvent[];
}

const blockOnStart = ({ start, startLength }: Level): Block => ({
  ...start,
  orientation: 'standing',
  length: startLength,
});

export const initialState = (level: Level): State => ({
  block: blockOnStart(level),
  blocksLeft: level.blocks,
  looseCubes: level.looseCubes,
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

function loseBlock(level: Level, state: State, block: Block): MoveResult {
  const lost: GameEvent = { type: 'lost', block };
  const blocksLeft = state.blocksLeft - 1;
  return blocksLeft > 0
    ? { state: { ...state, block: blockOnStart(level), blocksLeft }, events: [lost, { type: 'spawned' }] }
    : { state: { ...state, block: null, blocksLeft, status: 'out-of-blocks' }, events: [lost] };
}

/** The positions next to the block where it attaches a loose cube, each with the block that results. */
function attachPoints(block: Block): { position: Position; grown: Block }[] {
  const { x, y, orientation } = block;
  const length = block.length + 1;
  const far = positionsUnder(block).at(-1)!;
  const points: { position: Position; grown: Block }[] = [];
  if (orientation === 'x' || block.length === 1)
    points.push(
      { position: { x: far.x + 1, y }, grown: { x, y, orientation: 'x', length } },
      { position: { x: x - 1, y }, grown: { x: x - 1, y, orientation: 'x', length } },
    );
  if (orientation === 'y' || block.length === 1)
    points.push(
      { position: { x, y: far.y + 1 }, grown: { x, y, orientation: 'y', length } },
      { position: { x, y: y - 1 }, grown: { x, y: y - 1, orientation: 'y', length } },
    );
  return points;
}

const isAt = ({ x, y }: Position) => (other: Position): boolean => other.x === x && other.y === y;

/** Joins loose cubes to a block that has come to rest, until none touch it where it can attach them. */
function attach(state: State, block: Block): MoveResult {
  const point = attachPoints(block).find(({ position }) => state.looseCubes.some(isAt(position)));
  if (!point) return { state: { ...state, block }, events: [] };
  const isAttached = isAt(point.position);
  const looseCubes = state.looseCubes.filter((cube) => !isAttached(cube));
  const rest = attach({ ...state, looseCubes }, point.grown);
  return { state: rest.state, events: [{ type: 'attached', position: point.position }, ...rest.events] };
}

/** Whether something in the position stops a block from landing there. */
function isSolid(_level: Level, state: State, position: Position): boolean {
  return state.looseCubes.some(isAt(position));
}

/** Returns the outcome of a roll, or null if it is refused. */
export function move(level: Level, state: State, direction: Direction): MoveResult | null {
  if (state.status !== 'playing' || !state.block) return null;
  const block = rolled(state.block, direction);
  if (positionsUnder(block).some((position) => isSolid(level, state, position))) return null;
  if (isOnGoal(level, block)) return { state: { ...state, block, status: 'won' }, events: [{ type: 'won', block }] };
  if (positionsUnder(block).some(({ x, y }) => !tileAt(level, x, y))) return loseBlock(level, state, block);
  return attach(state, block);
}
