/**
 * Page server for the optional-plugins suite: esbuild bundles `page.ts` (mermaid and the
 * plugins) in memory and serves it with the pages in `www/`. The v12 bundle is served by the
 * spec itself (`page.route`), from conformance's `mermaid-v12` dependency.
 *
 * By default the page is built from the repository's source. With `MERMAID_UNDER_TEST` set
 * (`../under-test.ts`), each of the page's source imports is replaced by the published package
 * installed in that folder, so the page runs exactly what npm ships.
 */
import { join } from 'node:path';
import { context } from 'esbuild';
import { pageBuildOptions } from '../under-test.ts';
import { PORT, TARGET_LABEL } from './target.ts';

const ctx = await context({
  entryPoints: { page: join(import.meta.dirname, 'page.ts') },
  outdir: join(import.meta.dirname, 'www', 'build'),
  write: false,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  ...pageBuildOptions(),
  logLevel: 'warning',
});
await ctx.serve({ servedir: join(import.meta.dirname, 'www'), host: '127.0.0.1', port: PORT });
process.stdout.write(`Optional-plugins pages (${TARGET_LABEL}) on http://127.0.0.1:${PORT}/\n`);
