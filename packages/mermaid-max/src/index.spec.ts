/**
 * Public API and behaviour specs for `@mermaid-js/mermaid-max` (mermaid-js/mermaid-v13#1713, D910, D911).
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import baseMermaid, * as baseExports from '@mermaid-js/mermaid-base';
import plainMermaid, * as plainExports from 'mermaid';
import slimMermaid, * as slimExports from 'mermaid/slim';
import maxMermaid, * as maxExports from './index.ts';

const PLAIN = 'flowchart LR\n  A[Start] --> B(End)\n';
const CLICK = 'flowchart LR\n  A[Start] --> B(End)\n  click A callback\n';
const HTML_FLOW = 'flowchart LR\n  A["Alpha <b>one</b>"] --> B\n';

const g = globalThis as Record<string, unknown>;
afterEach(() => {
  delete g.callback;
});

/** Minimal DOM container sufficient for `plugin-interactions` `bindFunctions()` in plain Node. */
function fakeNodeMount(nodeId: string): { el: Element; click: () => void } {
  const listeners = new Map<string, (() => void)[]>();
  const node = {
    tagName: 'g',
    parentElement: null as unknown as Element,
    getAttribute(name: string): string | null {
      if (name === 'data-id') return nodeId;
      if (name === 'class') return 'node clickable';
      return null;
    },
    addEventListener(type: string, fn: () => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    removeEventListener(type: string, fn: () => void) {
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((f) => f !== fn)
      );
    },
  };
  const svg = {
    tagName: 'svg',
    parentElement: null,
    ownerDocument: {},
    querySelectorAll(selector: string) {
      return selector === '[data-id]' ? [node] : [];
    },
  };
  node.parentElement = svg as unknown as Element;
  return {
    el: svg as unknown as Element,
    click() {
      for (const fn of listeners.get('click') ?? []) fn();
    },
  };
}

describe('@mermaid-js/mermaid-max API and isolation (D910, D911)', () => {
  it('exports the same public API surface as mermaid, mermaid-base and mermaid/slim (D925)', () => {
    const plainKeys = Object.keys(plainExports).sort();
    const plainInstanceKeys = Object.keys(plainMermaid).sort();
    expect(Object.keys(maxExports).sort()).toEqual(plainKeys);
    expect(Object.keys(baseExports).sort()).toEqual(plainKeys);
    expect(Object.keys(slimExports).sort()).toEqual(plainKeys);
    expect(Object.keys(maxMermaid).sort()).toEqual(plainInstanceKeys);
    expect(Object.keys(baseMermaid).sort()).toEqual(plainInstanceKeys);
    expect(Object.keys(slimMermaid).sort()).toEqual(plainInstanceKeys);
    expect(maxMermaid).not.toBe(plainMermaid);
    expect(baseMermaid).not.toBe(plainMermaid);
    expect(slimMermaid).not.toBe(baseMermaid);
    expect(maxMermaid.startOnLoad).toBe(false);
  });

  it('leaves mermaid default instance without plugins or extra layouts', async () => {
    const [gridRes, handRes, mathRes, elkRes, tidyRes] = await Promise.all([
      plainMermaid.render('p-grid', `---\nconfig:\n  layout: grid\n---\n${PLAIN}`),
      plainMermaid.render('p-hand', `---\nconfig:\n  look: handDrawn\n---\n${PLAIN}`),
      plainMermaid.render('p-math', 'flowchart LR\n  A[$$x^2$$] --> B\n'),
      plainMermaid.render('p-elk', `---\nconfig:\n  layout: elk\n---\n${PLAIN}`),
      plainMermaid.render('p-tidy', `---\nconfig:\n  layout: tidy-tree\n---\n${PLAIN}`),
    ]);
    expect(gridRes.warnings.map((w) => w.code)).toContain('GRID_NOT_INSTALLED');
    expect(handRes.warnings.map((w) => w.code)).toContain('LOOK_REMOVED');
    expect(mathRes.warnings.map((w) => w.code)).toContain('MATH_NOT_RENDERED');
    expect(elkRes.warnings.map((w) => w.code)).toContain('ELK_NOT_INSTALLED');
    expect(tidyRes.warnings.map((w) => w.code)).toContain('TIDY_TREE_NOT_INSTALLED');
  });
});

