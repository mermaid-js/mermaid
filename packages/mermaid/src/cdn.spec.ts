/**
 * The CDN build's API side (spec #218 T6; R-PLUG-7, D162, D163, D167): `cdnBase` is set only by
 * the integrator, and `globalThis.mermaidPlugins` feeds the discovered-list seam.
 */
import { describe, expect, it, vi } from 'vitest';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { createMermaid } from './index.ts';
import { connectPluginQueue } from '@mermaid-js/mermaid-base/internal';
import type { ExtensionPlugin, LazyDiagram } from '@mermaid-js/mermaid-base';

const FLOW = 'flowchart LR\n  A --> B';

describe('cdnBase (D163)', () => {
  it('is a secure key: front matter cannot set it', async () => {
    const { warnings } = await createMermaid().render(
      'x',
      `---\nconfig:\n  cdnBase: https://evil.example/\n---\n${FLOW}`
    );
    expect(warnings).toEqual([
      expect.objectContaining({
        code: 'CONFIG_SECURE_KEY',
        path: 'cdnBase',
        source: 'frontMatter',
      }),
    ]);
  });

  it('is a secure key: an init directive cannot set it', async () => {
    const { warnings } = await createMermaid().render(
      'x',
      `%%{init: {"cdnBase": "https://evil.example/"}}%%\n${FLOW}`
    );
    expect(warnings).toEqual([
      expect.objectContaining({ code: 'CONFIG_SECURE_KEY', path: 'cdnBase' }),
    ]);
  });

  it('is an integrator option: initialize() takes it without a warning', async () => {
    const api = createMermaid();
    api.initialize({ cdnBase: 'https://cdn.example/mermaid/' });
    expect((await api.render('x', FLOW)).warnings).toEqual([]);
  });
});

/** A tiny lazy diagram: `<keyword> text` draws `<id>: text`. */
function textDiagram(id: string, keyword: string, loads: string[] = []): LazyDiagram {
  return {
    id,
    detector: (text: string) => text.trimStart().startsWith(keyword),
    loader: async () => {
      loads.push(id);
      return {
        id,
        layoutKind: 'custom' as const,
        detector: () => true,
        parse: (text: string) => ({
          model: text.replace(keyword, '').trim(),
          ast: { id, type: 'Text', range: { start: 0, end: text.length } },
          diagnostics: [],
          symbols: [],
          statements: [],
        }),
        render: (model: unknown, _l: unknown, _ctx: unknown, w: SvgWriter) => {
          w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 20] });
          w.open('text');
          w.text(`${id}: ${String(model)}`);
          w.close();
          w.close();
        },
      };
    },
  };
}

/** An extension that adds `class` to the root svg, loaded by manifest (an async `load`). */
function marker(cls: string): { manifest: unknown; load: () => Promise<unknown> } {
  const plugin: ExtensionPlugin = {
    id: cls,
    postRender(tree) {
      const [svg] = tree.children(tree.root);
      if (svg !== undefined) tree.setAttr(svg, 'class', cls);
    },
  };
  return {
    manifest: { plugin: 'extension', id: cls, entry: './index.js', export: 'plugin' },
    load: () => new Promise((resolve) => setTimeout(() => resolve({ plugin }), 5)),
  };
}

