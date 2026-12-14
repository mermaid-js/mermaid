/**
 * Max's CDN build (mermaid-js/mermaid-v13#1716; D910, D911, D913, D915): packs
 * `@mermaid-js/mermaid-max`, extracts its `dist/` folder standalone (with no `node_modules`),
 * serves it from a CDN origin, and verifies lazy loading, zero-registration rendering of math /
 * ELK / hand-drawn / tidy-tree / grid / HTML labels, plain-flowchart isolation, and copying
 * `dist/` to another host.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { packPackages, recordScripts, serveDir } from './harness/index.ts';
import type { StaticServer } from './harness/index.ts';

test.describe.configure({ timeout: 180_000 });

const CORS = { 'access-control-allow-origin': '*' };

interface MaxCdnSite {
  distDir: string;
  extractDir: string;
  cdn: StaticServer;
  pagesDir: string;
  pages: StaticServer;
  close(): Promise<void>;
}

/** Extracts `@mermaid-js/mermaid-max`'s packed tarball `dist/` into an isolated directory. */
async function createSite(): Promise<MaxCdnSite> {
  const packed = packPackages(['@mermaid-js/mermaid-max']);
  const maxPkg = packed.find((p) => p.name === '@mermaid-js/mermaid-max');
  if (!maxPkg) throw new Error('Expected @mermaid-js/mermaid-max tarball');

  const extractDir = mkdtempSync(join(tmpdir(), 'mermaid-max-cdn-tar-'));
  execFileSync('tar', ['-xzf', maxPkg.tarball, '-C', extractDir]);
  const distDir = join(extractDir, 'package', 'dist');
  const pagesDir = mkdtempSync(join(tmpdir(), 'mermaid-max-cdn-pages-'));
  const cdn = await serveDir(distDir, { headers: CORS });
  const pages = await serveDir(pagesDir);
  return {
    distDir,
    extractDir,
    cdn,
    pagesDir,
    pages,
    close: async () => {
      await Promise.all([pages.close(), cdn.close()]);
      rmSync(extractDir, { recursive: true, force: true });
      rmSync(pagesDir, { recursive: true, force: true });
    },
  };
}

/** Every script URL the page requests, from any origin. */
function allScripts(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (req) => {
    if (req.resourceType() === 'script') urls.push(req.url());
  });
  return urls;
}

interface PageMermaid {
  initialize(config: Record<string, unknown>): void;
  render(
    id: string,
    text: string
  ): Promise<{
    svg: string;
    diagramType: string;
    warnings: { code: string }[];
    bindFunctions?: (element: Element) => void;
  }>;
}

let s: MaxCdnSite;
test.beforeAll(async () => {
  s = await createSite();
});
test.afterAll(async () => {
  await s.close();
});

test('plain flowchart renders on load and fetches no plugin or layout engine chunk', async ({
  page,
}) => {
  writeFileSync(
    join(s.pagesDir, 'plain.html'),
    `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Max CDN plain flowchart</title></head>
  <body>
    <pre class="mermaid">
flowchart LR
  A[Start] --> B{Choice}
  B --> C[Done]
    </pre>
    <script type="module">
      import '${s.cdn.origin}/mermaid-max.esm.min.mjs';
    </script>
  </body>
</html>`
  );

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const scripts = allScripts(page);
  const fromCdn = recordScripts(page, s.cdn.origin);

  await page.goto(s.pages.url('/plain.html'));
  await expect(page.locator('pre.mermaid svg [data-id="A"]')).toHaveCount(1);
  await page.waitForLoadState('networkidle');

  expect(errors).toEqual([]);
  for (const url of scripts) expect(url.startsWith(`${s.cdn.origin}/`), url).toBe(true);
  const allowed = new Set([
    '/mermaid-max.esm.min.mjs',
    '/chunks/mermaid-base-dom-runtime.mjs',
    '/chunks/diagram-flowchart.mjs',
  ]);
  const unexpected = fromCdn.all.filter(
    (p) => !allowed.has(p) && !/^\/chunks\/chunk-[A-Za-z0-9_-]+\.mjs$/.test(p)
  );
  expect(unexpected, `unexpected scripts for plain flowchart:\n${fromCdn.all.join('\n')}`).toEqual(
    []
  );
  expect(fromCdn.all).toEqual(expect.arrayContaining([...allowed]));
});

