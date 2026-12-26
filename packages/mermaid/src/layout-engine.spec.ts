/**
 * Engine selection by plugin (D282, D284, D285): a diagram plugin's `layoutEngine` names the
 * engine it lays out with when no config layer sets `layout`, and aliases for v12's names.
 * `tree` is a first-party engine `mermaid` loads lazily, and only plugins that declare it reach it.
 * `compass` is lazy too, and any graph type reaches it by name (D502).
 * `swimlane` is loaded lazily too, but any graph diagram may select it (D535).
 */
import { layered, type LayoutGraph, type LayoutModel } from '@mermaid-js/core/layout';
import { compass } from '@mermaid-js/core/layout/compass';
import { swimlane } from '@mermaid-js/core/layout/swimlane';
import { tree } from '@mermaid-js/core/layout/tree';
import type { DiagramPlugin, RenderContext } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { addDiscovered } from '@mermaid-js/mermaid-base/internal';
import { describe, expect, it } from 'vitest';
import { createMermaid, NotLoadedError, type MermaidError } from './index.ts';
import { createMermaid as createSlim } from './slim.ts';

const EDGES = ['r>a', 'r>b', 'r>c', 'a>d'];

/** The graph the test plugin lays out: `source>target` lines under its header. */
function graphOf(edges: readonly string[]): LayoutGraph {
  const ids = [...new Set(edges.flatMap((e) => e.split('>')))];
  return {
    direction: 'TB',
    nodes: ids.map((id) => ({ id, width: 40, height: 20 })),
    edges: edges.map((e, i) => {
      const [source, target] = e.split('>') as [string, string];
      return { id: `e${i}`, source, target, minLen: 1 };
    }),
    groups: [],
    spacing: { node: 10, rank: 30, edge: 10 },
  };
}

/** What the test plugin draws: the laid-out node boxes, as text. */
const drawn = (m: LayoutModel): string => JSON.stringify([...m.nodes]);

/** A graph diagram `probe` that draws its layout as text, with the given `layoutEngine`. */
function probe(layoutEngine?: DiagramPlugin['layoutEngine']): DiagramPlugin<string[], LayoutModel> {
  return {
    id: 'probe',
    layoutKind: 'graph',
    ...(layoutEngine ? { layoutEngine } : {}),
    detector: (text) => /^\s*probe/.test(text),
    parse: (text) => ({
      model: text
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /^\w+>\w+$/.test(l)),
      ast: { id: 'probe', type: 'Probe', range: { start: 0, end: text.length } },
      diagnostics: [],
      symbols: [],
      statements: [],
    }),
    layout: (model, ctx) => ctx.layout(graphOf(model)),
    render: (_model, layout, _ctx, w: SvgWriter) => {
      w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 10] });
      w.open('desc');
      w.text(drawn(layout));
      w.close();
      w.close();
    },
  };
}

const MINDMAP_LIKE = {
  default: 'tree',
  aliases: { 'cose-bilkent': 'tree' },
} as const;
const TEXT = `probe\n${EDGES.join('\n')}\n`;
const withLayout = (name: string) => `---\nconfig:\n  layout: ${name}\n---\n${TEXT}`;
const BY_TREE = drawn(tree(graphOf(EDGES)));
const BY_LAYERED = drawn(layered(graphOf(EDGES)));
const desc = (svg: string) => /<desc>(.*)<\/desc>/.exec(svg.replaceAll('&quot;', '"'))![1];

async function withProbe(layoutEngine?: DiagramPlugin['layoutEngine']) {
  const m = createMermaid();
  await m.registerPlugins([probe(layoutEngine)]);
  return m;
}

function thrown(f: () => unknown): MermaidError {
  try {
    f();
  } catch (e) {
    return e as MermaidError;
  }
  throw new Error('expected a throw');
}

