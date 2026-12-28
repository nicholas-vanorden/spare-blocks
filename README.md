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

A plain tile can have an `elevation`, a whole number from -20 to 20. Below 0 is a pit of that depth. Above 0 is a raised tile, which blocks can't land on. Left out, it is 0.

A floor can have `blades`. Each is on the `right` or `bottom` side of a position, such as `{ "x": 1, "y": 3, "side": "bottom" }`, and must be next to a tile. For the left or top side, use the position before it.

A `switch` tile and a `gate` tile each have a `group`, which can be any text, such as `{ "x": 6, "y": 2, "type": "gate", "group": "a" }`. A closed gate can't be rolled on. Once the block and loose cubes cover every switch in a group at the same time, all of its gates open for good. There can be any number of groups, and a gate needs at least one switch in its group.

A floor can have `looseCubes`, such as `{ "x": 8, "y": 3 }`. Each must be on a switch or a plain tile with an elevation of 0.

The build fails if a core level is invalid or can't be solved, or if the index lists a missing file or two levels with the same `id`.

## Drafting a level as a text map

A text map shows the shape of a level as you write it. The game doesn't read text maps, so convert yours to a level file. Start with the level's properties, one per line with no blank lines between them. Then leave a blank line and draw the map:

```
id: first-roll
name: First roll
tip: Roll the block and stand it up on the hole.
blocks: 1
goalLength: 2

########
S#######
########
#######G
########
```

| Property | Meaning |
|---|---|
| `id` | Identifies the level. Never change it once the level is released. |
| `name` | The name players see |
| `tip` | The tip players see |
| `blocks` | Total number of blocks, including the one in play |
| `startLength` | Length each block starts with, from 1 to 20. Optional, 2 if left out. |
| `goalLength` | Length the goal needs, from 1 to 20 |
| `blades` | Blades, separated by commas, such as `1 3 bottom, 4 2 right`. Optional. Each is an `x`, a `y` and a side, `right` or `bottom`. Columns (`x`) and rows (`y`) of the map are counted from 0. |
| `symbols` | More map characters, separated by commas, such as `! switch s, ? gate s`. Optional. See below. |

| Character | Meaning |
|---|---|
| `.` | Empty space |
| `#` | Plain tile |
| `S` | Start |
| `G` | Goal |
| `T` | Low ceiling |
| `1` to `9` | Pit of that depth |
| `W` | Raised tile |
| `c` | Plain tile with a loose cube on it |
| `a`, `b`, `d` and so on | Switch, in the group of that letter |
| `A`, `B`, `D` and so on | Gate of the same group as the lowercase letter |

The letters `c`, `g`, `s`, `t` and `w` can't be used for groups, because one of their cases has another meaning. To write such a group, or one with a longer name, choose characters for it in `symbols`. A character that already has a meaning can't be used, nor can a comma. A symbol is also how to put a loose cube on a switch:

```
symbols: ! switch s, ? gate s, + switch a with loose cube
```

Each character is one position. Rows can be different lengths: anything past the end of a row is empty space, and so is a blank row inside the map. Blank rows above and below the map are ignored, and so are spaces at the end of a row. Spaces anywhere else are mistakes.

To convert it:

```
node tools/convert-map.ts text-map.txt level.json
```

The second name must end in `.json`, and that file is replaced if it exists. If the text map has mistakes, the command says what is wrong and where, and writes nothing. It doesn't check that the level can be solved, so do that next.

## Checking a level

This works on any level file, inside or outside this repo:

```
node tools/check-level.ts path/to/level.json
```

It says how few moves the level takes, or what is wrong and where. You can give it several files, or a folder with an `index.json` to check every level listed there. It exits with an error unless every level is valid and proven solvable.

It gives up on a level after searching 5,000,000 positions. Use `--limit <positions>` to change that. A much higher limit can run out of memory.
