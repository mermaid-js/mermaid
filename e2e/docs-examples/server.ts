/**
 * Page server for the docs-examples suite: esbuild bundles `page.ts` (mermaid and the plugins
 * the docs site registers) in memory and serves it with the page in `www/`.
 *
 * By default the page is built from the repository's source. With `MERMAID_UNDER_TEST` set
 * (`../under-test.ts`), each of the page's source imports is replaced by the published package
 * installed in that folder, so the page runs exactly what npm ships.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { context, type Plugin } from 'esbuild';
import { INSTALLED_DIR, pageBuildOptions } from '../under-test.ts';
import { OPTIONAL_LAYOUTS, PORT, TARGET_LABEL } from './target.ts';

const REPO = join(import.meta.dirname, '..', '..');

/**
 * Serves an empty list of layouts in place of an optional layout package the target does not
 * have: a branch older than the package, or an install without it. The page still builds,
 * and the examples that need the layout fail the spec's plugin check.
 */
const optionalLayouts: Plugin = {
  name: 'optional-layouts',
  setup(build) {
    build.onResolve({ filter: /^docs-examples:/ }, async (args) => {
      const name = args.path.slice('docs-examples:'.length);
      const layout = OPTIONAL_LAYOUTS[name];
      if (!layout) return { errors: [{ text: `No optional layout named ${name}` }] };
      if (INSTALLED_DIR) {
        const found = await build.resolve(layout.pkg, {
          resolveDir: INSTALLED_DIR,
          kind: args.kind,
        });
        if (found.errors.length === 0) return { path: found.path };
      } else if (existsSync(join(REPO, layout.source))) {
        return { path: join(REPO, layout.source) };
      }
      return { path: name, namespace: 'missing-layout' };
    });
    build.onLoad({ filter: /.*/, namespace: 'missing-layout' }, () => ({
      contents: 'export default [];',
      loader: 'js',
    }));
  },
};

const ctx = await context({
  entryPoints: { page: join(import.meta.dirname, 'page.ts') },
  outdir: join(import.meta.dirname, 'www', 'build'),
  write: false,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  ...(() => {
    const options = pageBuildOptions();
    return { ...options, plugins: [optionalLayouts, ...options.plugins] };
  })(),
  logLevel: 'warning',
});
await ctx.serve({ servedir: join(import.meta.dirname, 'www'), host: '127.0.0.1', port: PORT });
process.stdout.write(`Docs-examples page (${TARGET_LABEL}) on http://127.0.0.1:${PORT}/\n`);
