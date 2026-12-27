// Checks that levels are valid and can be solved. See "Checking a level" in README.md.
import { readFile, realpath, stat } from 'node:fs/promises';
import { join, normalize, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { readLevelIndex } from '../src/core/level-index.ts';
import { formatError, loadLevel } from '../src/core/load-level.ts';
import { solve } from '../src/core/solver.ts';

/** Far above what the game searches for a hint. */
const DEFAULT_LIMIT = 5_000_000;
const USAGE = 'Usage: node tools/check-level.ts [--limit <positions>] <level file, or folder with an index.json>...';

let failed = false;

function fail(message: string): void {
  console.error(message);
  failed = true;
}

/** Decodes as the game's fetch does, which ignores a byte order mark. */
const readText = async (path: string): Promise<string> => new TextDecoder().decode(await readFile(path));

/** Reports on one level file. Returns the level's ID if the file is valid. */
async function checkFile(path: string, limit: number): Promise<string | undefined> {
  let text: string;
  try {
    text = await readText(path);
  } catch (e) {
    fail(`${path}: can't be read: ${(e as Error).message}`);
    return;
  }
  const loaded = loadLevel(text);
  if (!loaded.ok) {
    for (const error of loaded.errors) fail(`${path}: ${formatError(error)}`);
    return;
  }
  const result = solve(loaded.level, limit);
  if (result.outcome === 'solved') console.log(`${path}: can be solved in ${result.path.length} moves`);
  else if (result.outcome === 'unsolvable') fail(`${path}: can't be solved`);
  else fail(`${path}: not proven solvable: gave up after ${limit} positions. A higher --limit may settle it`);
  return loaded.level.id;
}

/** Windows and macOS find a file whatever its letter case, but the game's host may not. */
async function checkLetterCase(folder: string, file: string, indexPath: string): Promise<void> {
  const actual = relative(await realpath(folder), await realpath(join(folder, file)));
  const listed = normalize(file);
  if (actual !== listed && actual.toLowerCase() === listed.toLowerCase())
    fail(`${indexPath}: lists ${file}, but the file is named ${actual}`);
}

/** Reports on every level in a folder's index. */
async function checkFolder(folder: string, limit: number): Promise<void> {
  const indexPath = join(folder, 'index.json');
  let files: string[];
  try {
    files = readLevelIndex(await readText(indexPath));
  } catch (e) {
    return fail(`${indexPath}: ${(e as Error).message}`);
  }
  const fileById = new Map<string, string>();
  for (const file of files) {
    const id = await checkFile(join(folder, file), limit);
    if (id === undefined) continue;
    await checkLetterCase(folder, file, indexPath);
    const other = fileById.get(id);
    if (other === undefined) fileById.set(id, file);
    else fail(`${indexPath}: ${other} and ${file} have the same id, "${id}"`);
  }
}

function readArguments(): { paths: string[]; limit: number } | undefined {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: { limit: { type: 'string' } } });
    const limit = values.limit === undefined ? DEFAULT_LIMIT : Number(values.limit);
    if (positionals.length > 0 && Number.isSafeInteger(limit) && limit > 0) return { paths: positionals, limit };
  } catch {
    // An unknown option.
  }
}

const args = readArguments();
if (args) {
  for (const path of args.paths) {
    const isFolder = await stat(path).then((s) => s.isDirectory(), () => false);
    if (isFolder) await checkFolder(path, args.limit);
    else await checkFile(path, args.limit);
  }
} else {
  fail(USAGE);
}
if (failed) process.exitCode = 1;
