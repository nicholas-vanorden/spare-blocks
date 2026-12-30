export interface Position {
  readonly x: number;
  readonly y: number;
}

/** Sits on one side of a position, between it and the next. */
export interface Blade extends Position {
  readonly side: 'right' | 'bottom';
}

export type Tile =
  | (Position & { readonly type: 'plain'; readonly elevation: number })
  | (Position & { readonly type: 'start' })
  | (Position & { readonly type: 'low-ceiling' })
  | (Position & { readonly type: 'goal'; readonly length: number })
  | (Position & { readonly type: 'switch'; readonly group: string })
  | (Position & { readonly type: 'gate'; readonly group: string });

export interface Level {
  readonly id: string;
  readonly name: string;
  readonly tip: string;
  /** Total number of blocks, including the one in play. */
  readonly blocks: number;
  readonly startLength: number;
  /** In seconds. Every core level has one. */
  readonly timeLimit?: number;
  /** Every core level has this, and the level check makes sure that it's right. */
  readonly fewestMoves?: number;
  /** The floor spans x from 0 to width - 1 and y from 0 to height - 1. */
  readonly width: number;
  readonly height: number;
  readonly start: Position;
  /** Keyed by `positionKey`. A position with no tile is empty space. */
  readonly tiles: ReadonlyMap<string, Tile>;
  /** The switches in each group. A group's gates open once all of them have been down together. */
  readonly switchGroups: ReadonlyMap<string, readonly Position[]>;
  readonly blades: readonly Blade[];
  /** Where loose cubes are at first, sorted by y and then x. */
  readonly looseCubes: readonly Position[];
}

export const positionKey = (x: number, y: number): string => `${x},${y}`;

/** Sorts positions by y and then x. */
export const comparePositions = (a: Position, b: Position): number => a.y - b.y || a.x - b.x;

/** Whether there is a blade between two positions that are next to each other. */
export function hasBladeBetween({ blades }: Level, a: Position, b: Position): boolean {
  const side: Blade['side'] = a.y === b.y ? 'right' : 'bottom';
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return blades.some((blade) => blade.x === x && blade.y === y && blade.side === side);
}

export const tileAt = (level: Level, x: number, y: number): Tile | undefined => level.tiles.get(positionKey(x, y));
