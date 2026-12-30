import { comparePositions, positionKey, type Blade, type Level, type Position, type Tile } from './level.ts';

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
  'low-ceiling': [],
  goal: ['length'],
  switch: ['group'],
  gate: ['group'],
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

  /** A whole number of at least 1 that can be left out. */
  optionalWholeNumber(value: unknown, path: string): number | undefined {
    return value === undefined ? undefined : this.wholeNumber(value, path, 1);
  }

  /** The `x` and `y` of a tile, or of something on the floor. */
  position({ x, y }: JsonObject, path: string): Position | undefined {
    const column = this.wholeNumber(x, `${path}.x`, 0);
    const row = this.wholeNumber(y, `${path}.y`, 0);
    return column === undefined || row === undefined ? undefined : { x: column, y: row };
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

  const known = ['formatVersion', 'id', 'name', 'tip', 'blocks', 'startLength', 'timeLimit', 'fewestMoves', 'floors'];
  reader.onlyProperties(file, known, '');
  const id = reader.text(file.id, 'id');
  const name = reader.text(file.name, 'name');
  const tip = reader.text(file.tip, 'tip');
  const blocks = reader.wholeNumber(file.blocks, 'blocks', 1);
  const startLength =
    file.startLength === undefined ? DEFAULT_START_LENGTH : reader.length(file.startLength, 'startLength');
  const timeLimit = reader.optionalWholeNumber(file.timeLimit, 'timeLimit');
  const fewestMoves = reader.optionalWholeNumber(file.fewestMoves, 'fewestMoves');
  const floor = readFloors(reader, file.floors);

  if (id === undefined || name === undefined || tip === undefined) return;
  if (blocks === undefined || startLength === undefined || !floor) return;
  return { id, name, tip, blocks, startLength, timeLimit, fewestMoves, ...floor };
}

type Floor = Pick<Level, 'width' | 'height' | 'start' | 'tiles' | 'switchGroups' | 'blades' | 'looseCubes'>;

function readFloors(reader: Reader, value: unknown): Floor | undefined {
  const floors = reader.list(value, 'floors');
  if (!floors) return;
  if (floors.length !== 1) return reader.fail('floors', `must contain exactly one floor, but has ${floors.length}`);

  const floor = reader.object(floors[0], 'floors[0]');
  if (!floor) return;
  reader.onlyProperties(floor, ['tiles', 'blades', 'looseCubes'], 'floors[0].');
  const errorsBefore = reader.errors.length;
  const grid = readTiles(reader, floor.tiles, 'floors[0].tiles');
  // A tile with an error is missing from the grid, so what is on or next to it can't be judged.
  const tiles = reader.errors.length === errorsBefore ? grid?.tiles : undefined;
  const blades = floor.blades === undefined ? [] : readBlades(reader, floor.blades, 'floors[0].blades', tiles);
  const looseCubes =
    floor.looseCubes === undefined ? [] : readLooseCubes(reader, floor.looseCubes, 'floors[0].looseCubes', tiles);
  return grid && blades && looseCubes && { ...grid, blades, looseCubes };
}

function readTiles(reader: Reader, value: unknown, path: string): Omit<Floor, 'blades' | 'looseCubes'> | undefined {
  const list = reader.list(value, path);
  if (!list) return;

  const errorsBefore = reader.errors.length;
  const tiles = new Map<string, Tile>();
  const switchGroups = new Map<string, Position[]>();
  const pathByPlace = new Map<string, string>();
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
    if (!claimPlace(reader, pathByPlace, placeName(tile), tilePath)) return;
    tiles.set(positionKey(tile.x, tile.y), tile);
    const { x, y } = tile;
    if (tile.type === 'start') start = { x, y };
    if (tile.type === 'switch') {
      const group = switchGroups.get(tile.group);
      if (group) group.push({ x, y });
      else switchGroups.set(tile.group, [{ x, y }]);
    }
    width = Math.max(width, tile.x + 1);
    height = Math.max(height, tile.y + 1);
  });

  // A tile with an error could be the missing switch.
  if (reader.errors.length === errorsBefore) checkGates(reader, tiles, switchGroups, pathByPlace);
  if (starts !== 1) reader.fail(path, `must contain exactly one start tile, but has ${starts}`);
  if (goals !== 1) reader.fail(path, `must contain exactly one goal tile, but has ${goals}`);
  return start && { width, height, start, tiles, switchGroups };
}

/** Checks that every gate can be opened, which needs a switch in its group. */
function checkGates(
  reader: Reader,
  tiles: ReadonlyMap<string, Tile>,
  switchGroups: Level['switchGroups'],
  pathByPlace: ReadonlyMap<string, string>,
): void {
  for (const tile of tiles.values())
    if (tile.type === 'gate' && !switchGroups.has(tile.group))
      reader.fail(pathByPlace.get(placeName(tile))!, `is a gate in group ${JSON.stringify(tile.group)}, which has no switch`);
}

