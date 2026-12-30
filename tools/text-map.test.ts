import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadLevel } from '../src/core/load-level.ts';
import { convertTextMap } from './text-map.ts';

const HEADER = `id: tiny
name: Tiny
tip: Roll right: twice.
blocks: 1
goalLength: 2`;

function convert(text: string): string {
  const result = convertTextMap(text);
  if (!result.ok) throw new Error(result.errors.join('\n'));
  return result.json;
}

function errorsIn(text: string): readonly string[] {
  const result = convertTextMap(text);
  return result.ok ? [] : result.errors;
}

test('a text map becomes a level file', () => {
  expect(JSON.parse(convert(`${HEADER}\n\n.S#\n..G\n`))).toEqual({
    formatVersion: 1,
    id: 'tiny',
    name: 'Tiny',
    tip: 'Roll right: twice.',
    blocks: 1,
    floors: [
      {
        tiles: [
          { x: 1, y: 0, type: 'start' },
          { x: 2, y: 0, type: 'plain' },
          { x: 2, y: 1, type: 'goal', length: 2 },
        ],
      },
    ],
  });
});

test("the spec's map of First roll gives the core level", () => {
  const json = convert(`id: first-roll
name: First roll
tip: Roll the block and stand it up on the hole.
blocks: 1
timeLimit: 30
fewestMoves: 8
goalLength: 2

########
S#######
########
#######G
########
`);
  const coreLevel = loadLevel(readFileSync('public/levels/first-roll.json', 'utf8'));
  expect(coreLevel.ok).toBe(true);
  expect(loadLevel(json)).toEqual(coreLevel);
});

test('digits are pits of that depth, and W is a raised tile', () => {
  const { tiles } = JSON.parse(convert(`${HEADER}\n\nS19WG`)).floors[0];
  expect(tiles.slice(1, 4)).toEqual([
    { x: 1, y: 0, type: 'plain', elevation: -1 },
    { x: 2, y: 0, type: 'plain', elevation: -9 },
    { x: 3, y: 0, type: 'plain', elevation: 1 },
  ]);
});

test('T is a low ceiling tile', () => {
  const { tiles } = JSON.parse(convert(`${HEADER}\n\nSTG`)).floors[0];
  expect(tiles[1]).toEqual({ x: 1, y: 0, type: 'low-ceiling' });
});

test('a loose cube sits on a plain tile', () => {
  expect(JSON.parse(convert(`${HEADER}\n\nS#G\n.c`)).floors[0]).toEqual({
    tiles: [
      { x: 0, y: 0, type: 'start' },
      { x: 1, y: 0, type: 'plain' },
      { x: 2, y: 0, type: 'goal', length: 2 },
      { x: 1, y: 1, type: 'plain' },
    ],
    looseCubes: [{ x: 1, y: 1 }],
  });
});

test('blades are a list of positions and sides', () => {
  const json = convert(`${HEADER}\nblades: 1 0 bottom,  0 0  right\n\nS#G\n.c`);
  expect(JSON.parse(json).floors[0]).toMatchObject({
    blades: [{ x: 1, y: 0, side: 'bottom' }, { x: 0, y: 0, side: 'right' }],
    looseCubes: [{ x: 1, y: 1 }],
  });
  expect(JSON.parse(json)).not.toHaveProperty('blades');
});

test('a lowercase letter is a switch, and its capital is a gate of the same group', () => {
  const { tiles } = JSON.parse(convert(`${HEADER}\n\nSaAG\n.zZ`)).floors[0];
  expect(tiles).toEqual([
    { x: 0, y: 0, type: 'start' },
    { x: 1, y: 0, type: 'switch', group: 'a' },
    { x: 2, y: 0, type: 'gate', group: 'a' },
    { x: 3, y: 0, type: 'goal', length: 2 },
    { x: 1, y: 1, type: 'switch', group: 'z' },
    { x: 2, y: 1, type: 'gate', group: 'z' },
  ]);
});

