/**
 * mermaid-js/mermaid-v13#1636, "Each plugin registered in a bundled app: explicitly, through the
 * register functions": the five optional plugins, installed from their packed tarballs as an app
 * gets them from npm, registered in code (D585) and built with Vite into a production bundle
 * (`e2e/platform/bundle-plugins/`). For each case of `cases.ts` the bundled page renders the
 * diagram: the plugin's warning is gone, the feature is drawn and the page throws nothing. ELK
 * and MathJax are not in the page's first scripts: each loads in its own chunk on first use.
 *
 * The plan's other half, "found by `@mermaid-js/bundler-plugin`", has nothing to test: D585
 * retired that package.
 *
 * With `MERMAID_UNDER_TEST` set (`target.ts`), the app installs the versions installed in that
 * folder from the npm registry instead of the packed tarballs, so it bundles what npm ships.
 *
 * Results go to `report/bundled/<bundler>/` (or `report-<version>/…`), for `build-report.ts`.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  chunkSources,
  installApp,
  recordScripts,
  serveDir,
  type InstalledApp,
  type StaticServer,
} from '../platform/harness/index.ts';
import { CASES } from './cases.ts';
import { INSTALLED_DIR, REPORT, VERSIONS } from './target.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const BUNDLER = 'vite';
const OUT = join(REPORT, 'bundled', BUNDLER);
const APP = join(HERE, '..', 'platform', 'bundle-plugins');

/** The app's copy, as `installApp` gives it: what this spec uses of it. */
type App = Pick<InstalledApp, 'dir' | 'run' | 'close'>;

/**
 * A copy of the app whose `mermaid` packages are the versions installed in `INSTALLED_DIR`,
 * installed by npm from the registry (`@mermaid-js/core` too, at the version there).
 */
function installFromNpm(dir: string, versions: Readonly<Record<string, string>>): App {
  const copy = mkdtempSync(join(tmpdir(), 'mermaid-plugins-npm-'));
  cpSync(APP, copy, { recursive: true, filter: (f) => !f.includes('node_modules') });
  const pkgFile = join(copy, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgFile, 'utf8')) as { dependencies: Record<string, string> };
  const core = JSON.parse(
    readFileSync(join(dir, 'node_modules', '@mermaid-js', 'core', 'package.json'), 'utf8')
  ) as { version: string };
  pkg.dependencies = { ...versions, '@mermaid-js/core': core.version };
  writeFileSync(pkgFile, JSON.stringify(pkg, null, 2));
  const run = (command: string, args: readonly string[] = []): string =>
    execFileSync(command, args, { cwd: copy, encoding: 'utf8', stdio: 'pipe' });
  run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error']);
  return { dir: copy, run, close: () => rmSync(copy, { recursive: true, force: true }) };
}

interface Check {
  readonly name: string;
  readonly pass: boolean;
  readonly detail?: string;
}

interface Drawn {
  readonly ok: boolean;
  readonly error?: string;
  readonly svg: string;
  readonly text: string;
  readonly foreignObjects: number;
  readonly warnings: readonly { code: string; message: string }[];
}

