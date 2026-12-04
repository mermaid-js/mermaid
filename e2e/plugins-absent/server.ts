/**
 * Page server for the optional-plugins suite: esbuild bundles `page.ts` (mermaid and the
 * plugins from source) in memory and serves it with the pages in `www/`. The v12 bundle is
 * served by the spec itself (`page.route`), from conformance's `mermaid-v12` dependency.
 */
import { join } from 'node:path';
import { context } from 'esbuild';

const port = Number(process.env.MERMAID_PLUGINS_PORT ?? 9310);
const ctx = await context({
  entryPoints: { page: join(import.meta.dirname, 'page.ts') },
  outdir: join(import.meta.dirname, 'www', 'build'),
  write: false,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  conditions: ['mermaid-source'],
  logLevel: 'warning',
});
await ctx.serve({ servedir: join(import.meta.dirname, 'www'), host: '127.0.0.1', port });
process.stdout.write(`Optional-plugins pages on http://127.0.0.1:${port}/\n`);
