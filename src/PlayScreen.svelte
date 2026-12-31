<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import CoinIcon from './CoinIcon.svelte';
  import type { Level } from './core/level';
  import {
    COINS,
    formatTime,
    hintsLeft,
    isHinted,
    isTimeRunning,
    makeMove,
    NEW_ATTEMPT,
    pause,
    resume,
    secondsLeft,
    shouldWarnBeforeHint,
    takeHint,
    timeUsed,
    undoMove,
    type Coin,
    type Win,
    type WinCoins,
  } from './core/progression';
  import { initialState, move, refusalReason, type Direction, type GameEvent, type Move, type MoveResult, type RefusalReason, type State } from './core/rules';
  import type { Hint } from './core/solver';
  import { searchForHint } from './hint-search';
  import { View } from './view';

  /** With more blocks than this, their number is shown instead of a picture of each. */
  const MAX_PICTURED_BLOCKS = 10;
  /** How many moves can wait for the animation in progress to end. */
  const MAX_QUEUED = 2;
  /** The shortest swipe that rolls the block, in pixels. */
  const MIN_SWIPE = 24;
  /** How often to update the time left, in milliseconds. Often enough that every second shows for about as long. */
  const TIME_UPDATE = 100;
  const HELP = 'Arrow keys or swipe to roll.';
  const SEARCHING = 'Looking for a hint…';
  const REFUSALS: Partial<Record<RefusalReason, string>> = {
    blade: 'You can’t roll through a blade.',
    'low-ceiling': 'There’s no room to tip under the low ceiling.',
  };
  const MOVE_KEYS: Partial<Record<string, Move>> = {
    ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R',
    w: 'U', s: 'D', a: 'L', d: 'R', e: 'swap',
  };
  const MOVE_HINTS: Record<Move, string> = {
    U: 'Roll up.',
    D: 'Roll down.',
    L: 'Roll left.',
    R: 'Roll right.',
    swap: 'Swap to the other piece.',
  };

  const COIN_NAMES: Record<Coin, string> = { completion: 'Completed', time: 'In time', 'fewest-moves': 'Fewest moves' };

  interface Props {
    /** Whether this screen is showing. It keeps its place in the level while it isn't. */
    active: boolean;
    /** The coins the player has earned in the level, if it is one that has them. Only then is there a countdown. */
    earned: ReadonlySet<Coin> | undefined;
    /** The label of the button that `onnext` is for. */
    nextLabel: string;
    /** The player has won. Returns the level's coins, if it has any. */
    onsolved: (level: Level, how: Win) => WinCoins | undefined;
    /** The player wants to go on after solving the level. */
    onnext: () => void;
  }
  const { active, earned, nextLabel, onsolved, onnext }: Props = $props();

  let canvas: HTMLCanvasElement;
  let levelName = $state<HTMLElement>();
  let messageLine: HTMLElement;
  let swapButton = $state<HTMLElement | null>(null);
  let hintButton = $state<HTMLElement | null>(null);
  let hintWarning: HTMLDialogElement;
  /** Whether the warning before the first hint is showing. */
  let warning = $state(false);
  let view: View | undefined;
  let level = $state.raw<Level>();
  /** The state at the start and after every move, including one that is still being animated. */
  let history = $state.raw<State[]>([]);
  /** How many moves to show as made. Leaves out a move being animated, so as not to give away its outcome early. */
  let moves = $state(0);
  let message = $state('Loading the board…');
  let animating = false;
  let queue: Move[] = [];
  /** The fewest moves that solve the level, once known. */
  let fewestMoves = $state<number>();
  let attempt = $state.raw(NEW_ATTEMPT);
  /** Whether the browser tab is showing. */
  let tabVisible = $state(!document.hidden);
  /** The seconds left to earn the coin for time. */
  let timeLeft = $state<number>();
  /** The level's coins as of the last win, if it has any. */
  let coins = $state.raw<WinCoins>();
  /** Stops the search for a hint or the fewest moves, if there is one. */
  let stopSearch: (() => void) | undefined;
  let swipeStart: { x: number; y: number } | undefined;

  const current = $derived(history[moves]);
  const timeLimit = $derived(earned ? level?.timeLimit : undefined);
  /** What the player has to do for each coin. */
  const coinGoals: Record<Coin, string> = $derived.by(() => {
    // Otherwise it isn't clear why an attempt that met the goal didn't earn the coin.
    const unaided = isHinted(attempt) ? ' without hints' : '';
    return {
      completion: 'Solve the level.',
      time: timeLimit === undefined ? '' : `Solve it within ${formatTime(timeLimit)}${unaided}.`,
      'fewest-moves': `Solve it in ${fewestMoves ?? 'fewer'} moves${unaided}.`,
    };
  });
  /** What to show once the level has ended, and what its button does. */
  const ending = $derived.by(() => {
    if (current?.status === 'won') {
      // A missing coin already says what the fewest possible moves are.
      const compare = !coins || coins.earned.has('fewest-moves');
      return { text: describeWin(moves, compare ? fewestMoves : undefined), coins, label: nextLabel, action: onnext };
    }
    if (current?.status === 'out-of-blocks') return { text: 'Out of blocks.', label: 'Undo', action: undoEnding };
    if (current?.status === 'start-blocked')
      return { text: 'A loose cube is blocking the start.', label: 'Undo', action: undoEnding };
    return undefined;
  });
  const canSwap = $derived(!!current && current.swapPieces.length > 0);

  const noHintsLeft = $derived(hintsLeft(attempt) === 0);

  // The Swap button is about to go, or the Hint button to be disabled, so its focus needs somewhere else to be.
  $effect.pre(() => {
    if (!canSwap && swapButton && swapButton === document.activeElement) messageLine.focus();
    if (noHintsLeft && hintButton && hintButton === document.activeElement) messageLine.focus();
  });

  // Time only counts while the player can see the board and play.
  $effect(() => {
    const change = active && tabVisible && !warning ? resume : pause;
    untrack(() => (attempt = change(attempt, now())));
  });

  $effect.pre(() => {
    if (timeLimit === undefined) return;
    const limit = timeLimit;
    const update = () => (timeLeft = secondsLeft(limit, timeUsed(attempt, now())));
    update();
    if (!isTimeRunning(attempt)) return;
    const timer = setInterval(update, TIME_UPDATE);
    return () => clearInterval(timer);
  });

  onMount(() => {
    const resized = new ResizeObserver(() => view?.fit());
    resized.observe(canvas);
    return () => {
      resized.disconnect();
      cancelSearch();
    };
  });

  /** The current time on a clock that never jumps, in whole milliseconds. */
  const now = () => Math.round(performance.now());

  /** Shows a level from its beginning. */
  export function start(next: Level) {
    leavePosition();
    const first = initialState(next);
    if (view) view.load(next);
    else
      try {
        view = new View(canvas, next);
      } catch {
        message = 'This browser can’t show 3D graphics, so the game can’t start.';
        return;
      }
    if (next !== level) fewestMoves = next.fewestMoves;
    level = next;
    history = [first];
    attempt = NEW_ATTEMPT;
    moves = 0;
    message = HELP;
    view.show(first);
  }

  /** Ends everything that is only about the position the player is leaving. */
  function leavePosition() {
    animating = false;
    queue = [];
    cancelSearch();
  }

  function cancelSearch() {
    stopSearch?.();
    stopSearch = undefined;
  }

  /** Searches in the background for a hint in the last position of `history`, unless a search is in progress. */
  function search(level: Level, history: readonly State[], onfound: (hint: Hint) => void) {
    stopSearch ??= searchForHint({ level, history }, (found) => {
      stopSearch = undefined;
      onfound(found);
    });
  }

  async function play(chosen: Move) {
    if (animating) {
      if (queue.length < MAX_QUEUED) queue.push(chosen);
      return;
    }
    const before = history.at(-1);
    if (!level || !view || before?.status !== 'playing') return;
    const result = move(level, before, chosen);
    animating = true;
    if (result) {
      cancelSearch();
      const won = result.state.status === 'won';
      attempt = makeMove(attempt, now(), won);
      if (won) {
        // Before the animation, which the player can cut short.
        coins = onsolved(level, { moves: history.length, time: timeUsed(attempt, now()), hinted: isHinted(attempt) });
        findFewestMoves(level, history[0]!);
      }
      history = [...history, result.state];
      await view.play(before, result, chosen);
      moves = history.length - 1;
      message = describe(result);
    } else if (chosen !== 'swap') {
      await refuse(level, view, before, chosen);
    }
    // Undoing or restarting stops the animation, and then nothing from here on runs.
    animating = false;
    const next = queue.shift();
    if (next) void play(next);
  }

  async function refuse(level: Level, view: View, state: State, direction: Direction) {
    const reason = refusalReason(level, state, direction);
    message = (reason && REFUSALS[reason]) ?? HELP;
    await view.nudge(state, direction);
  }

  function undo() {
    if (history.length < 2) return;
    leavePosition();
    history = history.slice(0, -1);
    attempt = undoMove(attempt, now());
    moves = history.length - 1;
    message = HELP;
    view?.show(history[moves]!);
  }

  function hint() {
    if (!level || !current || animating || current.status === 'won' || noHintsLeft) return;
    if (attempt.hint) message = describeHint(attempt.hint);
    else if (stopSearch) message = SEARCHING;
    else if (earned && shouldWarnBeforeHint(attempt, earned)) warnBeforeHint();
    else findHint(level);
  }

  function warnBeforeHint() {
    swipeStart = undefined;
    warning = true;
    hintWarning.showModal();
  }

  function acceptWarning() {
    hintWarning.close();
    if (level) findHint(level);
  }

  function findHint(level: Level) {
    message = SEARCHING;
    search(level, history, (found) => {
      attempt = takeHint(attempt, found);
      message = describeHint(found);
    });
  }

  function findFewestMoves(level: Level, first: State) {
    if (fewestMoves !== undefined) return;
    search(level, [first], (found) => {
      if (found.type === 'move') fewestMoves = found.movesLeft;
    });
  }

  function restart() {
    if (level) start(level);
  }

  /** Moves the focus to the level's name, or the reason there is none, for when the button that had it is gone. */
  export async function focusName() {
    await tick();
    (levelName ?? messageLine).focus();
  }

  function undoEnding() {
    undo();
    void focusName();
  }

  function describe({ state, events }: MoveResult): string {
    const has = (type: GameEvent['type']) => events.some((e) => e.type === type);
    if (has('lost')) return 'That one fell off the edge.';
    if (has('sunk')) return 'The pit swallowed it.';
    if (has('opened')) return 'The gate is open.';
    if (has('attached')) return `Stuck. Your block is now ${state.block?.length} long.`;
    if (has('cut')) return 'Cut. Swap now if you want the other piece.';
    return HELP;
  }

  function describeHint(hint: Hint): string {
    switch (hint.type) {
      case 'move':
        return `${MOVE_HINTS[hint.move]} ${hint.movesLeft === 1 ? 'That’s the last move.' : `${hint.movesLeft} moves to go.`}`;
      case 'undo':
        return `You can’t win from here. Undo ${hint.exact ? '' : 'at least '}${hint.moves} ${hint.moves === 1 ? 'move' : 'moves'}.`;
      case 'unsolvable':
        return 'This level can’t be solved.';
      case 'unknown':
        return 'No hint is available here.';
    }
  }

  /** Leaves out the comparison if the fewest possible moves aren't known. */
  function describeWin(moves: number, fewest: number | undefined): string {
    if (fewest === undefined) return `Solved in ${moves}.`;
    return moves <= fewest ? `Solved in ${moves}, the fewest possible.` : `Solved in ${moves}. It can be done in ${fewest}.`;
  }

  function onkeydown(e: KeyboardEvent) {
    if (!active || warning || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const chosen = MOVE_KEYS[key];
    if (chosen) {
      e.preventDefault();
      if (!e.repeat || !animating) void play(chosen); // Holding a key down doesn't fill the queue.
    } else if (key === 'z' || key === 'Backspace') undo();
    else if (key === 'r') restart();
    else if (key === 'h') hint();
    // Enter on a button already presses it.
    else if (key === 'Enter' && !(e.target instanceof HTMLButtonElement)) ending?.action();
  }

  // Only the first finger down swipes. Any others are ignored.
  function onpointerdown(e: PointerEvent) {
    if (!e.isPrimary) return;
    swipeStart = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId); // So that a swipe can end outside the board.
  }

  function onpointerup(e: PointerEvent) {
    if (!swipeStart || !e.isPrimary) return;
    const dx = e.clientX - swipeStart.x;
    const dy = e.clientY - swipeStart.y;
    swipeStart = undefined;
    if (Math.hypot(dx, dy) <= MIN_SWIPE) return;
    if (Math.abs(dx) > Math.abs(dy)) void play(dx > 0 ? 'R' : 'L');
    else void play(dy > 0 ? 'D' : 'U');
  }
