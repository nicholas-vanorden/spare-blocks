import { positionKey, type Level, type Position, type Tile } from './level.ts';

export interface LevelError {
  /** Where the problem is, such as `floors[0].tiles[3].type`. Empty for the file as a whole. */
  readonly path: string;
  readonly message: string;
}

export const formatError = ({ path, message }: LevelError): string => (path ? `${path}: ${message}` : message);

export type LoadResult =
  | { readonly ok: true; readonly level: Level }
  | { readonly ok: false; readonly errors: readonly LevelError[] };

const FORMAT_VERSION = 1;
const DEFAULT_START_LENGTH = 2;
/** The longest starting length and goal length. A huge one in an untrusted file could freeze the game. */
const MAX_LENGTH = 20;
/** The deepest pit and highest raised tile, limited for the same reason. */
const MAX_ELEVATION = 20;

/** The properties each tile type has besides `x`, `y`, `type` and `elevation`. */
const TILE_PROPERTIES: Readonly<Record<Tile['type'], readonly string[]>> = {
  plain: [],
  start: [],
  goal: ['length'],
};

type JsonObject = Readonly<Record<string, unknown>>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isTileType = (value: unknown): value is Tile['type'] =>
  typeof value === 'string' && Object.hasOwn(TILE_PROPERTIES, value);

/** Turns the text of an untrusted level file into a valid level, or a list of everything wrong with it. */
export function loadLevel(text: string): LoadResult {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [{ path: '', message: `not valid JSON: ${(e as Error).message}` }] };
  }
  const reader = new Reader();
  const level = readLevel(reader, file);
  return level && reader.errors.length === 0 ? { ok: true, level } : { ok: false, errors: reader.errors };
}

/** Reads values out of parsed JSON. A value that is missing or wrong adds an error and comes back undefined. */
class Reader {
  readonly errors: LevelError[] = [];

  fail(path: string, message: string): undefined {
    this.errors.push({ path, message });
  }

  object(value: unknown, path: string): JsonObject | undefined {
    return isObject(value) ? value : this.fail(path, 'must be an object');
  }

  list(value: unknown, path: string): readonly unknown[] | undefined {
    if (value === undefined) return this.fail(path, 'is missing');
    return Array.isArray(value) ? value : this.fail(path, 'must be a list');
  }

  text(value: unknown, path: string): string | undefined {
    if (value === undefined) return this.fail(path, 'is missing');
    return typeof value === 'string' && value !== '' ? value : this.fail(path, 'must be text that is not empty');
  }

  wholeNumber(value: unknown, path: string, min: number, max?: number): number | undefined {
    if (value === undefined) return this.fail(path, 'is missing');
    if (Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= (max ?? Infinity))
      return value as number;
    return this.fail(path, `must be a whole number ${max === undefined ? `of at least ${min}` : `from ${min} to ${max}`}`);
  }

  /** The length of a block, or the one a goal needs. */
  length(value: unknown, path: string): number | undefined {
    return this.wholeNumber(value, path, 1, MAX_LENGTH);
  }

  /** A tile's elevation, which is 0 if left out. Only plain tiles can have another one. */
  elevation(value: unknown, path: string, type: Tile['type']): number | undefined {
    if (value === undefined || value === 0) return 0;
    if (type !== 'plain') return this.fail(path, `must be 0 on a ${type} tile`);
    return this.wholeNumber(value, path, -MAX_ELEVATION, MAX_ELEVATION);
  }

  onlyProperties(object: JsonObject, known: readonly string[], prefix: string, owner = ''): void {
    for (const name of Object.keys(object))
      if (!known.includes(name)) this.fail(prefix + name, `is not a known property${owner}`);
  }
}

