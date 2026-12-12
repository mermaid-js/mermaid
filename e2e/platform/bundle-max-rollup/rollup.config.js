// Rollup app for @mermaid-js/mermaid-max (spec #1704, #1721).
// `@rollup/plugin-commonjs` converts `elkjs`'s CommonJS worker module when bundling max.
import commonjs from '@rollup/plugin-commonjs';
import { nodeResolve } from '@rollup/plugin-node-resolve';

export default {
  input: { 'src/max': 'src/max.js' },
  plugins: [nodeResolve({ browser: true }), commonjs()],
  output: {
    dir: 'dist',
    format: 'es',
    entryFileNames: '[name].js',
    chunkFileNames: 'chunks/[name]-[hash].js',
    // The test maps each chunk to the packages in it through its source map.
    sourcemap: true,
  },
};
