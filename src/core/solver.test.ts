import { expect, test } from 'vitest';
import firstRoll from '../../public/levels/first-roll.json?raw';
import lowCeiling from '../../public/levels/low-ceiling.json?raw';
import sacrifice from '../../public/levels/sacrifice.json?raw';
import sticky from '../../public/levels/sticky.json?raw';
import theBlade from '../../public/levels/the-blade.json?raw';
import twoAtOnce from '../../public/levels/two-at-once.json?raw';
import { loadLevel } from './load-level.ts';
import { initialState, move } from './rules.ts';
import { solve } from './solver.ts';

const LIMIT = 200_000;

function load(text: string) {
  const result = loadLevel(text);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.level;
}

/** Four tiles in a row: the start, two plain tiles and a goal of `length`. */
const corridor = (length: number) =>
  load(
    JSON.stringify({
      formatVersion: 1,
      id: 'corridor',
      name: 'Corridor',
      tip: 'Roll right.',
      blocks: 2,
      floors: [
        {
          tiles: [
            { x: 0, y: 0, type: 'start' },
            { x: 1, y: 0, type: 'plain' },
            { x: 2, y: 0, type: 'plain' },
            { x: 3, y: 0, type: 'goal', length },
          ],
        },
      ],
    }),
  );

test.each([
  ['First roll', firstRoll, 8],
  ['Sticky', sticky, 11],
  ['Low ceiling', lowCeiling, 15],
  ['The blade', theBlade, 18],
  ['Two at once', twoAtOnce, 30],
])('%s takes the fewest moves the prototype found', (_, text, moves) => {
  const level = load(text);
  const result = solve(level, LIMIT);
  if (result.outcome !== 'solved') throw new Error(result.outcome);
  expect(result.path).toHaveLength(moves);

  let state = initialState(level);
  for (const next of result.path) state = move(level, state, next)!.state;
  expect(state.status).toBe('won');
});

test('Sacrifice takes 14 moves', () => {
  const result = solve(load(sacrifice), LIMIT);
  if (result.outcome !== 'solved') throw new Error(result.outcome);
  expect(result.path).toHaveLength(14);
});

test.each([
  ['Sacrifice', sacrifice],
  ['Two at once', twoAtOnce],
])('%s is unsolvable with one block', (_, text) => {
  const level = load(JSON.stringify({ ...JSON.parse(text), blocks: 1 }));
  expect(solve(level, LIMIT)).toEqual({ outcome: 'unsolvable' });
});

test('a solved level has the shortest path', () => {
  expect(solve(corridor(2), LIMIT)).toEqual({ outcome: 'solved', path: ['R', 'R'] });
});

// The cut keeps the two cubes on the right, but only the one on the left is next to the goal and short enough for it.
test('the solver swaps to another piece if that wins', () => {
  const level = load(
    JSON.stringify({
      formatVersion: 1,
      id: 'swap',
      name: 'Swap',
      tip: 'Take the other piece.',
      blocks: 1,
      startLength: 3,
      floors: [
        {
          tiles: [
            { x: 0, y: 0, type: 'start' },
            { x: 1, y: 0, type: 'plain' },
            { x: 2, y: 0, type: 'plain' },
            { x: 3, y: 0, type: 'plain' },
            { x: 1, y: 1, type: 'goal', length: 1 },
          ],
          blades: [{ x: 1, y: 0, side: 'right' }],
        },
      ],
    }),
  );
  expect(solve(level, LIMIT)).toEqual({ outcome: 'solved', path: ['R', 'swap', 'D'] });
});

test('a level whose goal needs another length is proven unsolvable', () => {
  expect(solve(corridor(3), LIMIT)).toEqual({ outcome: 'unsolvable' });
});

test('the solver gives up when there are more states than its limit', () => {
  expect(solve(load(firstRoll), 10)).toEqual({ outcome: 'gave-up' });
});

// The block can stand on 0 or 3, or lie on 1 and 2, with a spare or without: six states.
test('a level is only proven unsolvable if every state fits within the limit', () => {
  expect(solve(corridor(3), 6)).toEqual({ outcome: 'unsolvable' });
  expect(solve(corridor(3), 5)).toEqual({ outcome: 'gave-up' });
});
