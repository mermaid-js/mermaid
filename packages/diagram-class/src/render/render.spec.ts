import { describe, expect, it } from 'vitest';
import { layered, type LayoutEngine } from '@mermaid-js/core/layout';
import { createSourceHarness } from '@mermaid-js/shared/testing/render-harness';
import type { ClassLayout } from '../layout/index.ts';
import type { ClassDocument, ClassModel } from '../parser/index.ts';
import { classDiagram } from '../plugin.ts';

const render = createSourceHarness<ClassModel, ClassLayout, ClassDocument>(classDiagram, {
  engine: layered,
  below: { class: classDiagram.configDefaults },
});

function viewBoxOf(svg: string): [number, number, number, number] {
  const m = /viewBox="([^"]+)"/.exec(svg);
  expect(m).not.toBeNull();
  return m![1]!.split(' ').map(Number) as [number, number, number, number];
}

function assertMultiplicitiesInsideViewBox(svg: string, layout: ClassLayout): number {
  const [vx, vy, vw, vh] = viewBoxOf(svg);
  const cls = layout.class!;
  let checked = 0;
  for (const e of cls.edges) {
    const at = layout.edges.get(e.layoutId);
    if (!at) continue;
    for (const [label, p] of [
      [e.startLabel, at.startLabel],
      [e.endLabel, at.endLabel],
    ] as const) {
      if (!label || !p) continue;
      checked++;
      expect(p.x - label.width / 2).toBeGreaterThanOrEqual(vx);
      expect(p.x + label.width / 2).toBeLessThanOrEqual(vx + vw);
      expect(p.y - label.height / 2).toBeGreaterThanOrEqual(vy);
      expect(p.y + label.height / 2).toBeLessThanOrEqual(vy + vh);
    }
  }
  return checked;
}

/** Wraps `layered` and repositions the first edge's terminal labels (as another engine like ELK might). */
function withTerminalPositions(
  startLabel?: { x: number; y: number },
  endLabel?: { x: number; y: number }
): LayoutEngine {
  return (graph, opts) => {
    const out = layered(graph, opts);
    const first = [...out.edges.values()][0]!;
    if (startLabel) first.startLabel = startLabel;
    if (endLabel) first.endLabel = endLabel;
    return out;
  };
}

describe('class render: multiplicity viewBox (#1317)', () => {
  it('expands the viewBox to include a protruding multiplicity on a narrow edge', async () => {
    const r = await render('classDiagram\n  G "many" -- "1" H');
    const [, , vw] = viewBoxOf(r.svg);
    expect(vw).toBeGreaterThan(Math.ceil(r.layout.width));
    expect(assertMultiplicitiesInsideViewBox(r.svg, r.layout)).toBe(2);
  });

  it('grows a negative origin when a multiplicity extends past the left or top edge (engine-agnostic)', async () => {
    const r = await render('classDiagram\n  A "start" -- "end" B', {
      engine: withTerminalPositions({ x: -12, y: -6 }, { x: 40, y: 260 }),
    });
    const [vx, vy, vw, vh] = viewBoxOf(r.svg);
    expect(vx).toBeLessThan(0);
    expect(vy).toBeLessThan(0);
    expect(vx + vw).toBeGreaterThanOrEqual(Math.ceil(r.layout.width));
    expect(vy + vh).toBeGreaterThan(Math.ceil(r.layout.height));
    expect(assertMultiplicitiesInsideViewBox(r.svg, r.layout)).toBe(2);
  });

  it('preserves a front-matter title while also expanding for a protruding multiplicity', async () => {
    const r = await render('---\ntitle: Inventory\n---\nclassDiagram\n  G "many" -- "1" H');
    const [vx, vy, vw, vh] = viewBoxOf(r.svg);
    expect(vy).toBeLessThan(0);
    expect(vx + vw).toBeGreaterThan(Math.ceil(r.layout.width));
    expect(vy + vh).toBeGreaterThanOrEqual(Math.ceil(r.layout.height));
    expect(assertMultiplicitiesInsideViewBox(r.svg, r.layout)).toBe(2);
  });

  it('leaves the viewBox untouched when every multiplicity already fits inside it', async () => {
    const r = await render(
      'classDiagram\n  class VeryWideSourceClass\n  class VeryWideTargetClass\n  VeryWideSourceClass "1" -- "*" VeryWideTargetClass'
    );
    const [vx, vy, vw, vh] = viewBoxOf(r.svg);
    expect([vx, vy, vw, vh]).toEqual([0, 0, Math.ceil(r.layout.width), Math.ceil(r.layout.height)]);
    expect(assertMultiplicitiesInsideViewBox(r.svg, r.layout)).toBe(2);
  });

  it('does not grow the viewBox for a multiplicity inside the base box even when within diagramPadding of the edge', async () => {
    const r = await render('classDiagram\n  A "1" -- "1" B', {
      engine: withTerminalPositions({ x: 5, y: 10 }),
    });
    const [vx, vy, vw, vh] = viewBoxOf(r.svg);
    expect([vx, vy, vw, vh]).toEqual([0, 0, Math.ceil(r.layout.width), Math.ceil(r.layout.height)]);
    expect(assertMultiplicitiesInsideViewBox(r.svg, r.layout)).toBe(2);
  });
});

