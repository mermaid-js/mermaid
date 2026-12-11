/**
 * Pins (D784): a `LayoutNode.pin` reaches every engine, and when the engine that draws does not
 * list `supports: ['pin']`, `mermaid` warns `LAYOUT_PIN_IGNORED` once per diagram. No diagram
 * parser fills pins yet (#1482), so a test diagram `pinned` does: `A@40,120` pins `A`.
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import { layered, type LayoutGraph, type LayoutModel } from '@mermaid-js/core/layout';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { createMermaid, type LayoutLoader } from './index.ts';
import { connectPluginQueue } from '@mermaid-js/mermaid-base/internal';

/** `A>B` lines are edges, `A@x,y` pins a node's centre; `twice` lays the graph out twice. */
const pinned: DiagramPlugin<string[], LayoutModel> = {
  id: 'pinned',
  layoutKind: 'graph',
  formats: ['svg', 'ascii'],
  detector: (text) => /^\s*pinned/.test(text),
  parse: (text) => ({
    model: text.split('\n').map((l) => l.trim()),
    ast: { id: 'pinned', type: 'Pinned', range: { start: 0, end: text.length } },
    diagnostics: [],
    symbols: [],
    statements: [],
  }),
  layout: (lines, ctx) => {
    const edges = lines.filter((l) => /^\w+>\w+$/.test(l)).map((l) => l.split('>'));
    const pins = new Map(
      lines.flatMap((l) => {
        const m = /^(\w+)@(-?\d+),(-?\d+)$/.exec(l);
        return m ? [[m[1]!, { x: Number(m[2]), y: Number(m[3]) }] as const] : [];
      })
    );
    const ids = [...new Set([...edges.flat(), ...pins.keys()])];
    const graph: LayoutGraph = {
      direction: 'TB',
      nodes: ids.map((id) => ({
        id,
        width: 40,
        height: 20,
        ...(pins.has(id) ? { pin: pins.get(id)! } : {}),
      })),
      edges: edges.map(([source, target], i) => ({
        id: `e${i}`,
        source: source!,
        target: target!,
        minLen: 1,
      })),
      groups: [],
      spacing: { node: 10, rank: 30, edge: 10 },
    };
    if (lines.includes('twice')) ctx.layout(graph);
    return ctx.layout(graph);
  },
  ascii: (_model, layout) => JSON.stringify([...layout.nodes]),
  render: (_model, layout, _ctx, w: SvgWriter) => {
    w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 10] });
    w.open('desc');
    w.text(JSON.stringify([...layout.nodes]));
    w.close();
    w.close();
  },
};

const PIN_IGNORED = 'The layout that draws ignores pins.';
const PINNED = 'pinned\nA>B\nB>C\nA@40,120\n';
const UNPINNED = 'pinned\nA>B\nB>C\n';
const withLayout = (name: string, text = PINNED) => `---\nconfig:\n  layout: ${name}\n---\n${text}`;

/** A loader named `name` that records the graphs it lays out and lays them out with `layered`. */
function recorder(name: string, supports?: LayoutLoader['supports']) {
  const seen: LayoutGraph[] = [];
  const loader: LayoutLoader = {
    name,
    loader: () =>
      Promise.resolve((g: LayoutGraph) => {
        seen.push(g);
        return layered(g);
      }),
    ...(supports ? { supports } : {}),
  };
  return { seen, loader };
}

async function withPinned() {
  const m = createMermaid();
  await m.registerExternalDiagrams([pinned]);
  return m;
}

const codes = (r: { warnings: readonly { code: string }[] }) => r.warnings.map((w) => w.code);

