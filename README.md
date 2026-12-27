# spare-blocks
A 3D block-rolling puzzle game for the browser. Grow, cut and sacrifice your block to reach the goal. Built with TypeScript, Svelte and Three.js.

## Development

Needs Node.js 22.12 or later. Run `npm install` once, then:

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game locally and reloads on changes |
| `npm run check` | Checks types |
| `npm test` | Runs the tests |
| `npm run build` | Checks types, runs the tests and builds the game into `dist/` |
| `npm run preview` | Serves the built game |

`src/core/` holds the rules and level loading. Nothing in it may import Three.js, Svelte or anything from the DOM.

## Adding a core level

Add a level file to `public/levels/` and list it in `public/levels/index.json`, in playing order. No code change is needed. `public/levels/first-roll.json` is an example of the format. If a file has mistakes, the game says what is wrong and where.
