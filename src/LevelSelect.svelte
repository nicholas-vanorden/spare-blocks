<script lang="ts">
  import type { Level } from './core/level';
  import type { LevelEntry } from './level-source';

  interface Props {
    entries: readonly LevelEntry[];
    /** The IDs of the solved levels. */
    solved: ReadonlySet<string>;
    /** The level on the play screen, if any. */
    currentLevel: Level | undefined;
    /** Whether any levels couldn't be loaded. */
    someMissing: boolean;
    /** Whether levels are still loading. */
    loading: boolean;
    onchoose: (level: Level) => void;
    /** The player wants to load the missing levels again. */
    onretry: () => void;
  }
  const { entries, solved, currentLevel, someMissing, loading, onchoose, onretry }: Props = $props();

  let heading: HTMLElement;
  export const focusHeading = () => heading.focus();
</script>

<main>
  <h2 bind:this={heading} tabindex="-1">Levels</h2>
  <!-- Without the role, Safari stops treating a list with no bullets as a list. -->
  <!-- svelte-ignore a11y_no_redundant_roles -->
  <ol role="list">
    {#each entries as { result }, i}
      <li>
        {#if result.ok}
          <button onclick={() => onchoose(result.level)} aria-current={result.level.id === currentLevel?.id ? 'true' : undefined}>
            <span class="number">{i + 1}</span>
            <span class="name">{result.level.name}</span>
            {#if solved.has(result.level.id)}<span class="solved"><span aria-hidden="true">✓</span> Solved</span>{/if}
          </button>
        {:else}
          <div class="unavailable">
            <span class="number">{i + 1}</span>
            <span class="name">Unavailable</span>
          </div>
        {/if}
      </li>
    {/each}
  </ol>
  <div aria-live="polite">
    {#if someMissing}
      <div class="missing">
        <p>Some levels can’t be loaded.</p>
        <button onclick={onretry}>{loading ? 'Loading…' : 'Try again'}</button>
      </div>
    {/if}
  </div>
</main>

<style>
  main {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 10px 16px 16px;
  }
  ol {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr));
    gap: 8px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
  }
  li button,
  .unavailable {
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
  button[aria-current] {
    background: var(--ink);
    color: var(--cream);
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
  .number {
    flex: none;
    min-width: 1.5em;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }
  .name {
    flex: 1;
    overflow-wrap: anywhere;
  }
  .solved {
    flex: none;
    padding: 2px 10px;
    border-radius: 999px;
    background: var(--red);
    color: #fff;
    font-size: 14px;
  }
</style>
