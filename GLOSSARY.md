# Spare Blocks

A puzzle game about rolling a block around a board and standing it in a goal hole. The block is also the player's resource: it can be grown, cut and sacrificed.

## Language

**Cube**:
The one-by-one-by-one unit that every **Block** is made of.

**Block**:
The piece the player controls, made of one or more **Cubes** in a straight line.
_Avoid_: Player, piece

**Loose cube**:
A **Cube** on the board that is not part of the **Block**, whether the level placed it there or a blade cut it off.
_Avoid_: Sticky cube, pink cube

**Spare**:
A **Block** held in reserve, not counting the one in play.
_Avoid_: Life, blocks left

**Floor**:
One storey of a level: a flat grid of tiles. Never the surface of a tile.
_Avoid_: Layer, storey, board

**Plain tile**:
A tile the **Block** can rest on that has no special behaviour.
_Avoid_: Floor, ground

**Elevation**:
How far a tile's surface sits above or below the main surface of its **Floor**, counted in **Cubes**. Zero is flush.
_Avoid_: Height, depth, level

**Pit**:
A **Plain tile** whose **Elevation** is below zero.
_Avoid_: Hole (that is the goal)

**Raised tile**:
A **Plain tile** whose **Elevation** is above zero. It is an obstacle.
_Avoid_: Wall, step

**Low ceiling**:
A tile that a **Block** longer than one **Cube** can only cross by rolling sideways, because there is no room under it to stand or tip.
_Avoid_: Tunnel, roof

**Core level**:
A level that ships with the game.
_Avoid_: Default level, built-in level

**Published level**:
A level made available to players separately from the game, without a new release of it.
_Avoid_: Remote level, uploaded level

**Text map**:
A plain text drawing of a level, with one character per position, that an author converts to a level file. The game never reads it.
_Avoid_: Draft, ASCII map

**Attempt**:
One try at a level, from its beginning until the player restarts or leaves it for another level. Undoing a move continues the same **Attempt**.
_Avoid_: Run, session, try

**Hint**:
Help the player asks for during an **Attempt**: the next move, how many moves to undo, or that the level can't be solved. Each **Attempt** has a limited number, and using one leaves it able to earn only the **Coin** for completing the level.
_Avoid_: Clue, tip (that is the text shown with a level)

**Coin**:
A permanent reward for meeting one of a level's three goals: completing it, completing it within its **Time limit**, or completing it in the **Fewest moves**. Each is earned at most once per level.
_Avoid_: Point, star, score

**Time limit**:
The longest a player can take to complete a level and still earn the **Coin** for time. Running out doesn't end the **Attempt**.
_Avoid_: Timer, deadline

**Fewest moves**:
The smallest number of moves that can complete a level.
_Avoid_: Par, optimal moves, best moves

**Page**:
A group of up to 12 levels that the player sees together when choosing a level.
_Avoid_: World, chapter, tab

**Levels screen**:
The view where the player chooses a level. It shows one **Page** at a time.
_Avoid_: Levels page, level select, menu

**Play screen**:
The view where the player plays a level.
_Avoid_: Game page, play page

**Lock**:
What keeps a player from opening a **Core level** until they earn enough **Coins**: one in the level before it and, after the first **Page**, a total for the whole **Page**. A level the player has a **Coin** in is never locked.
_Avoid_: Gate (that is a tile), block (that is the piece in play)