describe('synchronous layout once a graph plugin is available (R-API-2, D173)', () => {
  it('keeps the built-in stand-in when a loader already owns the layered name', async () => {
    const m = createMermaid();
    m.registerLayoutLoaders([{ name: 'layered', loader: async () => tree }]);
    await m.registerPlugins([probe()]);
    const result = m.renderSync(TEXT, { placeholders: true });
    expect(result.warnings.map((w) => w.code)).toEqual(['PLACEHOLDER']);
    expect(desc(result.svg)).toBe(BY_LAYERED);
    await m.preload({ layouts: ['layered'] });
    expect(desc(m.renderSync(TEXT).svg)).toBe(BY_TREE);
    expect(desc(m.renderSync(withLayout('dagre')).svg)).toBe(BY_LAYERED);
  });

  it('can draw a lazy graph immediately after parse, without prepare', async () => {
    const m = createMermaid();
    const plugin = probe();
    await m.registerPlugins([
      { id: plugin.id, detector: plugin.detector, loader: async () => plugin },
    ]);
    await m.parse(TEXT);
    expect(desc(m.renderSync(TEXT).svg)).toBe(BY_LAYERED);
  });

  it('can draw an eager graph as soon as discovery settles', async () => {
    const m = createMermaid();
    await addDiscovered(m, [{ kind: 'plugin', package: 'pkg-probe', plugin: probe() }]);
    expect(desc(m.renderSync(TEXT).svg)).toBe(BY_LAYERED);
  });

  it('can draw an eager graph in an empty slim slot through its built-in detector (D925)', async () => {
    const m = createSlim();
    await m.registerPlugins([{ ...probe(), id: 'flowchart' }]);
    expect(desc(m.renderSync(TEXT.replace('probe', 'flowchart TD')).svg)).toBe(BY_LAYERED);
  });

  it('keeps an eager replacement when a previous slim slot finishes loading (D925)', async () => {
    const m = createSlim();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const id = 'flowchart';
    await m.registerPlugins([
      {
        id,
        loader: async () => {
          await gate;
          return { ...probe(MINDMAP_LIKE), id };
        },
      },
    ]);
    const loading = m.preload({ types: [id] });
    await m.registerPlugins([{ ...probe(), id }], { replace: true });
    release();
    await loading;
    expect(desc(m.renderSync(TEXT).svg)).toBe(BY_LAYERED);
  });
});

