import { readLevelIndex } from './core/level-index';
import { loadLevel, type LoadResult } from './core/load-level';

/** How long to wait for a file, so that one that never arrives doesn't hold up the others. */
const TIMEOUT_MS = 15_000;

export interface LevelEntry {
  /** The level file's name in the index. */
  readonly file: string;
  readonly result: LoadResult;
}

/**
 * Fetches the level files listed in the `index.json` of a folder, in order. `folder` ends in a slash.
 * A level that can't be used has the reason in its result. Throws if the index itself can't be used.
 */
export async function fetchLevels(folder: string): Promise<LevelEntry[]> {
  const files = readLevelIndex(await fetchText(`${folder}index.json`));
  return Promise.all(files.map(async (file) => ({ file, result: await fetchLevel(folder + file) })));
}

async function fetchLevel(url: string): Promise<LoadResult> {
  try {
    return loadLevel(await fetchText(url));
  } catch (e) {
    return { ok: false, errors: [{ path: '', message: (e as Error).message }] };
  }
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`could not fetch ${url} (status ${response.status})`);
  return response.text();
}
