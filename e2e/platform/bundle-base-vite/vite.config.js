// Vite app for @mermaid-js/mermaid-base (spec #1704, #1721).
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2022',
    // The test maps each chunk to the packages in it through its source map.
    sourcemap: true,
    rolldownOptions: {
      input: { base: 'base.html' },
    },
  },
});
