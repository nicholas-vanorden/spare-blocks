import { readFile } from 'node:fs/promises';

/** Reads a text file as the game's fetch does, which ignores a byte order mark. */
export const readText = async (path: string): Promise<string> => new TextDecoder().decode(await readFile(path));
