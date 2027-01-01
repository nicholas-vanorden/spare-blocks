// Shows that core levels need the mechanic they are built around.
//
// The method: take the mechanic away, and have the solver prove that the level can no longer be solved. The solver then
// searches every position that can be reached without the mechanic, so every solution of the real level must use it. For
// a switch group, its gates never open. For any other mechanic, a move that uses it is refused.
//
// Refusing moves means wrapping the rules, which other tests shouldn't do. Here it lets the game's own solver give the
// proof without an option that the game would never use.
import { afterEach, expect, test, vi } from 'vitest';
import firstRoll from '../../public/levels/first-roll.json?raw';
import deepEnd from '../../public/levels/deep-end.json?raw';
import growthSpurt from '../../public/levels/growth-spurt.json?raw';
import handsOff from '../../public/levels/hands-off.json?raw';
import limbo from '../../public/levels/limbo.json?raw';
import longReach from '../../public/levels/long-reach.json?raw';
import lowCeiling from '../../public/levels/low-ceiling.json?raw';
import mindTheGap from '../../public/levels/mind-the-gap.json?raw';
import offcut from '../../public/levels/offcut.json?raw';
import oneByOne from '../../public/levels/one-by-one.json?raw';
import otherHalf from '../../public/levels/other-half.json?raw';
import overTheEdge from '../../public/levels/over-the-edge.json?raw';
import relay from '../../public/levels/relay.json?raw';
import sacrifice from '../../public/levels/sacrifice.json?raw';
import snowball from '../../public/levels/snowball.json?raw';
import sticky from '../../public/levels/sticky.json?raw';
import theBlade from '../../public/levels/the-blade.json?raw';
import thereAndBack from '../../public/levels/there-and-back.json?raw';
import tooTall from '../../public/levels/too-tall.json?raw';
import twoAtOnce from '../../public/levels/two-at-once.json?raw';
import { positionKey, tileAt, type Level } from './level.ts';
import { loadLevel } from './load-level.ts';
import { initialState, move, positionsUnder, type Block, type GameEvent, type MoveResult, type State } from './rules.ts';
import { solve } from './solver.ts';

type UsesMechanic = (before: State, result: MoveResult, level: Level) => boolean;