const placeName = ({ x, y }: Position): string => `x ${x}, y ${y}`;

/** Adds what is at `path` to `pathByPlace`, or an error if something in the same list is already in that place. */
function claimPlace(reader: Reader, pathByPlace: Map<string, string>, place: string, path: string): boolean {
  const other = pathByPlace.get(place);
  if (other) reader.fail(path, `is in the same position as ${other} (${place})`);
  else pathByPlace.set(place, path);
  return other === undefined;
}

/** Reads blades, and checks that each is next to a tile if `tiles` is given. */
function readBlades(
  reader: Reader,
  value: unknown,
  path: string,
  tiles: ReadonlyMap<string, Tile> | undefined,
): Blade[] | undefined {
  const list = reader.list(value, path);
  if (!list) return;

  const blades: Blade[] = [];
  const pathByPlace = new Map<string, string>();
  list.forEach((item, i) => {
    const bladePath = `${path}[${i}]`;
    const blade = reader.object(item, bladePath);
    if (!blade) return;
    reader.onlyProperties(blade, ['x', 'y', 'side'], `${bladePath}.`, ' of a blade');
    const position = reader.position(blade, bladePath);
    const { side } = blade;
    if (side === undefined) return reader.fail(`${bladePath}.side`, 'is missing');
    if (side !== 'right' && side !== 'bottom')
      return reader.fail(`${bladePath}.side`, `must be "right" or "bottom", but is ${JSON.stringify(side)}`);
    if (!position) return;

    if (!claimPlace(reader, pathByPlace, `${side} side of ${placeName(position)}`, bladePath)) return;
    const { x, y } = position;
    const beyond = side === 'right' ? positionKey(x + 1, y) : positionKey(x, y + 1);
    if (tiles && !tiles.has(positionKey(x, y)) && !tiles.has(beyond))
      reader.fail(bladePath, 'must be next to a tile, but has empty space on both sides');
    blades.push({ x, y, side });
  });
  return blades;
}

/** Why a loose cube can't be on a tile, or undefined if it can. */
function looseCubeProblem(tile: Tile | undefined): string | undefined {
  if (!tile) return 'is empty space';
  if (tile.type === 'switch') return undefined;
  if (tile.type !== 'plain') return `is a ${tile.type} tile`;
  return tile.elevation === 0 ? undefined : `has an elevation of ${tile.elevation}`;
}

/** Reads loose cubes, and checks what they are on if `tiles` is given. */
function readLooseCubes(
  reader: Reader,
  value: unknown,
  path: string,
  tiles: ReadonlyMap<string, Tile> | undefined,
): Position[] | undefined {
  const list = reader.list(value, path);
  if (!list) return;

  const cubes: Position[] = [];
  const pathByPlace = new Map<string, string>();
  list.forEach((item, i) => {
    const cubePath = `${path}[${i}]`;
    const cube = reader.object(item, cubePath);
    if (!cube) return;
    reader.onlyProperties(cube, ['x', 'y'], `${cubePath}.`, ' of a loose cube');
    const position = reader.position(cube, cubePath);
    if (!position) return;

    const place = placeName(position);
    if (!claimPlace(reader, pathByPlace, place, cubePath)) return;
    const problem = tiles && looseCubeProblem(tiles.get(positionKey(position.x, position.y)));
    if (problem) reader.fail(cubePath, `must be on a switch or a plain tile with an elevation of 0, but ${place} ${problem}`);
    cubes.push(position);
  });
  return cubes.sort(comparePositions);
}

function readTile(reader: Reader, value: unknown, path: string): Tile | undefined {
  const tile = reader.object(value, path);
  if (!tile) return;
  const position = reader.position(tile, path);
  const { type } = tile;
  if (type === undefined) return reader.fail(`${path}.type`, 'is missing');
  if (!isTileType(type)) return reader.fail(`${path}.type`, `${JSON.stringify(type)} is not a known tile type`);

  reader.onlyProperties(tile, ['x', 'y', 'type', 'elevation', ...TILE_PROPERTIES[type]], `${path}.`, ` of a ${type} tile`);
  const elevation = reader.elevation(tile.elevation, `${path}.elevation`, type);
  if (type === 'goal') {
    const length = reader.length(tile.length, `${path}.length`);
    return position && length !== undefined ? { ...position, type, length } : undefined;
  }
  if (type === 'switch' || type === 'gate') {
    const group = reader.text(tile.group, `${path}.group`);
    return position && group !== undefined ? { ...position, type, group } : undefined;
  }
  if (!position || elevation === undefined) return;
  return type === 'plain' ? { ...position, type, elevation } : { ...position, type };
}
