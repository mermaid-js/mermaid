// D537: line hops never need the tree writer. `drawDiagram` with the hop step and no
// `postRender` hook keeps the stream writer.
import { describe, expect, it, vi } from 'vitest';
import { drawDiagram } from '../../pipeline/draw.ts';
import type { DiagramPlugin, RenderContext } from '../../pipeline/types.ts';
import * as writer from '../../svg/writer.ts';
import { hopWriter } from './index.ts';

vi.mock(import('../../svg/writer.ts'), async (original) => {
  const m = await original();
  return { ...m, treeWriter: vi.fn(m.treeWriter) };
});

const probe = {
  id: 'probe',
  layoutKind: 'custom',
  render: (model: string[], _layout: unknown, _ctx: RenderContext, w: writer.SvgWriter) => {
    w.open('svg', { viewBox: '0 0 100 100' } as never);
    for (const d of model) w.outline('edge', 'path', { d: d as never });
    w.close();
  },
} as unknown as DiagramPlugin<string[], undefined>;

const ctx = {
  theme: { gradient: () => undefined, autoDeclarations: () => undefined },
  units: { id: 'px' },
  limits: { maxOutputLength: 1e6 },
  idPrefix: 'd',
} as unknown as RenderContext;

describe('line hops and the writer backings (D537)', () => {
  it('a render with hops keeps the stream writer', () => {
    const { svg } = drawDiagram(probe, ['M0,50L100,50', 'M50,0L50,100'], ctx, undefined, (w) =>
      hopWriter(w, 'arc')
    );
    expect(svg).toContain('A6,6');
    expect(writer.treeWriter).not.toHaveBeenCalled();
  });

  it('syncs step highlight d and animateMotion path when an edge hops (arc and gap)', () => {
    for (const style of ['arc', 'gap'] as const) {
      const w = hopWriter(writer.streamWriter(), style);
      w.open('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: [0, 0, 100, 100] });
      // Horizontal edge (hops over vertical edge)
      w.open('g', { class: 'edge' });
      w.outline('edge', 'path', { d: 'M10,50L90,50' as never });
      w.leaf('path', { class: 'edge-step-highlight', d: 'M10,50L90,50' as never });
      w.open('circle', { class: 'edge-step-dot', cx: 10, cy: 50, r: 4 });
      w.leaf('animateMotion', {
        path: 'M0,0L80,0' as never,
        dur: 2,
        repeatCount: 'indefinite',
      });
      w.close();
      w.close();
      // Vertical edge (does not hop)
      w.open('g', { class: 'edge' });
      w.outline('edge', 'path', { d: 'M50,10L50,90' as never });
      w.leaf('path', { class: 'edge-step-highlight', d: 'M50,10L50,90' as never });
      w.open('circle', { class: 'edge-step-dot', cx: 50, cy: 10, r: 4 });
      w.leaf('animateMotion', {
        path: 'M0,0L0,80' as never,
        dur: 2,
        repeatCount: 'indefinite',
      });
      w.close();
      w.close();
      w.close();

      const svg = w.finish();
      const edges = svg.split('<g class="edge">').slice(1);
      expect(edges).toHaveLength(2);
      const hopped = edges[0]!;
      const unhopped = edges[1]!;
      if (style === 'arc') {
        expect(hopped).toContain(
          'class="edge-step-highlight" d="M10,50L44,50A6,6 0 0,1 56,50L90,50"'
        );
        expect(hopped).toContain('<animateMotion path="M0,0L34,0A6,6 0 0,1 46,0L80,0"');
      } else {
        expect(hopped).toContain('class="edge-step-highlight" d="M10,50L44,50M56,50L90,50"');
        expect(hopped).toContain('<animateMotion path="M0,0L34,0M46,0L80,0"');
      }
      expect(unhopped).toContain('class="edge-step-highlight" d="M50,10L50,90"');
      expect(unhopped).toContain('<animateMotion path="M0,0L0,80"');
    }
  });
});
