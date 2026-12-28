// Finds hints off the main thread, so that the game stays responsive. Used by hint-search.ts.
import { findHint } from './core/solver';
import type { HintQuestion } from './hint-search';

/** The most states to search. A level that needs more has no hints and no fewest possible moves. README.md gives this number too. */
const LIMIT = 200_000;

addEventListener('message', ({ data }: MessageEvent<HintQuestion>) => {
  postMessage(findHint(data.level, data.history, LIMIT));
});
