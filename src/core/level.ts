export interface Position {
  readonly x: number;
  readonly y: number;
}

export type Tile =
  | (Position & { readonly type: 'plain'; readonly elevation: number })
  | (Position & { readonly type: 'start' })
  | (Position & { readonly type: 'low-ceiling' })
  | (Position & { readonly type: 'goal'; readonly length: number });

export interface Level {
  readonly id: string;
  readonly name: string;
  readonly tip: string;
  /** Total number of blocks, including the one in play. */
  readonly blocks: number;
  readonly startLength: number;
  /** The floor spans x from 0 to width - 1 and y from 0 to height - 1. */
  readonly width: number;
  readonly height: number;
  readonly start: Position;
  /** Keyed by `positionKey`. A position with no tile is empty space. */
  readonly tiles: ReadonlyMap<string, Tile>;
  /** Where loose cubes are at first, sorted by y and then x. */
  readonly looseCubes: readonly Position[];
}

export const positionKey = (x: number, y: number): string => `${x},${y}`;

export const tileAt = (level: Level, x: number, y: number): Tile | undefined => level.tiles.get(positionKey(x, y));
