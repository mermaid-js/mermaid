// npm app (spec #867, D585): the bundle-pages explicit page, built with esbuild from npm's hoisted
// node_modules. No Mermaid build plugin: the page registers its plugins in code.
import { copyFileSync, mkdirSync } from 'node:fs';
import { build } from 'esbuild';

await build({
  entryPoints: ['src/explicit.js'],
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
copyFileSync('explicit.html', 'dist/explicit.html');
