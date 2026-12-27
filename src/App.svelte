<script lang="ts">
  import { onMount } from 'svelte';
  import type { Level } from './core/level';
  import { formatError } from './core/load-level';
  import { initialState, move, type Direction, type GameEvent, type MoveResult, type State } from './core/rules';
  import { fetchLevels, type LevelEntry } from './level-source';
  import { View } from './view';

  /** With more blocks than this, their number is shown instead of a picture of each. */
  const MAX_PICTURED_BLOCKS = 10;
  /** How many moves can wait for the animation in progress to end. */
  const MAX_QUEUED = 2;
  /** The shortest swipe that rolls the block, in pixels. */
  const MIN_SWIPE = 24;
  const HELP = 'Arrow keys or swipe to roll.';
  const DIRECTIONS: Partial<Record<string, Direction>> = {
    ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R',
    w: 'U', s: 'D', a: 'L', d: 'R',
  };

  let canvas: HTMLCanvasElement;
  let view: View | undefined;
  let entries = $state.raw<LevelEntry[]>([]);
  let index = $state(0);
  let level = $state.raw<Level>();
  /** The state at the start and after every move, including one that is still being animated. */
  let history = $state.raw<State[]>([]);
  /** How many moves to show as made. Leaves out a move being animated, so as not to give away its outcome early. */
  let moves = $state(0);
  let message = $state('Loading the board…');
  let errors = $state.raw<string[]>([]);
  let animating = false;
  let queue: Direction[] = [];
  let swipeStart: { x: number; y: number } | undefined;

  const current = $derived(history[moves]);
  const ended = $derived(current !== undefined && current.status !== 'playing');
  const isLast = $derived(index === entries.length - 1);

  onMount(() => {
    void begin();
    const resized = new ResizeObserver(() => view?.fit());
    resized.observe(canvas);
    return () => resized.disconnect();
  });

  async function begin() {
    try {
      entries = await fetchLevels(`${import.meta.env.BASE_URL}levels/`);
    } catch (e) {
      message = '';
      errors = [`The levels can’t be loaded: ${(e as Error).message}`];
      return;
    }
    start(0);
  }

  function start(i: number) {
    index = i;
    stopAnimating();
    const { file, result } = entries[i]!;
    if (!result.ok) {
      level = undefined;
      history = [];
      message = '';
      errors = result.errors.map((error) => `${file}: ${formatError(error)}`);
      return;
    }
    errors = [];
    const first = initialState(result.level);
    if (view) view.load(result.level);
    else
      try {
        view = new View(canvas, result.level);
      } catch {
        message = 'This browser can’t show 3D graphics, so the game can’t start.';
        return;
      }
    level = result.level;
    history = [first];
    moves = 0;
    message = HELP;
    view.show(first);
  }

  function stopAnimating() {
    animating = false;
    queue = [];
  }

  async function roll(direction: Direction) {
    if (animating) {
      if (queue.length < MAX_QUEUED) queue.push(direction);
      return;
    }
    const before = history.at(-1);
    if (!level || !view || before?.status !== 'playing') return;
    const result = move(level, before, direction);
    animating = true;
    if (result) {
      history = [...history, result.state];
      await view.play(before, result, direction);
      moves = history.length - 1;
      message = describe(result);
    } else {
      await refuse(view, before, direction);
    }
    // Undoing or restarting stops the animation, and then nothing from here on runs.
    animating = false;
    const next = queue.shift();
    if (next) void roll(next);
  }

  async function refuse(view: View, state: State, direction: Direction) {
    message = HELP;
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

  const restart = () => start(index);

  /** What the button shown at the end of a level does. */
  function goOn() {
    if (current?.status === 'won') start((index + 1) % entries.length);
    else undo();
  }

  function describe({ state, events }: MoveResult): string {
    const has = (type: GameEvent['type']) => events.some((e) => e.type === type);
    if (has('lost')) return 'That one fell off the edge.';
    if (has('sunk')) return 'The pit swallowed it.';
    if (has('attached')) return `Stuck. Your block is now ${state.block?.length} long.`;
    return HELP;
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const direction = DIRECTIONS[key];
    if (direction) {
      e.preventDefault();
      if (!e.repeat || !animating) void roll(direction); // Holding a key down doesn't fill the queue.
    } else if (key === 'z' || key === 'Backspace') undo();
    else if (key === 'r' && level) restart();
    // Enter on a button already presses it.
    else if (key === 'Enter' && ended && !(e.target instanceof HTMLButtonElement)) goOn();
  }

  function onpointerdown(e: PointerEvent) {
    swipeStart = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId); // So that a swipe can end outside the board.
  }

  function onpointerup(e: PointerEvent) {
    if (!swipeStart) return;
    const x = e.clientX - swipeStart.x;
    const y = e.clientY - swipeStart.y;
    swipeStart = undefined;
    if (Math.hypot(x, y) <= MIN_SWIPE) return;
    if (Math.abs(x) > Math.abs(y)) void roll(x > 0 ? 'R' : 'L');
    else void roll(y > 0 ? 'D' : 'U');
  }