describe('globalThis.mermaidPlugins (D167)', () => {
  it('registers entries queued before mermaid started', async () => {
    const scope: { mermaidPlugins?: unknown } = { mermaidPlugins: [textDiagram('early', 'early')] };
    const api = createMermaid();
    connectPluginQueue(api, scope);
    expect((await api.render('e', 'early one')).svg).toContain('early: one');
  });

  it('registers entries pushed after mermaid started, and renders wait for them', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {};
    const api = createMermaid();
    connectPluginQueue(api, scope);
    scope.mermaidPlugins!.push(textDiagram('late', 'late'), marker('late-mark'));
    const { svg } = await api.render('l', 'late two');
    expect(svg).toContain('late: two');
    expect(svg).toContain('late-mark');
  });

  it('drains the queue; a second API object of the build gets every entry, earlier ones too', async () => {
    const queue: unknown[] = [{ ...textDiagram('once', 'once'), package: 'once-pkg' }];
    const scope = { mermaidPlugins: queue };
    const first = createMermaid();
    connectPluginQueue(first, scope);
    expect(queue).toHaveLength(0);
    expect(scope.mermaidPlugins).toBe(queue);
    const second = createMermaid();
    expect(connectPluginQueue(second, scope)).toBe(true);
    // Like an array's push, it returns the length: every entry the queue has taken.
    expect(queue.push({ ...textDiagram('later', 'later'), package: 'later-pkg' })).toBe(2);
    for (const api of [first, second]) {
      expect((await api.render('o', 'once x')).svg).toContain('once: x');
      expect((await api.render('l', 'later y')).svg).toContain('later: y');
    }
  });

  it('takes an entry with no package name without a console warning; its id names it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const scope = { mermaidPlugins: [textDiagram('nopkg', 'nopkg'), textDiagram('pie', 'pie')] };
      const api = createMermaid();
      connectPluginQueue(api, scope);
      const r = await api.render('n', 'nopkg x');
      expect(r.svg).toContain('nopkg: x');
      expect(r.warnings).toEqual([
        expect.objectContaining({ code: 'PLUGIN_SKIPPED', package: 'pie' }),
      ]);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('leaves a queue another build copy connected alone, warning once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const queue: unknown[] = [];
      Object.defineProperty(queue, 'mermaid:pluginQueueOwner', { value: {} });
      const push = queue.push;
      const scope = { mermaidPlugins: queue };
      expect(connectPluginQueue(createMermaid(), scope)).toBe(false);
      expect(connectPluginQueue(createMermaid(), scope)).toBe(false);
      expect(queue.push).toBe(push);
      expect(warn.mock.calls.filter(([m]) => String(m).includes('two copies'))).toHaveLength(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('detects queued diagrams in the order the page queued them, not by package name', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {
      mermaidPlugins: [
        { ...textDiagram('zz', 'same'), package: 'zz-plugin' },
        { ...textDiagram('mm', 'same'), package: 'mm-plugin' },
      ],
    };
    const api = createMermaid();
    connectPluginQueue(api, scope);
    scope.mermaidPlugins!.push({ ...textDiagram('aa', 'same'), package: 'aa-plugin' });
    expect((await api.render('s', 'same x')).diagramType).toBe('zz');
    // An API object connected later takes the entries in the same order.
    const second = createMermaid();
    connectPluginQueue(second, scope);
    expect((await second.render('s', 'same x')).diagramType).toBe('zz');
  });

  it('runs queued extensions in queue order when the first one loads slower', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {};
    const api = createMermaid();
    connectPluginQueue(api, scope);
    const ran: string[] = [];
    const entry = (id: string, wait: Promise<void>) => ({
      package: `${id}-pkg`,
      manifest: { plugin: 'extension', id, entry: './index.js', export: 'plugin' },
      load: () => wait.then(() => ({ plugin: { id, postRender: () => void ran.push(id) } })),
    });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    scope.mermaidPlugins!.push(entry('zz-slow', gate), entry('aa-fast', Promise.resolve()));
    setTimeout(release, 5);
    expect((await api.render('q', FLOW)).warnings).toEqual([]);
    expect(ran).toEqual(['zz-slow', 'aa-fast']);
  });

  it('registers a tagged layout loader and a layout package array (D920)', async () => {
    const tagged = vi.fn(async () => ({}));
    const listed = vi.fn(async () => ({}));
    const scope: { mermaidPlugins?: unknown[] } = {
      mermaidPlugins: [
        { kind: 'layout', name: 'qtag', loader: tagged, package: 'q-tag' },
        [{ kind: 'layout', name: 'qarr', loader: listed }],
      ],
    };
    const api = createMermaid();
    connectPluginQueue(api, scope);
    for (const layout of ['qtag', 'qarr'])
      await api
        .render('l', `---\nconfig:\n  layout: ${layout}\n---\n${FLOW}`)
        .catch(() => undefined);
    expect(tagged).toHaveBeenCalled();
    expect(listed).toHaveBeenCalled();
  });

  it('registers a discovered-list entry that has no kind (D920)', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {
      mermaidPlugins: [{ package: 'untagged-pkg', plugin: textDiagram('untagged', 'untagged') }],
    };
    const api = createMermaid();
    connectPluginQueue(api, scope);
    expect((await api.render('u', 'untagged one')).svg).toContain('untagged: one');
  });

  it('takes a layout entry and skips a bad entry with a warning, never throwing', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {
      mermaidPlugins: [
        42,
        { kind: 'layout', package: 'fake-layout', names: ['fake'], loader: async () => ({}) },
      ],
    };
    const api = createMermaid();
    expect(() => connectPluginQueue(api, scope)).not.toThrow();
    const { warnings } = await api.render('x', FLOW);
    expect(warnings).toEqual([expect.objectContaining({ code: 'PLUGIN_SKIPPED' })]);
  });
});

