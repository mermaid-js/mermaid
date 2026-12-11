/**
 * The page script of `www/e2e.html` (bundled by the dev server).
 *
 * - `?graph=<base64 JSON {code, mermaid}>` (what `e2e/helpers/util.ts` builds): renders the
 *   code with `mermaid` as integrator config into `#block`, then sets `window.rendered`. A
 *   `code: string[]` renders each block in order into `#block0`, `#block1`, … (as v12's
 *   `e2e/platform/viewer.js` did).
 * - Always: exposes `window.v13` for the browser specs in `e2e/browser/`.
 */
import { renderDiagram, type RenderOptions, type RenderOutput } from '../adapter.ts';
import { waitForFonts } from './fonts.ts';

interface GraphObject {
  code: string | string[];
  mermaid?: Record<string, unknown> & { cssVariables?: boolean; measurer?: 'canvas' | 'table' };
}

type PageRenderOptions = Omit<RenderOptions, 'measurer'> & { measurer?: 'canvas' | 'table' };

const api = {
  /** Renders and returns the SVG text (no DOM insertion). */
  async render(code: string, options: PageRenderOptions = {}): Promise<RenderOutput> {
    return renderDiagram(code, options);
  },
  /** Renders into a fresh `<div>` appended to `parent` (default body) and returns it. */
  async mount(
    code: string,
    options: PageRenderOptions = {},
    parent: HTMLElement = document.body
  ): Promise<{ div: HTMLDivElement; warnings: RenderOutput['warnings'] }> {
    const { svg, warnings } = await api.render(code, options);
    const div = document.createElement('div');
    div.className = 'diagram';
    div.innerHTML = svg;
    parent.appendChild(div);
    return { div, warnings };
  },
};

declare global {
  interface Window {
    v13: typeof api;
    rendered?: boolean;
    renderError?: string;
  }
}

function b64ToUtf8(b64: string): string {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

// Read raw: the base64 may hold `+`, which URLSearchParams would turn into a space.
const graphParam = (): string | undefined => /[?&]graph=([^&]*)/.exec(location.search)?.[1];

const toBlocks = (code: string | string[]): readonly { code: string; id: string }[] =>
  Array.isArray(code)
    ? code.map((c, i) => ({ code: c, id: `block${i}` }))
    : [{ code, id: 'block' }];

const themeOf = (theme: unknown, first?: { code: string }): unknown =>
  theme ?? /^\s*theme:\s*([\w-]+)/m.exec(first ? first.code : '')?.[1];

async function loadFonts(): Promise<string | undefined> {
  // Wait for Arimo and Recursive before exposing `window.v13` or rendering any fixture (D895,
  // D914, mermaid-js/mermaid-v13#1692).
  try {
    await waitForFonts();
    return undefined;
  } catch (error) {
    return errorMessage(error);
  } finally {
    window.v13 = api;
  }
}

async function renderGraph(graph: string): Promise<void> {
  const obj = JSON.parse(b64ToUtf8(decodeURIComponent(graph))) as GraphObject;
  const { cssVariables, measurer, ...config } = obj.mermaid ?? {};
  const blocks = toBlocks(obj.code);
  if (themeOf(config.theme, blocks[0]) === 'dark') document.body.classList.add('dark');
  for (const { code, id } of blocks) {
    const { div } = await api.mount(code, { config, cssVariables, measurer, idPrefix: id });
    div.id = id;
  }
  // Wait for any non-Latin unicode-range subsets triggered by the rendered glyphs.
  await document.fonts.ready;
}

async function main(): Promise<void> {
  const fontError = await loadFonts();
  const graph = graphParam();
  if (!graph) return;
  try {
    if (fontError !== undefined) {
      window.renderError = fontError;
      return;
    }
    await renderGraph(graph);
  } catch (error) {
    window.renderError = errorMessage(error);
  } finally {
    window.rendered = true;
  }
}

void main();
