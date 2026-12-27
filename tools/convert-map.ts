// Converts a text map into a level file. See "Drafting a level as a text map" in README.md.
import { writeFile } from 'node:fs/promises';
import { readText } from './read-text.ts';
import { convertTextMap } from './text-map.ts';

const USAGE = 'Usage: node tools/convert-map.ts <text map> <level file to write, ending in .json>';

/** Returns what went wrong, one message per line of output. */
async function convertFile(mapPath: string, levelPath: string): Promise<readonly string[]> {
  try {
    const result = convertTextMap(await readText(mapPath));
    if (!result.ok) return result.errors.map((error) => `${mapPath}: ${error}`);
    await writeFile(levelPath, result.json);
    console.log(`Wrote ${levelPath}`);
    return [];
  } catch (e) {
    return [(e as Error).message];
  }
}

const [mapPath, levelPath, ...others] = process.argv.slice(2);
// Requiring .json keeps swapped arguments from overwriting the text map.
const usable = mapPath && levelPath && /\.json$/i.test(levelPath) && others.length === 0;
const errors = usable ? await convertFile(mapPath, levelPath) : [USAGE];
for (const error of errors) console.error(error);
if (errors.length > 0) process.exitCode = 1;
