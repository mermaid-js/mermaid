// Rollup app for @mermaid-js/mermaid-base (spec #1704, #1721).
import { nodeResolve } from '@rollup/plugin-node-resolve';

export default {
  input: { 'src/base': 'src/base.js' },
  plugins: [nodeResolve({ browser: true })],
  output: {
    dir: 'dist',
    format: 'es',
    entryFileNames: '[name].js',
    chunkFileNames: 'chunks/[name]-[hash].js',
    // The test maps each chunk to the packages in it through its source map.
    sourcemap: true,
  },
};
