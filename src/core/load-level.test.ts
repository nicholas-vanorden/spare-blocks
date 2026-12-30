import { expect, test } from 'vitest';
import { tileAt } from './level.ts';
import { loadLevel } from './load-level.ts';

const validFile = () => ({
  formatVersion: 1,
  id: 'tiny',
  name: 'Tiny',
  tip: 'Roll right.',
  blocks: 2,
  startLength: 3,
  floors: [
    {
      tiles: [
        { x: 0, y: 1, type: 'start' },
        { x: 1, y: 1, type: 'plain' },
        { x: 4, y: 2, type: 'goal', length: 3 },
      ],
    },
  ],
});

function loadValid(file: unknown) {
  const result = loadLevel(JSON.stringify(file));
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.level;
}

test('a valid file loads', () => {
  const level = loadValid(validFile());
  expect(level).toMatchObject({
    id: 'tiny',
    name: 'Tiny',
    tip: 'Roll right.',
    blocks: 2,
    startLength: 3,
    width: 5,
    height: 3,
    start: { x: 0, y: 1 },
  });
  expect(tileAt(level, 1, 1)?.type).toBe('plain');
  expect(tileAt(level, 4, 2)).toEqual({ x: 4, y: 2, type: 'goal', length: 3 });
  expect(tileAt(level, 0, 0)).toBeUndefined();
});

test('the starting length defaults to 2', () => {
  const { startLength: _, ...file } = validFile();
  expect(loadValid(file).startLength).toBe(2);
});

test('a start and goal length of 20 are allowed', () => {
  const file = validFile();
  file.startLength = 20;
  file.floors[0]!.tiles[2]!.length = 20;
  const level = loadValid(file);
  expect(level.startLength).toBe(20);
  expect(tileAt(level, 4, 2)).toMatchObject({ length: 20 });
});

test('a time limit and the fewest moves load', () => {
  expect(loadValid({ ...validFile(), timeLimit: 30, fewestMoves: 8 })).toMatchObject({ timeLimit: 30, fewestMoves: 8 });
});

test('a level can leave out its time limit and fewest moves', () => {
  const level = loadValid(validFile());
  expect(level.timeLimit).toBeUndefined();
  expect(level.fewestMoves).toBeUndefined();
});

test('a plain tile can be lowered or raised, and is flush by default', () => {
  const file: Json = validFile();
  file.floors[0].tiles.push(
    { x: 2, y: 1, type: 'plain', elevation: -20 },
    { x: 3, y: 1, type: 'plain', elevation: 20 },
  );
  const level = loadValid(file);
  expect(tileAt(level, 1, 1)).toEqual({ x: 1, y: 1, type: 'plain', elevation: 0 });
  expect(tileAt(level, 2, 1)).toEqual({ x: 2, y: 1, type: 'plain', elevation: -20 });
  expect(tileAt(level, 3, 1)).toEqual({ x: 3, y: 1, type: 'plain', elevation: 20 });
});

test('a low ceiling tile loads', () => {
  const file: Json = validFile();
  file.floors[0].tiles.push({ x: 2, y: 1, type: 'low-ceiling' });
  expect(tileAt(loadValid(file), 2, 1)).toEqual({ x: 2, y: 1, type: 'low-ceiling' });
});

test('switches and gates load with any number of groups', () => {
  const file: Json = validFile();
  file.floors[0].tiles.push(
    { x: 2, y: 1, type: 'gate', group: 'b' },
    { x: 3, y: 1, type: 'switch', group: 'west' },
    { x: 0, y: 2, type: 'switch', group: 'b' },
    { x: 1, y: 2, type: 'switch', group: 'west' },
    { x: 2, y: 2, type: 'switch', group: '__proto__' },
  );
  const level = loadValid(file);
  expect(tileAt(level, 2, 1)).toEqual({ x: 2, y: 1, type: 'gate', group: 'b' });
  expect(tileAt(level, 3, 1)).toEqual({ x: 3, y: 1, type: 'switch', group: 'west' });
  expect([...level.switchGroups]).toEqual([
    ['west', [{ x: 3, y: 1 }, { x: 1, y: 2 }]],
    ['b', [{ x: 0, y: 2 }]],
    ['__proto__', [{ x: 2, y: 2 }]],
  ]);
});

