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
  readonly status: 'playing' | 'won' | 'out-of-blocks';
}

/** What happened when a roll landed, in order. */
export type GameEvent =
  | { readonly type: 'won'; readonly block: Block }
  | { readonly type: 'lost'; readonly block: Block }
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

/** Returns the outcome of a roll, or null if it is refused. */
export function move(level: Level, state: State, direction: Direction): MoveResult | null {
  if (state.status !== 'playing' || !state.block) return null;
  const block = rolled(state.block, direction);
  if (isOnGoal(level, block)) return { state: { ...state, block, status: 'won' }, events: [{ type: 'won', block }] };
  if (positionsUnder(block).some(({ x, y }) => !tileAt(level, x, y))) return loseBlock(level, state, block);
  return { state: { ...state, block }, events: [] };
}
