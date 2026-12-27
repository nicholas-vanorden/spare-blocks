// Converts a text map, which level authors use to draft a level, into a level file.
// The format is described in "Drafting a level as a text map" in README.md. The game never reads text maps.
import type { Blade, Tile } from '../src/core/level.ts';
import { formatError, loadLevel, type LevelError } from '../src/core/load-level.ts';

export type ConvertResult =
  | { readonly ok: true; readonly json: string }
  | { readonly ok: false; readonly errors: readonly string[] };

const LOOSE_CUBE = 'c';

/** What a tile in a level file has besides its position. */
interface TileProperties {
  readonly type: Tile['type'];
  readonly elevation?: number;
}

/** What each map character stands for. Null is empty space. */
const TILES: ReadonlyMap<string, TileProperties | null> = new Map<string, TileProperties | null>([
  ['.', null],
  ['#', { type: 'plain' }],
  ['S', { type: 'start' }],
  ['G', { type: 'goal' }],
  ['T', { type: 'low-ceiling' }],
  [LOOSE_CUBE, { type: 'plain' }],
  ['W', { type: 'plain', elevation: 1 }],
  ...Array.from({ length: 9 }, (_, i) => [`${i + 1}`, { type: 'plain', elevation: -(i + 1) }] as const),
]);

const PROPERTY_KINDS: ReadonlyMap<string, 'text' | 'number'> = new Map([
  ['id', 'text'],
  ['name', 'text'],
  ['tip', 'text'],
  ['blocks', 'number'],
  ['startLength', 'number'],
  ['goalLength', 'number'],
  ['blades', 'text'],
]);

/** A line of the text map with its number, for error messages. */
interface Line {
  readonly number: number;
  readonly text: string;
}

/** What is on the map, as the level file lists it. */
interface Floor {
  readonly tiles: readonly object[];
  readonly blades: readonly Blade[];
  readonly looseCubes: readonly object[];
}

type Properties = Readonly<Record<string, string | number>>;

/** Returns the text of a valid level file, or everything wrong with the text map. */
export function convertTextMap(text: string): ConvertResult {
  const errors: string[] = [];
  const [propertyLines, rows] = splitTextMap(text);
  const { goalLength, blades, ...properties } = readProperties(propertyLines, errors);
  const floor = { ...readMap(rows, goalLength, errors), blades: readBlades(blades, errors) };
  if (rows.length === 0) errors.push('the map is missing. It goes after the properties and a blank line');
  if (errors.length > 0) return { ok: false, errors };

  const json = toJson(properties, floor);
  const loaded = loadLevel(json);
  if (loaded.ok) return { ok: true, json };
  // Every goal in the map shares one goalLength, so the same error can come up more than once.
  return { ok: false, errors: [...new Set(loaded.errors.map(formatTextMapError))] };
}

/** Splits a text map at its first blank line, leaving out blank lines around either part. */
function splitTextMap(text: string): [properties: Line[], rows: Line[]] {
  const lines = text.split(/\r?\n/).map((line, i) => ({ number: i + 1, text: line.trimEnd() }));
  const hasText = (line: Line) => line.text !== '';
  const used = lines.slice(lines.findIndex(hasText), lines.findLastIndex(hasText) + 1);
  const blank = used.findIndex((line) => !hasText(line));
  if (blank === -1) return [used, []];
  const rest = used.slice(blank);
  return [used.slice(0, blank), rest.slice(rest.findIndex(hasText))];
}

function readProperties(lines: readonly Line[], errors: string[]): Properties {
  const properties: Record<string, string | number> = {};
  const lineByName = new Map<string, number>();
  for (const { number, text } of lines) {
    const colon = text.indexOf(':');
    const name = text.slice(0, colon).trim();
    const value = text.slice(colon + 1).trim();
    const kind = PROPERTY_KINDS.get(name);
    const earlier = lineByName.get(name);
    if (colon === -1) errors.push(`line ${number}: must be a property, such as "name: First roll"`);
    else if (!kind) errors.push(`line ${number}: ${JSON.stringify(name)} is not a known property`);
    else if (earlier !== undefined) errors.push(`line ${number}: "${name}" is already set on line ${earlier}`);
    else {
      lineByName.set(name, number);
      // Anything else stays text, which level loading then rejects.
      properties[name] = kind === 'number' && /^-?\d+$/.test(value) ? Number(value) : value;
    }
  }
  return properties;
}

/** Reads blades such as `1 3 bottom, 4 2 right`. They are between positions, so the map itself can't show them. */
function readBlades(value: string | number | undefined, errors: string[]): Blade[] {
  if (value === undefined) return [];
  return `${value}`.split(',').flatMap((item) => {
    const [, x, y, side] = /^(\d+)\s+(\d+)\s+(right|bottom)$/.exec(item.trim()) ?? [];
    if (side) return { x: Number(x), y: Number(y), side: side as Blade['side'] };
    errors.push(`blades: "${item.trim()}" must be a position and a side, such as "1 3 bottom" or "1 3 right"`);
    return [];
  });
}

function readMap(rows: readonly Line[], goalLength: string | number | undefined, errors: string[]): Omit<Floor, 'blades'> {
  const tiles: object[] = [];
  const looseCubes: object[] = [];
  rows.forEach(({ number, text }, y) => {
    const property = text.split(':', 1)[0]!.trim();
    if (text.includes(':') && PROPERTY_KINDS.has(property)) {
      errors.push(`line ${number}: "${property}" must come before the first blank line, which ends the properties`);
      return;
    }
    [...text].forEach((character, x) => {
      const tile = TILES.get(character);
      if (tile === undefined)
        errors.push(`line ${number}, column ${x + 1}: ${JSON.stringify(character)} is not a known map character`);
      else if (tile?.type === 'goal') tiles.push({ x, y, ...tile, length: goalLength });
      else if (tile) tiles.push({ x, y, ...tile });
      if (character === LOOSE_CUBE) looseCubes.push({ x, y });
    });
  });
  return { tiles, looseCubes };
}

/** Names the part of the text map that an error in the level file comes from. */
const formatTextMapError = ({ path, message }: LevelError): string =>
  formatError({
    message,
    path: path.replace(/^floors\[0\]\.tiles\[\d+\]\.length$/, 'goalLength').replace(/^floors\[0\]\.tiles$/, 'map'),
  }).replaceAll('floors[0].blades', 'blades');

/** Writes one tile, blade or loose cube per line, so that level files stay readable. */
function toJson(properties: Properties, { tiles, blades, looseCubes }: Floor): string {
  const propertyLines = Object.entries({ formatVersion: 1, ...properties }).map(
    ([name, value]) => `  "${name}": ${JSON.stringify(value)},`,
  );
  const objectLine = (object: object) => {
    const values = Object.entries(object).filter(([, value]) => value !== undefined);
    return `        { ${values.map(([name, value]) => `"${name}": ${JSON.stringify(value)}`).join(', ')} }`;
  };
  const list = (name: string, objects: readonly object[]) =>
    `      "${name}": [\n${objects.map(objectLine).join(',\n')}\n      ]`;
  const lists = [list('tiles', tiles)];
  if (blades.length > 0) lists.push(list('blades', blades));
  if (looseCubes.length > 0) lists.push(list('looseCubes', looseCubes));
  return `{
${propertyLines.join('\n')}
  "floors": [
    {
${lists.join(',\n')}
    }
  ]
}
`;
}