test('a loose cube can be on a switch', () => {
  const file: Json = validFile();
  file.floors[0].tiles.push({ x: 2, y: 1, type: 'switch', group: 'a' });
  file.floors[0].looseCubes = [{ x: 2, y: 1 }];
  expect(loadValid(file).looseCubes).toEqual([{ x: 2, y: 1 }]);
});

test('any tile can have an elevation of 0', () => {
  const file: Json = validFile();
  for (const tile of file.floors[0].tiles) tile.elevation = 0;
  expect(loadValid(file)).toEqual(loadValid(validFile()));
});

test('a level without loose cubes has none', () => {
  expect(loadValid(validFile()).looseCubes).toEqual([]);
});

test('loose cubes load sorted by y and then x', () => {
  const file: Json = validFile();
  const { tiles } = file.floors[0];
  tiles.push({ x: 0, y: 2, type: 'plain' }, { x: 2, y: 1, type: 'plain' });
  file.floors[0].looseCubes = [{ x: 0, y: 2 }, { x: 2, y: 1 }, { x: 1, y: 1 }];
  expect(loadValid(file).looseCubes).toEqual([{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 0, y: 2 }]);
});

test('a level without blades has none', () => {
  expect(loadValid(validFile()).blades).toEqual([]);
});

test('blades load on the right and bottom sides of a position', () => {
  const file: Json = validFile();
  const blades = [{ x: 0, y: 1, side: 'right' }, { x: 0, y: 1, side: 'bottom' }];
  file.floors[0].blades = blades;
  expect(loadValid(file).blades).toEqual(blades);
});

test('a blade can be on the outer side of a tile', () => {
  const file: Json = validFile();
  const blades = [{ x: 1, y: 0, side: 'bottom' }, { x: 3, y: 2, side: 'right' }, { x: 4, y: 2, side: 'right' }];
  file.floors[0].blades = blades;
  expect(loadValid(file).blades).toEqual(blades);
});

type Json = Record<string, any>;

/** The errors for a valid file after `change` has broken it, as "path: message". */
function errorsAfter(change: (file: Json, tiles: Json[]) => void): string[] {
  const file: Json = validFile();
  change(file, file.floors[0].tiles);
  const result = loadLevel(JSON.stringify(file));
  return result.ok ? [] : result.errors.map((e) => `${e.path}: ${e.message}`);
}

test('text that is not JSON is an error', () => {
  const result = loadLevel('{ "id": ');
  expect(result).toMatchObject({ ok: false, errors: [{ path: '', message: expect.stringMatching(/^not valid JSON/) }] });
});

test.each(['null', '[]', '"level"', '3'])('a file containing just %s is an error', (text) => {
  expect(loadLevel(text)).toEqual({ ok: false, errors: [{ path: '', message: 'must be an object' }] });
});

