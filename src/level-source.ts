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
 * Fetches the level files listed in the `index.json` of a folder, in order. `folder` is the folder's address.
 * A level that can't be used has the reason in its result. Throws if the index itself can't be used.
 */
export async function fetchLevels(folder: string): Promise<LevelEntry[]> {
  const base = folder.endsWith('/') ? folder : `${folder}/`;
  const files = readLevelIndex(await fetchText(`${base}index.json`));
  return Promise.all(files.map(async (file) => ({ file, result: await fetchLevel(base + encodePath(file)) })));
}

/** Lets a file name have characters that mean something else in an address, such as `#`. */
const encodePath = (file: string): string => file.split('/').map(encodeURIComponent).join('/');

/** Replaces entries with ones fetched again, except where a level that loaded earlier now can't be used. */
export function keepLoaded(earlier: readonly LevelEntry[], latest: readonly LevelEntry[]): LevelEntry[] {
  return latest.map((entry) =>
    entry.result.ok ? entry : (earlier.find(({ file, result }) => result.ok && file === entry.file) ?? entry),
  );
}

/** Lists the published levels after the core levels. If levels have the same ID, only the first is used. */
export function combineLevels(core: readonly LevelEntry[], published: readonly LevelEntry[]): LevelEntry[] {
  const ids = new Set<string>();
  return [...core, ...published].filter(({ result }) => {
    if (!result.ok) return true;
    const isNew = !ids.has(result.level.id);
    ids.add(result.level.id);
    return isNew;
  });
}

async function fetchLevel(url: string): Promise<LoadResult> {
  try {
    return loadLevel(await fetchText(url));
  } catch (e) {
    return { ok: false, errors: [{ path: '', message: (e as Error).message }] };
  }
}

async function fetchText(url: string): Promise<string> {
  // Asks the host whether a saved copy is still current, so that players see new and changed levels at once.
  const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`could not fetch ${url} (status ${response.status})`);
  return response.text();
}