describe('pins (D784)', () => {
  it('warns LAYOUT_PIN_IGNORED once with layered, and lays the graph out as without the pin', async () => {
    const m = await withPinned();
    for (const text of [PINNED, withLayout('layered'), withLayout('dagre')]) {
      const r = await m.render('p', text);
      expect(codes(r)).toEqual(['LAYOUT_PIN_IGNORED']);
      expect(r.warnings[0]!.message).toBe(PIN_IGNORED);
    }
    const plain = await m.render('p', UNPINNED);
    expect(codes(plain)).toEqual([]);
    const desc = (svg: string) => /<desc>(.*)<\/desc>/.exec(svg)![1];
    expect(desc((await m.render('p', PINNED)).svg)).toBe(desc(plain.svg));
  });

  it('warns once per diagram, however often it lays out', async () => {
    const m = await withPinned();
    expect(codes(await m.render('p', `${PINNED}twice\n`))).toEqual(['LAYOUT_PIN_IGNORED']);
    expect(codes(m.renderSync(`${PINNED}twice\n`))).toEqual(['LAYOUT_PIN_IGNORED']);
  });

  it('is quiet for a layout that lists supports: ["pin"], which gets the pinned centre', async () => {
    const m = await withPinned();
    const { seen, loader } = recorder('pinning', ['pin']);
    m.registerLayoutLoaders([loader]);
    const r = await m.render('p', withLayout('pinning'));
    expect(codes(r)).toEqual([]);
    expect(seen[0]!.nodes.find((n) => n.id === 'A')!.pin).toEqual({ x: 40, y: 120 });
  });

  it('reads `supports` as an offer: a value it does not know is not asked for (#1515)', async () => {
    const m = await withPinned();
    // A layout built for a later Mermaid: it still loads, and its `pin` still counts.
    const later = ['pin', 'ports'] as unknown as LayoutLoader['supports'];
    m.registerLayoutLoaders([recorder('later', later).loader]);
    expect(codes(await m.render('p', withLayout('later')))).toEqual([]);
    // Only unknown values, or no list at all (`'pinning'.includes('pin')` is true): no offer.
    for (const [name, supports] of [
      ['ports', ['ports']],
      ['text', 'pinning'],
    ] as const) {
      m.registerLayoutLoaders([
        recorder(name, supports as unknown as LayoutLoader['supports']).loader,
      ]);
      expect(codes(await m.render('p', withLayout(name)))).toEqual(['LAYOUT_PIN_IGNORED']);
    }
  });

  it('warns for a registered layout that lists nothing, naming it', async () => {
    const m = await withPinned();
    const { seen, loader } = recorder('plain');
    m.registerLayoutLoaders([loader, recorder('empty', []).loader]);
    for (const name of ['plain', 'empty']) {
      const r = await m.render('p', withLayout(name));
      expect(codes(r)).toEqual(['LAYOUT_PIN_IGNORED']);
      expect(r.warnings[0]!.message).toBe(PIN_IGNORED);
    }
    expect(seen[0]!.nodes.find((n) => n.id === 'A')!.pin).toEqual({ x: 40, y: 120 });
  });

  it('warns for an unknown layout too, after LAYOUT_UNKNOWN', async () => {
    const r = await (await withPinned()).render('p', withLayout('nope'));
    expect(codes(r)).toEqual(['LAYOUT_UNKNOWN', 'LAYOUT_PIN_IGNORED']);
    expect(r.warnings[1]!.message).toBe(PIN_IGNORED);
  });

  it('takes supports from a layout manifest (D177)', async () => {
    const m = await withPinned();
    const engine = (g: LayoutGraph) => layered(g);
    await m.registerExternalDiagrams([
      {
        manifest: { plugin: 'layout', names: ['held'], entry: './i.js', supports: ['pin'] },
        load: () => Promise.resolve(engine),
      },
      {
        manifest: { plugin: 'layout', names: ['loose'], entry: './i.js' },
        load: () => Promise.resolve(engine),
      },
    ]);
    expect(codes(await m.render('p', withLayout('held')))).toEqual([]);
    expect(codes(await m.render('p', withLayout('loose')))).toEqual(['LAYOUT_PIN_IGNORED']);
  });

  it('takes supports from a discovered layout entry, and an explicit loader replaces it', async () => {
    const m = await withPinned();
    const { loader, supports } = recorder('found', ['pin']).loader;
    const scope = {
      mermaidPlugins: [
        { kind: 'layout', package: 'found-layout', names: ['found'], loader, supports },
      ],
    };
    connectPluginQueue(m, scope);
    expect(codes(await m.render('p', withLayout('found')))).toEqual([]);
    m.registerLayoutLoaders([recorder('found').loader]);
    expect(codes(await m.render('p', withLayout('found')))).toEqual(['LAYOUT_PIN_IGNORED']);
  });

  it('warns with text output even when a pin-supporting loader replaced layered (D179)', async () => {
    const m = await withPinned();
    const { seen, loader } = recorder('layered', ['pin']);
    m.registerLayoutLoaders([loader]);
    expect(codes(await m.render('p', PINNED))).toEqual([]);
    expect(seen).toHaveLength(1);
    const text = await m.render('p', PINNED, { format: 'ascii' });
    expect(codes(text)).toEqual(['LAYOUT_PIN_IGNORED']);
    expect(text.warnings[0]!.message).toBe(PIN_IGNORED);
    expect(seen).toHaveLength(1);
  });
});