/** Wraps `layered` and grows every class node's height by `extra` (as TALA can, D785). */
function withTallerNodes(extra: number): LayoutEngine {
  return (graph, opts) => {
    const out = layered(graph, opts);
    for (const node of out.nodes.values()) node.height += extra;
    return out;
  };
}

/** Extracts the `<g class="node ...">` element body for a given `data-id`. */
function nodeGroup(svg: string, id: string): string {
  const re = new RegExp(`<g class="node[^"]*" data-id="${id}"[^>]*>([\\s\\S]*?)</g>`);
  const m = re.exec(svg);
  expect(m, `node ${id}`).not.toBeNull();
  return m![1]!;
}

describe('class render: hideEmptyMembersBox (#6192)', () => {
  const FOUR_CLASSES = `---
config:
  class:
    hideEmptyMembersBox: true
---
classDiagram
class Class1 {
  + a
  + foo()
}
class Class2 {
  + a
}
class Class3 {
  + foo()
}
class Class4`;

  it('draws dividers only for non-empty compartments', async () => {
    const { svg } = await render(FOUR_CLASSES);
    const dividers = (id: string) =>
      (nodeGroup(svg, id).match(/<path class="divider"/g) ?? []).length;
    expect(dividers('Class1')).toBe(2);
    expect(dividers('Class2')).toBe(1);
    expect(dividers('Class3')).toBe(1);
    expect(dividers('Class4')).toBe(0);
  });

  it('keeps single-compartment member text inside the outer box even when the layout grows the node taller', async () => {
    for (const [id, src] of [
      ['Attrs', 'classDiagram\nclass Attrs {\n  +a\n  +b\n  +c\n  +d\n  +e\n}'],
      ['Methods', 'classDiagram\nclass Methods {\n  +a()\n  +b()\n  +c()\n  +d()\n  +e()\n}'],
    ] as const) {
      const full = `---\nconfig:\n  class:\n    hideEmptyMembersBox: true\n---\n${src}`;
      const { svg } = await render(full, { engine: withTallerNodes(80) });
      const group = nodeGroup(svg, id);
      expect((group.match(/<path class="divider"/g) ?? []).length).toBe(1);
      const rect = /<rect class="outer-path"[^>]*\by="([-\d.]+)"[^>]*\bheight="([-\d.]+)"/.exec(
        group
      )!;
      const top = Number(rect[1]);
      const bottom = top + Number(rect[2]);
      const ys = [...group.matchAll(/<text class="member [^"]*"[^>]*\by="([-\d.]+)"/g)].map((m) =>
        Number(m[1])
      );
      expect(ys).toHaveLength(5);
      for (const y of ys) {
        expect(y).toBeGreaterThan(top);
        expect(y).toBeLessThan(bottom);
      }
    }
  });
});
