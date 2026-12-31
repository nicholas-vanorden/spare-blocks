// What players achieve: the coins they earn in core levels, the time and hints their attempts use, the levels they open, and the published levels they solve.
import type { Level } from './level.ts';
import type { Hint } from './solver.ts';

/** The coins a core level has, in the order they are shown. */
export const COINS = ['completion', 'time', 'fewest-moves'] as const;
export type Coin = (typeof COINS)[number];

/** What a player has achieved in a core level they have completed. */
export interface LevelProgress {
  readonly coins: ReadonlySet<Coin>;
  /** The shortest time the player has completed it in, in whole milliseconds, if known. */
  readonly bestTime: number | undefined;
  /** The fewest moves the player has completed it in, if known. */
  readonly fewestMovesUsed: number | undefined;
}

export interface Progress {
  /** The core levels completed, by ID. */
  readonly coreLevels: ReadonlyMap<string, LevelProgress>;
  /** The IDs of the published levels solved. They have no coins. */
  readonly solvedPublished: ReadonlySet<string>;
}

/** How the player completed a level. */
export interface Win {
  readonly moves: number;
  /** In whole milliseconds. */
  readonly time: number;
  /** Whether the attempt used any hints. */
  readonly hinted: boolean;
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

/** How many hints each attempt has. */
const HINTS = 5;

/** One try at a level. It keeps the time, but doesn't read a clock: every change says when it happens, in milliseconds. */
export interface Attempt {
  /** Whether the first move has been made. */
  readonly started: boolean;
  readonly won: boolean;
  readonly paused: boolean;
  /** The time used up to `changedAt`, in milliseconds. */
  readonly timeBefore: number;
  /** When the attempt last changed. */
  readonly changedAt: number;
  readonly hintsUsed: number;
  /** The hint that the player has been given in the present position, if any. */
  readonly hint: Hint | undefined;
}

export const NEW_ATTEMPT: Attempt = {
  started: false,
  won: false,
  paused: false,
  timeBefore: 0,
  changedAt: 0,
  hintsUsed: 0,
  hint: undefined,
};

/** Whether time is passing: from the first move until the winning one, except during a pause. */
export const isTimeRunning = ({ started, won, paused }: Attempt): boolean => started && !won && !paused;

/** The time the player has used, in milliseconds. */
export const timeUsed = (attempt: Attempt, now: number): number =>
  attempt.timeBefore + (isTimeRunning(attempt) ? now - attempt.changedAt : 0);

const change = (attempt: Attempt, now: number, changes: Partial<Attempt>): Attempt => ({
  ...attempt,
  timeBefore: timeUsed(attempt, now),
  changedAt: now,
  ...changes,
});

export const makeMove = (attempt: Attempt, now: number, won: boolean): Attempt =>
  change(attempt, now, { started: true, won, hint: undefined });

/** Undoes a move, which gives back neither time nor hints. Undoing the winning move lets the time run again. */
export const undoMove = (attempt: Attempt, now: number): Attempt =>
  change(attempt, now, { won: false, hint: undefined });

export const pause = (attempt: Attempt, now: number): Attempt => change(attempt, now, { paused: true });

export const resume = (attempt: Attempt, now: number): Attempt => change(attempt, now, { paused: false });

/** Whether the attempt has used any hints. */
export const isHinted = ({ hintsUsed }: Attempt): boolean => hintsUsed > 0;

export const hintsLeft = ({ hintsUsed }: Attempt): number => HINTS - hintsUsed;

/** Gives the player a hint. It uses one up, unless it is no help or the player already has one in this position. */
export const takeHint = (attempt: Attempt, hint: Hint): Attempt =>
  hint.type === 'unknown' || attempt.hint || hintsLeft(attempt) === 0
    ? attempt
    : { ...attempt, hint, hintsUsed: attempt.hintsUsed + 1 };

/** Whether a hint would cost the attempt its chance at a coin that the player hasn't earned in this core level. */
export const shouldWarnBeforeHint = (attempt: Attempt, earned: ReadonlySet<Coin>): boolean =>
  !isHinted(attempt) && !(earned.has('time') && earned.has('fewest-moves'));

/**
 * The seconds to show as left of a limit in seconds, after some time in milliseconds.
 * It is 0 only once the whole limit is used.
 */
export const secondsLeft = (timeLimit: number, time: number): number => Math.max(0, Math.ceil(timeLimit - time / 1000));

/** Writes seconds as minutes and seconds, such as 1:05. */
export const formatTime = (seconds: number): string =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export const NO_PROGRESS: Progress = { coreLevels: new Map(), solvedPublished: new Set() };

/** All that a win with hints achieves. */
const HINTED_WIN: LevelProgress = { coins: new Set(['completion']), bestTime: undefined, fewestMovesUsed: undefined };

/** Adds what a win in a core level earns. Nothing earned before is ever lost. */
export function winCoreLevel(
  before: Progress,
  level: Pick<Level, 'id' | 'timeLimit' | 'fewestMoves'>,
  win: Win,
): CoreWin {
  const thisWin = win.hinted ? HINTED_WIN : achieveUnaided(level, win);
  const earlier = before.coreLevels.get(level.id);
  const merged = earlier ? mergeLevel(earlier, thisWin) : thisWin;
  return {
    progress: { ...before, coreLevels: new Map(before.coreLevels).set(level.id, merged) },
    coins: { earned: merged.coins, new: new Set([...thisWin.coins].filter((coin) => !earlier?.coins.has(coin))) },
  };
}

/** What a win without hints achieves. */
function achieveUnaided(level: Pick<Level, 'timeLimit' | 'fewestMoves'>, { moves, time }: Win): LevelProgress {
  const coins = new Set<Coin>(['completion']);
  if (level.timeLimit !== undefined && time <= level.timeLimit * 1000) coins.add('time');
  if (level.fewestMoves !== undefined && moves <= level.fewestMoves) coins.add('fewest-moves');
  return { coins, bestTime: time, fewestMovesUsed: moves };
}

export const solvePublishedLevel = (before: Progress, id: string): Progress => ({
  ...before,
  solvedPublished: new Set([...before.solvedPublished, id]),
});

/** The coins the player has earned in a core level. */
export const coinsEarned = ({ coreLevels }: Progress, id: string): ReadonlySet<Coin> => coreLevels.get(id)?.coins ?? new Set();

/** Whether the player has completed a core level. */
export const isCompleted = (progress: Progress, id: string): boolean => coinsEarned(progress, id).has('completion');

export const countCoins = ({ coreLevels }: Progress): number =>
  [...coreLevels.values()].reduce((total, { coins }) => total + coins.size, 0);

/** The IDs of the core levels, or of the published ones, in order. A level that couldn't be loaded keeps its place, but has no ID. */
export type LevelIds = readonly (string | undefined)[];

/** How many levels are on a page. */
export const PAGE_SIZE = 12;
/** The coins that open the second page, and any after it. */
const PAGE_COINS = 24;

/** Pages are counted from 0, as levels are by their index. */
export const pageOf = (index: number): number => Math.floor(index / PAGE_SIZE);

/** A page of core levels or of published ones. Each kind counts its own pages. */
export interface Page {
  readonly kind: 'core' | 'published';
  readonly index: number;
}

/** Every page, with the published levels after the core ones. */
export function listPages(coreCount: number, publishedCount: number): Page[] {
  const pagesOf = (kind: Page['kind'], levels: number) =>
    Array.from({ length: Math.ceil(levels / PAGE_SIZE) }, (_, index): Page => ({ kind, index }));
  return [...pagesOf('core', coreCount), ...pagesOf('published', publishedCount)];
}

/** The chosen page, or the closest to it if it is gone, because trying again can load fewer levels than there were. */
export const pageToShow = (pages: readonly Page[], chosen: Page): Page | undefined =>
  pages.findLast(({ kind, index }) => kind === chosen.kind && index <= chosen.index) ?? pages[0];

/** What a player has to do to open a level. */
export type Lock =
  /** Earn a coin in the level at this index. */
  | { readonly type: 'level'; readonly index: number }
  /** Earn enough coins to open the level's page. */
  | { readonly type: 'page'; readonly coinsNeeded: number; readonly coinsEarned: number };

/** What locks a page, if anything does. */
export function pageLock(progress: Progress, page: number): Lock | undefined {
  const total = countCoins(progress);
  return page > 0 && total < PAGE_COINS ? { type: 'page', coinsNeeded: PAGE_COINS, coinsEarned: total } : undefined;
}

/** What locks the level at an index, if anything does. */
export function levelLock(progress: Progress, ids: LevelIds, index: number): Lock | undefined {
  const hasCoin = (at: number) => coinsEarned(progress, ids[at]!).size > 0;
  if (ids[index] !== undefined && hasCoin(index)) return;
  const locked = pageLock(progress, pageOf(index));
  if (locked) return locked;
  const earlier = ids.findLastIndex((id, i) => i < index && id !== undefined);
  return earlier === -1 || hasCoin(earlier) ? undefined : { type: 'level', index: earlier };
}

export const describeLock = (lock: Lock): string =>
  lock.type === 'level'
    ? `Earn a coin in level ${lock.index + 1} to unlock this level.`
    : `Earn ${lock.coinsNeeded} coins to unlock these levels. You have ${lock.coinsEarned}.`;

/** The index of the level that the game opens on: the first open one that isn't completed, if there is one. */
export function firstToPlay(progress: Progress, ids: LevelIds): number | undefined {
  const index = ids.findIndex((id, i) => id !== undefined && !isCompleted(progress, id) && !levelLock(progress, ids, i));
  return index === -1 ? undefined : index;
}

/** Where a player goes after a win: to another level of the same kind, or to a page of them. */
export type Destination =
  | { readonly type: 'level'; readonly index: number }
  | { readonly type: 'levels'; readonly page: Page };

/** Where a player goes after winning the core level at an index. */
export function whatFollows(progress: Progress, ids: LevelIds, index: number): Destination {
  const next = nextLoaded(ids, index);
  if (next === -1) return { type: 'levels', page: { kind: 'core', index: pageOf(index) } };
  const lock = levelLock(progress, ids, next);
  if (!lock) return { type: 'level', index: next };
  return { type: 'levels', page: { kind: 'core', index: pageOf(lock.type === 'page' ? next : index) } };
}

/** Where a player goes after winning the published level at an index. Published levels are never locked. */
export function whatFollowsPublished(ids: LevelIds, index: number): Destination {
  const next = nextLoaded(ids, index);
  return next === -1 ? { type: 'levels', page: { kind: 'published', index: pageOf(index) } } : { type: 'level', index: next };
}

/** The index of the first level after this one that loaded, or -1. */
const nextLoaded = (ids: LevelIds, index: number): number => ids.findIndex((id, i) => i > index && id !== undefined);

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
  bestTime: smaller(a.bestTime, b.bestTime),
  fewestMovesUsed: smaller(a.fewestMovesUsed, b.fewestMovesUsed),
});

/** The smaller of two numbers, or the only one that is known. */
const smaller = (a: number | undefined, b: number | undefined): number | undefined =>
  a === undefined || b === undefined ? (a ?? b) : Math.min(a, b);

const VERSION = 1;

/** Turns progress into text to save, which `readProgress` reads. */
export function formatProgress({ coreLevels, solvedPublished }: Progress): string {
  const levels = [...coreLevels].map(([id, level]) => [id, { ...level, coins: [...level.coins] }] as const);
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
  if (coins.size === 0) return;
  return { coins, bestTime: readWholeNumber(value.bestTime, 0), fewestMovesUsed: readWholeNumber(value.fewestMovesUsed, 1) };
}

const readWholeNumber = (value: unknown, min: number): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min ? value : undefined;

const isObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