const rules = vi.hoisted(() => ({ refusedMechanics: [] as UsesMechanic[] }));
vi.mock('./rules.ts', async (importActual) => {
  const actual = await importActual<typeof import('./rules.ts')>();
  const move: typeof actual.move = (level, before, chosen) => {
    const result = actual.move(level, before, chosen);
    return result && rules.refusedMechanics.some((usesMechanic) => usesMechanic(before, result, level)) ? null : result;
  };
  return { ...actual, move };
});
afterEach(() => {
  rules.refusedMechanics = [];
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

const has = (events: MoveResult['events'], type: GameEvent['type']): boolean => events.some((e) => e.type === type);

const elevationsUnder = ({ elevations }: State, block: Block) =>
  positionsUnder(block).map(({ x, y }) => elevations[positionKey(x, y)] ?? 0);

const bridges: UsesMechanic = (_, { state }) => !!state.block && elevationsUnder(state, state.block).some((elevation) => elevation < 0);

const sinksInDeepPit: UsesMechanic = (before, { events }) =>
  events.some((e) => e.type === 'sunk' && elevationsUnder(before, e.block).some((elevation) => elevation < -1));

const sinksAndSticksUp: UsesMechanic = (_, { state, events }) =>
  events.some((e) => e.type === 'sunk' && elevationsUnder(state, e.block).some((elevation) => elevation > 0));

const growsToFour: UsesMechanic = (_, { state }) => state.block?.length === 4;

const goesUnderCeiling: UsesMechanic = (_, { state }, level) =>
  !!state.block && positionsUnder(state.block).some(({ x, y }) => tileAt(level, x, y)?.type === 'low-ceiling');

const cutsToTwoOverEmptySpace: UsesMechanic = (_, { state, events }) =>
  has(events, 'cut') && has(events, 'lost') && state.block?.length === 2;

const fillsPitWithCutPiece: UsesMechanic = (_, { events }) =>
  has(events, 'cut') && has(events, 'sunk');

const attaches: UsesMechanic = (_, { events }) => has(events, 'attached');

const sinks: UsesMechanic = (_, { events }) => has(events, 'sunk');

const attachesAfterOpening: UsesMechanic = ({ openGroups }, { events }) => has(events, 'attached') && openGroups.length > 0;

const swaps: UsesMechanic = (_, { events }) => has(events, 'swapped');

test.each([
  ['Snowball', 11, snowball],
  ['Limbo', 12, limbo],
  ['Over the edge', 14, overTheEdge],
  ['Other half', 10, otherHalf],
  ['Long reach', 14, longReach],
  ['Offcut', 17, offcut],
  ['Growth spurt', 18, growthSpurt],
  ['Hands off', 17, handsOff],
  ['There and back', 20, thereAndBack],
  ['Relay', 22, relay],
  ['Mind the gap', 14, mindTheGap],
  ['Deep end', 18, deepEnd],
  ['Too tall', 24, tooTall],
  ['One by one', 28, oneByOne],
])('%s takes %i moves', (_, moves, text) => {
  expect(fewestMoves(text)).toBe(moves);
});

test.each([
  ['Snowball', 'growing to four cubes', snowball, growsToFour],
  ['Limbo', 'going under a low ceiling', limbo, goesUnderCeiling],
  ['Over the edge', 'cutting the block to two cubes over empty space', overTheEdge, cutsToTwoOverEmptySpace],
  ['Other half', 'swapping to the other piece', otherHalf, swaps],
  ['Offcut', 'filling a pit with a piece cut off', offcut, fillsPitWithCutPiece],
  ['Offcut', 'bridging a pit', offcut, bridges],
  ['Growth spurt', 'attaching a loose cube', growthSpurt, attaches],
  ['Growth spurt', 'bridging a pit', growthSpurt, bridges],
  ['Hands off', 'attaching the loose cube after the gate opens', handsOff, attachesAfterOpening],
  ['There and back', 'going under a low ceiling', thereAndBack, goesUnderCeiling],
  ['Relay', 'sinking a block', relay, sinks],
  ['Mind the gap', 'bridging a pit', mindTheGap, bridges],
  ['Deep end', 'sinking a block in a pit deeper than one cube', deepEnd, sinksInDeepPit],
  ['Too tall', 'leaving a block that sticks up out of a pit', tooTall, sinksAndSticksUp],
])('%s can’t be solved without %s', (_level, _mechanic, text, uses) => {
  rules.refusedMechanics = [uses];
  expect(solve(load(text), LIMIT)).toEqual({ outcome: 'unsolvable' });
});

/** A level file whose goals need this length. */
const withGoalLength = (text: string, length: number) => withTiles(text, ({ type }) => (type === 'goal' ? { length } : {}));

/** A level file with the gates of a group replaced by plain tiles. */
const withoutGates = (text: string, group: string, elevation: number) =>
  withTiles(text, (tile) =>
    tile.type === 'gate' && tile.group === group ? { type: 'plain', group: undefined, elevation } : {},
  );

test.each([
  ['Long reach', 'a', longReach],
  ['Hands off', 'a', handsOff],
  ['There and back', 'a', thereAndBack],
  ['Relay', 'a', relay],
  ['One by one', 'a', oneByOne],
  ['One by one', 'b', oneByOne],
])('%s can’t be solved without opening the gates of group %s', (_, group, text) => {
  const neverOpen = withoutGates(text, group, 1); // A raised tile stops a block just as a closed gate does.
  expect(solve(load(neverOpen), LIMIT)).toEqual({ outcome: 'unsolvable' });
});

test.each([
  ['Long reach', 'a', longReach],
  ['Hands off', 'a', handsOff],
  ['There and back', 'a', thereAndBack],
  ['Relay', 'a', relay],
  ['One by one', 'a', oneByOne],
  ['One by one', 'b', oneByOne],
])('in %s, opening the gates of group %s takes extra moves', (_, group, text) => {
  const alwaysOpen = withoutGates(text, group, 0);
  expect(fewestMoves(alwaysOpen)).toBeLessThan(fewestMoves(text));
});

test('in Hands off, the loose cube can be taken too early', () => {
  const level = load(handsOff);
  const afterRight = move(level, initialState(level), 'R')!.state;
  const tooEarly = move(level, afterRight, 'D')!.state;
  expect(tooEarly.block?.length).toBe(3);
  expect(tooEarly.openGroups).toEqual([]);
  expect(solve(level, LIMIT, tooEarly)).toEqual({ outcome: 'unsolvable' });
});

test.each([
  ['Limbo', limbo],
  ['There and back', thereAndBack],
])('in %s, the ceilings take extra moves', (_, text) => {
  const withoutCeilings = withTiles(text, ({ type }) => (type === 'low-ceiling' ? { type: 'plain' } : {}));
  expect(fewestMoves(withoutCeilings)).toBeLessThan(fewestMoves(text));
});

test('in Growth spurt, a block of two can’t get across the pits', () => {
  rules.refusedMechanics = [attaches];
  expect(solve(load(withGoalLength(growthSpurt, 2)), LIMIT)).toEqual({ outcome: 'unsolvable' });
});

test('Long reach can’t be solved with a block of two, which is too short to hold both switches down', () => {
  const file = JSON.parse(withGoalLength(longReach, 2));
  expect(solve(load(JSON.stringify({ ...file, startLength: 2 })), LIMIT)).toEqual({ outcome: 'unsolvable' });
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
])('%s needs no bridging, sticking up, sinking in a deep pit, or second switch group', (_, text) => {
  rules.refusedMechanics = [bridges, sinksInDeepPit, sinksAndSticksUp];
  expect(solve(load(text), LIMIT).outcome).toBe('solved');
  expect(load(text).switchGroups.size).toBeLessThan(2);
});