test('symbols give characters for groups that have no letters, and for a loose cube on a switch', () => {
  const symbols = 'symbols: ! switch s, ? gate s,  +  switch  a  with  loose cube, 🧱 switch west';
  expect(JSON.parse(convert(`${HEADER}\n${symbols}\n\nS!?G\na+🧱`))).toMatchObject({
    floors: [
      {
        tiles: [
          { type: 'start' },
          { x: 1, y: 0, type: 'switch', group: 's' },
          { x: 2, y: 0, type: 'gate', group: 's' },
          { type: 'goal' },
          { x: 0, y: 1, type: 'switch', group: 'a' },
          { x: 1, y: 1, type: 'switch', group: 'a' },
          { x: 2, y: 1, type: 'switch', group: 'west' },
        ],
        looseCubes: [{ x: 1, y: 1 }],
      },
    ],
  });
});

test("the spec's map of Two at once gives the core level", () => {
  const json = convert(`id: two-at-once
name: Two at once
tip: Both blue switches must be down together. The gate then stays open.
blocks: 3
timeLimit: 70
fewestMoves: 30
goalLength: 2
blades: 3 2 bottom

#S###W..###
.###.W11#G#
#a#a#A11###
#####W11#.#
#####W..###
`);
  const coreLevel = loadLevel(readFileSync('public/levels/two-at-once.json', 'utf8'));
  expect(coreLevel.ok).toBe(true);
  expect(loadLevel(json)).toEqual(coreLevel);
});

test('the starting length is optional', () => {
  const file = JSON.parse(convert(`${HEADER}\nstartLength: 3\n\nS#G`));
  expect(file.startLength).toBe(3);
});

test('a time limit and the fewest moves are kept', () => {
  const file = JSON.parse(convert(`${HEADER}\ntimeLimit: 30\nfewestMoves: 8\n\nS#G`));
  expect(file).toMatchObject({ timeLimit: 30, fewestMoves: 8 });
});

test('text that looks like a number stays text', () => {
  expect(JSON.parse(convert(HEADER.replace('name: Tiny', 'name: 2048') + '\n\nS#G')).name).toBe('2048');
});

test('quotes and backslashes in text are kept', () => {
  const file = JSON.parse(convert(HEADER.replace('name: Tiny', 'name: The "\\" level') + '\n\nS#G'));
  expect(file.name).toBe('The "\\" level');
});

test('a blank row and the end of a short row are empty space', () => {
  const { tiles } = JSON.parse(convert(`${HEADER}\n\nS##\n\n#\n#G`)).floors[0];
  expect(tiles.slice(3)).toEqual([
    { x: 0, y: 2, type: 'plain' },
    { x: 0, y: 3, type: 'plain' },
    { x: 1, y: 3, type: 'goal', length: 2 },
  ]);
});

test('Windows line endings, spaces at line ends and extra blank lines around the map do not matter', () => {
  const messy = `\n${HEADER}\n\n\nS#  \n#G\n\n`.replaceAll('\n', '\r\n');
  expect(convert(messy)).toBe(convert(`${HEADER}\n\nS#\n#G`));
});

