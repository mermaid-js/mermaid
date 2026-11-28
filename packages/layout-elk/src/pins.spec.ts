/**
 * ELK ignores pins (D771): a graph with a `LayoutNode.pin` laid out by any ELK name draws as
 * without it, and `mermaid` warns `LAYOUT_PIN_IGNORED` once.
 */
import type { DiagramPlugin } from '@mermaid-js/core';
import type { LayoutModel } from '@mermaid-js/core/layout';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import elkLayouts from './index.ts';

/** `a -> b -> c`, with `a` pinned when the text says `pin`. */
const pinned: DiagramPlugin<boolean, LayoutModel> = {
  id: 'pinned',
  layoutKind: 'graph',
  detector: (text) => /^\s*pinned/.test(text),
  parse: (text) => ({
    model: text.includes('pin\n'),
    ast: { id: 'pinned', type: 'Pinned', range: { start: 0, end: text.length } },
    diagnostics: [],
    symbols: [],
    statements: [],
  }),
  layout: (pin, ctx) =>
    ctx.layout({
      direction: 'TB',
      nodes: ['a', 'b', 'c'].map((id) => ({
        id,
        width: 40,
        height: 20,
        ...(pin && id === 'a' ? { pin: { x: 300, y: -50 } } : {}),
      })),
      edges: [
        { id: 'e0', source: 'a', target: 'b', minLen: 1 },
        { id: 'e1', source: 'b', target: 'c', minLen: 1 },
      ],
      groups: [],
      spacing: { node: 10, rank: 30, edge: 10 },
    }),
  render: (_model, layout, _ctx, w: SvgWriter) => {
    w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 10, 10] });
    w.open('desc');
    w.text(JSON.stringify([...layout.nodes]));
    w.close();
    w.close();
  },
};

describe('pins with ELK (D771)', () => {
  it('lists no supports, so a pinned graph warns LAYOUT_PIN_IGNORED once and draws as unpinned', async () => {
    expect(elkLayouts.every((l) => !('supports' in l))).toBe(true);
    const m = createMermaid();
    m.registerLayoutLoaders(elkLayouts);
    await m.registerExternalDiagrams([pinned]);
    for (const name of ['elk', 'elk.stress']) {
      const head = `---\nconfig:\n  layout: ${name}\n---\npinned\n`;
      const withPin = await m.render('d', `${head}pin\n`);
      const without = await m.render('d', head);
      expect(withPin.warnings.map((w) => w.code)).toEqual(['LAYOUT_PIN_IGNORED']);
      expect(withPin.warnings[0]!.message).toBe('The layout that draws ignores pins.');
      expect(without.warnings).toEqual([]);
      expect(withPin.svg).toBe(without.svg);
    }
  });
});