/** A manifest extension whose `load` never settles, or settles when `release` is called. */
function stuck(id: string): { manifest: unknown; load: () => Promise<unknown>; release(): void } {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const plugin: ExtensionPlugin = { id, postRender: () => undefined };
  return {
    manifest: { plugin: 'extension', id, entry: './index.js', export: 'plugin' },
    load: () => gate.then(() => ({ plugin })),
    release: () => release(),
  };
}

describe('the plugin queue under bad plugins (D167)', () => {
  it('renders without a registration that never finishes, after the time limit', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {};
    const api = createMermaid();
    connectPluginQueue(api, scope, { timeLimitMs: 30 });
    scope.mermaidPlugins!.push(stuck('never'), textDiagram('fine', 'fine'));
    const r = await api.render('f', 'fine ok');
    expect(r.svg).toContain('fine: ok');
    expect(r.warnings).toEqual([
      expect.objectContaining({ code: 'PLUGIN_SKIPPED', package: 'never' }),
    ]);
    expect(r.warnings[0]!.message).toMatch(/did not finish within 30 ms/);
    // Later renders do not wait again.
    const t = Date.now();
    expect((await api.render('g', FLOW)).warnings).toEqual([]);
    expect(Date.now() - t).toBeLessThan(30);
  });

  it('does not deadlock when a plugin load awaits a render', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {};
    const api = createMermaid();
    connectPluginQueue(api, scope, { timeLimitMs: 30 });
    const plugin: ExtensionPlugin = { id: 'waits', postRender: () => undefined };
    scope.mermaidPlugins!.push({
      manifest: { plugin: 'extension', id: 'waits', entry: './index.js', export: 'plugin' },
      load: async () => {
        await api.render('inner', FLOW);
        return { plugin };
      },
    });
    expect((await api.render('outer', FLOW)).svg).toContain('<svg');
  });

  it('registers a late finisher for the renders after it, with a fresh analysis', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {};
    const api = createMermaid();
    connectPluginQueue(api, scope, { timeLimitMs: 10 });
    const mark = marker('slow-mark');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let loaded!: () => void;
    const done = new Promise<void>((r) => (loaded = r));
    scope.mermaidPlugins!.push({
      ...mark,
      load: () => gate.then(mark.load).finally(() => setTimeout(loaded, 0)),
    });
    const text = 'flowchart LR\n  S --> T';
    expect((await api.render('a', text)).svg).not.toContain('slow-mark');
    release();
    await done;
    expect((await api.render('a', text)).svg).toContain('slow-mark');
  });

  it('skips an entry that throws when read, without breaking the queue', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {
      mermaidPlugins: [
        new Proxy(
          {},
          {
            get() {
              throw new Error('boom');
            },
            has() {
              throw new Error('boom');
            },
          }
        ),
        textDiagram('ok', 'ok'),
      ],
    };
    const api = createMermaid();
    expect(() => connectPluginQueue(api, scope)).not.toThrow();
    const r = await api.render('o', 'ok fine');
    expect(r.svg).toContain('ok: fine');
    expect(r.warnings).toEqual([expect.objectContaining({ code: 'PLUGIN_SKIPPED' })]);
  });

  it('reports a pushed duplicate as already discovered, even while the first registers', async () => {
    const scope: { mermaidPlugins?: unknown[] } = {};
    const api = createMermaid();
    connectPluginQueue(api, scope);
    const twice = { ...marker('twice'), package: 'twice-pkg' };
    scope.mermaidPlugins!.push(twice);
    scope.mermaidPlugins!.push(twice);
    const { warnings } = await api.render('d', FLOW);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ code: 'PLUGIN_SKIPPED' });
    expect(warnings[0]!.message).toMatch(/already discovered/);
  });

  it('registers a push made while the queue drains', async () => {
    const api = createMermaid();
    const scope: { mermaidPlugins?: unknown[] } = {};
    const early = {
      ...textDiagram('first', 'first'),
      get package() {
        scope.mermaidPlugins!.push(textDiagram('second', 'second'));
        return 'first-pkg';
      },
    };
    scope.mermaidPlugins = [early];
    connectPluginQueue(api, scope);
    expect((await api.render('s', 'second x')).svg).toContain('second: x');
  });
});

