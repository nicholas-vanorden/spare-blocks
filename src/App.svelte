<script lang="ts">
  import { onMount } from 'svelte';
  import type { Level } from './core/level';
  import { formatError } from './core/load-level';
  import { initialState, move, refusalReason, type Direction, type GameEvent, type MoveResult, type State } from './core/rules';
  import { fetchLevels, type LevelEntry } from './level-source';
  import { View } from './view';

  /** With more blocks than this, their number is shown instead of a picture of each. */
  const MAX_PICTURED_BLOCKS = 10;
  const HELP = 'Arrow keys or WASD to roll.';
  const NO_ROOM = 'There’s no room to tip under the low ceiling.';
  const DIRECTIONS: Partial<Record<string, Direction>> = {
    ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R',
    w: 'U', s: 'D', a: 'L', d: 'R',
  };

  let canvas: HTMLCanvasElement;
  let view: View | undefined;
  let entries = $state.raw<LevelEntry[]>([]);
  let index = $state(0);
  let level = $state.raw<Level>();
  let current = $state.raw<State>();
  let message = $state('Loading the board…');
  let errors = $state.raw<string[]>([]);
  let animating = false;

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
    const { file, result } = entries[i]!;
    if (!result.ok) {
      level = current = undefined;
      message = '';
      errors = result.errors.map((error) => `${file}: ${formatError(error)}`);
      return;
    }
    errors = [];
    level = result.level;
    current = initialState(level);
    message = HELP;
    if (view) view.load(level);
    else view = new View(canvas, level);
    view.show(current);
  }

  async function roll(direction: Direction) {
    if (!level || !current || !view || animating) return;
    const before = current;
    const result = move(level, before, direction);
    if (!result) {
      if (!ended) message = refusalReason(level, before, direction) === 'low-ceiling' ? NO_ROOM : HELP;
      return;
    }
    animating = true;
    await view.play(before, result, direction);
    current = result.state; // Only now, so that the number of blocks left doesn't give away the outcome early.
    animating = false;
    message = describe(result);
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
    const direction = DIRECTIONS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!direction) return;
    e.preventDefault();
    void roll(direction);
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
      <div class="blocks" role="img" aria-label="{current.blocksLeft} of {level.blocks} blocks left">
        {#if level.blocks <= MAX_PICTURED_BLOCKS}
          {#each { length: level.blocks }, i}<i class={{ used: i >= current.blocksLeft }}></i>{/each}
        {:else}
          {current.blocksLeft} / {level.blocks}
        {/if}
      </div>
    </div>
  {/if}
</header>

<main>
  <canvas
    bind:this={canvas}
    class={{ hidden: !level }}
    aria-label="Game board. Use the arrow keys to roll the block."
  ></canvas>
  {#if errors.length > 0}
    <div class="panel errors" role="alert">
      <ul>
        {#each errors as error}<li>{error}</li>{/each}
      </ul>
      {#if entries.length > 0 && !isLast}<button onclick={() => start(index + 1)}>Next level</button>{/if}
    </div>
  {:else if ended && current?.status === 'won'}
    <div class="panel">
      <span>Solved.</span>
      <button onclick={() => start(isLast ? 0 : index + 1)}>{isLast ? 'Play again' : 'Next level'}</button>
    </div>
  {:else if ended}
    <div class="panel">
      <span>Out of blocks.</span>
      <button onclick={() => start(index)}>Restart</button>
    </div>
  {/if}
</main>

<footer aria-live="polite">{message}</footer>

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
    max-width: 60ch;
  }
  .info {
    display: flex;
    gap: 4px 24px;
    justify-content: space-between;
    align-items: flex-start;
  }
  .blocks {
    flex: none;
    display: flex;
    gap: 5px;
    justify-content: flex-end;
    height: 30px;
    font-variant-numeric: tabular-nums;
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
    min-height: 40px;
  }
</style>
