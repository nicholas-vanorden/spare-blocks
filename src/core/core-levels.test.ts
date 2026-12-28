// Shows that four core levels need the mechanic they are built around, which the six levels from the prototype don't.
//
// The method: take the mechanic away, and have the solver prove that the level can no longer be solved. The solver then
// searches every position that can be reached without the mechanic, so every solution of the real level must use it. For
// bridging and sinking, a move that uses the mechanic is refused. For a switch group, its gates never open.
import { afterEach, expect, test, vi } from 'vitest';
import firstRoll from '../../public/levels/first-roll.json?raw';
import deepEnd from '../../public/levels/deep-end.json?raw';
import lowCeiling from '../../public/levels/low-ceiling.json?raw';
import mindTheGap from '../../public/levels/mind-the-gap.json?raw';
import oneByOne from '../../public/levels/one-by-one.json?raw';
import sacrifice from '../../public/levels/sacrifice.json?raw';
import sticky from '../../public/levels/sticky.json?raw';
import theBlade from '../../public/levels/the-blade.json?raw';
import tooTall from '../../public/levels/too-tall.json?raw';
import twoAtOnce from '../../public/levels/two-at-once.json?raw';
import { positionKey } from './level.ts';
import { loadLevel } from './load-level.ts';
import { positionsUnder, type Block, type MoveResult, type State } from './rules.ts';
import { solve } from './solver.ts';

/** Whether a move uses a mechanic. */
type Uses = (before: State, result: MoveResult) => boolean;

const rules = vi.hoisted(() => ({ refused: [] as Uses[] }));
vi.mock('./rules.ts', async (importActual) => {
  const actual = await importActual<typeof import('./rules.ts')>();
  const move: typeof actual.move = (level, before, chosen) => {
    const result = actual.move(level, before, chosen);
    return result && rules.refused.some((uses) => uses(before, result)) ? null : result;
  };
  return { ...actual, move };
});
afterEach(() => {
  rules.refused = [];
});

const LIMIT = 200_000;

function load(text: string) {
  const result = loadLevel(text);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.level;
}

function fewestMoves(text: string): number {
  const result = solve(load(text), LIMIT);
  if (result.outcome !== 'solved') throw new Error(result.outcome);
  return result.path.length;
}

/** A level file with some of its tiles changed. */
function withTiles(text: string, change: (tile: { type: string; group?: string; elevation?: number }) => object): string {
  const file = JSON.parse(text);
  file.floors[0].tiles = file.floors[0].tiles.map((tile: { type: string }) => ({ ...tile, ...change(tile) }));
  return JSON.stringify(file);
}

const elevationsUnder = ({ elevations }: State, block: Block) =>
  positionsUnder(block).map(({ x, y }) => elevations[positionKey(x, y)] ?? 0);

const bridges: Uses = (_, { state }) => !!state.block && elevationsUnder(state, state.block).some((elevation) => elevation < 0);

const sinksInDeepPit: Uses = (before, { events }) =>
  events.some((e) => e.type === 'sunk' && elevationsUnder(before, e.block).some((elevation) => elevation < -1));

const sinksAndSticksUp: Uses = (_, { state, events }) =>
  events.some((e) => e.type === 'sunk' && elevationsUnder(state, e.block).some((elevation) => elevation > 0));

test.each([
  ['Mind the gap', mindTheGap, 14],
  ['Deep end', deepEnd, 18],
  ['Too tall', tooTall, 24],
  ['One by one', oneByOne, 32],
])('%s takes %3$i moves', (_, text, moves) => {
  expect(fewestMoves(text)).toBe(moves);
});

test.each([
  ['Mind the gap', 'bridging a pit', mindTheGap, bridges],
  ['Deep end', 'sinking a block in a pit deeper than one cube', deepEnd, sinksInDeepPit],
  ['Too tall', 'leaving a block that sticks up out of a pit', tooTall, sinksAndSticksUp],
])('%s can’t be solved without %s', (_level, _mechanic, text, uses) => {
  rules.refused = [uses];
  expect(solve(load(text), LIMIT)).toEqual({ outcome: 'unsolvable' });
});

// A closed gate stops a block just as a raised tile does.
test.each(['a', 'b'])('One by one can’t be solved without opening the gates of group %s', (group) => {
  const text = withTiles(oneByOne, (tile) =>
    tile.type === 'gate' && tile.group === group ? { type: 'plain', group: undefined, elevation: 1 } : {},
  );
  expect(solve(load(text), LIMIT)).toEqual({ outcome: 'unsolvable' });
});

test('in Too tall, the block that sticks up is in the way', () => {
  const tooDeepToStickUp = withTiles(tooTall, ({ elevation = 0 }) => (elevation < 0 ? { elevation: -20 } : {}));
  expect(fewestMoves(tooDeepToStickUp)).toBeLessThan(fewestMoves(tooTall));
});

test.each([
  ['First roll', firstRoll],
  ['Sacrifice', sacrifice],
  ['Sticky', sticky],
  ['Low ceiling', lowCeiling],
  ['The blade', theBlade],
  ['Two at once', twoAtOnce],
])('%s needs none of those mechanics', (_, text) => {
  rules.refused = [bridges, sinksInDeepPit, sinksAndSticksUp];
  expect(solve(load(text), LIMIT).outcome).toBe('solved');
  expect(load(text).switchGroups.size).toBeLessThan(2);
});
