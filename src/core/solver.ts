import type { Level } from './level.ts';
import { initialState, move, MOVES, type Move, type State } from './rules.ts';

export type SolveResult =
  /** `path` is a shortest list of moves that wins. */
  | { readonly outcome: 'solved'; readonly path: readonly Move[] }
  /** Every state that can be reached was searched, and none of them wins. */
  | { readonly outcome: 'unsolvable' }
  /** More states can be reached than the limit, so it isn't known whether the level can be solved. */
  | { readonly outcome: 'gave-up' };

interface Step {
  readonly state: State;
  readonly from: Step | null;
  readonly move: Move | null;
}

/** Holds the whole state, so it can't miss anything that affects future moves. */
const stateKey = (state: State): string => JSON.stringify(state);

/** Searches breadth first, so the first win it finds is a shortest one. `limit` is the most states to search. */
export function solve(level: Level, limit: number): SolveResult {
  const start = initialState(level);
  const seen = new Set([stateKey(start)]);
  let steps: Step[] = [{ state: start, from: null, move: null }];
  while (steps.length > 0) {
    const nextSteps: Step[] = [];
    for (const from of steps) {
      for (const next of MOVES) {
        const state = move(level, from.state, next)?.state;
        if (!state) continue;
        const step = { state, from, move: next };
        if (state.status === 'won') return { outcome: 'solved', path: pathTo(step) };
        if (state.status !== 'playing') continue;
        const key = stateKey(state);
        if (seen.has(key)) continue;
        if (seen.size >= limit) return { outcome: 'gave-up' };
        seen.add(key);
        nextSteps.push(step);
      }
    }
    steps = nextSteps;
  }
  return { outcome: 'unsolvable' };
}

function pathTo(last: Step): Move[] {
  const path: Move[] = [];
  for (let step: Step | null = last; step?.move; step = step.from) path.unshift(step.move);
  return path;
}