describe('@mermaid-js/mermaid-max pre-registered plugins and layouts (D910, D911)', () => {
  it('renders look: handDrawn, icons from a registered pack, math, elk, tidy-tree and grid with no registration call', async () => {
    const plain = await plainMermaid.render('x', PLAIN);

    // 1. look: handDrawn
    const hand = await maxMermaid.render('x', `---\nconfig:\n  look: handDrawn\n---\n${PLAIN}`);
    expect(hand.warnings).toEqual([]);
    expect(hand.svg).not.toBe(plain.svg);

    // 2. icons from a registered pack (using a fresh max instance so default stays clean)
    const withIcons = maxExports.createMermaid();
    withIcons.registerIconPacks([
      {
        name: 'fa',
        icons: {
          prefix: 'fa',
          width: 16,
          height: 16,
          icons: {
            star: {
              body: '<path d="M8 1 L10 6 L15 6 L11 9 L12 15 L8 11 L4 15 L5 9 L1 6 L6 6 Z"/>',
            },
          },
        },
      },
    ]);
    const iconRes = await withIcons.render('x', 'flowchart LR\n  A[fa:fa-star Star] --> B\n');
    expect(iconRes.warnings).toEqual([]);
    expect(iconRes.svg).toContain('M8 1 L10 6');

    // 3. $$...$$ math
    const mathRes = await maxMermaid.render('x', 'flowchart LR\n  A[$$E=mc^2$$] --> B\n');
    expect(mathRes.warnings).toEqual([]);
    expect(mathRes.svg).not.toContain('$$E=mc^2$$');

    // 4. layout: elk
    const branch = 'flowchart TD\n  A --> B\n  A --> C\n  B --> D\n  C --> D\n';
    const branchLayered = await plainMermaid.render('x', branch);
    const elkRes = await maxMermaid.render('x', `---\nconfig:\n  layout: elk\n---\n${branch}`);
    expect(elkRes.warnings).toEqual([]);
    expect(elkRes.svg).not.toBe(branchLayered.svg);

    // 5. layout: tidy-tree
    const tree = 'flowchart TD\n  A --> B\n  A --> C\n  B --> D\n  B --> E\n';
    const treeLayered = await plainMermaid.render('x', tree);
    const tidyRes = await maxMermaid.render('x', `---\nconfig:\n  layout: tidy-tree\n---\n${tree}`);
    expect(tidyRes.warnings).toEqual([]);
    expect(tidyRes.svg).not.toBe(treeLayered.svg);

    // 6. layout: grid
    const gridRes = await maxMermaid.render('x', `---\nconfig:\n  layout: grid\n---\n${branch}`);
    expect(gridRes.warnings).toEqual([]);
    expect(gridRes.svg).not.toBe(branchLayered.svg);
  });

  it('keeps labels as SVG text by default, allows initialize({ htmlLabels: true }), and blocks diagram text', async () => {
    const m = maxExports.createMermaid();
    await m.preload({ types: ['flowchart'] });

    // Default: html.labels is false, SVG matches plain mermaid, renderSync does not ask for html-labels.
    const plain = await plainMermaid.render('x', HTML_FLOW);
    const preparedDefault = await m.prepare(HTML_FLOW);
    expect((preparedDefault.config as { html?: { labels?: boolean } }).html?.labels).toBe(false);
    const rDefault = m.renderSync(HTML_FLOW, { id: 'x' });
    expect(rDefault.svg).toBe(plain.svg);
    expect(rDefault.svg).not.toContain('<foreignObject');
    expect(rDefault.warnings).toEqual([]);

    // initialize({ theme: 'dark' }) keeps html.labels off (does not revert to plugin default true).
    m.initialize({ theme: 'dark' });
    const plainDark = plainExports.createMermaid();
    plainDark.initialize({ theme: 'dark' });
    const preparedDark = await m.prepare(HTML_FLOW);
    expect((preparedDark.config as { html?: { labels?: boolean } }).html?.labels).toBe(false);
    const rDark = await m.render('x', HTML_FLOW);
    expect(rDark.svg).toBe((await plainDark.render('x', HTML_FLOW)).svg);

    // Front matter and %%{init}%% directives cannot enable htmlLabels (html is in secure).
    const diagramAttempts = [
      `---\nconfig:\n  htmlLabels: true\n---\n${HTML_FLOW}`,
      `---\nconfig:\n  html:\n    labels: true\n---\n${HTML_FLOW}`,
      `%%{init: {'htmlLabels': true}}%%\n${HTML_FLOW}`,
      `%%{init: {'flowchart': {'htmlLabels': true}}}%%\n${HTML_FLOW}`,
    ];
    for (const src of diagramAttempts) {
      const prep = await m.prepare(src);
      expect((prep.config as { html?: { labels?: boolean } }).html?.labels, src).toBe(false);
      const res = await m.render('x', src);
      expect(
        res.warnings.map((w) => w.code),
        src
      ).toContain('CONFIG_SECURE_KEY');
    }

    // Integrator initialize({ htmlLabels: true }) enables HTML labels and triggers html-labels lazy load.
    m.initialize({ htmlLabels: true });
    let thrown: unknown;
    try {
      m.renderSync(HTML_FLOW, { id: 'x' });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(maxExports.NotLoadedError);
    expect((thrown as maxExports.NotLoadedError).missing).toEqual([
      { kind: 'extension', name: 'html-labels' },
    ]);

    const preparedOn = await m.prepare(HTML_FLOW);
    expect((preparedOn.config as { html?: { labels?: boolean } }).html?.labels).toBe(true);
    const rOn = m.renderSync(HTML_FLOW, { id: 'x' });
    expect(rOn.warnings).toEqual([]);
  });

  it('emits zero HTML_NOT_RENDERED warnings with default htmlLabels: false, matching eager htmlLabels', async () => {
    const htmlOnly =
      'flowchart LR\n  A["<span style=\'color:red\'>One</span>"] --> B["<div>Two</div>"] --> C["<img src=\'https://example.com/a.png\' />"]\n';
    const m = maxExports.createMermaid();
    const maxRes = await m.render('html-only', htmlOnly);
    expect(maxRes.warnings).toEqual([]);
    expect(maxRes.svg).not.toContain('<foreignObject');

    // Matches eager @mermaid-js/plugin-html-labels registered with htmlLabels: false.
    const { htmlLabels } = await import('@mermaid-js/plugin-html-labels');
    const eager = plainExports.createMermaid();
    await eager.registerPlugins([htmlLabels]);
    eager.initialize({ htmlLabels: false } as never);
    const eagerRes = await eager.render('html-only', htmlOnly);
    expect(eagerRes.warnings).toEqual([]);
    expect(maxRes.svg).toBe(eagerRes.svg);
  });

  it('binds click callbacks only under securityLevel: loose', async () => {
    const calls: unknown[][] = [];
    g.callback = (...args: unknown[]) => calls.push(args);

    // Default (strict): warns CALLBACK_IGNORED and does not fire callback.
    const strict = maxExports.createMermaid();
    const rStrict = await strict.render('x', CLICK);
    expect(rStrict.warnings.map((w) => w.code)).toContain('CALLBACK_IGNORED');
    const strictDom = fakeNodeMount('A');
    rStrict.bindFunctions?.(strictDom.el);
    strictDom.click();
    expect(calls).toEqual([]);

    // sandbox: also ignores callbacks.
    const sandbox = maxExports.createMermaid();
    sandbox.initialize({ securityLevel: 'sandbox' });
    const rSandbox = await sandbox.render('x', CLICK);
    expect(rSandbox.warnings.map((w) => w.code)).toContain('CALLBACK_IGNORED');
    const sandboxDom = fakeNodeMount('A');
    rSandbox.bindFunctions?.(sandboxDom.el);
    sandboxDom.click();
    expect(calls).toEqual([]);

    // loose: binds callback cleanly with no warning.
    const loose = maxExports.createMermaid();
    loose.initialize({ securityLevel: 'loose' });
    const rLoose = await loose.render('x', CLICK);
    expect(rLoose.warnings).toEqual([]);
    expect(rLoose.bindFunctions).toBeTypeOf('function');
    const looseDom = fakeNodeMount('A');
    rLoose.bindFunctions!(looseDom.el);
    looseDom.click();
    expect(calls).toEqual([['A']]);
  });

  it('keeps plain flowcharts byte-identical to mermaid before and after loading plugins', async () => {
    const plain = await plainMermaid.render('x', PLAIN);
    const m = maxExports.createMermaid();

    const before = await m.render('x', PLAIN);
    expect(before.svg).toBe(plain.svg);
    expect(before.warnings).toEqual([]);
    expect(before.bindFunctions).toBeUndefined();

    // Load multiple plugins/layouts on this instance.
    await m.render('x', `---\nconfig:\n  look: handDrawn\n---\n${PLAIN}`);
    await m.render('x', CLICK);
    await m.render('x', `---\nconfig:\n  layout: grid\n---\n${PLAIN}`);

    const after = await m.render('x', PLAIN);
    expect(after.svg).toBe(plain.svg);
    expect(after.warnings).toEqual([]);
    expect(after.bindFunctions).toBeUndefined();
  });

  it('loads none of the eight packages beyond loader entries on import and plain flowchart render, and registers no load listener', () => {
    const pkgDir = join(import.meta.dirname, '..');
    const hookSrc = `
      import { appendFileSync } from 'node:fs';
      let logFile = '';
      export function initialize(file) { logFile = file; }
      export async function load(url, ctx, next) {
        if (logFile) appendFileSync(logFile, url + '\\n');
        return next(url, ctx);
      }
    `;
    const script = `
      import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
      import { register } from 'node:module';
      import { tmpdir } from 'node:os';
      import { join } from 'node:path';
      const dir = mkdtempSync(join(tmpdir(), 'mermaid-max-load-'));
      const logFile = join(dir, 'loaded.log');
      writeFileSync(logFile, '');
      const readLoaded = () => readFileSync(logFile, 'utf8').split('\\n').filter(Boolean);
      try {
        register('data:text/javascript,' + encodeURIComponent(${JSON.stringify(hookSrc)}), import.meta.url, { data: logFile });
        const listeners = [];
        globalThis.window = {
          addEventListener(type) { listeners.push('window:' + type); },
        };
        globalThis.document = {
          readyState: 'loading',
          addEventListener(type) { listeners.push('document:' + type); },
        };
        const { default: mermaid } = await import('@mermaid-js/mermaid-max');
        const plain = await mermaid.render('x', 'flowchart LR\\n  A[Start] --> B(End)\\n');
        const afterPlain = readLoaded();
        await mermaid.render('x', '---\\nconfig:\\n  look: handDrawn\\n---\\nflowchart LR\\n  A --> B\\n');
        const afterHandDrawn = readLoaded().slice(afterPlain.length);
        process.stdout.write(JSON.stringify({
          startOnLoad: mermaid.startOnLoad,
          listeners,
          warnings: plain.warnings,
          afterPlain,
          afterHandDrawn,
        }));
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    `;
    const run = spawnSync(
      process.execPath,
      [
        '--no-deprecation',
        '--conditions=mermaid-source',
        '--import',
        'tsx',
        '--input-type=module',
        '-e',
        script,
      ],
      { cwd: pkgDir, encoding: 'utf8' }
    );
    expect(run.status, run.stderr).toBe(0);
    const out = JSON.parse(run.stdout) as {
      startOnLoad: boolean;
      listeners: string[];
      warnings: unknown[];
      afterPlain: string[];
      afterHandDrawn: string[];
    };

    expect(out.startOnLoad).toBe(false);
    expect(out.listeners).toEqual([]);
    expect(out.warnings).toEqual([]);

    // Extract package-relative paths for the eight optional plugin/layout packages and their third-party engines.
    const rel = (u: string) => {
      const m = /\/packages\/((?:plugin|layout)-[^/]+\/.*)$/.exec(u);
      return m ? m[1]! : undefined;
    };
    const optionalLoaded = out.afterPlain
      .map(rel)
      .filter((x): x is string => x !== undefined)
      .sort();

    // Only tiny loader entries (and config fragments / tiny loader helpers) may load on plain flowcharts.
    expect(optionalLoaded).toEqual([
      'layout-elk/src/extension.ts',
      'layout-elk/src/generated/config-fragment.ts',
      'layout-elk/src/index.ts',
      'layout-grid/src/generated/config-fragment.ts',
      'layout-grid/src/index.ts',
      'layout-tidy-tree/src/generated/config-fragment.ts',
      'layout-tidy-tree/src/index.ts',
      'layout-tidy-tree/src/notes.ts',
      'plugin-hand-drawn/src/generated/config-fragment.ts',
      'plugin-hand-drawn/src/loader.ts',
      'plugin-html-labels/src/generated/config-fragment.ts',
      'plugin-html-labels/src/loader.ts',
      'plugin-icons/src/loader.ts',
      'plugin-interactions/src/generated/config-fragment.ts',
      'plugin-interactions/src/loader.ts',
      'plugin-math/src/index.ts',
    ]);

    // None of the heavy bodies or third-party engines may be loaded for a plain flowchart.
    const forbidden = [
      'plugin-hand-drawn/src/index.ts',
      'roughjs',
      'plugin-html-labels/src/index.ts',
      'dompurify',
      'plugin-icons/src/index.ts',
      'plugin-interactions/src/index.ts',
      'plugin-math/src/engine.ts',
      '@mathjax',
      'layout-elk/src/adapter.ts',
      'elkjs',
      'layout-tidy-tree/src/engine.ts',
      'layout-grid/src/engine.ts',
    ];
    for (const needle of forbidden) {
      expect(
        out.afterPlain.some((u) => u.includes(needle)),
        needle
      ).toBe(false);
    }

    // Rendering handDrawn in the same process DOES dynamically load plugin-hand-drawn's body.
    expect(out.afterHandDrawn.some((u) => u.includes('plugin-hand-drawn/src/index.ts'))).toBe(true);
  });

  it('supports synchronous renderSync for plain flowcharts and throws NOT_LOADED for unloaded plugins', async () => {
    const m = maxExports.createMermaid();
    await m.preload({ types: ['flowchart'] });

    expect(() => m.renderSync(PLAIN, { id: 'x' })).not.toThrow();

    const handSrc = `---\nconfig:\n  look: handDrawn\n---\n${PLAIN}`;
    let thrown: unknown;
    try {
      m.renderSync(handSrc, { id: 'x' });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(maxExports.NotLoadedError);
    expect((thrown as maxExports.NotLoadedError).missing).toEqual([
      { kind: 'extension', name: 'hand-drawn' },
    ]);
    expect((thrown as maxExports.NotLoadedError).shortMessage).toBe(
      (thrown as maxExports.NotLoadedError).message
    );

    await m.prepare(handSrc);
    expect(m.renderSync(handSrc, { id: 'x' }).warnings).toEqual([]);
  });

  it('renders layout: elk without caching unloaded lazy descriptors in layoutRunners', async () => {
    const m = maxExports.createMermaid();
    const elkSrc = `---\nconfig:\n  layout: elk\n---\n${PLAIN}`;
    const r1 = await m.render('e1', elkSrc);
    expect(r1.warnings).toEqual([]);
    expect(r1.bindFunctions).toBeUndefined();
    // A second ELK render reuses the cached layout runner cleanly without errors or spurious hooks.
    const r2 = await m.render('e2', elkSrc);
    expect(r2.warnings).toEqual([]);
    expect(r2.bindFunctions).toBeUndefined();
  });
});
