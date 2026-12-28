import type { Level } from './core/level';
import type { State } from './core/rules';
import type { Hint } from './core/solver';

/** `history` is the same as for `findHint`. */
export interface HintQuestion {
  readonly level: Level;
  readonly history: readonly State[];
}

/**
 * Finds a hint in the background, and then calls `onfound`. If the search fails, the hint is unknown. Returns a function
 * that stops the search, after which `onfound` is never called.
 */
export function searchForHint(question: HintQuestion, onfound: (hint: Hint) => void): () => void {
  // Each search has its own worker, because ending the worker is the only way to stop one.
  let worker: Worker;
  try {
    worker = new Worker(new URL('./hint-worker.ts', import.meta.url), { type: 'module' });
  } catch (e) {
    console.warn('The search for a hint can’t start:', e);
    const timer = setTimeout(() => onfound({ type: 'unknown' })); // Later, as for any other search.
    return () => clearTimeout(timer);
  }
  const finish = (hint: Hint) => {
    worker.terminate();
    onfound(hint);
  };
  worker.onmessage = ({ data }: MessageEvent<Hint>) => finish(data);
  worker.onerror = (e) => {
    console.warn('The search for a hint failed:', e.message);
    finish({ type: 'unknown' });
  };
  worker.postMessage(question);
  return () => worker.terminate();
}
