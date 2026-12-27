import type { Level } from './level.ts';
import { initialState, move, type Direction, type State } from './rules.ts';

export type SolveResult =
  /** `path` is a shortest list of moves that wins. */
  | { readonly outcome: 'solved'; readonly path: readonly Direction[] }
  /** Every position was searched, and none of them wins. */
  | { readonly outcome: 'unsolvable' }
  /** There are more positions than the limit, so it isn't known whether the level can be solved. */
  | { readonly outcome: 'gave-up' };

interface Step {
  readonly state: State;
  readonly from: Step | null;
  readonly direction: Direction | null;
}

const DIRECTIONS: readonly Direction[] = ['U', 'D', 'L', 'R'];

/** Identifies a position. It holds the whole state, so it can't miss anything that affects future moves. */
const stateKey = (state: State): string => JSON.stringify(state);

/** Searches breadth first, so the first win it finds is a shortest one. `limit` is the most positions to search. */
export function solve(level: Level, limit: number): SolveResult {
  const start = initialState(level);
  const seen = new Set([stateKey(start)]);
  let steps: Step[] = [{ state: start, from: null, direction: null }];
  while (steps.length > 0) {
    const next: Step[] = [];
    for (const from of steps) {
      for (const direction of DIRECTIONS) {
        const state = move(level, from.state, direction)?.state;
        if (!state || state.status === 'out-of-blocks') continue;
        const step = { state, from, direction };
        if (state.status === 'won') return { outcome: 'solved', path: pathTo(step) };
        const key = stateKey(state);
        if (seen.has(key)) continue;
        if (seen.size >= limit) return { outcome: 'gave-up' };
        seen.add(key);
        next.push(step);
      }
    }
    steps = next;
  }
  return { outcome: 'unsolvable' };
}

function pathTo(last: Step): Direction[] {
  const path: Direction[] = [];
  for (let step: Step | null = last; step?.direction; step = step.from) path.unshift(step.direction);
  return path;
}
