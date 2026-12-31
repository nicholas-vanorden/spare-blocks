<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import CoinIcon, { COIN_NAMES } from './CoinIcon.svelte';
  import type { Level } from './core/level';
  import {
    COINS,
    coinsEarned,
    describeLock,
    levelLock,
    listPages,
    PAGE_SIZE,
    pageLock,
    pageToShow,
    type Coin,
    type Lock,
    type Page,
    type Progress,
  } from './core/progression';
  import { levelIds, type LevelEntry } from './level-source';
  import Padlock from './Padlock.svelte';

  /** How long the message stays empty before a new one, in milliseconds. Without a gap, screen readers miss a repeated one. */
  const MESSAGE_GAP = 100;

  interface Props {
    core: readonly LevelEntry[];
    published: readonly LevelEntry[];
    progress: Progress;
    /** The page to show first. */
    startPage: Page;
    /** The level on the Play screen, if any. */
    currentLevel: Level | undefined;
    /** Whether any levels couldn't be loaded. */
    someMissing: boolean;
    /** Whether levels are still loading. */
    loading: boolean;
    onchoose: (level: Level) => void;
    /** The player wants to load the missing levels again. */
    onretry: () => void;
  }
  const { core, published, progress, startPage, currentLevel, someMissing, loading, onchoose, onretry }: Props = $props();

  let heading: HTMLElement;
  let chosenPage = $state.raw(untrack(() => startPage));
  /** What opens the locked level that the player chose last. */
  let message = $state('');
  let messageTimer: ReturnType<typeof setTimeout> | undefined;

  /** Published levels are never locked. */
  const lockOf = ({ kind, index }: Page) => (kind === 'core' ? pageLock(progress, index) : undefined);

  const ids = $derived(levelIds(core));
  const pages = $derived(listPages(core.length, published.length));
  /** The page showing. */
  const page = $derived(pageToShow(pages, chosenPage) ?? chosenPage);
  const locked = $derived(lockOf(page));
  const firstOnPage = $derived(page.index * PAGE_SIZE);
  /** The core levels on a page of them. One that couldn't be loaded has only its number. */
  const cells = $derived(
    core.slice(firstOnPage, firstOnPage + PAGE_SIZE).map(({ result }, i) => {
      const number = firstOnPage + i + 1;
      if (!result.ok) return { number };
      const { level } = result;
      return { number, level, lock: levelLock(progress, ids, number - 1), earned: coinsEarned(progress, level.id) };
    }),
  );

  export const focusHeading = () => heading.focus();

  const countPages = (kind: Page['kind']) => pages.filter((listed) => listed.kind === kind).length;

  /** Says which page is showing, such as "Page 1 of 2." or "Online." The count is only of pages of the same kind. */
  function describePage({ kind, index }: Page): string {
    const count = countPages(kind);
    if (count === 1) return kind === 'core' ? 'Page 1.' : 'Online.';
    return `${kind === 'core' ? 'Page' : 'Online, page'} ${index + 1} of ${count}.`;
  }

  function showPage(chosen: Page) {
    chosenPage = chosen;
    clearMessage();
  }

  function clearMessage() {
    clearTimeout(messageTimer);
    message = '';
  }
  onDestroy(clearMessage);

  function retry() {
    clearMessage(); // What opens a level may be about to change.
    onretry();
  }

  function choose(level: Level, lock: Lock | undefined) {
    if (!lock) return onchoose(level);
    clearMessage();
    messageTimer = setTimeout(() => (message = describeLock(lock)), MESSAGE_GAP);
  }

  function describeCoins(earned: ReadonlySet<Coin>): string {
    const names = COINS.filter((coin) => earned.has(coin)).map((coin) => COIN_NAMES[coin]);
    return `${names.length} of ${COINS.length} coins${names.length > 0 ? `: ${names.join(', ')}` : ''}`;
  }
</script>

