// Checks that levels are valid and can be solved. See "Checking a level" in README.md.
import { realpath, stat } from 'node:fs/promises';
import { join, normalize, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { readLevelIndex } from '../src/core/level-index.ts';
import type { Level } from '../src/core/level.ts';
import { formatError, loadLevel } from '../src/core/load-level.ts';
import { solve } from '../src/core/solver.ts';
import { readText } from './read-text.ts';

/** Far above what the game searches for a hint. */
const DEFAULT_LIMIT = 5_000_000;
const USAGE =
  'Usage: node tools/check-level.ts [--core] [--limit <positions>] <level file, or folder with an index.json>...';

interface Options {
  /** Whether the levels are core levels, which need a time limit and their fewest moves. */
  readonly core: boolean;
  /** The most positions to search in each level. */
  readonly limit: number;
}

let failed = false;

function fail(message: string): void {
  console.error(message);
  failed = true;
}

/** Reports on one level file. Returns the level's ID if the file is valid. */
async function checkFile(path: string, { core, limit }: Options): Promise<string | undefined> {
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
  if (result.outcome === 'solved') {
    console.log(`${path}: can be solved in ${result.path.length} moves`);
    checkFewestMoves(path, loaded.level, result.path.length, core);
  } else if (result.outcome === 'unsolvable') fail(`${path}: can't be solved`);
  else fail(`${path}: not proven solvable: gave up after ${limit} positions. A higher --limit may settle it`);
  if (core && loaded.level.timeLimit === undefined) fail(`${path}: timeLimit: is missing, but a core level needs it`);
  return loaded.level.id;
}

/** Players earn a coin by matching the number in the file, so it has to be what the solver found. */
function checkFewestMoves(path: string, { fewestMoves }: Level, actual: number, core: boolean): void {
  if (fewestMoves === undefined) {
    if (core) fail(`${path}: fewestMoves: is missing, but a core level needs it. It must be ${actual}`);
  } else if (fewestMoves !== actual) fail(`${path}: fewestMoves: must be ${actual}, but is ${fewestMoves}`);
}

/** Windows and macOS find a file whatever its letter case, but the game's host may not. */
async function checkLetterCase(folder: string, file: string, indexPath: string): Promise<void> {
  const actual = relative(await realpath(folder), await realpath(join(folder, file)));
  const listed = normalize(file);
  if (actual !== listed && actual.toLowerCase() === listed.toLowerCase())
    fail(`${indexPath}: lists ${file}, but the file is named ${actual}`);
}

/** Reports on every level in a folder's index. */
async function checkFolder(folder: string, options: Options): Promise<void> {
  const indexPath = join(folder, 'index.json');
  let files: string[];
  try {
    files = readLevelIndex(await readText(indexPath));
  } catch (e) {
    return fail(`${indexPath}: ${(e as Error).message}`);
  }
  if (files.length === 0) return fail(`${indexPath}: lists no levels`);
  const fileById = new Map<string, string>();
  for (const file of files) {
    const id = await checkFile(join(folder, file), options);
    if (id === undefined) continue;
    await checkLetterCase(folder, file, indexPath);
    const other = fileById.get(id);
    if (other === undefined) fileById.set(id, file);
    else fail(`${indexPath}: ${other} and ${file} have the same id, "${id}"`);
  }
}

function readArguments(): { paths: string[]; options: Options } | undefined {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { core: { type: 'boolean', default: false }, limit: { type: 'string' } },
    });
    const limit = values.limit === undefined ? DEFAULT_LIMIT : Number(values.limit);
    if (positionals.length > 0 && Number.isSafeInteger(limit) && limit > 0)
      return { paths: positionals, options: { core: values.core, limit } };
  } catch {
    // An unknown option.
  }
}

const args = readArguments();
if (args) {
  for (const path of args.paths) {
    const isFolder = await stat(path).then((s) => s.isDirectory(), () => false);
    if (isFolder) await checkFolder(path, args.options);
    else await checkFile(path, args.options);
  }
} else {
  fail(USAGE);
}
if (failed) process.exitCode = 1;