function readLevel(reader: Reader, value: unknown): Level | undefined {
  const file = reader.object(value, '');
  if (!file) return;
  // Another version may give every other property a different meaning, so nothing else is worth checking.
  if (file.formatVersion === undefined) return reader.fail('formatVersion', 'is missing');
  if (file.formatVersion !== FORMAT_VERSION)
    return reader.fail('formatVersion', `must be ${FORMAT_VERSION}, but is ${JSON.stringify(file.formatVersion)}`);

  reader.onlyProperties(file, ['formatVersion', 'id', 'name', 'tip', 'blocks', 'startLength', 'floors'], '');
  const id = reader.text(file.id, 'id');
  const name = reader.text(file.name, 'name');
  const tip = reader.text(file.tip, 'tip');
  const blocks = reader.wholeNumber(file.blocks, 'blocks', 1);
  const startLength =
    file.startLength === undefined ? DEFAULT_START_LENGTH : reader.length(file.startLength, 'startLength');
  const floor = readFloors(reader, file.floors);

  if (id === undefined || name === undefined || tip === undefined) return;
  if (blocks === undefined || startLength === undefined || !floor) return;
  return { id, name, tip, blocks, startLength, ...floor };
}

type Floor = Pick<Level, 'width' | 'height' | 'start' | 'tiles'>;

function readFloors(reader: Reader, value: unknown): Floor | undefined {
  const floors = reader.list(value, 'floors');
  if (!floors) return;
  if (floors.length !== 1) return reader.fail('floors', `must contain exactly one floor, but has ${floors.length}`);

  const floor = reader.object(floors[0], 'floors[0]');
  if (!floor) return;
  reader.onlyProperties(floor, ['tiles'], 'floors[0].');
  return readTiles(reader, floor.tiles, 'floors[0].tiles');
}

function readTiles(reader: Reader, value: unknown, path: string): Floor | undefined {
  const list = reader.list(value, path);
  if (!list) return;

  const tiles = new Map<string, Tile>();
  const pathByPosition = new Map<string, string>();
  let start: Position | undefined;
  let starts = 0;
  let goals = 0;
  let width = 0;
  let height = 0;
  list.forEach((item, i) => {
    const tilePath = `${path}[${i}]`;
    // Counted by type alone, so that a start with a bad position isn't also reported as missing.
    if (isObject(item) && item.type === 'goal') goals++;
    if (isObject(item) && item.type === 'start') starts++;

    const tile = readTile(reader, item, tilePath);
    if (!tile) return;
    const key = positionKey(tile.x, tile.y);
    const other = pathByPosition.get(key);
    if (other) return reader.fail(tilePath, `is in the same position as ${other} (x ${tile.x}, y ${tile.y})`);
    pathByPosition.set(key, tilePath);
    tiles.set(key, tile);
    if (tile.type === 'start') start = { x: tile.x, y: tile.y };
    width = Math.max(width, tile.x + 1);
    height = Math.max(height, tile.y + 1);
  });

  if (starts !== 1) reader.fail(path, `must contain exactly one start tile, but has ${starts}`);
  if (goals !== 1) reader.fail(path, `must contain exactly one goal tile, but has ${goals}`);
  return start && { width, height, start, tiles };
}

function readTile(reader: Reader, value: unknown, path: string): Tile | undefined {
  const tile = reader.object(value, path);
  if (!tile) return;
  const x = reader.wholeNumber(tile.x, `${path}.x`, 0);
  const y = reader.wholeNumber(tile.y, `${path}.y`, 0);
  const { type } = tile;
  if (type === undefined) return reader.fail(`${path}.type`, 'is missing');
  if (!isTileType(type)) return reader.fail(`${path}.type`, `${JSON.stringify(type)} is not a known tile type`);

  reader.onlyProperties(tile, ['x', 'y', 'type', 'elevation', ...TILE_PROPERTIES[type]], `${path}.`, ` of a ${type} tile`);
  const elevation = reader.elevation(tile.elevation, `${path}.elevation`, type);
  if (type === 'goal') {
    const length = reader.length(tile.length, `${path}.length`);
    return x === undefined || y === undefined || length === undefined ? undefined : { x, y, type, length };
  }
  if (x === undefined || y === undefined || elevation === undefined) return;
  return type === 'plain' ? { x, y, type, elevation } : { x, y, type };
}