describe('a plugin’s layout engine (D284)', () => {
  it('lays out with the plugin’s default when no config layer sets `layout`', async () => {
    expect(BY_TREE).not.toBe(BY_LAYERED);
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', TEXT);
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('applies the plugin’s aliases before lookup, silently', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('cose-bilkent'));
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('honours a `layout` the user sets, in any config layer', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    for (const name of ['layered', 'dagre']) {
      const r = await m.render('p', withLayout(name));
      expect(r.warnings).toEqual([]);
      expect(desc(r.svg)).toBe(BY_LAYERED);
    }
    const directive = await m.render('p', `%%{init: {"layout": "layered"}}%%\n${TEXT}`);
    expect(desc(directive.svg)).toBe(BY_LAYERED);
    m.initialize({ layout: 'layered' });
    expect(desc((await m.render('p', TEXT)).svg)).toBe(BY_LAYERED);
  });

  it('draws an unknown name with the default and warns LAYOUT_UNKNOWN', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('nope'));
    expect(r.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(r.warnings[0]!.message).toContain('"nope"');
    expect(r.warnings[0]!.message).toContain('tree');
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('draws an ELK name with the default and warns ELK_NOT_INSTALLED without the plugin (D282)', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('elk.stress'));
    expect(r.warnings.map((w) => w.code)).toEqual(['ELK_NOT_INSTALLED']);
    expect(r.warnings[0]!.message).toContain('tree');
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('draws tidy-tree with the default and warns TIDY_TREE_NOT_INSTALLED without the plugin (D888)', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('tidy-tree'));
    expect(r.warnings.map((w) => w.code)).toEqual(['TIDY_TREE_NOT_INSTALLED']);
    expect(r.warnings[0]!.message).toContain('@mermaid-js/layout-tidy-tree');
    expect(r.warnings[0]!.message).toContain('tree');
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('draws grid with the default and warns GRID_NOT_INSTALLED without the plugin (#1711)', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const r = await m.render('p', withLayout('grid'));
    expect(r.warnings.map((w) => w.code)).toEqual(['GRID_NOT_INSTALLED']);
    expect(r.warnings[0]!.message).toContain('@mermaid-js/layout-grid');
    expect(r.warnings[0]!.message).toContain('tree');
    expect(desc(r.svg)).toBe(BY_TREE);
  });

  it('throws NotLoadedError naming `tree` from renderSync before prepare()', async () => {
    const m = await withProbe(MINDMAP_LIKE);
    const e = thrown(() => m.renderSync(TEXT));
    expect(e).toBeInstanceOf(NotLoadedError);
    expect((e as NotLoadedError).missing).toEqual([{ kind: 'layout', name: 'tree' }]);
    // The stand-in for an unknown name is the default, so it is the one missing.
    const unknown = thrown(() => m.renderSync(withLayout('nope')));
    expect((unknown as NotLoadedError).missing).toEqual([{ kind: 'layout', name: 'tree' }]);
    await m.prepare(TEXT);
    expect(desc(m.renderSync(TEXT).svg)).toBe(BY_TREE);
  });

  it('keeps `tree` from plugins that do not declare it (D285)', async () => {
    const m = await withProbe();
    await m.prepare(TEXT);
    expect(desc(m.renderSync(TEXT).svg)).toBe(BY_LAYERED);
    const r = await m.render('p', withLayout('tree'));
    expect(r.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(r.warnings[0]!.message).toContain('built-in layered engine');
    expect(desc(r.svg)).toBe(BY_LAYERED);
    // Also once another plugin has loaded it.
    const both = createMermaid();
    await both.registerPlugins([
      probe(),
      { ...probe(MINDMAP_LIKE), id: 'other', detector: (t) => /^\s*other/.test(t) },
    ]);
    await both.render('o', TEXT.replace('probe', 'other'));
    expect(desc((await both.render('p', withLayout('tree'))).svg)).toBe(BY_LAYERED);
  });

  it('lets any graph type select `compass` by name, while `tree` stays gated (D502)', async () => {
    const BY_COMPASS = drawn(compass(graphOf(EDGES)));
    expect(BY_COMPASS).not.toBe(BY_LAYERED);
    const m = await withProbe();
    const r = await m.render('p', withLayout('compass'));
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_COMPASS);
    // prepare() loads it for renderSync, as for a default.
    const sync = await withProbe();
    expect(() => sync.renderSync(withLayout('compass'))).toThrow(NotLoadedError);
    await sync.prepare(withLayout('compass'));
    expect(desc(sync.renderSync(withLayout('compass')).svg)).toBe(BY_COMPASS);
    const gated = await m.render('p', withLayout('tree'));
    expect(gated.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(desc(gated.svg)).toBe(BY_LAYERED);
  });

  it('lets a registered `tree` loader replace the first-party one, for every plugin', async () => {
    const m = await withProbe();
    m.registerLayoutLoaders([{ name: 'tree', loader: () => Promise.resolve(tree) }]);
    const r = await m.render('p', withLayout('tree'));
    expect(r.warnings).toEqual([]);
    expect(desc(r.svg)).toBe(BY_TREE);
  });
});

describe('the swimlane engine, a peer of layered (D535)', () => {
  const BY_SWIMLANE = drawn(swimlane(graphOf(EDGES)));

  it('is selected by `layout: swimlane` on a plugin that does not declare it, once loaded', async () => {
    expect(BY_SWIMLANE).not.toBe(BY_LAYERED);
    const m = await withProbe();
    const e = thrown(() => m.renderSync(withLayout('swimlane')));
    expect((e as NotLoadedError).missing).toEqual([{ kind: 'layout', name: 'swimlane' }]);
    const r = await m.render('p', withLayout('swimlane'));
    // D862: the probe declares no lane part, so the engine places it and lanes are not drawn.
    expect(r.warnings.map((w) => w.code)).toEqual(['SWIMLANE_LANES_NOT_DRAWN']);
    expect(desc(r.svg)).toBe(BY_SWIMLANE);
    expect(desc(m.renderSync(withLayout('swimlane')).svg)).toBe(BY_SWIMLANE);
  });

  it('warns that lanes are not drawn for a plugin whose own lane part mermaid ignores (D862, #651)', async () => {
    const m = createMermaid();
    const lanes = new Map([['swimlane', 'probeLanes']]) as ReadonlyMap<string, string>;
    await m.registerPlugins([{ ...probe(), layoutParts: lanes }]);
    const r = await m.render('p', withLayout('swimlane'));
    expect(r.warnings.map((w) => w.code)).toEqual(['SWIMLANE_LANES_NOT_DRAWN']);
  });

  it('lays out a plain flowchart with `layout: swimlane`, while `tree` stays gated', async () => {
    const flow = (layout: string) =>
      `---\nconfig:\n  layout: ${layout}\n---\nflowchart TD\n  subgraph Sales\n    A --> B\n  end\n  B --> C\n`;
    const m = createMermaid();
    const r = await m.render('f', flow('swimlane'));
    expect(r.warnings).toEqual([]);
    const byLayered = await m.render('f', flow('layered'));
    expect(r.svg).not.toBe(byLayered.svg);
    const gated = await m.render('f', flow('tree'));
    expect(gated.warnings.map((w) => w.code)).toEqual(['LAYOUT_UNKNOWN']);
    expect(gated.svg).toBe(byLayered.svg);
  });
});

// `layoutParts` is first-party only (#651): mermaid loads only its own part chunks, so any other
// entry is ignored, never reported missing, and never hands an engine over as the part.
describe('layout parts are first-party only (#651)', () => {
  async function withParts(parts: [string, string][]) {
    const seen: unknown[] = [];
    const plugin = probe();
    const m = createMermaid();
    await m.registerPlugins([
      {
        ...plugin,
        layoutParts: new Map(parts),
        render: (model: string[], layout: LayoutModel, ctx: RenderContext, w: SvgWriter) => {
          seen.push(ctx.layoutPart);
          plugin.render(model, layout, ctx, w);
        },
      },
    ]);
    return { m, seen };
  }

  it('ignores a part that is not one of mermaid’s own: nothing to load, no part', async () => {
    const { m, seen } = await withParts([['layered', 'myPart']]);
    expect(m.renderSync(TEXT).warnings).toEqual([]);
    expect(seen).toEqual([undefined]);
  });

  it('never hands an engine over as the part', async () => {
    const { m, seen } = await withParts([['layered', 'compass']]);
    await m.preload({ layouts: ['compass'] });
    m.renderSync(TEXT);
    expect(seen).toEqual([undefined]);
  });
});