</script>

<svelte:window {onkeydown} />

<header>
  <h1>Spare Blocks</h1>
  {#if level && current}
    <div class="info">
      <div>
        <h2>{level.name}</h2>
        <p>{level.tip}</p>
      </div>
      <div class="counts">
        <div class="blocks" role="img" aria-label="{current.blocksLeft} of {level.blocks} blocks left">
          {#if level.blocks <= MAX_PICTURED_BLOCKS}
            {#each { length: level.blocks }, i}<i class={{ used: i >= current.blocksLeft }}></i>{/each}
          {:else}
            {current.blocksLeft} / {level.blocks}
          {/if}
        </div>
        {moves} {moves === 1 ? 'move' : 'moves'}
      </div>
    </div>
  {/if}
</header>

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
    onpointercancel={() => (swipeStart = undefined)}
  ></canvas>
  {#if errors.length > 0}
    <div class="panel errors" role="alert">
      <ul>
        {#each errors as error}<li>{error}</li>{/each}
      </ul>
      {#if entries.length > 0 && !isLast}<button onclick={() => start(index + 1)}>Next level</button>{/if}
    </div>
  {/if}
  <!-- Always present, because screen readers only announce changes inside a live region that was already there. -->
  <div aria-live="polite">
    {#if ended}
      <div class="panel">
        {#if current?.status === 'won'}
          <span>Solved in {moves}.</span>
          <button onclick={goOn}>{isLast ? 'Play again' : 'Next level'}</button>
        {:else}
          <span>Out of blocks.</span>
          <button onclick={goOn}>Undo</button>
        {/if}
      </div>
    {/if}
  </div>
</main>

<footer>
  <p class="message" aria-live="polite">{message}</p>
  {#if level}
    <button onclick={undo} aria-keyshortcuts="Z">Undo<kbd aria-hidden="true">Z</kbd></button>
    <button onclick={restart} aria-keyshortcuts="R">Restart<kbd aria-hidden="true">R</kbd></button>
  {/if}
</footer>

<style>
  header {
    padding: 12px 16px 0;
  }
  h1 {
    margin: 0 0 10px;
    font-size: 26px;
    font-weight: 800;
    line-height: 1.05;
  }
  h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 800;
  }
  p {
    margin: 0;
  }
  .info p {
    max-width: 60ch;
  }
  .info {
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
    border: 2px solid #2a143066;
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
  .errors {
    max-height: calc(100% - 24px);
    overflow: auto;
  }
  .errors ul {
    margin: 0;
    padding-left: 18px;
    overflow-wrap: anywhere;
  }
  footer {
    padding: 4px 16px 14px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .message {
    flex: 1 1 220px;
    min-height: 1.4em;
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
    header {
      padding-top: 10px;
    }
    h1 {
      font-size: 22px;
    }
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
