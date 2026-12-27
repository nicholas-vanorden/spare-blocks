/** Reads the text of a level index: the names of its level files, in order. Throws if it isn't valid. */
export function readLevelIndex(text: string): string[] {
  const levels: unknown = (JSON.parse(text) as { levels?: unknown } | null)?.levels;
  if (!Array.isArray(levels) || levels.length === 0 || !levels.every((file) => typeof file === 'string'))
    throw new Error('the level index must have a "levels" list of file names');
  return levels;
}
