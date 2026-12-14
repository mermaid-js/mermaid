/**
 * Runs the proof-of-concept guide `packages/docs/config/web-worker.md` in Chromium, so the guide cannot
 * drift from what works: the worker block is bundled from the workspace source, and both blocks
 * load from Blob URLs.
 *
 * The test bundle registers a layout, `never-ends`, that loops forever. It stands in for a
 * diagram that hangs, the case the guide's timeout is for.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { expect, test, type Page } from '@playwright/test';

const ROOT = join(import.meta.dirname, '..', '..');
const GUIDE = readFileSync(join(ROOT, 'packages', 'docs', 'config', 'web-worker.md'), 'utf8');
const WORKER_URL = "new URL('./mermaid.worker.js', import.meta.url)";

/** The guide's `js` block that starts with `// <name>`. */
const guideBlock = (name: string): string =>
  new RegExp(`\`\`\`js\\n(// ${name}\\n[\\s\\S]*?)\`\`\``).exec(GUIDE)![1];

const FLOWCHART = 'flowchart LR\n  A --> B\n';
const HANGS = `---\nconfig:\n  layout: never-ends\n---\n${FLOWCHART}`;

/**
 * The diagram drawn as an image. Labels in other scripts are measured in the worker, where the
 * fonts can differ from the page's, so their boxes may not fit as they do on the main thread.
 */
const SHOWCASE = `flowchart LR
  title["Diagram rendered via web worker"] --> note["Non-English characters might not size correctly"]
  note --> de["Deutsch: Größenänderung"]
  note --> fr["Français: Ça déjà vu, garçon"]
  note --> ru["Русский: Привет, мир"]
  note --> el["Ελληνικά: Γειά σου κόσμε"]
  note --> ar["العربية: مرحبا بالعالم"]
  note --> he["עברית: שלום עולם"]
  note --> hi["हिन्दी: नमस्ते दुनिया"]
  note --> th["ไทย: สวัสดีชาวโลก"]
  note --> zh["中文: 你好，世界"]
  note --> ja["日本語: こんにちは世界"]
  note --> ko["한국어: 안녕하세요 세계"]
  note --> emoji["Emoji: 🧜‍♀️ 🎉 👍🏽"]
`;

interface Outcome {
  svg?: string;
  warnings?: { code: string }[];
  error?: { name: string; code?: string };
  /** Workers started and not yet ended. */
  running: number;
}

declare global {
  interface Window {
    /** The guide's `renderInWorker`, with a 1 s timeout and a caller's abort after `abortAfter` ms. */
    render(text: string, abortAfter?: number): Promise<Outcome>;
  }
}

async function openPage(page: Page): Promise<void> {
  const out = await build({
    stdin: {
      contents: `import m from 'mermaid';
m.registerLayoutLoaders([{ name: 'never-ends', loader: async () => () => { for (;;) {} } }]);
${guideBlock('mermaid.worker.js')}`,
      resolveDir: ROOT,
      loader: 'js',
    },
    alias: { mermaid: join(ROOT, 'packages', 'mermaid', 'src', 'index.ts') },
    conditions: ['mermaid-source'],
    bundle: true,
    format: 'esm',
    write: false,
    logLevel: 'silent',
  });
  await page.goto('/');
  await page.evaluate(
    async ({ worker, renderer, workerUrl }) => {
      const blobUrl = (code: string) =>
        URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const { renderInWorker } = (await import(
        /* @vite-ignore */ blobUrl(renderer.replace(workerUrl, JSON.stringify(blobUrl(worker))))
      )) as {
        renderInWorker(id: string, text: string, signal: AbortSignal): Promise<Outcome>;
      };
      const live = new Set<Worker>();
      globalThis.Worker = class extends Worker {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options);
          live.add(this);
        }
        override terminate() {
          live.delete(this);
          super.terminate();
        }
      };
      window.render = async (text, abortAfter) => {
        // The caller's abort rejects with an AbortError, the timeout with a TimeoutError.
        const caller = new AbortController();
        if (abortAfter) setTimeout(() => caller.abort(), abortAfter);
        try {
          const result = await renderInWorker(
            'diagram',
            text,
            AbortSignal.any([AbortSignal.timeout(1000), caller.signal])
          );
          return { ...result, running: live.size };
        } catch (e) {
          const { name, code } = e as Error & { code?: string };
          return { error: { name, code }, running: live.size };
        }
      };
    },
    {
      worker: out.outputFiles[0].text,
      renderer: guideBlock('render-in-worker.js'),
      workerUrl: WORKER_URL,
    }
  );
}

test('renders in a worker, returns warnings and errors, and ends the worker', async ({ page }) => {
  await openPage(page);
  const ok = await page.evaluate((t) => window.render(t), SHOWCASE);
  expect(ok).toMatchObject({ svg: expect.stringMatching(/^<svg /), warnings: [], running: 0 });
  expect(ok.svg).toContain('Diagram rendered');
  expect(ok.svg).toContain('你好，世界');
  // The SVG is a stand-alone image the browser can draw: `decode()` rejects if it cannot.
  const size = await page.evaluate(async (svg) => {
    const img = document.createElement('img');
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    document.body.replaceChildren(img);
    await img.decode();
    return { width: img.naturalWidth, height: img.naturalHeight };
  }, ok.svg!);
  expect(size.width).toBeGreaterThan(0);
  expect(size.height).toBeGreaterThan(0);

  const warned = await page.evaluate(
    (t) => window.render(`%%{init: {"theme": "nope"}}%%\n${t}`),
    FLOWCHART
  );
  expect(warned).toMatchObject({ warnings: [{ code: 'THEME_UNAVAILABLE' }], running: 0 });

  const bad = await page.evaluate((t) => window.render(t), 'flowchart LR\n  A -->\n');
  expect(bad).toEqual({ error: { name: 'MermaidError', code: 'SYNTAX' }, running: 0 });
});

test('a timeout or the caller stops a render that never ends', async ({ page }) => {
  await openPage(page);
  const timedOut = await page.evaluate((t) => window.render(t), HANGS);
  expect(timedOut).toMatchObject({ error: { name: 'TimeoutError' }, running: 0 });

  const aborted = await page.evaluate((t) => window.render(t, 100), HANGS);
  expect(aborted).toMatchObject({ error: { name: 'AbortError' }, running: 0 });

  // The page still renders after a stuck worker was ended.
  const after = await page.evaluate((t) => window.render(t), FLOWCHART);
  expect(after).toMatchObject({ svg: expect.stringMatching(/^<svg /), running: 0 });
});
