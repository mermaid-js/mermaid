// esbuild app for @mermaid-js/mermaid-base (spec #1704, #1721).
import { copyFileSync, mkdirSync } from 'node:fs';
import { build } from 'esbuild';

await build({
  entryPoints: ['src/base.js'],
  outdir: 'dist/src',
  bundle: true,
  format: 'esm',
  splitting: true,
  platform: 'browser',
  target: 'es2022',
  minify: true,
  // The test maps each chunk to the packages in it through its source map.
  sourcemap: true,
  logLevel: 'warning',
});
mkdirSync('dist', { recursive: true });
copyFileSync('base.html', 'dist/base.html');
