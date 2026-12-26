# Levels are structured JSON, not text maps

Levels are versioned JSON files that list each floor's tiles, blades and loose cubes as objects. The prototype's text maps are easier to read and edit by hand, but one character per position can't carry properties, and planned features (multiple floors, elevators, colored sides, spin tiles, player-made levels) all need them. Text maps survive only as a drafting aid that a command converts to JSON; the game never reads them.

## Consequences

- Level files will exist outside this repo, so a format change must keep old versions readable. That is why each file carries a `formatVersion`.
- The `floors` list exists from version 1, although the game accepts exactly one floor for now.