test('renders math, ELK, hand-drawn, tidy-tree, grid and HTML labels with zero registration calls', async ({
  page,
}) => {
  writeFileSync(
    join(s.pagesDir, 'features.html'),
    `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Max CDN features</title></head>
  <body>
    <pre id="math" class="mermaid">
flowchart LR
  A[$$E=mc^2$$] --> B[Result]
    </pre>
    <pre id="elk" class="mermaid">
---
config:
  layout: elk
---
flowchart TD
  A --> B
  A --> C
  B --> D
  C --> D
    </pre>
    <pre id="hand" class="mermaid">
---
config:
  look: handDrawn
---
flowchart LR
  A[Sketch] --> B[Box]
    </pre>
    <script type="module">
      import '${s.cdn.origin}/mermaid-max.esm.min.mjs';
    </script>
  </body>
</html>`
  );

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const fromCdn = recordScripts(page, s.cdn.origin);

  await page.goto(s.pages.url('/features.html'));
  await expect(page.locator('#math svg')).toHaveCount(1);
  await expect(page.locator('#elk svg [data-id="D"]')).toHaveCount(1);
  await expect(page.locator('#hand svg [data-id="A"]')).toHaveCount(1);
  await page.waitForLoadState('networkidle');

  expect(errors).toEqual([]);
  // MathJax typeset $$E=mc^2$$ into SVG paths instead of showing literal delimiters.
  expect(await page.locator('#math svg').innerHTML()).not.toContain('$$E=mc^2$$');
  expect(await page.locator('#math svg path').count()).toBeGreaterThan(2);
  // Hand-drawn sketched node shapes into paths.
  expect(await page.locator('#hand svg path').count()).toBeGreaterThan(2);

  // Lazy chunks for math, ELK and hand-drawn were fetched on demand.
  expect(fromCdn.all).toEqual(
    expect.arrayContaining([
      '/mermaid-max.esm.min.mjs',
      '/chunks/diagram-flowchart.mjs',
      '/chunks/plugin-math-engine.mjs',
      '/chunks/layout-elk-adapter.mjs',
      '/chunks/plugin-hand-drawn.mjs',
    ])
  );

  // Remaining max engines (tidy-tree, grid, HTML labels) also load lazily via globalThis.mermaid.
  const apiResults = await page.evaluate(async () => {
    const m = (globalThis as unknown as { mermaid: PageMermaid }).mermaid;
    const tidy = await m.render(
      'tidy-id',
      '---\nconfig:\n  layout: tidy-tree\n---\nflowchart TD\n  A --> B\n  A --> C\n'
    );
    const grid = await m.render(
      'grid-id',
      '---\nconfig:\n  layout: grid\n---\nflowchart TD\n  A --> B\n  A --> C\n'
    );
    m.initialize({ htmlLabels: true });
    const html = await m.render('html-id', 'flowchart LR\n  A["Hello <b>world</b>"] --> B\n');
    const host = document.createElement('div');
    host.innerHTML = html.svg;
    document.body.append(host);
    html.bindFunctions?.(host);
    return {
      tidyWarnings: tidy.warnings,
      gridWarnings: grid.warnings,
      htmlWarnings: html.warnings,
      hasForeignObject: host.querySelector('foreignObject') !== null,
    };
  });
  expect(apiResults).toEqual({
    tidyWarnings: [],
    gridWarnings: [],
    htmlWarnings: [],
    hasForeignObject: true,
  });
  expect(fromCdn.all).toEqual(
    expect.arrayContaining([
      '/chunks/layout-tidy-tree-engine.mjs',
      '/chunks/layout-grid-engine.mjs',
      '/chunks/plugin-html-labels.mjs',
    ])
  );
});

