<script lang="ts">
  import { onMount, tick } from 'svelte';
  import CoinIcon from './CoinIcon.svelte';
  import type { Level } from './core/level';
  import { formatError } from './core/load-level';
  import {
    coinsEarned,
    countCoins,
    firstToPlay,
    mergeProgress,
    pageOf,
    solvePublishedLevel,
    whatFollows,
    whatFollowsPublished,
    winCoreLevel,
    type Page,
    type Win,
    type WinCoins,
  } from './core/progression';
  import { fetchLevels, keepLoaded, levelIds, withoutRepeats, type LevelEntry } from './level-source';
  import LevelsScreen from './LevelsScreen.svelte';
  import PlayScreen from './PlayScreen.svelte';
  import { loadProgress, saveProgress } from './progress';

  const CORE_LEVELS_URL = `${import.meta.env.BASE_URL}levels/`;
  /** The folder with the published levels, if there is one. */
  const PUBLISHED_LEVELS_URL = import.meta.env.VITE_PUBLISHED_LEVELS_URL?.trim();

  let playScreen: PlayScreen;
  let levelsScreen = $state<LevelsScreen>();
  let screen = $state<'play' | 'levels'>('play');
  let core = $state.raw<LevelEntry[]>([]);
  /** All the published levels, even those left out because of their ID. */
  let allPublished = $state.raw<LevelEntry[]>([]);
  const published = $derived(withoutRepeats(allPublished, core));
  const coreIds = $derived(levelIds(core));
  const publishedIds = $derived(levelIds(published));
  /** The level on the Play screen. */
  let currentLevel = $state.raw<Level>();
  let progress = $state.raw(loadProgress());
  const totalCoins = $derived(countCoins(progress));
  /** The page that the Levels screen shows first. */
  let startPage = $state.raw<Page>({ kind: 'core', index: 0 });
  let loading = $state(false);
  /** Whether the last attempt to load the levels couldn't get an index. */
  let indexFailed = $state(false);
  /** Without the core levels there is no game. Anything less is only mentioned on the Levels screen. */
  const nothingLoaded = $derived(indexFailed && core.length === 0);
  const someMissing = $derived(indexFailed || [...core, ...published].some(({ result }) => !result.ok));

  // These compare IDs, because trying again loads every level anew.
  /** The current level's index among the core levels, or -1 if it isn't one. */
  const coreIndex = $derived(currentLevel ? coreIds.indexOf(currentLevel.id) : -1);
  /** The current level's index among the published levels, or -1 if it isn't one. */
  const publishedIndex = $derived(currentLevel ? publishedIds.indexOf(currentLevel.id) : -1);
  /** The page with the current level, or the first page if there is none. */
  const currentPage = $derived<Page>(
    publishedIndex === -1 ? { kind: 'core', index: pageOf(Math.max(coreIndex, 0)) } : { kind: 'published', index: pageOf(publishedIndex) },
  );
  /** The level to go to after a win, or the page to show if there is none. */
  const next = $derived.by((): { level: Level } | { level?: undefined; page: Page } => {
    if (coreIndex === -1 && publishedIndex === -1) return { page: currentPage };
    const { kind } = currentPage;
    const destination = kind === 'core' ? whatFollows(progress, coreIds, coreIndex) : whatFollowsPublished(publishedIds, publishedIndex);
    if (destination.type === 'levels') return { page: { kind, index: destination.page } };
    return { level: loadedLevel(kind === 'core' ? core : published, destination.index)! };
  });

  onMount(() => void load());

  /** Loads the core levels and starts one, and then adds the published levels, which may be slow or unreachable. */
  async function load(onCoreLoaded?: () => void) {
    loading = true;
    try {
      core = keepLoaded(core, await fetchLevels(CORE_LEVELS_URL));
      openGame();
      onCoreLoaded?.();
      if (PUBLISHED_LEVELS_URL) allPublished = keepLoaded(allPublished, await fetchLevels(PUBLISHED_LEVELS_URL));
      indexFailed = false; // Not until here, so that a retry button in use doesn't come and go.
    } catch (e) {
      console.warn('A level index can’t be loaded:', e);
      indexFailed = true;
    }
    loading = false;
    warnAboutMissing();
  }

  /** Tells level authors why a level isn't listed or is unavailable. */
  function warnAboutMissing() {
    for (const { file, result } of [...core, ...allPublished])
      if (!result.ok) console.warn(`${file} is unavailable:\n${result.errors.map(formatError).join('\n')}`);
    for (const entry of allPublished)
      if (!published.includes(entry)) console.warn(`${entry.file} is left out, because an earlier level has the same id.`);
  }

  /** Starts a level, or shows the levels if there is none to start, unless the player has already gone somewhere. */
  function openGame() {
    if (currentLevel || screen === 'levels') return;
    const first = firstToPlay(progress, coreIds);
    const level = first === undefined ? undefined : loadedLevel(core, first);
    if (level) start(level);
    else screen = 'levels';
  }

  /** The level at an index, if it loaded. */
  function loadedLevel(entries: readonly LevelEntry[], index: number): Level | undefined {
    const result = entries[index]?.result;
    return result?.ok ? result.level : undefined;
  }

  /** Whether a level is a core level. A published level mustn't have the same ID as one. */
  const isCore = ({ id }: Level) => coreIds.includes(id);

  /** Saves what a win earns. Returns the level's coins, if it is a level that has them. */
  function win(level: Level, how: Win): WinCoins | undefined {
    const before = mergeProgress(progress, loadProgress()); // Another tab may have saved more since.
    const won = isCore(level) ? winCoreLevel(before, level, how) : undefined;
    progress = won ? won.progress : solvePublishedLevel(before, level.id);
    saveProgress(progress);
    return won?.coins;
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
    if (screen === 'levels') levelsScreen?.focusHeading();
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

  /** Shows the page with the current level, unless given another. */
  async function showLevels(page = currentPage) {
    startPage = page;
    screen = 'levels';
    await tick();
    levelsScreen?.focusHeading();
  }

  function goBack() {
    screen = 'play';
    void playScreen.focusName();
  }
</script>

<header>
  <h1>Spare Blocks</h1>
  <div class="corner">
    {#if screen === 'play' && core.length > 0}
      <button onclick={() => showLevels()}>Levels</button>
    {:else if screen === 'levels' && currentLevel}
      <button onclick={goBack}>Back</button>
    {/if}
    <p class="total">
      <CoinIcon earned />
      <span>{totalCoins}<span class="visually-hidden">{totalCoins === 1 ? ' coin' : ' coins'}</span></span>
    </p>
  </div>
</header>

{#if nothingLoaded}
  <div class="error">
    <p role="alert">The levels can’t be loaded. Check your connection and try again.</p>
    <button onclick={retry}>{loading ? 'Loading…' : 'Try again'}</button>
  </div>
{:else if screen === 'levels'}
  <LevelsScreen bind:this={levelsScreen} {core} {published} {progress} {startPage} {currentLevel} {someMissing} {loading} onchoose={choose} onretry={retry} />
{/if}
<PlayScreen
  bind:this={playScreen}
  active={screen === 'play' && !nothingLoaded}
  earned={currentLevel && coreIndex !== -1 ? coinsEarned(progress, currentLevel.id) : undefined}
  nextLabel={next.level ? 'Next level' : 'Levels'}
  onsolved={win}
  onnext={() => (next.level ? choose(next.level) : showLevels(next.page))}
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
