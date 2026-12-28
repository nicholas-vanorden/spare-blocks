<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Level } from './core/level';
  import { initialState, move, refusalReason, type Direction, type GameEvent, type Move, type MoveResult, type RefusalReason, type State } from './core/rules';
  import { View } from './view';

  /** With more blocks than this, their number is shown instead of a picture of each. */
  const MAX_PICTURED_BLOCKS = 10;
  /** How many moves can wait for the animation in progress to end. */
  const MAX_QUEUED = 2;
  /** The shortest swipe that rolls the block, in pixels. */
  const MIN_SWIPE = 24;
  const HELP = 'Arrow keys or swipe to roll.';
  const REFUSALS: Partial<Record<RefusalReason, string>> = {
    blade: 'You can’t roll through a blade.',
    'low-ceiling': 'There’s no room to tip under the low ceiling.',
  };
  const MOVE_KEYS: Partial<Record<string, Move>> = {
    ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R',
    w: 'U', s: 'D', a: 'L', d: 'R', e: 'swap',
  };

  interface Props {
    /** Whether this screen is showing. It keeps its place in the level while it isn't. */
    active: boolean;
    /** The label of the button that `onnext` is for. */
    nextLabel: string;
    onsolved: (level: Level) => void;
    /** The player wants to go on after solving the level. */
    onnext: () => void;
  }
  const { active, nextLabel, onsolved, onnext }: Props = $props();

  let canvas: HTMLCanvasElement;
  let levelName = $state<HTMLElement>();
  let messageLine: HTMLElement;
  let swapButton = $state<HTMLElement | null>(null);
  let view: View | undefined;
  let level = $state.raw<Level>();
  /** The state at the start and after every move, including one that is still being animated. */
  let history = $state.raw<State[]>([]);
  /** How many moves to show as made. Leaves out a move being animated, so as not to give away its outcome early. */
  let moves = $state(0);
  let message = $state('Loading the board…');
  let animating = false;
  let queue: Move[] = [];
  let swipeStart: { x: number; y: number } | undefined;

  const current = $derived(history[moves]);
  /** What to show once the level has ended, and what its button does. */
  const ending = $derived.by(() => {
    if (current?.status === 'won') return { text: `Solved in ${moves}.`, label: nextLabel, action: onnext };
    if (current?.status === 'out-of-blocks') return { text: 'Out of blocks.', label: 'Undo', action: undoEnding };
    if (current?.status === 'start-blocked')
      return { text: 'A loose cube is blocking the start.', label: 'Undo', action: undoEnding };
    return undefined;
  });
  const canSwap = $derived(!!current && current.swapPieces.length > 0);

  // The Swap button is about to go, so its focus needs somewhere else to be.
  $effect.pre(() => {
    if (!canSwap && swapButton && swapButton === document.activeElement) messageLine.focus();
  });

  onMount(() => {
    const resized = new ResizeObserver(() => view?.fit());
    resized.observe(canvas);
    return () => resized.disconnect();
  });

  /** Shows a level from its beginning. */
  export function start(next: Level) {
    stopAnimating();
    const first = initialState(next);
    if (view) view.load(next);
    else
      try {
        view = new View(canvas, next);
      } catch {
        message = 'This browser can’t show 3D graphics, so the game can’t start.';
        return;
      }
    level = next;
    history = [first];
    moves = 0;
    message = HELP;
    view.show(first);
  }

  function stopAnimating() {
    animating = false;
    queue = [];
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
      if (result.state.status === 'won') onsolved(level); // Before the animation, which the player can cut short.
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
    stopAnimating();
    history = history.slice(0, -1);
    moves = history.length - 1;
    message = HELP;
    view?.show(history[moves]!);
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

  function onkeydown(e: KeyboardEvent) {
    if (!active || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const chosen = MOVE_KEYS[key];
    if (chosen) {
      e.preventDefault();
      if (!e.repeat || !animating) void play(chosen); // Holding a key down doesn't fill the queue.
    } else if (key === 'z' || key === 'Backspace') undo();
    else if (key === 'r') restart();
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

<div class="screen" hidden={!active}>
  {#if level && current}
    <div class="info">
      <div>
        <h2 bind:this={levelName} tabindex="-1">{level.name}</h2>
        <p>{level.tip}</p>
      </div>
      <div class="counts" aria-live="polite">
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
        <div class="panel">
          <span>{ending.text}</span>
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
      <button onclick={undo} aria-keyshortcuts="Z">Undo<kbd aria-hidden="true">Z</kbd></button>
      <button onclick={restart} aria-keyshortcuts="R">Restart<kbd aria-hidden="true">R</kbd></button>
    {/if}
  </footer>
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
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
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
  .panel button {
    flex: none;
    font-weight: 800;
    color: var(--ink);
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
    .message {
      flex-basis: 100%;
    }
    footer button {
      flex: 1;
      padding: 0 8px;
    }
  }
</style>
