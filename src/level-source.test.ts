import { expect, test } from 'vitest';
import { loadLevel } from './core/load-level';
import { combineLevels, keepLoaded, type LevelEntry } from './level-source';

/** The entry for a level file with this ID. A name tells apart files that share one. */
function entry(file: string, id: string, name = id): LevelEntry {
  const tiles = [{ x: 0, y: 0, type: 'start' }, { x: 1, y: 0, type: 'goal', length: 2 }];
  const result = loadLevel(JSON.stringify({ formatVersion: 1, id, name, tip: 'Roll.', blocks: 1, floors: [{ tiles }] }));
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return { file, result };
}

const broken = (file: string): LevelEntry => ({ file, result: loadLevel('not JSON') });

/** The ID of each level, or the file name if it can't be used. */
const listed = (entries: readonly LevelEntry[]) => entries.map(({ file, result }) => (result.ok ? result.level.id : file));

test('published levels come after the core levels, each in the order of their own index', () => {
  const core = [entry('z.json', 'z'), entry('b.json', 'b')];
  const published = [entry('y.json', 'y'), entry('a.json', 'a')];
  expect(listed(combineLevels(core, published))).toEqual(['z', 'b', 'y', 'a']);
});

test('without published levels, there are just the core levels', () => {
  const core = [entry('a.json', 'a')];
  expect(combineLevels(core, [])).toEqual(core);
});

test('a core level is used instead of a published level with the same ID', () => {
  const core = [entry('a.json', 'a', 'Core')];
  const other = entry('b.json', 'b');
  expect(combineLevels(core, [entry('new.json', 'a', 'Published'), other])).toEqual([...core, other]);
});

test('different levels can have the same file name in both sources', () => {
  const core = [entry('level.json', 'a')];
  const published = [entry('level.json', 'b')];
  expect(listed(combineLevels(core, published))).toEqual(['a', 'b']);
});

test('if published levels share an ID, the first is used', () => {
  const first = entry('a.json', 'a', 'First');
  expect(combineLevels([], [first, entry('b.json', 'a', 'Second')])).toEqual([first]);
});

test('files that can’t be used keep their place, and do not affect the others', () => {
  const core = [broken('a.json'), entry('b.json', 'b')];
  const published = [broken('a.json'), entry('c.json', 'c'), broken('d.json')];
  expect(listed(combineLevels(core, published))).toEqual(['a.json', 'b', 'a.json', 'c', 'd.json']);
});

test('a level that loaded earlier is kept if its file can’t be loaded again', () => {
  const earlier = [entry('a.json', 'a'), broken('b.json')];
  expect(keepLoaded(earlier, [broken('a.json'), broken('b.json')])).toEqual(earlier);
});

test('loading again otherwise replaces what loaded earlier', () => {
  const latest = [entry('b.json', 'b'), entry('a.json', 'a', 'New name'), broken('d.json')];
  expect(keepLoaded([entry('a.json', 'a', 'Old name'), broken('b.json'), entry('c.json', 'c')], latest)).toEqual(latest);
});
