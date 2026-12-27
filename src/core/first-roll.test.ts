import { expect, test } from 'vitest';
import firstRoll from '../../public/levels/first-roll.json?raw';
import { loadLevel } from './load-level';
import { initialState, move, type Direction } from './rules';

test('First roll loads and can be won in 8 moves', () => {
  const result = loadLevel(firstRoll);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  let state = initialState(result.level);
  for (const direction of 'DRDRURRR') state = move(result.level, state, direction as Direction)?.state ?? state;
  expect(state.status).toBe('won');
});
