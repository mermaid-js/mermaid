/**
 * Page server for the dynamic-features comparison: esbuild bundles `page.ts` (mermaid and its
 * plugins from the source, or the packages installed in `MERMAID_UNDER_TEST`) in memory and
 * serves it with `www/`. The v12 bundle is served by the spec itself (`page.route`), from
 * conformance's `mermaid-v12`.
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
process.stdout.write(`Dynamic-features pages (${TARGET_LABEL}) on http://127.0.0.1:${PORT}/\n`);
