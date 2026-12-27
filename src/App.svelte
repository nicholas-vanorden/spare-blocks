<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Level } from './core/level';
  import { formatError } from './core/load-level';
  import { fetchLevels, type LevelEntry } from './level-source';
  import LevelSelect from './LevelSelect.svelte';
  import PlayScreen from './PlayScreen.svelte';
  import { addSolved, readSolved } from './progress';

  let playScreen: PlayScreen;
  let levelSelect = $state<LevelSelect>();
  let screen = $state<'play' | 'levels'>('play');
  let entries = $state.raw<LevelEntry[]>([]);
  /** The levels that can be played, in order. */
  const levels = $derived(entries.flatMap(({ result }) => (result.ok ? [result.level] : [])));
  /** The level on the play screen. */
  let currentLevel = $state.raw<Level>();
  let solved = $state.raw(readSolved());
  let loadError = $state('');

  const nextLevel = $derived(currentLevel && levels[levels.indexOf(currentLevel) + 1]);

  onMount(async () => {
    try {
      entries = await fetchLevels(`${import.meta.env.BASE_URL}levels/`);
    } catch (e) {
      loadError = `The levels can’t be loaded: ${(e as Error).message}`;
      return;
    }
    for (const { file, result } of entries)
      if (!result.ok) console.warn(`${file} is unavailable:\n${result.errors.map(formatError).join('\n')}`);
    const firstUnsolved = levels.find(({ id }) => !solved.has(id));
    if (firstUnsolved) start(firstUnsolved);
    else screen = 'levels';
  });

  function start(level: Level) {
    currentLevel = level;
    screen = 'play';
    playScreen.start(level);
  }

  /** Starts a level the player asked for. The button they used is gone, so the focus moves to the level's name. */
  function choose(level: Level) {
    start(level);
    void playScreen.focusName();
  }

  async function showLevels() {
    screen = 'levels';
    await tick();
    levelSelect?.focusHeading();
  }

  function goBack() {
    screen = 'play';
    void playScreen.focusName();
  }
</script>

<header>
  <h1>Spare Blocks</h1>
  {#if screen === 'play' && entries.length > 0}
    <button onclick={showLevels}>Levels</button>
  {:else if screen === 'levels' && currentLevel}
    <button onclick={goBack}>Back</button>
  {/if}
</header>

{#if loadError}
  <p role="alert">{loadError}</p>
{:else if screen === 'levels'}
  <LevelSelect bind:this={levelSelect} {entries} {solved} {currentLevel} onchoose={choose} />
{/if}
<PlayScreen
  bind:this={playScreen}
  active={screen === 'play' && !loadError}
  nextLabel={nextLevel ? 'Next level' : 'Play again'}
  onsolved={({ id }) => (solved = addSolved(solved, id))}
  onnext={() => choose(nextLevel ?? levels[0]!)}
/>

<style>
  header {
    display: flex;
    gap: 8px 20px;
    align-items: center;
    justify-content: space-between;
    min-height: 56px;
    padding: 12px 16px 0;
  }
  h1 {
    margin: 0;
    font-size: 26px;
    font-weight: 800;
    line-height: 1.05;
  }
  p {
    margin: 10px 16px;
    overflow-wrap: anywhere;
  }
  @media (max-width: 480px) {
    header {
      padding-top: 10px;
    }
    h1 {
      font-size: 22px;
    }
  }
</style>
