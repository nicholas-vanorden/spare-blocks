# spare-blocks
A 3D block-rolling puzzle game for the browser. Grow, cut and sacrifice your block to reach the goal. Built with TypeScript, Svelte and Three.js.

## Development

Needs Node.js 22.18 or later. Run `npm install` once, then:

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game locally and reloads on changes |
| `npm run check` | Checks types |
| `npm test` | Runs the tests |
| `npm run check-core-levels` | Checks that every core level is valid, can be solved, and has a time limit and the right fewest moves |
| `npm run build` | Runs all the checks above and builds the game into `dist/` |
| `npm run preview` | Serves the built game |

To try the built game on a phone, run `npm run build` and then `npm run preview -- --host`. Open the network address it shows on a phone that is on the same Wi-Fi.

`src/core/` holds the rules, solver, level loading and progression. Nothing in it may import Three.js, Svelte or anything from the DOM.

## Adding a core level

Add a level file to `public/levels/` and list it in `public/levels/index.json`, in playing order. The order matters: a coin in a level opens the next one, and every 12 levels make a page. No code change is needed. `public/levels/first-roll.json` is an example of the format. A starting length or goal length can be at most 20.

A core level needs a `timeLimit`, in whole seconds, and its `fewestMoves`. Players earn one coin for completing the level within the time limit and another for completing it in the fewest moves. Other levels can leave out either one.

- **Fewest moves:** run the [level check](#checking-a-level), which says how few moves the level takes.
- **Time limit:** start with 10 seconds plus 2 for each of the fewest moves, rounded up to the next 5. For 8 moves, that is 26, so 30. Then play the level and adjust it. Nothing checks the formula, so any limit that feels right is fine. The time starts with the player's first move.

A plain tile can have an `elevation`, a whole number from -20 to 20. Below 0 is a pit of that depth. Above 0 is a raised tile, which blocks can't land on. Left out, it is 0.

A floor can have `blades`. Each is on the `right` or `bottom` side of a position, such as `{ "x": 1, "y": 3, "side": "bottom" }`, and must be next to a tile. For the left or top side, use the position before it.

A `switch` tile and a `gate` tile each have a `group`, which can be any text, such as `{ "x": 6, "y": 2, "type": "gate", "group": "a" }`. A closed gate can't be rolled on. Once the block and loose cubes cover every switch in a group at the same time, all of its gates open for good. There can be any number of groups, and a gate needs at least one switch in its group.

A floor can have `looseCubes`, such as `{ "x": 8, "y": 3 }`. Each must be on a switch or a plain tile with an elevation of 0.

The build fails if a core level is invalid or can't be solved, if its time limit or fewest moves is missing, if its fewest moves is wrong, or if the index lists a missing file or two levels with the same `id`.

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
| `timeLimit` | Time limit in whole seconds. Optional, but a core level needs it. |
| `fewestMoves` | Fewest moves that solve the level. Optional, but a core level needs it. |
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

It says how few moves the level takes, or what is wrong and where. You can give it several files, or a folder with an `index.json` to check every level listed there. It exits with an error unless every level is valid and proven solvable. If a level has a `fewestMoves`, that must be right too.

For core levels, add `--core`, which also requires a `timeLimit` and `fewestMoves`. `npm run check-core-levels` does this.

It gives up on a level after searching 5,000,000 positions. Use `--limit <positions>` to change that. A much higher limit can run out of memory.

The game itself searches only 200,000 positions, so that a hint doesn't take too long. A level that needs more passes the check, but players may get no hints, and only see the fewest possible moves if the level has a `fewestMoves`. To see whether a level needs more, run the check with `--limit 200000`.

## Publishing a level

Published levels reach players without a new release of the game. They appear on the Levels screen in a section titled "Online", after the pages of core levels. They are always open and have a solved mark instead of coins. The section is hidden if there are none.

They are in a folder at a second address, on any host that serves files. Leave the address out if you have none, and the game has just its core levels.

### Setting up the address

1. Choose a folder that a release of the game doesn't replace. If it's on the same host as the game, keep it outside the folder that `dist/` is copied to.
2. Unless the game is at the same origin (the same scheme, host and port), set the host to send this header with every file in the folder. Browsers block the files without it:

   ```
   Access-Control-Allow-Origin: *
   ```

   The game's own origin, such as `https://game.example`, works in place of `*`. The files must not need a login. If the game is served over HTTPS, they must be too.
3. Set `VITE_PUBLISHED_LEVELS_URL` to the folder's address, including `https://`, and build the game. Set it as an environment variable, or copy `.env.example` to `.env` and change it there. The address becomes part of the build, so changing it needs a new one.

### Adding a level

1. Keep a copy of the published folder on your computer. Add the level file to it, and list the file in its `index.json`, which has the same format as `public/levels/index.json`. Players see the published levels in this order, 12 to a page, in the section titled "Online".
2. Check the whole folder, and don't publish until it passes:

   ```
   node tools/check-level.ts path/to/published-levels
   ```

3. Upload the level file, and then `index.json`, so that the index never lists a file that isn't there yet.
4. Open the game's Levels screen, choose "Online" and check that the level is there.

Players get the new level the next time they open or reload the game. If the host keeps its own cached copies, as a content delivery network does, they get it once those expire, so give the folder a short cache time or clear its cache after uploading. If a level doesn't show up, or shows as unavailable, the browser's console says why.

The check doesn't compare the folder with the core levels, so give each level an `id` that no core level has. If both have the same one, players only see the core level. Never change the `id` of a published level, or players lose their solved mark.
