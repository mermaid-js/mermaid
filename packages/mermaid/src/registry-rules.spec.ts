/**
 * Registry rules (D166, D588, R-PLUG-6): detection order first-party → discovered (the CDN
 * queue's, in the order handed over) → explicit (call order); first-party types win;
 * `replace: true` is the only way to take over a first-party id.
 */
import { describe, expect, it } from 'vitest';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { layered, type LayoutEngine } from '@mermaid-js/core/layout';
import { addDiscovered, Registry, type DiscoveredPlugin } from '@mermaid-js/mermaid-base/internal';
import { createMermaid, type MermaidPlugin, type LazyDiagram } from './index.ts';
import { createMermaid as createSlim } from './slim.ts';

const FLOW = 'flowchart LR\n  A --> B\n';

/** A tiny third-party diagram matching text that starts with `keyword`; it draws `label`. */
function textDiagram(id: string, keyword: string, label = id): LazyDiagram {
  return {
    id,
    detector: (text: string) => text.trimStart().startsWith(keyword),
    loader: async () => ({
      id,
      layoutKind: 'custom' as const,
      detector: () => true,
      parse: (text: string) => ({
        model: text.trim(),
        ast: { id, type: 'Text', range: { start: 0, end: text.length } },
        diagnostics: [],
        symbols: [],
        statements: [],
      }),
      render: (model: unknown, _l: unknown, _ctx: unknown, w: SvgWriter) => {
        w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 20] });
        w.open('text');
        w.text(`${label}: ${String(model)}`);
        w.close();
        w.close();
      },
    }),
  };
}

describe('explicit registration of a first-party id', () => {
  it('throws TypeError without replace', async () => {
    const m = createMermaid();
    await expect(m.registerPlugins([textDiagram('flowchart', 'flowchart')])).rejects.toThrow(
      TypeError
    );
    await expect(m.registerPlugins([textDiagram('pie', 'pie')])).rejects.toThrow(/first-party/);
    expect(m.detectType(FLOW)).toBe('flowchart-v2');
  });
});

const found = (pkg: string, plugin: MermaidPlugin): DiscoveredPlugin => ({
  kind: 'plugin',
  package: pkg,
  plugin,
});

const tick = () => new Promise((r) => setTimeout(r, 0));

/** An extension by manifest, whose entry `load` gives. */
const extensionByManifest = (id: string, load: () => Promise<unknown>): MermaidPlugin => ({
  manifest: { plugin: 'extension', id, entry: './index.js' },
  load,
});

