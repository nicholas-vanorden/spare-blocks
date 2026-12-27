import { loadLevel, type LoadResult } from './core/load-level';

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
  const files = readIndex(await fetchText(`${folder}index.json`));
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
  const response = await fetch(url);
  if (!response.ok) throw new Error(`could not fetch ${url} (status ${response.status})`);
  return response.text();
}

function readIndex(text: string): string[] {
  const levels: unknown = (JSON.parse(text) as { levels?: unknown } | null)?.levels;
  if (!Array.isArray(levels) || levels.length === 0 || !levels.every((file) => typeof file === 'string'))
    throw new Error('the level index must have a "levels" list of file names');
  return levels;
}