describe('the CDN entry (D163, D167)', () => {
  it('gives createMermaid() instances the plugin queue and cdnBase', async () => {
    const cdn = await import('./cdn.ts');
    const g = globalThis as { mermaidPlugins?: unknown[] };
    g.mermaidPlugins!.push({ ...textDiagram('cdnearly', 'cdnearly'), package: 'cdn-early' });
    const api = cdn.createMermaid();
    g.mermaidPlugins!.push({ ...textDiagram('cdnlate', 'cdnlate'), package: 'cdn-late' });
    expect((await api.render('e', 'cdnearly x')).svg).toContain('cdnearly: x');
    expect((await api.render('l', 'cdnlate y')).svg).toContain('cdnlate: y');
    try {
      api.initialize({ cdnBase: 'https://cdn.example/m/' });
      expect((await import('@mermaid-js/mermaid-base/internal')).cdnUrl('chunks/x.mjs')).toBe(
        'https://cdn.example/m/chunks/x.mjs'
      );
    } finally {
      api.initialize({ cdnBase: undefined });
    }
  });

  const here = new URL('./', import.meta.url).href;
  const chunk = async () =>
    (await import('@mermaid-js/mermaid-base/internal')).cdnUrl('chunks/x.mjs');

  it('sets globalThis.mermaid and keeps the base in the build, not on the page', async () => {
    const cdn = await import('./cdn.ts');
    expect((globalThis as { mermaid?: unknown }).mermaid).toBe(cdn.default);
    expect(Object.getOwnPropertySymbols(globalThis).map(String)).not.toContain(
      'Symbol(mermaid.cdnBase)'
    );
    expect(await chunk()).toBe(`${here}chunks/x.mjs`);
  });

  it('takes cdnBase from initialize(), dropping its query and hash', async () => {
    const cdn = await import('./cdn.ts');
    cdn.default.initialize({ cdnBase: 'https://cdn.example/npm/mermaid@13/dist?v=1#top' });
    expect(await chunk()).toBe('https://cdn.example/npm/mermaid@13/dist/chunks/x.mjs');
    // Only a present cdnBase key changes it.
    cdn.initialize({ theme: 'classic-dark' });
    expect(await chunk()).toBe('https://cdn.example/npm/mermaid@13/dist/chunks/x.mjs');
    cdn.initialize({ cdnBase: undefined });
    expect(await chunk()).toBe(`${here}chunks/x.mjs`);
  });

  it('resolves a relative cdnBase against document.baseURI', async () => {
    const cdn = await import('./cdn.ts');
    const g = globalThis as { document?: unknown };
    g.document = { baseURI: 'https://page.example/app/index.html' };
    try {
      cdn.initialize({ cdnBase: '../cdn/mermaid' });
      expect(await chunk()).toBe('https://page.example/cdn/mermaid/chunks/x.mjs');
    } finally {
      delete g.document;
      cdn.initialize({ cdnBase: undefined });
    }
  });

  it('ignores a cdnBase that is not a URL string, and takes a missing config', async () => {
    const cdn = await import('./cdn.ts');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(() => cdn.initialize({ cdnBase: 42 as never })).not.toThrow();
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/cdnBase ignored/));
      expect(await chunk()).toBe(`${here}chunks/x.mjs`);
      expect(() => cdn.initialize()).not.toThrow();
      expect(() => cdn.initialize(null as never)).not.toThrow();
    } finally {
      warn.mockRestore();
    }
  });

  it('warns once when cdnBase is not the directory mermaid was loaded from', async () => {
    // A fresh build copy: the warning is once per copy, and earlier tests used a mirror.
    vi.resetModules();
    const cdn = await import('./cdn.ts');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      cdn.initialize({ cdnBase: here });
      expect(warn).not.toHaveBeenCalled();
      cdn.initialize({ cdnBase: 'https://mirror.example/mermaid/dist/' });
      cdn.initialize({ cdnBase: 'https://mirror2.example/mermaid/dist/' });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]![0]).toMatch(/second copy.*Load mermaid itself from/s);
      // It still applies.
      expect(await chunk()).toBe('https://mirror2.example/mermaid/dist/chunks/x.mjs');
    } finally {
      warn.mockRestore();
      cdn.initialize({ cdnBase: undefined });
    }
  });

  it('defaults startOnLoad to true, survives initialize({ theme }), and disables on startOnLoad: false (D913)', async () => {
    const g = globalThis as {
      window?: unknown;
      document?: unknown;
      mermaid?: unknown;
      mermaidPlugins?: unknown;
    };
    const prevMermaid = g.mermaid;
    const prevPlugins = g.mermaidPlugins;
    delete g.mermaid;
    delete g.mermaidPlugins;
    const added: { type: string; fn: () => void }[] = [];
    const removed: { type: string; fn: () => void }[] = [];
    const queries: string[] = [];
    g.document = { readyState: 'loading', querySelectorAll: (q: string) => (queries.push(q), []) };
    g.window = {
      addEventListener: (type: string, fn: () => void) => void added.push({ type, fn }),
      removeEventListener: (type: string, fn: () => void) => void removed.push({ type, fn }),
    };
    try {
      vi.resetModules();
      const cdn = await import('./cdn.ts');
      expect(cdn.default.startOnLoad).toBe(true);
      expect(added).toHaveLength(1);
      expect(added[0]!.type).toBe('load');

      // Calling initialize({ theme }) without startOnLoad keeps CDN auto-rendering on.
      cdn.initialize({ theme: 'dark' });
      expect(cdn.default.startOnLoad).toBe(true);
      expect(removed).toEqual([]);
      added[0]!.fn();
      expect(queries).toEqual(['.mermaid']);

      // Explicit startOnLoad: false disables it and removes the load listener.
      cdn.initialize({ startOnLoad: false });
      expect(cdn.default.startOnLoad).toBe(false);
      expect(removed).toEqual(added);
      cdn.contentLoaded();
      expect(queries).toEqual(['.mermaid']);
    } finally {
      delete g.window;
      delete g.document;
      g.mermaid = prevMermaid;
      g.mermaidPlugins = prevPlugins;
    }
  });

  it('a second build copy keeps off globalThis.mermaid, the queue and the startOnLoad run', async () => {
    await import('./cdn.ts');
    const g = globalThis as { window?: unknown; mermaid?: unknown };
    // The copy that owns the page (earlier tests may have loaded more copies since).
    const owner = g.mermaid;
    const added: unknown[] = [];
    const removed: unknown[] = [];
    g.window = {
      addEventListener: (_t: string, fn: unknown) => void added.push(fn),
      removeEventListener: (_t: string, fn: unknown) => void removed.push(fn),
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      vi.resetModules();
      const second = await import('./cdn.ts');
      expect(second.default).not.toBe(owner);
      expect(g.mermaid).toBe(owner);
      expect(second.default.startOnLoad).toBe(false);
      // Automatic rendering stays disabled on the duplicate copy even if initialize/startOnLoad opts in.
      second.initialize({ startOnLoad: true });
      second.default.startOnLoad = true;
      expect(second.default.startOnLoad).toBe(false);
      expect(added).toEqual([]);
      expect(removed).toEqual([]);
      // Explicit render() still works on the duplicate copy.
      expect((await second.render('dup', FLOW)).svg).toContain('<svg');
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/two copies of mermaid/));
    } finally {
      warn.mockRestore();
      delete g.window;
    }
  });

  it('starts cleanly when globalThis.mermaid is null before CDN load', async () => {
    const g = globalThis as { mermaid?: unknown; mermaidPlugins?: unknown };
    const prevMermaid = g.mermaid;
    const prevPlugins = g.mermaidPlugins;
    g.mermaid = null;
    delete g.mermaidPlugins;
    try {
      vi.resetModules();
      const cdn = await import('./cdn.ts');
      expect(g.mermaid).toBe(cdn.default);
      expect(cdn.default.startOnLoad).toBe(true);
    } finally {
      g.mermaid = prevMermaid;
      g.mermaidPlugins = prevPlugins;
    }
  });
});