describe('detection order (D166, D588)', () => {
  it('runs first-party, then discovered as handed over, then explicit in call order', async () => {
    const m = createMermaid();
    await m.registerPlugins([textDiagram('late', 'zeta'), textDiagram('omega', 'omega')]);
    await addDiscovered(m, [
      found('b-zeta', textDiagram('bzeta', 'zeta')),
      found('a-zeta', textDiagram('azeta', 'zeta')),
      // Matches everything: it still loses to every first-party type.
      found('a-catch-all', { ...textDiagram('catchall', ''), detector: () => true }),
    ]);
    expect(m.detectType(FLOW)).toBe('flowchart-v2');
    expect(m.detectType('sequenceDiagram\n A->>B: hi')).toBe('sequence');
    expect(m.detectType('pie\n "a": 1')).toBe('pie');
    // The first one handed over, not the first by package name.
    expect(m.detectType('zeta 1')).toBe('bzeta');
    expect(m.detectType('omega 1')).toBe('catchall');
    expect((await m.render('z', 'zeta 1')).svg).toContain('bzeta: zeta 1');
  });

  it('keeps the order of the calls when an earlier call registers after a later one', async () => {
    const m = createMermaid();
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    // The diagram of the first call waits for the slow extension entry before it.
    const first = addDiscovered(m, [
      found(
        'pkg-slow',
        extensionByManifest('slow', async () => {
          await gate;
          return { default: { id: 'slow', postRender: () => undefined } };
        })
      ),
      found('pkg-z', textDiagram('one', 'both', 'first')),
    ]);
    expect(await addDiscovered(m, [found('pkg-a', textDiagram('two', 'both', 'second'))])).toEqual(
      []
    );
    expect(m.detectType('both sides')).toBe('two');
    open();
    expect(await first).toEqual([]);
    expect(m.detectType('both sides')).toBe('one');
    expect((await m.render('d', 'both sides')).svg).toContain('first: both sides');
  });

  it('lets an explicit registration of a discovered id win', async () => {
    const m = createMermaid();
    await addDiscovered(m, [found('pkg-hello', textDiagram('hello', 'hello', 'discovered'))]);
    expect((await m.render('h', 'hello')).svg).toContain('discovered: hello');
    await m.registerPlugins([textDiagram('hello', 'hello', 'explicit')]);
    expect((await m.render('h', 'hello')).svg).toContain('explicit: hello');
  });

  it('loads a lazy diagram plugin that has its own layout method (#682)', async () => {
    const withLayout = (id: string): LazyDiagram => {
      const lazy = textDiagram(id, id);
      return {
        ...lazy,
        loader: async () => ({ ...(await lazy.loader()), layout: (model: unknown) => model }),
      };
    };
    const m = createMermaid();
    await m.registerPlugins([withLayout('own')]);
    expect((await m.render('o', 'own')).svg).toContain('own: own');
    // The manifest path of package discovery reaches the same loader.
    const plugin = await withLayout('pkg').loader();
    await addDiscovered(m, [
      found('pkg-own', {
        manifest: { plugin: 'diagram', id: 'pkg', entry: './index.js', export: 'p' },
        detector: (text: string) => text.trimStart().startsWith('pkg'),
        load: async () => ({ p: plugin }),
      } as MermaidPlugin),
    ]);
    expect((await m.render('p', 'pkg')).svg).toContain('pkg: pkg');
  });

  it('leaves an id to the first one handed over, whatever the package names', async () => {
    const m = createMermaid();
    await addDiscovered(m, [found('pkg-b', textDiagram('same', 'same', 'b'))]);
    expect((await m.render('s', 'same')).svg).toContain('b: same');
    const warnings = await addDiscovered(m, [found('pkg-a', textDiagram('same', 'same', 'a'))]);
    expect(warnings.map((w) => [w.code, (w as { package?: string }).package])).toEqual([
      ['PLUGIN_SKIPPED', 'pkg-a'],
    ]);
    expect(warnings[0]!.message).toContain('"pkg-b"');
    expect((await m.render('s', 'same')).svg).toContain('b: same');
  });
});

describe('collisions (D166)', () => {
  it('skips a discovered first-party id or type with one warning naming the package', async () => {
    const m = createMermaid();
    const warnings = await addDiscovered(m, [
      found('fake-flowchart', textDiagram('flowchart', 'flowchart', 'fake')),
      found('fake-pie', textDiagram('pie', 'pie', 'fake')),
      found('fake-v2', textDiagram('flowchart-v2', 'graph', 'fake')),
    ]);
    expect(warnings.map((w) => [w.code, (w as { package?: string }).package])).toEqual([
      ['PLUGIN_SKIPPED', 'fake-flowchart'],
      ['PLUGIN_SKIPPED', 'fake-pie'],
      ['PLUGIN_SKIPPED', 'fake-v2'],
    ]);
    expect(warnings[0]!.message).toContain('"fake-flowchart"');
    expect(warnings[0]!.message).toContain('first-party');
    const r = await m.render('f', FLOW);
    expect(r.diagramType).toBe('flowchart-v2');
    expect(r.svg).not.toContain('fake');
    // The warnings reach the next render once.
    expect(r.warnings.filter((w) => w.code === 'PLUGIN_SKIPPED')).toHaveLength(3);
    expect((await m.render('f', FLOW)).warnings).toEqual([]);
  });

  it('skips the later package of two with one id, and a bad entry, never throwing', async () => {
    const m = createMermaid();
    const warnings = await addDiscovered(m, [
      found('pkg-b', textDiagram('dup', 'dup', 'b')),
      found('pkg-a', textDiagram('dup', 'dup', 'a')),
      found('pkg-bad', { manifest: { plugin: 'nope', id: 'bad' }, load: async () => ({}) }),
      found('pkg-throws', {
        manifest: { plugin: 'extension', id: 'boom' },
        load: () => Promise.reject(new Error('entry failed')),
      }),
      { kind: 'plugin', package: '', plugin: textDiagram('anon', 'anon') },
    ]);
    expect(warnings.map((w) => (w as { package?: string }).package)).toEqual([
      'pkg-a',
      'pkg-bad',
      'pkg-throws',
      '(unnamed)',
    ]);
    expect(warnings[0]!.message).toContain('"pkg-b"');
    expect(warnings[2]!.message).toContain('entry failed');
    expect((await m.render('d', 'dup')).svg).toContain('b: dup');
  });

  it('replace: true takes over a first-party id, in its first-party slot', async () => {
    const m = createMermaid();
    await m.registerPlugins(
      [
        {
          ...textDiagram('sequence', 'sequenceDiagram', 'mine'),
          detector: (t: string) => /^\s*sequenceDiagram/.test(t),
        },
      ],
      { replace: true }
    );
    const r = await m.render('s', 'sequenceDiagram\n A->>B: hi');
    expect(r.diagramType).toBe('sequence');
    expect(r.svg).toContain('mine: sequenceDiagram');
    expect(m.detectType(FLOW)).toBe('flowchart-v2');
    expect((await m.render('f', FLOW)).svg).not.toContain('mine');
  });
});

