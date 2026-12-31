import { readLevelIndex } from './core/level-index';
import { loadLevel, type LoadResult } from './core/load-level';
import type { LevelIds } from './core/progression';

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

/** The ID of each level, in order, where it loaded. */
export const levelIds = (entries: readonly LevelEntry[]): LevelIds =>
  entries.map(({ result }) => (result.ok ? result.level.id : undefined));

/** Leaves out each published level with the same ID as a core level or an earlier published one. */
export function withoutRepeats(published: readonly LevelEntry[], core: readonly LevelEntry[]): LevelEntry[] {
  const ids = new Set(levelIds(core));
  return published.filter(({ result }) => {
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
