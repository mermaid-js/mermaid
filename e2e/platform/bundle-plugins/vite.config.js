// The plugins app (mermaid-js/mermaid-v13#1636), built with Vite. No Mermaid build plugin: the
// page registers its plugins in code (D585).
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2022',
    // The spec maps each chunk to the packages in it through its source map.
    sourcemap: true,
  },
});