</script>

<svelte:window {onkeydown} />
<svelte:document onvisibilitychange={() => (tabVisible = !document.hidden)} />

<div class="screen" hidden={!active}>
  {#if level && current}
    <div class="info">
      <div>
        <h2 bind:this={levelName} tabindex="-1">{level.name}</h2>
        <p>{level.tip}</p>
      </div>
      <div class="counts">
        <div aria-live="polite">
          <span class="visually-hidden">{current.blocksLeft} of {level.blocks} blocks left</span>
          <div class="blocks" aria-hidden="true">
            {#if level.blocks <= MAX_PICTURED_BLOCKS}
              {#each { length: level.blocks }, i}<i class={{ used: i >= current.blocksLeft }}></i>{/each}
            {:else}
              {current.blocksLeft} / {level.blocks}
            {/if}
          </div>
          <span>{moves} {moves === 1 ? 'move' : 'moves'}</span>
        </div>
        {#if timeLimit !== undefined}
          <!-- Outside the live region, so that screen readers only read it when the player goes to it. -->
          <div role="timer">{formatTime(timeLeft ?? timeLimit)} left</div>
        {/if}
      </div>
    </div>
  {/if}

  <main>
    <!-- Without a role, screen readers may leave out the label. Svelte wrongly counts a canvas as interactive. -->
    <!-- svelte-ignore a11y_no_interactive_element_to_noninteractive_role -->
    <canvas
      bind:this={canvas}
      class={{ hidden: !level }}
      role="img"
      aria-label="Game board. Use the arrow keys to roll the block."
      {onpointerdown}
      {onpointerup}
      onpointercancel={(e) => {
        if (e.isPrimary) swipeStart = undefined;
      }}
    ></canvas>
    <!-- Always present, because screen readers only announce changes inside a live region that was already there. -->
    <div aria-live="polite">
      {#if ending}
        <div class={{ panel: true, 'with-coins': ending.coins }}>
          <div class="result">
            <span>{ending.text}</span>
            {#if ending.coins}
              <!-- Without the role, Safari stops treating a list with no bullets as a list. -->
              <!-- svelte-ignore a11y_no_redundant_roles -->
              <ul role="list">
                {#each COINS as coin (coin)}
                  <li>
                    <CoinIcon earned={ending.coins.earned.has(coin)} />
                    {#if ending.coins.earned.has(coin)}
                      <span>{COIN_NAMES[coin]} <span class="visually-hidden">coin earned.</span></span>
                      {#if ending.coins.new.has(coin)}<strong>New</strong>{/if}
                    {:else}
                      <span>{COIN_NAMES[coin]} <span class="visually-hidden">coin not earned.</span><small>{coinGoals[coin]}</small></span>
                    {/if}
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
          <button onclick={ending.action}>{ending.label}</button>
        </div>
      {/if}
    </div>
  </main>

  <footer>
    <p bind:this={messageLine} tabindex="-1" class="message" aria-live="polite">{message}</p>
    {#if canSwap}
      <button bind:this={swapButton} class="swap" onclick={() => play('swap')} aria-keyshortcuts="E">
        Swap<kbd aria-hidden="true">E</kbd>
      </button>
    {/if}
    {#if level}
      <button bind:this={hintButton} onclick={hint} disabled={noHintsLeft} aria-keyshortcuts="H">
        Hint<span aria-hidden="true">&nbsp;({hintsLeft(attempt)})</span><span class="visually-hidden">, {hintsLeft(attempt)} left</span><kbd aria-hidden="true">H</kbd>
      </button>
      <button onclick={undo} aria-keyshortcuts="Z">Undo<kbd aria-hidden="true">Z</kbd></button>
      <button onclick={restart} aria-keyshortcuts="R">Restart<kbd aria-hidden="true">R</kbd></button>
    {/if}
  </footer>

  <!-- Closes for any reason, including the Escape key or a phone's Back button. The focus starts on Cancel, the first button, so that pressing a key by mistake costs nothing. -->
  <dialog bind:this={hintWarning} aria-labelledby="hint-warning" onclose={() => (warning = false)}>
    <p id="hint-warning">Using a hint means this attempt can earn only the completion coin.</p>
    <div class="choices">
      <button onclick={() => hintWarning.close()}>Cancel</button>
      <button class="accept" onclick={acceptWarning}>Use a hint</button>
    </div>
  </dialog>
</div>

<style>
  .screen {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .screen[hidden] {
    display: none;
  }
  p {
    margin: 0;
  }
  .info p {
    max-width: 60ch;
  }
  .info {
    padding: 10px 16px 0;
    display: flex;
    gap: 4px 24px;
    justify-content: space-between;
    align-items: flex-start;
  }
  .counts {
    flex: none;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .blocks {
    display: flex;
    gap: 5px;
    justify-content: flex-end;
    height: 30px;
  }
  .blocks i {
    width: 14px;
    height: 28px;
    border-radius: 4px;
    background: var(--red);
  }
  .blocks .used {
    background: none;
    border: 2px solid var(--faint);
  }
  main {
    flex: 1;
    position: relative;
    min-height: 0;
  }
  canvas {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
  }
  .hidden {
    visibility: hidden;
  }
  .panel {
    position: absolute;
    left: 50%;
    bottom: 12px;
    transform: translateX(-50%);
    display: flex;
    gap: 12px;
    align-items: center;
    width: max-content;
    max-width: calc(100% - 32px);
    padding: 14px 18px;
    border-radius: 14px;
    background: var(--ink);
    color: var(--cream);
  }
  .result {
    display: grid;
    gap: 8px;
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 18px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    gap: 8px;
    align-items: center;
    font-size: 15px;
  }
  small {
    display: block;
    font-size: 14px;
  }
  strong {
    flex: none;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--background);
    color: var(--ink);
    font-size: 13px;
    font-weight: 800;
  }
  .panel button {
    flex: none;
    font-weight: 800;
    color: var(--ink);
  }
  dialog {
    max-width: min(400px, calc(100% - 32px));
    padding: 18px;
    border: 0;
    border-radius: 14px;
    background: var(--ink);
    color: var(--cream);
  }
  dialog::backdrop {
    background: #2a143080;
  }
  .choices {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
    margin-top: 14px;
  }
  .choices button {
    color: var(--ink);
  }
  .choices button:focus-visible {
    outline-color: var(--cream);
  }
  .choices .accept {
    font-weight: 800;
  }
  footer {
    padding: 4px 16px 14px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .message {
    outline: none;
    flex: 1 1 220px;
    min-height: 1.4em;
  }
  .swap {
    background: var(--red);
    color: #fff;
    font-weight: 800;
  }
  kbd {
    margin-left: 4px;
    font: inherit;
    opacity: 0.65;
  }
  @media (pointer: coarse) {
    kbd {
      display: none;
    }
  }
  @media (max-width: 480px) {
    .info p {
      font-size: 15px;
    }
    .with-coins {
      flex-direction: column;
      align-items: stretch;
      width: calc(100% - 32px);
    }
    .message {
      flex-basis: 100%;
    }
    footer button {
      flex: 1 1 auto;
      padding: 0 8px;
    }
  }
</style>
