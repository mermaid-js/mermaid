/**
 * Explicit registration on four bundlers and npm (spec #867; D585, D586, D590): each T3 app
 * (`bundle-<bundler>/`) installs `mermaid`, the fixture diagram and extension and
 * `@mermaid-js/plugin-interactions` from tarballs with pnpm; `bundle-hoisted/` installs them with
 * npm and builds with esbuild. No app has a Mermaid build plugin. The explicit page
 * (`bundle-pages/explicit.html`) registers all three in code with `registerExternalDiagrams`.
 * The fixture diagram's main export is a lazy descriptor: its detector is in the page's own
 * scripts, its entry in a chunk that loads on the first `fixturebox` render. The fixture
 * extension marks every svg, and plugin-interactions binds click callbacks.
 */
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  PLATFORM_DIR,
  chunkSources,
  installApp,
  recordScripts,
  serveDir,
} from './harness/index.ts';
import type { InstalledApp, PackageManager, StaticServer } from './harness/index.ts';

/** Each example app's folder under `e2e/platform/`, and the package manager it installs with. */
const APPS: readonly { readonly dir: string; readonly manager: PackageManager }[] = [
  { dir: 'bundle-vite', manager: 'pnpm' },
  { dir: 'bundle-webpack', manager: 'pnpm' },
  { dir: 'bundle-rollup', manager: 'pnpm' },
  { dir: 'bundle-esbuild', manager: 'pnpm' },
  { dir: 'bundle-hoisted', manager: 'npm' },
];

const FLOWCHART = 'flowchart LR\n  A[Start] --> B[End]\n  click A callback "tip"\n';

interface Drawn {
  readonly type?: string;
  readonly warnings?: readonly string[];
  readonly error?: string;
}

declare global {
  interface Window {
    draw(id: string, text: string): Promise<Drawn>;
    loose(): void;
    calls: unknown[][];
  }
}

const draw = (page: Page, id: string, text: string): Promise<Drawn> =>
  page.evaluate(([i, t]) => window.draw(i, t), [id, text]);

/** Whether any of the served scripts at `paths` holds a source ending in `suffix`. */
const holds = (dist: string, paths: readonly string[], suffix: string): boolean =>
  paths.some((p) => chunkSources(dist, p).some((s) => s.endsWith(suffix)));

const FIXTURE_ENTRY = 'mermaid-fixture-diagram/entry.js';
const FIXTURE_DETECTOR = 'mermaid-fixture-diagram/detector.js';

for (const { dir, manager } of APPS) {
  test.describe(`explicit registration in the ${dir} app (${manager})`, () => {
    test.describe.configure({ mode: 'serial', timeout: 240_000 });
    let app: InstalledApp | undefined;
    let server: StaticServer | undefined;
    let dist = '';

    test.beforeAll(async () => {
      app = installApp(dir, { manager });
      cpSync(join(PLATFORM_DIR, 'bundle-pages'), app.dir, { recursive: true });
      app.run(manager, ['run', 'build']);
      dist = join(app.dir, 'dist');
      server = await serveDir(dist);
    });

    test.afterAll(async () => {
      await server?.close();
      app?.close();
    });

    test('renders the registered fixture diagram, its entry loaded on first render', async ({
      page,
    }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const scripts = recordScripts(page, server!.origin);
      await page.goto(server!.url('/explicit.html'));
      await expect(page.locator('#status')).toHaveText('ready');
      await page.waitForLoadState('networkidle');
      // The detector is in the page's own scripts; the entry is not.
      expect(holds(dist, scripts.next(), FIXTURE_DETECTOR)).toBe(true);
      expect(holds(dist, scripts.all, FIXTURE_ENTRY)).toBe(false);

      // The page has not set `securityLevel: 'loose'`, so no callback is bound (D554).
      expect(await draw(page, 'flow', FLOWCHART)).toEqual({
        type: 'flowchart-v2',
        warnings: ['CALLBACK_IGNORED'],
      });
      await page.waitForLoadState('networkidle');
      expect(holds(dist, scripts.all, FIXTURE_ENTRY)).toBe(false);

      expect(await draw(page, 'box', 'fixturebox registered in code')).toEqual({
        type: 'fixturebox',
        warnings: [],
      });
      await expect(page.locator('#box svg.fixturebox text')).toHaveText('registered in code');
      await page.waitForLoadState('networkidle');
      expect(holds(dist, scripts.next(), FIXTURE_ENTRY)).toBe(true);
      expect(errors).toEqual([]);
    });

    test('runs the registered extensions: marks and click callbacks', async ({ page }) => {
      await page.goto(server!.url('/explicit.html'));
      await expect(page.locator('#status')).toHaveText('ready');
      // Callbacks need `securityLevel: 'loose'` (#697, D554), which raises no warning (D634).
      await page.evaluate(() => window.loose());
      expect((await draw(page, 'flow', FLOWCHART)).warnings).toEqual([]);
      // mermaid-fixture-extension's postRender hook.
      await expect(page.locator('#flow svg.fixture-mark')).toHaveCount(1);
      // plugin-interactions: `click A callback` calls window.callback('A').
      await page.locator('#flow g.node[data-id="A"]').click();
      await page.locator('#flow g.node[data-id="B"]').click();
      expect(await page.evaluate(() => window.calls)).toEqual([['A']]);
    });
  });
}
