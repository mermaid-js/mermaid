/**
 * Distribution-tier platform e2e (mermaid-js/mermaid-v13#1721, spec #1704, D910, D911, D925):
 * builds and renders `@mermaid-js/mermaid-base` (with one diagram registered via `registerPlugins`)
 * and `@mermaid-js/mermaid-max` (plain flowchart with lazy plugin/layout bodies unloaded, plus
 * on-demand `look: handDrawn` and `layout: grid`) across Vite, webpack, Rollup and esbuild.
 * The middle tier (`mermaid`) is covered across the same four bundlers in `bundle.spec.ts`.
 */
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  PLATFORM_DIR,
  assertLoadedOnly,
  chunkParts,
  chunkSources,
  installApp,
  recordScripts,
  serveDir,
} from './harness/index.ts';
import type { InstalledApp, StaticServer } from './harness/index.ts';

const BUNDLERS = ['vite', 'webpack', 'rollup', 'esbuild'] as const;

const PLAIN_FLOWCHART = 'flowchart LR\n  A[Start] --> B[End]\n';
const HAND_DRAWN_FLOWCHART = `---\nconfig:\n  look: handDrawn\n---\n${PLAIN_FLOWCHART}`;
const GRID_FLOWCHART =
  '---\nconfig:\n  layout: grid\n---\nflowchart TD\n  A --> B\n  A --> C\n  B --> D\n  C --> D\n';
const PIE_DIAGRAM = 'pie\n  "a": 1\n  "b": 2\n';

/** Heavy plugin bodies and third-party engines that must stay unloaded on a plain flowchart. */
const MAX_BODY_SOURCES = [
  'plugin-hand-drawn/dist/index.js',
  'roughjs',
  'plugin-html-labels/dist/index.js',
  'dompurify',
  'plugin-icons/dist/index.js',
  'plugin-interactions/dist/index.js',
  'plugin-math/dist/engine.js',
  '@mathjax',
  'layout-elk/dist/adapter.js',
  'elkjs',
  'layout-tidy-tree/dist/engine.js',
  'layout-grid/dist/engine.js',
] as const;

interface RenderOutcome {
  readonly type?: string;
  readonly warnings?: readonly string[];
  readonly svg?: string;
  readonly error?: string;
}

declare global {
  interface Window {
    renderDiagram(id: string, source: string): Promise<RenderOutcome>;
  }
}

const renderDiagram = (page: Page, id: string, source: string): Promise<RenderOutcome> =>
  page.evaluate(([i, s]) => window.renderDiagram(i, s), [id, source]);

const allSources = (dist: string, paths: readonly string[]): string[] =>
  paths.flatMap((p) => chunkSources(dist, p)).map((s) => s.replaceAll('\\', '/'));

const loadedSourcesMatching = (
  dist: string,
  paths: readonly string[],
  needles: readonly string[]
): string[] => {
  const sources = allSources(dist, paths);
  return needles.filter((needle) => sources.some((s) => s.includes(needle)));
};

const loadedDiagrams = (dist: string, paths: readonly string[]): string[] =>
  [...new Set(paths.flatMap((p) => [...chunkParts(dist, p)]))]
    .filter((p) => p.startsWith('diagram:'))
    .sort();

const loadedForbiddenParts = (dist: string, paths: readonly string[]): string[] =>
  [...new Set(paths.flatMap((p) => [...chunkParts(dist, p)]))]
    .filter((p) => p === 'ascii' || p === 'language' || p === 'testing')
    .sort();