describe('discovered extensions and layouts', () => {
  it('activates a discovered extension', async () => {
    const m = createMermaid();
    await addDiscovered(m, [
      found('pkg-ext', {
        id: 'marker',
        postRender: (_tree, ctx) => ctx.warn({ code: 'MARKER', message: 'ran' }),
      }),
    ]);
    expect((await m.render('f', FLOW)).warnings.map((w) => w.code)).toEqual(['MARKER']);
  });

  it('registers layout names lazily; elk takes over its alias, layered stays first-party', async () => {
    const m = createMermaid();
    const loads: string[] = [];
    const engine = (name: string) => async (): Promise<LayoutEngine> => {
      loads.push(name);
      return layered;
    };
    const warnings = await addDiscovered(m, [
      { kind: 'layout', package: 'pkg-z-elk', names: ['elk', 'elk.stress'], loader: engine('z') },
      { kind: 'layout', package: 'pkg-a-elk', names: ['elk', 'dagre'], loader: engine('a') },
      { kind: 'layout', package: 'pkg-layered', names: ['layered'], loader: engine('x') },
    ]);
    // Only the offending names are skipped: pkg-z-elk, handed over first, keeps both of its names.
    expect(warnings.map((w) => [(w as { package?: string }).package, w.message])).toEqual([
      ['pkg-a-elk', expect.stringContaining('layout "elk" belongs to "pkg-z-elk"')],
      ['pkg-a-elk', expect.stringContaining('"dagre" is a first-party layout')],
      ['pkg-layered', expect.stringContaining('"layered" is a first-party layout')],
    ]);
    expect(m.supportsFormat('flowchart', 'svg')).toBe(true);
    expect(loads).toEqual([]);
    await m.render('e', '---\nconfig:\n  layout: elk\n---\n' + FLOW);
    expect(loads).toEqual(['z']);
    m.registerLayoutLoaders([{ name: 'elk', loader: engine('explicit') }]);
    await m.render('e', '---\nconfig:\n  layout: elk\n---\n' + FLOW);
    expect(loads).toEqual(['z', 'explicit']);
    await m.render('e', '---\nconfig:\n  layout: elk.stress\n---\n' + FLOW);
    expect(loads).toEqual(['z', 'explicit', 'z']);
  });
});