test.each<[string, (file: Json, tiles: Json[]) => void, string]>([
  ['a missing format version', (f) => delete f.formatVersion, 'formatVersion: is missing'],
  ['an unknown format version', (f) => (f.formatVersion = 2), 'formatVersion: must be 1, but is 2'],
  ['a missing id', (f) => delete f.id, 'id: is missing'],
  ['an empty id', (f) => (f.id = ''), 'id: must be text that is not empty'],
  ['a non-text id', (f) => (f.id = 7), 'id: must be text that is not empty'],
  ['a missing name', (f) => delete f.name, 'name: is missing'],
  ['a non-text tip', (f) => (f.tip = null), 'tip: must be text that is not empty'],
  ['missing blocks', (f) => delete f.blocks, 'blocks: is missing'],
  ['no blocks', (f) => (f.blocks = 0), 'blocks: must be a whole number of at least 1'],
  ['a fraction of a block', (f) => (f.blocks = 1.5), 'blocks: must be a whole number of at least 1'],
  ['a start length of 0', (f) => (f.startLength = 0), 'startLength: must be a whole number from 1 to 20'],
  ['a start length in text', (f) => (f.startLength = '2'), 'startLength: must be a whole number from 1 to 20'],
  ['a start length over 20', (f) => (f.startLength = 21), 'startLength: must be a whole number from 1 to 20'],
  ['a time limit of 0', (f) => (f.timeLimit = 0), 'timeLimit: must be a whole number of at least 1'],
  ['a time limit with a fraction', (f) => (f.timeLimit = 30.5), 'timeLimit: must be a whole number of at least 1'],
  ['a time limit in text', (f) => (f.timeLimit = '30'), 'timeLimit: must be a whole number of at least 1'],
  ['fewest moves of 0', (f) => (f.fewestMoves = 0), 'fewestMoves: must be a whole number of at least 1'],
  ['fewest moves of null', (f) => (f.fewestMoves = null), 'fewestMoves: must be a whole number of at least 1'],
  ['an unknown level property', (f) => (f.author = 'me'), 'author: is not a known property'],
  ['missing floors', (f) => delete f.floors, 'floors: is missing'],
  ['floors that are not a list', (f) => (f.floors = {}), 'floors: must be a list'],
  ['no floors', (f) => (f.floors = []), 'floors: must contain exactly one floor, but has 0'],
  ['two floors', (f) => f.floors.push(f.floors[0]), 'floors: must contain exactly one floor, but has 2'],
  ['a floor that is not an object', (f) => (f.floors = [1]), 'floors[0]: must be an object'],
  ['an unknown floor property', (f) => (f.floors[0].lava = []), 'floors[0].lava: is not a known property'],
  ['missing tiles', (f) => delete f.floors[0].tiles, 'floors[0].tiles: is missing'],
  ['tiles that are not a list', (f) => (f.floors[0].tiles = 'S#G'), 'floors[0].tiles: must be a list'],
  ['a tile that is not an object', (_, t) => t.push(null as any), 'floors[0].tiles[3]: must be an object'],
  ['a tile without x', (_, t) => delete t[1]!.x, 'floors[0].tiles[1].x: is missing'],
  ['a negative y', (_, t) => (t[1]!.y = -1), 'floors[0].tiles[1].y: must be a whole number of at least 0'],
  ['a tile without a type', (_, t) => delete t[1]!.type, 'floors[0].tiles[1].type: is missing'],
  ['an unknown tile type', (_, t) => (t[1]!.type = 'lava'), 'floors[0].tiles[1].type: "lava" is not a known tile type'],
  ['a type that is not text', (_, t) => (t[1]!.type = 4), 'floors[0].tiles[1].type: 4 is not a known tile type'],
  ['an unknown tile property', (_, t) => (t[1]!.color = 'red'), 'floors[0].tiles[1].color: is not a known property of a plain tile'],
  ['a length on a plain tile', (_, t) => (t[1]!.length = 2), 'floors[0].tiles[1].length: is not a known property of a plain tile'],
  ['an elevation that is not whole', (_, t) => (t[1]!.elevation = -1.5), 'floors[0].tiles[1].elevation: must be a whole number from -20 to 20'],
  ['an elevation in text', (_, t) => (t[1]!.elevation = '1'), 'floors[0].tiles[1].elevation: must be a whole number from -20 to 20'],
  ['an elevation below -20', (_, t) => (t[1]!.elevation = -21), 'floors[0].tiles[1].elevation: must be a whole number from -20 to 20'],
  ['an elevation above 20', (_, t) => (t[1]!.elevation = 21), 'floors[0].tiles[1].elevation: must be a whole number from -20 to 20'],
  ['a lowered start', (_, t) => (t[0]!.elevation = -1), 'floors[0].tiles[0].elevation: must be 0 on a start tile'],
  ['a raised goal', (_, t) => (t[2]!.elevation = 1), 'floors[0].tiles[2].elevation: must be 0 on a goal tile'],
  [
    'a raised low ceiling tile',
    (_, t) => t.push({ x: 2, y: 1, type: 'low-ceiling', elevation: 1 }),
    'floors[0].tiles[3].elevation: must be 0 on a low-ceiling tile',
  ],
  [
    'an unknown low ceiling property',
    (_, t) => t.push({ x: 2, y: 1, type: 'low-ceiling', height: 1 }),
    'floors[0].tiles[3].height: is not a known property of a low-ceiling tile',
  ],
  ['a switch without a group', (_, t) => t.push({ x: 2, y: 1, type: 'switch' }), 'floors[0].tiles[3].group: is missing'],
  ['a gate with an empty group', (_, t) => t.push({ x: 2, y: 1, type: 'gate', group: '' }), 'floors[0].tiles[3].group: must be text that is not empty'],
  ['a group that is not text', (_, t) => t.push({ x: 2, y: 1, type: 'switch', group: 1 }), 'floors[0].tiles[3].group: must be text that is not empty'],
  ['a group on a plain tile', (_, t) => (t[1]!.group = 'a'), 'floors[0].tiles[1].group: is not a known property of a plain tile'],
  ['a raised switch', (_, t) => t.push({ x: 2, y: 1, type: 'switch', group: 'a', elevation: 1 }), 'floors[0].tiles[3].elevation: must be 0 on a switch tile'],
  [
    'a gate whose group has no switch',
    (_, t) => t.push({ x: 2, y: 1, type: 'switch', group: 'a' }, { x: 3, y: 1, type: 'gate', group: 'b' }),
    'floors[0].tiles[4]: is a gate in group "b", which has no switch',
  ],
  [
    'a gate whose switch is itself wrong',
    (_, t) => t.push({ x: 2, type: 'switch', group: 'a' }, { x: 3, y: 1, type: 'gate', group: 'a' }),
    'floors[0].tiles[3].y: is missing', // Not also reported as a gate without a switch.
  ],
  [
    'a loose cube on a gate',
    (f, t) => {
      t.push({ x: 2, y: 1, type: 'switch', group: 'a' }, { x: 3, y: 1, type: 'gate', group: 'a' });
      f.floors[0].looseCubes = [{ x: 3, y: 1 }];
    },
    'floors[0].looseCubes[0]: must be on a switch or a plain tile with an elevation of 0, but x 3, y 1 is a gate tile',
  ],
  ['a goal without a length', (_, t) => delete t[2]!.length, 'floors[0].tiles[2].length: is missing'],
  ['a goal length of 0', (_, t) => (t[2]!.length = 0), 'floors[0].tiles[2].length: must be a whole number from 1 to 20'],
  ['a goal length over 20', (_, t) => (t[2]!.length = 21), 'floors[0].tiles[2].length: must be a whole number from 1 to 20'],
  [
    'two tiles in one position',
    (_, t) => t.push({ x: 1, y: 1, type: 'plain' }),
    'floors[0].tiles[3]: is in the same position as floors[0].tiles[1] (x 1, y 1)',
  ],
  ['loose cubes that are not a list', (f) => (f.floors[0].looseCubes = {}), 'floors[0].looseCubes: must be a list'],
  ['a loose cube that is not an object', (f) => (f.floors[0].looseCubes = [5]), 'floors[0].looseCubes[0]: must be an object'],
  ['a loose cube without y', (f) => (f.floors[0].looseCubes = [{ x: 1 }]), 'floors[0].looseCubes[0].y: is missing'],
  ['a loose cube with a negative x', (f) => (f.floors[0].looseCubes = [{ x: -1, y: 1 }]), 'floors[0].looseCubes[0].x: must be a whole number of at least 0'],
  ['an unknown loose cube property', (f) => (f.floors[0].looseCubes = [{ x: 1, y: 1, color: 'pink' }]), 'floors[0].looseCubes[0].color: is not a known property of a loose cube'],
  ['a loose cube on the start', (f) => (f.floors[0].looseCubes = [{ x: 0, y: 1 }]), 'floors[0].looseCubes[0]: must be on a switch or a plain tile with an elevation of 0, but x 0, y 1 is a start tile'],
  ['a loose cube on the goal', (f) => (f.floors[0].looseCubes = [{ x: 4, y: 2 }]), 'floors[0].looseCubes[0]: must be on a switch or a plain tile with an elevation of 0, but x 4, y 2 is a goal tile'],
  [
    'a loose cube under a low ceiling',
    (f, t) => {
      t.push({ x: 2, y: 1, type: 'low-ceiling' });
      f.floors[0].looseCubes = [{ x: 2, y: 1 }];
    },
    'floors[0].looseCubes[0]: must be on a switch or a plain tile with an elevation of 0, but x 2, y 1 is a low-ceiling tile',
  ],
  ['a loose cube on empty space', (f) => (f.floors[0].looseCubes = [{ x: 9, y: 9 }]), 'floors[0].looseCubes[0]: must be on a switch or a plain tile with an elevation of 0, but x 9, y 9 is empty space'],
  [
    'two loose cubes in one position',
    (f) => (f.floors[0].looseCubes = [{ x: 1, y: 1 }, { x: 1, y: 1 }]),
    'floors[0].looseCubes[1]: is in the same position as floors[0].looseCubes[0] (x 1, y 1)',
  ],
  [
    'a loose cube on a tile that is itself wrong',
    (f, t) => {
      t[1]!.type = 'lava';
      f.floors[0].looseCubes = [{ x: 1, y: 1 }];
    },
    'floors[0].tiles[1].type: "lava" is not a known tile type', // Not also reported as empty space.
  ],
  ['blades that are not a list', (f) => (f.floors[0].blades = {}), 'floors[0].blades: must be a list'],
  ['a blade that is not an object', (f) => (f.floors[0].blades = [5]), 'floors[0].blades[0]: must be an object'],
  ['a blade without x', (f) => (f.floors[0].blades = [{ y: 1, side: 'right' }]), 'floors[0].blades[0].x: is missing'],
  ['a blade without a side', (f) => (f.floors[0].blades = [{ x: 1, y: 1 }]), 'floors[0].blades[0].side: is missing'],
  ['a blade on an unknown side', (f) => (f.floors[0].blades = [{ x: 1, y: 1, side: 'left' }]), 'floors[0].blades[0].side: must be "right" or "bottom", but is "left"'],
  ['an unknown blade property', (f) => (f.floors[0].blades = [{ x: 1, y: 1, side: 'right', color: 'red' }]), 'floors[0].blades[0].color: is not a known property of a blade'],
  [
    'two blades in one position',
    (f) => (f.floors[0].blades = [{ x: 1, y: 1, side: 'right' }, { x: 1, y: 1, side: 'right' }]),
    'floors[0].blades[1]: is in the same position as floors[0].blades[0] (right side of x 1, y 1)',
  ],
  ['a blade away from every tile', (f) => (f.floors[0].blades = [{ x: 9, y: 9, side: 'bottom' }]), 'floors[0].blades[0]: must be next to a tile, but has empty space on both sides'],
  [
    'a blade next to a tile that is itself wrong',
    (f, t) => {
      t[1]!.type = 'lava';
      f.floors[0].blades = [{ x: 1, y: 1, side: 'bottom' }];
    },
    'floors[0].tiles[1].type: "lava" is not a known tile type',
  ],
  ['no start', (_, t) => t.shift(), 'floors[0].tiles: must contain exactly one start tile, but has 0'],
  ['two starts', (_, t) => t.push({ x: 0, y: 0, type: 'start' }), 'floors[0].tiles: must contain exactly one start tile, but has 2'],
  ['no goal', (_, t) => t.pop(), 'floors[0].tiles: must contain exactly one goal tile, but has 0'],
  ['two goals', (_, t) => t.push({ x: 0, y: 0, type: 'goal', length: 2 }), 'floors[0].tiles: must contain exactly one goal tile, but has 2'],
])('%s is an error', (_, change, expected) => {
  expect(errorsAfter(change)).toEqual([expected]);
});

test('every problem in a file is reported', () => {
  const errors = errorsAfter((file, tiles) => {
    delete file.name;
    tiles[1]!.type = 'lava';
  });
  expect(errors).toEqual(['name: is missing', 'floors[0].tiles[1].type: "lava" is not a known tile type']);
});

test.each([
  ['a pit', -1],
  ['a raised tile', 1],
])('a loose cube on %s is an error', (_, elevation) => {
  const errors = errorsAfter((file, tiles) => {
    tiles[1]!.elevation = elevation;
    file.floors[0].looseCubes = [{ x: 1, y: 1 }];
  });
  expect(errors).toEqual([
    `floors[0].looseCubes[0]: must be on a switch or a plain tile with an elevation of 0, but x 1, y 1 has an elevation of ${elevation}`,
  ]);
});