test.each([
  ['an unknown character', `${HEADER}\n\nS##\n#?G`, 'line 8, column 2: "?" is not a known map character'],
  ['a pit without a depth', `${HEADER}\n\nS0G`, 'line 7, column 2: "0" is not a known map character'],
  ['a space inside a row', `${HEADER}\n\nS #G`, 'line 7, column 2: " " is not a known map character'],
  ['an emoji', `${HEADER}\n\nS🧱#\n#G`, 'line 7, column 2: "🧱" is not a known map character'],
  ...[...'gstwC'].map((letter): [string, string, string] => [
    `the letter ${letter}`,
    `${HEADER}\n\nS${letter}G`,
    `line 7, column 2: "${letter}" is not a known map character`, // Its other case has another meaning.
  ]),
  ['a gate without a switch', `${HEADER}\n\nSb#\n.AG`, 'line 8, column 2: is a gate in group "a", which has no switch'],
  ['a symbol with an unknown meaning', `${HEADER}\nsymbols: ! lever a\n\nS#G`, 'symbols: "! lever a" must be a character and its meaning, such as "! switch s", "? gate s" or "+ switch a with loose cube"'],
  ['a gate with a loose cube', `${HEADER}\nsymbols: ! gate a with loose cube\n\nS#G`, 'symbols: "! gate a with loose cube" must be a character and its meaning, such as "! switch s", "? gate s" or "+ switch a with loose cube"'],
  ['empty symbols', `${HEADER}\nsymbols:\n\nS#G`, 'symbols: "" must be a character and its meaning, such as "! switch s", "? gate s" or "+ switch a with loose cube"'],
  ['a symbol that is a map character', `${HEADER}\nsymbols: W gate w\n\nS#G`, 'symbols: "W" already has a meaning'],
  ['a repeated symbol', `${HEADER}\nsymbols: ! switch s, ! gate s\n\nS#G`, 'symbols: "!" already has a meaning'],
  ['an unknown property', `${HEADER}\nauthor: me\n\nS#G`, 'line 6: "author" is not a known property'],
  ['a repeated property', `${HEADER}\nid: other\n\nS#G`, 'line 6: "id" is already set on line 1'],
  ['a line without a colon', `${HEADER}\nS#G\n\nS#G`, 'line 6: must be a property, such as "name: First roll"'],
  ['a missing property', `${HEADER.replace('name: Tiny\n', '')}\n\nS#G`, 'name: is missing'],
  ['an empty property', `${HEADER.replace('Tiny', '')}\n\nS#G`, 'name: must be text that is not empty'],
  ['blocks that are not a number', `${HEADER.replace('blocks: 1', 'blocks: one')}\n\nS#G`, 'blocks: must be a whole number of at least 1'],
  ['empty blocks', `${HEADER.replace('blocks: 1', 'blocks:')}\n\nS#G`, 'blocks: must be a whole number of at least 1'],
  ['a start length over 20', `${HEADER}\nstartLength: 21\n\nS#G`, 'startLength: must be a whole number from 1 to 20'],
  ['a time limit with a unit', `${HEADER}\ntimeLimit: 30s\n\nS#G`, 'timeLimit: must be a whole number of at least 1'],
  ['a missing goal length', `${HEADER.replace('\ngoalLength: 2', '')}\n\nS#G`, 'goalLength: is missing'],
  ['a goal length of 0', `${HEADER.replace('goalLength: 2', 'goalLength: 0')}\n\nS#G`, 'goalLength: must be a whole number from 1 to 20'],
  [
    'a blank line between properties',
    `${HEADER.replace('goalLength', '\ngoalLength')}\n\nS#G`,
    'line 6: "goalLength" must come before the first blank line, which ends the properties',
  ],
  ['a blade without a side', `${HEADER}\nblades: 1 0\n\nS#G`, 'blades: "1 0" must be a position and a side, such as "1 3 bottom" or "1 3 right"'],
  ['a blade on an unknown side', `${HEADER}\nblades: 1 0 right, 1 0 left\n\nS#G`, 'blades: "1 0 left" must be a position and a side, such as "1 3 bottom" or "1 3 right"'],
  ['empty blades', `${HEADER}\nblades:\n\nS#G`, 'blades: "" must be a position and a side, such as "1 3 bottom" or "1 3 right"'],
  ['a blade away from every tile', `${HEADER}\nblades: 7 7 right\n\nS#G`, 'blades[0]: must be next to a tile, but has empty space on both sides'],
  [
    'a repeated blade',
    `${HEADER}\nblades: 1 0 right, 1 0 right\n\nS#G`,
    'blades[1]: is in the same position as blades[0] (right side of x 1, y 0)',
  ],
  ['a missing map', HEADER, 'the map is missing. It goes after the properties and a blank line'],
  ['a map without a start', `${HEADER}\n\n##G`, 'map: must contain exactly one start tile, but has 0'],
  ['a map with two goals', `${HEADER}\n\nSGG`, 'map: must contain exactly one goal tile, but has 2'],
])('%s is an error', (_, text, expected) => {
  expect(errorsIn(text)).toEqual([expected]);
});

test('every unknown property and character is reported', () => {
  expect(errorsIn(`${HEADER}\ncolor: red\nblokcs: 2\n\nS?G\n!`)).toEqual([
    'line 6: "color" is not a known property',
    'line 7: "blokcs" is not a known property',
    'line 9, column 2: "?" is not a known map character',
    'line 10, column 1: "!" is not a known map character',
  ]);
});