<main>
  <div class="scroll">
    <div class="top">
      <h2 bind:this={heading} tabindex="-1" aria-describedby="page-status">Levels</h2>
      {#if pages.length > 1}
        <nav aria-label="Pages of levels">
          {#each pages as listed (`${listed.kind} ${listed.index}`)}
            <button onclick={() => showPage(listed)} aria-current={listed === page ? 'page' : undefined}>
              {#if listed.kind === 'core'}
                <span class="visually-hidden">Page{' '}</span>{listed.index + 1}
              {:else}
                Online{countPages('published') > 1 ? ` ${listed.index + 1}` : ''}
              {/if}
              {#if lockOf(listed)}<Padlock /><span class="visually-hidden">, locked</span>{/if}
            </button>
          {/each}
        </nav>
      {/if}
    </div>

    <div class={{ page: true, 'page-locked': locked }}>
      <!-- Always present, because screen readers only announce changes inside a live region that was already there. It describes the heading too, for when the page is already showing as the heading gets the focus. -->
      <div id="page-status" class="page-lock" aria-live="polite">
        {#if pages.length > 1}<span class="visually-hidden">{describePage(page)}</span>{/if}
        {#if locked}
          <Padlock />
          <p>{describeLock(locked)}</p>
        {/if}
      </div>
      <!-- Without the role, Safari stops treating a list with no bullets as a list. -->
      {#if page.kind === 'core'}
        <!-- svelte-ignore a11y_no_redundant_roles -->
        <ol role="list" class="grid" start={firstOnPage + 1}>
          {#each cells as { number, level, lock, earned } (number)}
            <li>
              {#if level && earned}
                <button
                  class={{ level: true, locked: lock, dimmed: lock && locked }}
                  onclick={() => choose(level, lock)}
                  aria-current={level.id === currentLevel?.id ? 'true' : undefined}
                >
                  <span class="number"><span class="visually-hidden">Level{' '}</span>{number}</span>
                  <span class="name">{level.name}</span>
                  <span class="state">
                    {#if lock}
                      <Padlock /><span class="visually-hidden">Locked</span>
                    {:else}
                      {#each COINS as coin (coin)}<CoinIcon earned={earned.has(coin)} />{/each}
                      <span class="visually-hidden">{describeCoins(earned)}</span>
                    {/if}
                  </span>
                </button>
              {:else}
                <div class={{ level: true, unavailable: true, dimmed: locked }}>
                  <span class="number"><span class="visually-hidden">Level{' '}</span>{number}</span>
                  <span class="name">Unavailable</span>
                </div>
              {/if}
            </li>
          {/each}
        </ol>
      {:else}
        <h3 id="online">Online</h3>
        <!-- svelte-ignore a11y_no_redundant_roles -->
        <ol role="list" class="grid" aria-labelledby="online">
          {#each published.slice(firstOnPage, firstOnPage + PAGE_SIZE) as { result }}
            <li>
              {#if result.ok}
                <button class="level published" onclick={() => onchoose(result.level)} aria-current={result.level.id === currentLevel?.id ? 'true' : undefined}>
                  <span class="name">{result.level.name}</span>
                  {#if progress.solvedPublished.has(result.level.id)}<span class="solved"><span aria-hidden="true">✓</span> Solved</span>{/if}
                </button>
              {:else}
                <div class="level published unavailable"><span class="name">Unavailable</span></div>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
    </div>

    <div aria-live="polite">
      {#if someMissing}
        <div class="missing">
          <p>Some levels can’t be loaded.</p>
          <button onclick={retry}>{loading ? 'Loading…' : 'Try again'}</button>
        </div>
      {/if}
    </div>
  </div>
  <!-- Outside the part that scrolls, so that it is always in view. -->
  <p class="message" aria-live="polite">{message}</p>
</main>

<style>
  main {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 10px 16px 16px;
  }
  .top {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    min-height: 44px;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }
  nav button {
    display: flex;
    gap: 6px;
    align-items: center;
    justify-content: center;
    font-weight: 800;
  }
  button[aria-current] {
    background: var(--ink);
    color: var(--cream);
  }
  .page {
    position: relative;
    margin-top: 10px;
  }
  /* Room for the giant lock and its message, even if there is only one row of levels. */
  .page-locked {
    min-height: 270px;
  }
  h3 {
    margin: 0 0 8px;
    font-size: 18px;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .level {
    display: flex;
    flex-direction: column;
    gap: 2px;
    align-items: center;
    width: 100%;
    height: 100%;
    min-height: 104px;
    padding: 8px 6px 10px;
    border-radius: 10px;
    text-align: center;
  }
  .locked {
    background: #fff3d680;
  }
  .locked:hover {
    background: #fff3d6b0;
  }
  .dimmed {
    opacity: 0.4;
  }
  .number {
    font-size: 20px;
    font-weight: 800;
    line-height: 1.2;
  }
  .name {
    flex: 1;
    max-width: 100%;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  /* These have no number above the name. */
  .published {
    gap: 8px;
    justify-content: center;
  }
  .published .name {
    flex: none;
  }
  .state {
    display: flex;
    gap: 3px;
    align-items: center;
    height: 24px;
    margin-top: 4px;
  }
  .locked .state {
    font-size: 24px;
  }
  /* The giant lock lies over the levels, but lets clicks through to them. */
  .page-lock {
    position: absolute;
    z-index: 1;
    inset: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    font-size: min(180px, 40vw);
  }
  .page-lock p {
    max-width: calc(100% - 24px);
    padding: 12px 18px;
    border-radius: 14px;
    background: var(--ink);
    color: var(--cream);
    font-size: 16px;
    text-align: center;
  }
  .unavailable {
    border: 2px dashed var(--faint);
  }
  .missing {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 16px;
    align-items: center;
    margin-top: 16px;
  }
  p {
    margin: 0;
  }
  .solved {
    flex: none;
    padding: 2px 10px;
    border-radius: 999px;
    background: var(--red);
    color: #fff;
    font-size: 14px;
  }
  .message:not(:empty) {
    padding: 10px 16px 14px;
  }
  @media (max-width: 480px) {
    .grid {
      grid-template-columns: repeat(3, 1fr);
    }
    .level {
      font-size: 14px;
    }
  }
</style>
