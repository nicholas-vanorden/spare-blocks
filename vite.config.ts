import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative URLs, so the build works at any address on any host.
  base: './',
  // Without this, the dev server answers a missing level file with index.html.
  appType: 'mpa',
  plugins: [svelte()],
  test: {
    include: ['{src,tools}/**/*.test.ts'],
    // On Windows, the default pool finds no tests in a terminal opened at "c:\..." (lowercase), as VS Code does.
    pool: 'vmThreads',
  },
});