/** Engines that must load in their own chunk, on first use, by the source paths in the chunk. */
const LAZY: Readonly<Record<string, { readonly label: string; readonly source: RegExp }>> = {
  elk: { label: 'ELK (elkjs)', source: /node_modules\/.*elkjs\// },
  // plugin-math ships MathJax prebundled in its own `dist/engine.js`, so the chunk names that file.
  math: {
    label: 'MathJax',
    source: /node_modules\/(.*mathjax|@mermaid-js\/plugin-math\/dist\/engine\.js)/i,
  },
};

declare global {
  interface Window {
    draw(text: string): Promise<Drawn>;
  }
}

const withoutFrontMatter = (source: string): string => source.replace(/^---\n[\s\S]*?\n---\n/, '');

test.describe(`optional plugins registered in a bundled app (${BUNDLER}, mermaid-v13#1636)`, () => {
  test.describe.configure({ mode: 'serial', timeout: 600_000 });
  let app: App | undefined;
  let server: StaticServer | undefined;
  let dist = '';

  /** Whether any of the served scripts at `paths` holds a source that matches `source`. */
  const holds = (paths: readonly string[], source: RegExp): boolean =>
    paths.some((p) => chunkSources(dist, p).some((s) => source.test(s)));

  const open = async (page: Page, errors: string[]) => {
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    const scripts = recordScripts(page, server!.origin);
    await page.goto(server!.url('/index.html'));
    await expect(page.locator('#status')).toHaveText('ready');
    await page.waitForLoadState('networkidle');
    return scripts;
  };

  test.beforeAll(() => {
    if (INSTALLED_DIR && VERSIONS) {
      app = installFromNpm(INSTALLED_DIR, VERSIONS);
      app.run('npm', ['run', 'build']);
    } else {
      app = installApp('bundle-plugins', { manager: 'pnpm' });
      app.run('pnpm', ['run', 'build']);
    }
    dist = join(app.dir, 'dist');
    mkdirSync(join(OUT, 'img'), { recursive: true });
    return serveDir(dist).then((s) => {
      server = s;
    });
  });

  test.afterAll(async () => {
    await server?.close();
    app?.close();
  });

  test('the first load holds neither ELK nor MathJax', async ({ page }) => {
    const errors: string[] = [];
    const scripts = await open(page, errors);
    const first = scripts.next();
    const checks: Check[] = [
      { name: 'the page loads and registers the plugins', pass: true },
      {
        name: 'no page errors',
        pass: errors.length === 0,
        detail: errors.join(' | ') || undefined,
      },
      ...Object.values(LAZY).map((e) => ({
        name: `${e.label} is not in the first scripts`,
        pass: !holds(first, e.source),
        detail: `${first.length} scripts`,
      })),
    ];
    writeFileSync(
      join(OUT, '_first-load.json'),
      JSON.stringify({ caseId: '_first-load', bundler: BUNDLER, checks, scripts: first }, null, 2)
    );
    for (const k of checks) expect.soft(k.pass, `${k.name} (${k.detail ?? ''})`).toBe(true);
  });

  // One test with a step per case: in serial mode a failed test skips the rest, and each case
  // must report whatever happens to the others.
  test('each plugin, registered, draws its feature', async ({ context }, info) => {
    for (const c of CASES)
      await test.step(`${c.id}: ${c.pkg}`, async () => {
        const page = await context.newPage();
        const errors: string[] = [];
        const scripts = await open(page, errors);
        const before = scripts.next();
        const lazy = LAZY[c.plugin];

        // The diagram without its front matter: the same drawing without `look` or `layout`.
        const plain =
          c.plugin === 'handDrawn' || c.plugin === 'elk'
            ? await page.evaluate((t) => window.draw(t), withoutFrontMatter(c.source))
            : undefined;
        const drawn = await page.evaluate((t) => window.draw(t), c.source);
        await page.waitForLoadState('networkidle');
        const image = join('bundled', BUNDLER, 'img', `${c.id}.png`);
        const body = await page.locator('#out').screenshot({ path: join(REPORT, image) });
        await info.attach(`${c.id} – bundled (${BUNDLER})`, { body, contentType: 'image/png' });

        const gone = [...c.codes, ...(c.deprecatedAliases ?? [])];
        const left = drawn.warnings.filter((w) => gone.includes(w.code));
        const checks: Check[] = [
          { name: 'renders', pass: drawn.ok && drawn.svg.includes('<svg'), detail: drawn.error },
          {
            name: `no ${gone.join(' / ')} warning`,
            pass: left.length === 0,
            detail: drawn.warnings.map((w) => w.code).join(', ') || 'no warnings',
          },
          {
            name: 'no page errors',
            pass: errors.length === 0,
            detail: errors.join(' | ') || undefined,
          },
        ];
        if (c.mountsHtml)
          checks.push({
            name: 'labels mounted as HTML (<foreignObject>)',
            pass: drawn.foreignObjects > 0,
            detail: `${drawn.foreignObjects}`,
          });
        if (c.rawText)
          checks.push({
            name: `feature drawn: no "${c.rawText}" left as text`,
            pass: !drawn.text.includes(c.rawText),
          });
        if (plain)
          checks.push({
            name: 'feature drawn: differs from the same diagram without its front matter',
            pass: drawn.svg !== plain.svg,
          });
        if (lazy) {
          const after = scripts.next();
          checks.push(
            {
              name: `${lazy.label} not loaded before the diagram`,
              pass: !holds(before, lazy.source),
            },
            {
              name: `${lazy.label} loaded in its own chunk on first use`,
              pass: holds(after, lazy.source),
              detail: `${after.length} scripts loaded on use`,
            }
          );
        }
        writeFileSync(
          join(OUT, `${c.id}.json`),
          JSON.stringify(
            { caseId: c.id, bundler: BUNDLER, image, warnings: drawn.warnings, errors, checks },
            null,
            2
          )
        );
        for (const k of checks)
          expect
            .soft(k.pass, `bundled (${BUNDLER}) ${c.id}: ${k.name} (${k.detail ?? ''})`)
            .toBe(true);
        await page.close();
      });
  });
});
