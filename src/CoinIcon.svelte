<!-- A picture of a coin. Whatever shows it must also say in words what it means. -->
<script module lang="ts">
  import type { Coin } from './core/progression';

  /** What each coin is called on every screen. */
  export const COIN_NAMES: Record<Coin, string> = { completion: 'Completed', time: 'In time', 'fewest-moves': 'Fewest moves' };
</script>

<script lang="ts">
  interface Props {
    earned: boolean;
  }
  const { earned }: Props = $props();
</script>

<span class={{ coin: true, earned }} aria-hidden="true"></span>

<style>
  .coin {
    flex: none;
    display: inline-block;
    width: 1.5em;
    height: 1.5em;
    border: 0.14em solid #a39da6;
    border-radius: 50%;
    background: #dcd8de;
  }
  .earned {
    border-color: #b06a00;
    background:
      radial-gradient(circle at 32% 28%, #fff 0 9%, #fff0 32%),
      linear-gradient(135deg, #ffe98a 15%, #ffc21f 45%, #fff3b8 52%, #f0a000 62%, #d98200);
    box-shadow: inset 0 0 0 0.1em #ffe07a;
  }
</style>