for (const bundler of BUNDLERS) {
  test.describe(`@mermaid-js/mermaid-base on ${bundler}`, () => {
    test.describe.configure({ mode: 'serial', timeout: 240_000 });
    let app: InstalledApp | undefined;
    let server: StaticServer | undefined;
    let dist = '';

    test.beforeAll(async () => {
      app = installApp(`bundle-base-${bundler}`, { manager: 'pnpm' });
      cpSync(join(PLATFORM_DIR, 'bundle-base-pages'), app.dir, { recursive: true });
      app.run('pnpm', ['run', 'build']);
      dist = join(app.dir, 'dist');
      server = await serveDir(dist);
    });

    test.afterAll(async () => {
      await server?.close();
      app?.close();
    });

    test('loads only core and the passed diagram, and rejects unregistered types', async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const scripts = recordScripts(page, server!.origin);

      await page.goto(server!.url('/base.html'));
      await expect(page.locator('#status')).toHaveText('ready');
      await page.waitForLoadState('networkidle');
      assertLoadedOnly(dist, scripts.next(), { diagrams: [] });

      const flow = await renderDiagram(page, 'flow', PLAIN_FLOWCHART);
      expect(flow).toEqual({ type: 'flowchart-v2', warnings: [] });
      await expect(page.locator('#flow svg [data-id="A"]')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      assertLoadedOnly(dist, scripts.next(), { diagrams: ['flowchart'], required: ['flowchart'] });
      assertLoadedOnly(dist, scripts.all, { diagrams: ['flowchart'], required: ['flowchart'] });

      const unsupported = await renderDiagram(page, 'pie', PIE_DIAGRAM);
      expect(unsupported).toEqual({ error: 'UNSUPPORTED_DIAGRAM' });
      expect(errors).toEqual([]);
    });
  });

  test.describe(`@mermaid-js/mermaid-max on ${bundler}`, () => {
    test.describe.configure({ mode: 'serial', timeout: 240_000 });
    let app: InstalledApp | undefined;
    let server: StaticServer | undefined;
    let dist = '';

    test.beforeAll(async () => {
      app = installApp(`bundle-max-${bundler}`, { manager: 'pnpm' });
      cpSync(join(PLATFORM_DIR, 'bundle-max-pages'), app.dir, { recursive: true });
      app.run('pnpm', ['run', 'build']);
      dist = join(app.dir, 'dist');
      server = await serveDir(dist);
    });

    test.afterAll(async () => {
      await server?.close();
      app?.close();
    });

    test('keeps plugin/layout bodies unloaded on plain flowcharts and loads max features on demand', async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const scripts = recordScripts(page, server!.origin);

      await page.goto(server!.url('/max.html'));
      await expect(page.locator('#status')).toHaveText('ready');
      await page.waitForLoadState('networkidle');
      expect(loadedDiagrams(dist, scripts.all)).toEqual([]);
      expect(loadedForbiddenParts(dist, scripts.all)).toEqual([]);
      expect(loadedSourcesMatching(dist, scripts.next(), MAX_BODY_SOURCES)).toEqual([]);

      // 1. Plain flowchart: loads flowchart chunk only, zero plugin/layout body chunks.
      const plain = await renderDiagram(page, 'plain', PLAIN_FLOWCHART);
      expect(plain.type).toBe('flowchart-v2');
      expect(plain.warnings).toEqual([]);
      await expect(page.locator('#plain svg [data-id="A"]')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      expect(loadedDiagrams(dist, scripts.next())).toEqual(['diagram:flowchart']);
      expect(loadedDiagrams(dist, scripts.all)).toEqual(['diagram:flowchart']);
      expect(loadedForbiddenParts(dist, scripts.all)).toEqual([]);
      expect(loadedSourcesMatching(dist, scripts.all, MAX_BODY_SOURCES)).toEqual([]);

      // 2. look: handDrawn loads plugin-hand-drawn's body on demand.
      const hand = await renderDiagram(page, 'hand', HAND_DRAWN_FLOWCHART);
      expect(hand.type).toBe('flowchart-v2');
      expect(hand.warnings).toEqual([]);
      expect(hand.svg).not.toBe(plain.svg);
      await expect(page.locator('#hand svg [data-id="A"]')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      const handNext = scripts.next();
      expect(loadedSourcesMatching(dist, handNext, ['plugin-hand-drawn/dist/index.js'])).toEqual([
        'plugin-hand-drawn/dist/index.js',
      ]);
      const stillUnusedAfterHand = MAX_BODY_SOURCES.filter(
        (s) => s !== 'plugin-hand-drawn/dist/index.js' && s !== 'roughjs'
      );
      expect(loadedSourcesMatching(dist, scripts.all, stillUnusedAfterHand)).toEqual([]);

      // 3. layout: grid loads @mermaid-js/layout-grid's engine on demand.
      const grid = await renderDiagram(page, 'grid', GRID_FLOWCHART);
      expect(grid.type).toBe('flowchart-v2');
      expect(grid.warnings).toEqual([]);
      await expect(page.locator('#grid svg [data-id="A"]')).toHaveCount(1);
      await page.waitForLoadState('networkidle');
      const gridNext = scripts.next();
      expect(loadedSourcesMatching(dist, gridNext, ['layout-grid/dist/engine.js'])).toEqual([
        'layout-grid/dist/engine.js',
      ]);
      const stillUnusedAfterGrid = stillUnusedAfterHand.filter(
        (s) => s !== 'layout-grid/dist/engine.js'
      );
      expect(loadedSourcesMatching(dist, scripts.all, stillUnusedAfterGrid)).toEqual([]);

      expect(errors).toEqual([]);
    });
  });
}