describe('review fixes', () => {
  it('replace: true fills a first-party type with no package (pie, classDiagram)', async () => {
    const m = createMermaid();
    await expect(m.registerPlugins([textDiagram('gantt', 'gantt')])).rejects.toThrow(
      /first-party diagram id or type; pass \{ replace: true \}/
    );
    await m.registerPlugins(
      [
        textDiagram('pie', 'pie', 'community pie'),
        textDiagram('classDiagram', 'classDiagram', 'c'),
      ],
      { replace: true }
    );
    const pie = await m.render('p', 'pie\n "a": 1');
    expect(pie.diagramType).toBe('pie');
    expect(pie.svg).toContain('community pie: pie');
    expect(m.detectType('classDiagram\n A')).toBe('classDiagram');
    expect((await m.render('c', 'classDiagram\n A')).svg).toContain('c: classDiagram');
    expect((await m.render('f', FLOW)).diagramType).toBe('flowchart-v2');
  });

  it('mermaid/slim enforces first-party names on v12 types, filled slots, and discovered plugins (D925)', async () => {
    const m = createSlim();
    // v12 type name (not a plugin id) still refuses without { replace: true }.
    await expect(m.registerPlugins([textDiagram('classDiagram', 'classDiagram')])).rejects.toThrow(
      TypeError
    );
    // Filling an unloaded first-party slot succeeds once; registering again refuses without replace.
    await m.registerPlugins([textDiagram('class', 'classDiagram')]);
    await expect(m.registerPlugins([textDiagram('class', 'classDiagram')])).rejects.toThrow(
      TypeError
    );
    // Discovered plugins can never claim a first-party id, even when unloaded.
    const warnings = await addDiscovered(m, [found('fake-sequence', textDiagram('sequence', 's'))]);
    expect(warnings.map((w) => w.code)).toEqual(['PLUGIN_SKIPPED']);
  });

  it('takes several entries from one package, in the order of the list', async () => {
    const log: string[] = [];
    const entries: DiscoveredPlugin[] = [
      found('multi', textDiagram('twin-b', 'twin', 'b')),
      found('multi', textDiagram('twin-a', 'twin', 'a')),
      found('multi', { id: 'multi-ext', postRender: () => void log.push('ext') }),
      { kind: 'layout', package: 'multi', names: ['multi-layout'], loader: async () => layered },
    ];
    const svgs: string[] = [];
    for (const list of [entries, [...entries].reverse()]) {
      const m = createMermaid();
      expect(await addDiscovered(m, list)).toEqual([]);
      svgs.push((await m.render('t', 'twin')).svg);
    }
    expect(svgs[0]).toContain('b: twin');
    expect(svgs[1]).toContain('a: twin');
    expect(log).toEqual(['ext', 'ext']);
    const m = createMermaid();
    const again = await addDiscovered(m, [entries[0]!, entries[0]!]);
    expect(again.map((w) => w.message)).toEqual([expect.stringContaining('already discovered')]);
  });

  it('tells the package an earlier call displaces when it registers after a later one', async () => {
    const m = createMermaid();
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const first = addDiscovered(m, [
      found(
        'pkg-z',
        extensionByManifest('ext', async () => {
          await gate;
          return { default: { id: 'ext', postRender: () => undefined } };
        })
      ),
      { kind: 'layout', package: 'pkg-z', names: ['elk'], loader: async () => layered },
    ]);
    const second = await addDiscovered(m, [
      found('pkg-a', { id: 'ext', postRender: () => undefined }),
      { kind: 'layout', package: 'pkg-a', names: ['elk'], loader: async () => layered },
    ]);
    expect(second).toEqual([]);
    open();
    expect((await first).map((w) => [(w as { package?: string }).package, w.message])).toEqual([
      ['pkg-a', expect.stringContaining('extension "ext" belongs to "pkg-z"')],
      ['pkg-a', expect.stringContaining('layout "elk" belongs to "pkg-z"')],
    ]);
  });

  it('keeps queued warnings when a draw fails, for the next one that succeeds', async () => {
    const m = createMermaid();
    await addDiscovered(m, [found('fake', textDiagram('flowchart', 'flowchart'))]);
    expect(() => m.renderSync(FLOW)).toThrow(/Not loaded/);
    const r = await m.render('f', FLOW);
    expect(r.warnings.map((w) => w.code)).toEqual(['PLUGIN_SKIPPED']);
  });

  it('runs extension hooks discovered-first, as handed over, whenever they arrive', async () => {
    const log: string[] = [];
    const ext = (id: string) => ({ id, postRender: () => void log.push(id) });
    const m = createMermaid();
    await m.registerPlugins([ext('explicit')]);
    await addDiscovered(m, [found('pkg-z', ext('z')), found('pkg-a', ext('a'))]);
    await m.render('f', FLOW);
    expect(log).toEqual(['z', 'a', 'explicit']);
  });

  it('drops a layout engine whose loader was replaced while it loaded; loads a name once', async () => {
    const m = createMermaid();
    const used: string[] = [];
    const calls: string[] = [];
    const engine =
      (name: string): LayoutEngine =>
      (graph, ctx) => {
        used.push(name);
        return layered(graph, ctx);
      };
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await addDiscovered(m, [
      {
        kind: 'layout',
        package: 'slow-elk',
        names: ['elk'],
        loader: async () => {
          calls.push('slow');
          await gate;
          return engine('stale');
        },
      },
    ]);
    const first = Promise.all([m.preload({ layouts: ['elk'] }), m.preload({ layouts: ['elk'] })]);
    await Promise.resolve();
    expect(calls).toEqual(['slow']);
    m.registerLayoutLoaders([{ name: 'elk', loader: async () => engine('explicit') }]);
    release();
    await first;
    await m.render('e', '---\nconfig:\n  layout: elk\n---\n' + FLOW);
    expect(used).toEqual(['explicit']);
  });

  it('sync calls do not wait for a registration in flight (await preload first)', async () => {
    const m = createMermaid();
    void addDiscovered(m, [found('pkg-late', textDiagram('late', 'late'))]);
    expect(() => m.detectType('late')).toThrow(/No diagram type/);
    expect(m.supportsFormat('late', 'svg')).toBe(false);
    await m.preload({});
    expect(m.detectType('late')).toBe('late');
  });
});

