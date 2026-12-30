// What players achieve: the coins they earn in core levels, and the published levels they solve.
import type { Level } from './level.ts';

/** The coins a core level has, in the order they are shown. */
export const COINS = ['completion', 'fewest-moves'] as const;
export type Coin = (typeof COINS)[number];

/** What a player has achieved in a core level they have completed. */
export interface LevelProgress {
  readonly coins: ReadonlySet<Coin>;
  /** The fewest moves the player has completed it in, if known. */
  readonly fewestMovesUsed: number | undefined;
}

export interface Progress {
  /** The core levels completed, by ID. */
  readonly coreLevels: ReadonlyMap<string, LevelProgress>;
  /** The IDs of the published levels solved. They have no coins. */
  readonly solvedPublished: ReadonlySet<string>;
}

/** The coins of a core level that the player has just won. */
export interface WinCoins {
  /** All that the player has earned in the level, in this win or before. */
  readonly earned: ReadonlySet<Coin>;
  /** Those that this win earned for the first time. */
  readonly new: ReadonlySet<Coin>;
}

export interface CoreWin {
  readonly progress: Progress;
  readonly coins: WinCoins;
}

export const NO_PROGRESS: Progress = { coreLevels: new Map(), solvedPublished: new Set() };

/** Adds what a win in a core level earns. Nothing earned before is ever lost. */
export function winCoreLevel(before: Progress, level: Pick<Level, 'id' | 'fewestMoves'>, moves: number): CoreWin {
  const coins = new Set<Coin>(['completion']);
  if (level.fewestMoves !== undefined && moves <= level.fewestMoves) coins.add('fewest-moves');
  const now: LevelProgress = { coins, fewestMovesUsed: moves };
  const earlier = before.coreLevels.get(level.id);
  const merged = earlier ? mergeLevel(earlier, now) : now;
  return {
    progress: { ...before, coreLevels: new Map(before.coreLevels).set(level.id, merged) },
    coins: { earned: merged.coins, new: new Set([...coins].filter((coin) => !earlier?.coins.has(coin))) },
  };
}

export const solvePublishedLevel = (before: Progress, id: string): Progress => ({
  ...before,
  solvedPublished: new Set([...before.solvedPublished, id]),
});

/** Whether the player has completed a core level. */
export const isCompleted = ({ coreLevels }: Progress, id: string): boolean =>
  !!coreLevels.get(id)?.coins.has('completion');

export const countCoins = ({ coreLevels }: Progress): number =>
  [...coreLevels.values()].reduce((total, { coins }) => total + coins.size, 0);

/** Combines progress from two places, such as two tabs, keeping the best of both. */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const coreLevels = new Map(a.coreLevels);
  for (const [id, level] of b.coreLevels) {
    const other = coreLevels.get(id);
    coreLevels.set(id, other ? mergeLevel(other, level) : level);
  }
  return { coreLevels, solvedPublished: new Set([...a.solvedPublished, ...b.solvedPublished]) };
}

const mergeLevel = (a: LevelProgress, b: LevelProgress): LevelProgress => ({
  coins: new Set([...a.coins, ...b.coins]),
  fewestMovesUsed:
    a.fewestMovesUsed === undefined || b.fewestMovesUsed === undefined
      ? (a.fewestMovesUsed ?? b.fewestMovesUsed)
      : Math.min(a.fewestMovesUsed, b.fewestMovesUsed),
});

const VERSION = 1;

/** Turns progress into text to save, which `readProgress` reads. */
export function formatProgress({ coreLevels, solvedPublished }: Progress): string {
  const levels = [...coreLevels].map(([id, { coins, fewestMovesUsed }]) => [id, { coins: [...coins], fewestMovesUsed }] as const);
  return JSON.stringify({
    version: VERSION,
    coreLevels: Object.fromEntries(levels),
    solvedPublished: [...solvedPublished],
  });
}

/** Reads saved progress. Anything in it that can't be used is left out, because the player could have changed it. */
export function readProgress(text: string | null): Progress {
  let saved: unknown;
  try {
    saved = JSON.parse(text ?? 'null');
  } catch {
    return NO_PROGRESS;
  }
  if (!isObject(saved) || saved.version !== VERSION) return NO_PROGRESS;
  const coreLevels = new Map<string, LevelProgress>();
  if (isObject(saved.coreLevels))
    for (const [id, value] of Object.entries(saved.coreLevels)) {
      const level = readLevelProgress(value);
      if (level) coreLevels.set(id, level);
    }
  const solved: unknown[] = Array.isArray(saved.solvedPublished) ? saved.solvedPublished : [];
  return { coreLevels, solvedPublished: new Set(solved.filter((id) => typeof id === 'string')) };
}

function readLevelProgress(value: unknown): LevelProgress | undefined {
  if (!isObject(value) || !Array.isArray(value.coins)) return;
  const saved: unknown[] = value.coins;
  const coins = new Set(COINS.filter((coin) => saved.includes(coin)));
  const { fewestMovesUsed } = value;
  const usable = typeof fewestMovesUsed === 'number' && Number.isSafeInteger(fewestMovesUsed) && fewestMovesUsed > 0;
  return coins.size > 0 ? { coins, fewestMovesUsed: usable ? fewestMovesUsed : undefined } : undefined;
}

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
