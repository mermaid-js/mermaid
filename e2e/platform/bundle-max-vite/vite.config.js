// Vite app for @mermaid-js/mermaid-max (spec #1704, #1721).
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    {
      name: 'record-unmapped-modules',
      generateBundle(_options, bundle) {
        // Generated Vite or Rolldown helpers can occupy a chunk with no source map.
        // Keep the bundler's complete module list so the harness can identify it.
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk' || chunk.map) continue;
          this.emitFile({
            type: 'asset',
            fileName: chunk.fileName + '.modules.json',
            source: JSON.stringify(chunk.moduleIds),
          });
        }
      },
    },
  ],
  build: {
    target: 'es2022',
    // The test maps each chunk to the packages in it through its source map.
    sourcemap: true,
    rolldownOptions: {
      input: { max: 'max.html' },
    },
  },
});
