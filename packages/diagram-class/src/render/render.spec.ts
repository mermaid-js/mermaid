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

const ISSUE_1317_SAMPLES: readonly [string, string, number][] = [
  ['G "many" -- "1" H', 'classDiagram\n  G "many" -- "1" H', 2],
  [
    'docs Customer/Order/LineItem/Payment',
    `classDiagram
  class Customer {
    +String name
    +String email
  }
  class Order {
    +String id
    +Date placedAt
    +total() Money
  }
  class LineItem {
    +int quantity
  }
  class Payment {
    <<interface>>
    +authorise() bool
  }
  Customer "1" --> "*" Order : places
  Order "1" *-- "*" LineItem : contains
  Order --> Payment : settled by`,
    4,
  ],
  [
    'docs direction RL Student/IdCard/Bike',
    `classDiagram
  direction RL
  class Student {
    -idCard : IdCard
  }
  class IdCard{
    -id : int
    -name : string
  }
  class Bike{
    -id : int
    -name : string
  }
  Student "1" --o "1" IdCard : carries
  Student "1" --o "1" Bike : rides`,
    4,
  ],
];

describe('class render: multiplicity viewBox (#1317)', () => {
  it.each(ISSUE_1317_SAMPLES)(
    'covers every placed multiplicity inside the viewBox: %s',
    async (_name, src, count) => {
      const r = await render(src);
      expect(assertMultiplicitiesInsideViewBox(r.svg, r.layout)).toBe(count);
    }
  );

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
