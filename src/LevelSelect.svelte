<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import CoinIcon, { COIN_NAMES } from './CoinIcon.svelte';
  import type { Level } from './core/level';
  import { COINS, coinsEarned, describeLock, levelLock, PAGE_SIZE, pageLock, pageOf, type Coin, type Lock, type Progress } from './core/progression';
  import { levelIds, type LevelEntry } from './level-source';
  import Padlock from './Padlock.svelte';

  /** How long the message stays empty before a new one, in milliseconds. Without a gap, screen readers miss a repeated one. */
  const MESSAGE_GAP = 100;

  interface Props {
    core: readonly LevelEntry[];
    published: readonly LevelEntry[];
    progress: Progress;
    /** The page of core levels to show first. */
    startPage: number;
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
  let chosenPage = $state(untrack(() => startPage));
  /** What opens the locked level that the player chose last. */
  let message = $state('');
  let messageTimer: ReturnType<typeof setTimeout> | undefined;

  const ids = $derived(levelIds(core));
  const pageCount = $derived(core.length === 0 ? 0 : pageOf(core.length - 1) + 1);
  /** The page showing. Trying again can load fewer pages than there were. */
  const page = $derived(Math.max(0, Math.min(chosenPage, pageCount - 1)));
  const locked = $derived(pageLock(progress, page));
  const firstOnPage = $derived(page * PAGE_SIZE);
  /** The levels on the page. One that couldn't be loaded has only its number. */
  const cells = $derived(
    core.slice(firstOnPage, firstOnPage + PAGE_SIZE).map(({ result }, i) => {
      const number = firstOnPage + i + 1;
      if (!result.ok) return { number };
      const { level } = result;
      return { number, level, lock: levelLock(progress, ids, number - 1), earned: coinsEarned(progress, level.id) };
    }),
  );

  export const focusHeading = () => heading.focus();

  function showPage(chosen: number) {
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
      {#if pageCount > 1}
        <nav aria-label="Pages of levels">
          {#each { length: pageCount }, i}
            <button onclick={() => showPage(i)} aria-current={i === page ? 'page' : undefined}>
              <span class="visually-hidden">Page{' '}</span>{i + 1}
              {#if pageLock(progress, i)}<Padlock /><span class="visually-hidden">, locked</span>{/if}
            </button>
          {/each}
        </nav>
      {/if}
    </div>

    <div class={{ page: true, 'page-locked': locked }}>
      <!-- Always present, because screen readers only announce changes inside a live region that was already there. It describes the heading too, for when the page is already showing as the heading gets the focus. -->
      <div id="page-status" class="page-lock" aria-live="polite">
        {#if pageCount > 1}<span class="visually-hidden">Page {page + 1} of {pageCount}.</span>{/if}
        {#if locked}
          <Padlock />
          <p>{describeLock(locked)}</p>
        {/if}
      </div>
      <!-- Without the role, Safari stops treating a list with no bullets as a list. -->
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
    </div>

    {#if published.length > 0}
      <!-- svelte-ignore a11y_no_redundant_roles -->
      <ul role="list" class="published" aria-label="Online levels">
        {#each published as { result }}
          <li>
            {#if result.ok}
              <button class="row" onclick={() => onchoose(result.level)} aria-current={result.level.id === currentLevel?.id ? 'true' : undefined}>
                <span class="name">{result.level.name}</span>
                {#if progress.solvedPublished.has(result.level.id)}<span class="solved"><span aria-hidden="true">✓</span> Solved</span>{/if}
              </button>
            {:else}
              <div class="row unavailable"><span class="name">Unavailable</span></div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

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
  .grid,
  .published {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .grid {
    grid-template-columns: repeat(4, 1fr);
  }
  .published {
    grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
    margin-top: 24px;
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
  .row {
    display: flex;
    gap: 12px;
    align-items: center;
    width: 100%;
    height: 100%;
    min-height: 56px;
    padding: 8px 14px;
    border-radius: 10px;
    text-align: left;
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