describe('src/cdn-iife.ts (D912)', () => {
  it('sets globalThis.mermaid, keeps startOnLoad on across initialize({ theme }), and connects the queue (D913)', async () => {
    const g = globalThis as {
      window?: unknown;
      document?: unknown;
      mermaid?: unknown;
      mermaidPlugins?: unknown[];
    };
    const prevMermaid = g.mermaid;
    const prevPlugins = g.mermaidPlugins;
    delete g.mermaid;
    g.mermaidPlugins = [textDiagram('iife-early', 'iife-early')];
    const added: { type: string; fn: () => void }[] = [];
    const removed: { type: string; fn: () => void }[] = [];
    const queries: string[] = [];
    g.document = { readyState: 'loading', querySelectorAll: (q: string) => (queries.push(q), []) };
    g.window = {
      addEventListener: (type: string, fn: () => void) => void added.push({ type, fn }),
      removeEventListener: (type: string, fn: () => void) => void removed.push({ type, fn }),
    };
    try {
      vi.resetModules();
      await import('./cdn-iife.ts');
      const api = g.mermaid as ReturnType<typeof createMermaid>;
      expect(api).toBeDefined();
      expect(api.startOnLoad).toBe(true);
      expect(added).toHaveLength(1);
      expect(added[0]!.type).toBe('load');

      api.initialize({ theme: 'dark' });
      expect(api.startOnLoad).toBe(true);
      added[0]!.fn();
      expect(queries).toEqual(['.mermaid']);

      api.initialize({ startOnLoad: false });
      expect(api.startOnLoad).toBe(false);
      expect(removed).toEqual(added);

      expect((await api.render('i', 'iife-early hello')).svg).toContain('iife-early: hello');
    } finally {
      delete g.window;
      delete g.document;
      g.mermaid = prevMermaid;
      g.mermaidPlugins = prevPlugins;
    }
  });

  it('a second copy keeps off globalThis.mermaid, the queue and the startOnLoad run', async () => {
    const g = globalThis as { window?: unknown; mermaid?: unknown; mermaidPlugins?: unknown };
    const prevMermaid = g.mermaid;
    const prevPlugins = g.mermaidPlugins;
    delete g.mermaid;
    delete g.mermaidPlugins;
    const added: unknown[] = [];
    const removed: unknown[] = [];
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      vi.resetModules();
      await import('./cdn-iife.ts');
      const owner = g.mermaid;
      g.window = {
        addEventListener: (_t: string, fn: unknown) => void added.push(fn),
        removeEventListener: (_t: string, fn: unknown) => void removed.push(fn),
      };
      vi.resetModules();
      await import('./cdn-iife.ts');
      expect(g.mermaid).toBe(owner);
      expect(added).toEqual([]);
      expect(removed).toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/two copies of mermaid/));
    } finally {
      warn.mockRestore();
      delete g.window;
      g.mermaid = prevMermaid;
      g.mermaidPlugins = prevPlugins;
    }
  });
});