describe('integration review fixes (#218)', () => {
  const warns = (id: string, code: string) => ({
    id,
    postRender: (_t: unknown, ctx: { warn: (w: { code: string; message: string }) => void }) =>
      ctx.warn({ code, message: id }),
  });

  it('renders after the limit when an extension entry stalls; it registers when it settles', async () => {
    const m = createMermaid();
    let settle!: (module: unknown) => void;
    const entry = new Promise((r) => (settle = r));
    void addDiscovered(
      m,
      [
        found(
          'pkg-stall',
          extensionByManifest('stall', () => entry)
        ),
        found('pkg-other', textDiagram('other', 'other')),
      ],
      { timeLimitMs: 30 }
    );
    const first = await m.render('f', FLOW);
    // One warning per package of the call that stalled.
    expect(first.warnings.map((w) => [w.code, (w as { package?: string }).package])).toEqual([
      ['PLUGIN_SKIPPED', 'pkg-stall'],
      ['PLUGIN_SKIPPED', 'pkg-other'],
    ]);
    expect(first.warnings[0]!.message).toMatch(/within 30 ms/);
    settle({ default: warns('stall', 'STALL_RAN') });
    await tick();
    expect((await m.render('g', FLOW)).warnings.map((w) => w.code)).toEqual(['STALL_RAN']);
  });

  it('loads the extension entries of one batch at once, not one after another', async () => {
    const m = createMermaid();
    const started: string[] = [];
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const slow = (id: string) =>
      extensionByManifest(id, async () => {
        started.push(id);
        await gate;
        return { default: warns(id, id.toUpperCase()) };
      });
    const adding = addDiscovered(m, [
      found('pkg-c', slow('c')),
      found('pkg-a', slow('a')),
      found('pkg-b', slow('b')),
    ]);
    await tick();
    expect(started.sort()).toEqual(['a', 'b', 'c']);
    open();
    expect(await adding).toEqual([]);
    // Hook order is the order of the list, whichever entry loaded first.
    expect((await m.render('f', FLOW)).warnings.map((w) => w.code)).toEqual(['C', 'A', 'B']);
  });

  it('lets an explicit id beat a discovered one silently, for every kind, never loading it', async () => {
    const m = createMermaid();
    const loads: string[] = [];
    await m.registerPlugins([warns('ext', 'EXPLICIT'), textDiagram('box', 'box', 'mine')]);
    m.registerLayoutLoaders([{ name: 'elk', loader: async () => layered }]);
    const warnings = await addDiscovered(m, [
      found(
        'pkg-ext',
        extensionByManifest('ext', async () => {
          loads.push('ext');
          return { default: warns('ext', 'DISCOVERED') };
        })
      ),
      found('pkg-ext2', warns('ext', 'DISCOVERED2')),
      found('pkg-box', {
        ...textDiagram('box', 'box', 'discovered'),
        loader: async () => {
          loads.push('box');
          return (await textDiagram('box', 'box', 'discovered').loader()) as never;
        },
      }),
      {
        kind: 'layout',
        package: 'pkg-elk',
        names: ['elk'],
        loader: async () => {
          loads.push('elk');
          return layered;
        },
      },
    ]);
    expect(warnings).toEqual([]);
    await m.preload({ layouts: ['elk'] });
    const r = await m.render('b', 'box x');
    expect(r.svg).toContain('mine: box x');
    expect(r.warnings.map((w) => w.code)).toEqual(['EXPLICIT']);
    expect(loads).toEqual([]);
  });
});

// A type can draw fewer formats than the package that serves it: the row's own `formats` (a
// manifest's `typeOptions` entry) bound the plugin's, and a row without ascii loads no text hook.
describe('a first-party row with fewer formats than its plugin', () => {
  const rows = [
    { type: 'wide', pattern: /^wide/, id: 'pkg', formats: ['svg', 'ascii'] },
    { type: 'narrow', pattern: /^narrow/, id: 'pkg', formats: ['svg'] },
  ];

  it('answers formats and loadAscii by type', async () => {
    const registry = new Registry(rows.map((r) => ({ ...r, loadAscii: async () => () => 'text' })));
    expect(registry.formats('wide')).toEqual(['svg', 'ascii']);
    expect(registry.formats('narrow')).toEqual(['svg']);
    expect(registry.formats('pkg')).toEqual(['svg', 'ascii']);
    expect(await registry.loadAscii('narrow')).toBeUndefined();
  });
});
