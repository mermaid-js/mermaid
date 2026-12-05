/**
 * Edge ports (D794): `layered` reads `LayoutEdge.ports`, and the engines that do not (`tree`,
 * `compass`, ELK, any other registered engine) draw the ends from the box as before, with one
 * `LAYOUT_PORT_IGNORED` warning per render from `mermaid`, however often the diagram lays out.
 */
import { layered, type LayoutGraph, type LayoutModel } from '@mermaid-js/core/layout';
import type { DiagramPlugin } from '@mermaid-js/core';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { describe, expect, it } from 'vitest';
import { createMermaid } from './index.ts';

/** A root whose two rows reach a child each, with ports on the rows when `ports` is set. */
function graphOf(ports: boolean): LayoutGraph {
  const edge = (id: string, target: string, offset: number) => ({
    id,
    source: 'r',
    target,
    minLen: 1,
    ...(ports ? { ports: { source: { offset, side: 'facing' as const } } } : {}),
  });
  return {
    direction: 'LR',
    nodes: [
      { id: 'r', width: 80, height: 60 },
      { id: 'a', width: 40, height: 20 },
      { id: 'b', width: 40, height: 20 },
    ],
    edges: [edge('ra', 'a', 15), edge('rb', 'b', 45)],
    groups: [],
    spacing: { node: 10, rank: 30, edge: 10 },
  };
}

/** A graph diagram `probe` that lays out twice, as architecture does, and draws nothing. */
function probe(layoutEngine?: DiagramPlugin['layoutEngine']): DiagramPlugin<boolean, LayoutModel> {
  return {
    id: 'probe',
    layoutKind: 'graph',
    ...(layoutEngine ? { layoutEngine } : {}),
    detector: (text) => /^\s*probe/.test(text),
    parse: (text) => ({
      model: !text.includes('noports'),
      ast: { id: 'probe', type: 'Probe', range: { start: 0, end: text.length } },
      diagnostics: [],
      symbols: [],
      statements: [],
    }),
    layout: (ports, ctx) => {
      ctx.layout(graphOf(ports));
      return ctx.layout(graphOf(ports));
    },
    render: (_model, _layout, _ctx, w: SvgWriter) => {
      w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 10] });
      w.close();
    },
  };
}

const withLayout = (name: string, body = 'probe') =>
  `---\nconfig:\n  layout: ${name}\n---\n${body}\n`;

async function codes(text: string, layoutEngine?: DiagramPlugin['layoutEngine']) {
  const m = createMermaid();
  await m.registerExternalDiagrams([probe(layoutEngine)]);
  m.registerLayoutLoaders([
    { name: 'other', loader: () => Promise.resolve(() => layered(graphOf(false))) },
    { name: 'same', loader: () => Promise.resolve(layered) },
  ]);
  return (await m.render('p', text)).warnings.map((w) => w.code);
}

describe('edge ports and the layout engine (D794)', () => {
  it('gives no warning when layered lays the ports out', async () => {
    expect(await codes('probe\n')).toEqual([]);
    expect(await codes(withLayout('dagre'))).toEqual([]);
    // A loader that hands back core's layered honours them too.
    expect(await codes(withLayout('same'))).toEqual([]);
  });

  it('warns LAYOUT_PORT_IGNORED once per render from an engine that ignores ports', async () => {
    expect(await codes(withLayout('compass'))).toEqual(['LAYOUT_PORT_IGNORED']);
    expect(await codes(withLayout('other'))).toEqual(['LAYOUT_PORT_IGNORED']);
    expect(await codes('probe\n', { default: 'tree' })).toEqual(['LAYOUT_PORT_IGNORED']);
  });

  it('gives no warning for a graph without ports', async () => {
    expect(await codes(withLayout('compass', 'probe noports'))).toEqual([]);
  });

  it('warns alongside ELK_NOT_INSTALLED only where the stand-in ignores ports', async () => {
    // Without the plugin an ELK name draws with layered, which honours them.
    expect(await codes(withLayout('elk'))).toEqual(['ELK_NOT_INSTALLED']);
  });
});
