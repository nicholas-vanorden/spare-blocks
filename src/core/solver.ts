import type { Level } from './level.ts';
import { initialState, move, MOVES, type Move, type State } from './rules.ts';

export type SolveResult =
  /** `path` is a shortest list of moves that wins. */
  | { readonly outcome: 'solved'; readonly path: readonly Move[] }
  /** Every state that can be reached was searched, and none of them wins. */
  | { readonly outcome: 'unsolvable' }
  /** More states can be reached than the limit, so it isn't known whether any of them wins. */
  | { readonly outcome: 'gave-up' };

interface Step {
  readonly state: State;
  readonly from: Step | null;
  readonly move: Move | null;
}

/** Holds the whole state, so it can't miss anything that affects future moves. */
const stateKey = (state: State): string => JSON.stringify(state);

/**
 * Searches breadth first, so the first win it finds is a shortest one. `limit` is the most states to search, and `start`
 * is where to search from.
 */
export function solve(level: Level, limit: number, start: State = initialState(level)): SolveResult {
  if (start.status === 'won') return { outcome: 'solved', path: [] };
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

/** Help for a player who is stuck. */
export type Hint =
  /** `move` is the first of the fewest moves that win. `movesLeft` counts it too. */
  | { readonly type: 'move'; readonly move: Move; readonly movesLeft: number }
  /** The level can no longer be won. If `exact` is false, undoing `moves` may not be enough, but fewer never is. */
  | { readonly type: 'undo'; readonly moves: number; readonly exact: boolean }
  /** The level can't be won even from its start. */
  | { readonly type: 'unsolvable' }
  /** The solver gave up, so it isn't known whether the level can still be won. */
  | { readonly type: 'unknown' };

/**
 * `history` has the state at the start and after every move. The last one is where the player is, and must not be won
 * already. `limit` is the most states to search from any one of them.
 */
export function findHint(level: Level, history: readonly State[], limit: number): Hint {
  const result = solve(level, limit, history.at(-1));
  if (result.outcome === 'solved') return { type: 'move', move: result.path[0]!, movesLeft: result.path.length };
  if (result.outcome === 'gave-up') return { type: 'unknown' };

  // Every state after one that is proven unwinnable is too, so a binary search finds the first one.
  let firstUnwinnable = history.length - 1; // The earliest state proven unwinnable so far.
  let checked = 0; // How many states from the start are known not to be proven unwinnable.
  let exact = false;
  while (checked < firstUnwinnable) {
    const middle = Math.floor((checked + firstUnwinnable) / 2);
    const { outcome } = solve(level, limit, history[middle]);
    if (outcome === 'unsolvable') firstUnwinnable = middle;
    else {
      checked = middle + 1;
      exact = outcome === 'solved';
    }
  }
  if (firstUnwinnable === 0) return { type: 'unsolvable' };
  return { type: 'undo', moves: history.length - firstUnwinnable, exact };
}
