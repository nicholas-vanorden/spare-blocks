# spare-blocks
A 3D block-rolling puzzle game for the browser. Grow, cut and sacrifice your block to reach the goal. Built with TypeScript, Svelte and Three.js.

## Development

Needs Node.js 22.18 or later. Run `npm install` once, then:

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game locally and reloads on changes |
| `npm run check` | Checks types |
| `npm test` | Runs the tests |
| `npm run check-core-levels` | Checks that every core level is valid and can be solved |
| `npm run build` | Runs all the checks above and builds the game into `dist/` |
| `npm run preview` | Serves the built game |

`src/core/` holds the rules, solver and level loading. Nothing in it may import Three.js, Svelte or anything from the DOM.

## Adding a core level

Add a level file to `public/levels/` and list it in `public/levels/index.json`, in playing order. No code change is needed. `public/levels/first-roll.json` is an example of the format. A starting length or goal length can be at most 20.

The build fails if a core level is invalid or can't be solved, or if the index lists a missing file or two levels with the same `id`.

## Checking a level

This works on any level file, inside or outside this repo:

```
node tools/check-level.ts path/to/level.json
```

It says how few moves the level takes, or what is wrong and where. You can give it several files, or a folder with an `index.json` to check every level listed there. It exits with an error unless every level is valid and proven solvable.

It gives up on a level after searching 5,000,000 positions. Use `--limit <positions>` to change that. A much higher limit can run out of memory.
