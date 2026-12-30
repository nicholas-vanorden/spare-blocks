<script lang="ts">
  import { onMount, tick } from 'svelte';
  import CoinIcon from './CoinIcon.svelte';
  import type { Level } from './core/level';
  import { formatError } from './core/load-level';
  import { countCoins, mergeProgress, solvePublishedLevel, winCoreLevel } from './core/progression';
  import { combineLevels, fetchLevels, keepLoaded, type LevelEntry } from './level-source';
  import LevelSelect from './LevelSelect.svelte';
  import PlayScreen, { type WinCoins } from './PlayScreen.svelte';
  import { loadProgress, saveProgress } from './progress';

  const CORE_LEVELS_URL = `${import.meta.env.BASE_URL}levels/`;
  /** The folder with the published levels, if there is one. */
  const PUBLISHED_LEVELS_URL = import.meta.env.VITE_PUBLISHED_LEVELS_URL?.trim();

  let playScreen: PlayScreen;
  let levelSelect = $state<LevelSelect>();
  let screen = $state<'play' | 'levels'>('play');
  let core = $state.raw<LevelEntry[]>([]);
  let published = $state.raw<LevelEntry[]>([]);
  const entries = $derived(combineLevels(core, published));
  /** The levels that can be played, in order. */
  const levels = $derived(entries.flatMap(({ result }) => (result.ok ? [result.level] : [])));
  /** The level on the play screen. */
  let currentLevel = $state.raw<Level>();
  let progress = $state.raw(loadProgress());
  const coins = $derived(countCoins(progress));
  /** The IDs of the levels the player has completed. */
  const solved = $derived(new Set(levels.filter(isSolved).map(({ id }) => id)));
  let loading = $state(false);
  /** Whether the last attempt to load the levels couldn't get an index. */
  let indexFailed = $state(false);
  /** Without the core levels there is no game. Anything less is only mentioned on the level select screen. */
  const nothingLoaded = $derived(indexFailed && core.length === 0);
  const someMissing = $derived(indexFailed || entries.some(({ result }) => !result.ok));

  // Compared by ID, because trying again loads every level anew.
  const nextLevel = $derived(currentLevel && levels[levels.findIndex(({ id }) => id === currentLevel?.id) + 1]);

  onMount(() => void load());

  /** Loads the core levels and starts one, and then adds the published levels, which may be slow or unreachable. */
  async function load(onCoreLoaded?: () => void) {
    loading = true;
    try {
      core = keepLoaded(core, await fetchLevels(CORE_LEVELS_URL));
      openFirstUnsolved();
      onCoreLoaded?.();
      if (PUBLISHED_LEVELS_URL) published = keepLoaded(published, await fetchLevels(PUBLISHED_LEVELS_URL));
      indexFailed = false; // Not until here, so that a retry button in use doesn't come and go.
    } catch (e) {
      console.warn('A level index can’t be loaded:', e);
      indexFailed = true;
    }
    loading = false;
    warnAboutMissing();
    openFirstUnsolved();
    if (!currentLevel && !nothingLoaded) screen = 'levels';
  }

  /** Tells level authors why a level isn't listed or is unavailable. */
  function warnAboutMissing() {
    for (const { file, result } of [...core, ...published])
      if (!result.ok) console.warn(`${file} is unavailable:\n${result.errors.map(formatError).join('\n')}`);
    for (const entry of published)
      if (!entries.includes(entry)) console.warn(`${entry.file} is left out, because an earlier level has the same id.`);
  }

  /** Starts the first unsolved level, unless there is none or the player has already gone somewhere. */
  function openFirstUnsolved() {
    const firstUnsolved = levels.find(({ id }) => !solved.has(id));
    if (firstUnsolved && !currentLevel && screen === 'play') start(firstUnsolved);
  }

  /** Whether a level is a core level. A published level with the same ID as one is never used. */
  const isCore = ({ id }: Level) => core.some(({ result }) => result.ok && result.level.id === id);

  function isSolved(level: Level): boolean {
    if (isCore(level)) return !!progress.coreLevels.get(level.id)?.coins.has('completion');
    return progress.solvedPublished.has(level.id);
  }

  /** Saves what a win earns. Returns the level's coins, if it is a level that has them. */
  function win(level: Level, moves: number): WinCoins | undefined {
    const before = mergeProgress(progress, loadProgress()); // Another tab may have saved more since.
    let coins: WinCoins | undefined;
    if (isCore(level)) {
      const won = winCoreLevel(before, level, moves);
      progress = won.progress;
      coins = { earned: progress.coreLevels.get(level.id)!.coins, new: won.newCoins };
    } else {
      progress = solvePublishedLevel(before, level.id);
    }
    saveProgress(progress);
    return coins;
  }

  async function retry() {
    if (loading) return;
    await load(restoreFocus);
    await restoreFocus();
  }

  /** Moves the focus to the top of the screen if the button that had it is gone. */
  async function restoreFocus() {
    await tick();
    if (document.activeElement !== document.body) return;
    if (screen === 'levels') levelSelect?.focusHeading();
    else void playScreen.focusName();
  }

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
  <div class="corner">
    {#if screen === 'play' && entries.length > 0}
      <button onclick={showLevels}>Levels</button>
    {:else if screen === 'levels' && currentLevel}
      <button onclick={goBack}>Back</button>
    {/if}
    <p class="total">
      <CoinIcon earned />
      <span>{coins}<span class="visually-hidden">{coins === 1 ? ' coin' : ' coins'}</span></span>
    </p>
  </div>
</header>

{#if nothingLoaded}
  <div class="error">
    <p role="alert">The levels can’t be loaded. Check your connection and try again.</p>
    <button onclick={retry}>{loading ? 'Loading…' : 'Try again'}</button>
  </div>
{:else if screen === 'levels'}
  <LevelSelect bind:this={levelSelect} {entries} {solved} {currentLevel} {someMissing} {loading} onchoose={choose} onretry={retry} />
{/if}
<PlayScreen
  bind:this={playScreen}
  active={screen === 'play' && !nothingLoaded}
  nextLabel={nextLevel ? 'Next level' : 'Play again'}
  onsolved={win}
  onnext={() => choose(nextLevel ?? levels[0]!)}
/>

<style>
  header {
    display: flex;
    gap: 8px 12px;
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
  .corner {
    display: flex;
    flex: none;
    gap: 14px;
    align-items: center;
  }
  .total {
    display: flex;
    gap: 6px;
    align-items: center;
    margin: 0;
    font-size: 18px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .error {
    margin: 10px 16px;
  }
  p {
    margin: 0 0 10px;
  }
  @media (max-width: 480px) {
    header {
      padding-top: 10px;
    }
    h1 {
      font-size: 22px;
    }
    .corner {
      gap: 10px;
    }
  }
</style>