test('copying dist/ to an isolated host directory works standalone with zero requests to the original host', async ({
  page,
}) => {
  const mirrorDir = mkdtempSync(join(tmpdir(), 'mermaid-max-cdn-host-'));
  let mirrorServer: StaticServer | undefined;
  try {
    cpSync(s.distDir, mirrorDir, { recursive: true });
    mirrorServer = await serveDir(mirrorDir, { headers: CORS });

    writeFileSync(
      join(s.pagesDir, 'mirror.html'),
      `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Max CDN copied host</title></head>
  <body>
    <pre id="m1" class="mermaid">
---
config:
  layout: elk
  look: handDrawn
---
flowchart LR
  A[$$x^2 + y^2 = z^2$$] --> B[Copied Host]
    </pre>
    <script type="module">
      import '${mirrorServer.origin}/mermaid-max.esm.min.mjs';
    </script>
  </body>
</html>`
    );

    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const scripts = allScripts(page);
    const fromOriginal = recordScripts(page, s.cdn.origin);
    const fromMirror = recordScripts(page, mirrorServer.origin);

    await page.goto(s.pages.url('/mirror.html'));
    await expect(page.locator('#m1 svg [data-id="B"]')).toHaveCount(1);
    await page.waitForLoadState('networkidle');

    expect(errors).toEqual([]);
    expect(await page.locator('#m1 svg').innerHTML()).not.toContain('$$x^2');
    expect(fromOriginal.all).toEqual([]);
    for (const url of scripts) expect(url.startsWith(`${mirrorServer.origin}/`), url).toBe(true);
    expect(fromMirror.all).toEqual(
      expect.arrayContaining([
        '/mermaid-max.esm.min.mjs',
        '/chunks/diagram-flowchart.mjs',
        '/chunks/plugin-math-engine.mjs',
        '/chunks/layout-elk-adapter.mjs',
        '/chunks/plugin-hand-drawn.mjs',
      ])
    );

    // THIRD_PARTY_NOTICES travels with the copied folder.
    const noticesRes = await page.request.get(`${mirrorServer.origin}/THIRD_PARTY_NOTICES`);
    expect(noticesRes.status()).toBe(200);
    const noticesText = await noticesRes.text();
    expect(noticesText).toContain('@mathjax/src');
    expect(noticesText).toContain('elkjs');
    expect(noticesText).toContain('DOMPurify');
    expect(noticesText).toContain('roughjs');
  } finally {
    await mirrorServer?.close();
    rmSync(mirrorDir, { recursive: true, force: true });
  }
});

test('honours startOnLoad: false and supports unminified mermaid-max.esm.mjs', async ({ page }) => {
  writeFileSync(
    join(s.pagesDir, 'off.html'),
    `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Max CDN startOnLoad false</title></head>
  <body>
    <pre class="mermaid">flowchart LR\n  A --> B</pre>
    <script type="module">
      import mermaid from '${s.cdn.origin}/mermaid-max.esm.min.mjs';
      mermaid.initialize({ startOnLoad: false });
    </script>
  </body>
</html>`
  );
  writeFileSync(
    join(s.pagesDir, 'unminified.html'),
    `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Max CDN unminified</title></head>
  <body>
    <pre class="mermaid">flowchart LR\n  A[Plain] --> B[ESM]</pre>
    <script type="module">
      import '${s.cdn.origin}/mermaid-max.esm.mjs';
    </script>
  </body>
</html>`
  );

  await page.goto(s.pages.url('/off.html'));
  await page.waitForLoadState('networkidle');
  await expect(page.locator('pre.mermaid svg')).toHaveCount(0);

  const fromCdn = recordScripts(page, s.cdn.origin);
  await page.goto(s.pages.url('/unminified.html'));
  await expect(page.locator('pre.mermaid svg [data-id="A"]')).toHaveCount(1);
  expect(fromCdn.all).toEqual(
    expect.arrayContaining(['/mermaid-max.esm.mjs', '/chunks/esm/diagram-flowchart.mjs'])
  );
});
