// Vite app (R-PLUG-4): the pages as a multi-page build. No Mermaid build plugin: the explicit
// page registers its plugins in code (D585).
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2022',
    // The test maps each chunk to the packages in it through its source map.
    sourcemap: true,
    rolldownOptions: {
      input: { flowchart: 'flowchart.html', all: 'all.html', explicit: 'explicit.html' },
    },
  },
});
