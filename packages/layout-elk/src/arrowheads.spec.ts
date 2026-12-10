// #683 row 5 (v12 mermaid-js/mermaid#8621): ELK spreads the implicit ports of a side evenly
// between its corner margins, so four edges into a one-line node ended 3.6px apart and their
// arrowheads, 12.78px across, drew on top of each other. The engine now lays such a node out
// again with its ends an arrowhead apart, in the order ELK chose.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  validateLayout,
  type LayoutContext,
  type LayoutGraph,
  type LayoutModel,
  type Point,
  type Side,
} from '@mermaid-js/core/layout';
import { createTheme, loadTheme, type ThemeName } from '@mermaid-js/core/theme';
import { createMermaid } from 'mermaid';
import elkLayouts from './index.ts';
import { ARROWHEAD_WIDTH, crowdedEnds } from './spread.ts';

const fixture = (rel: string): string =>
  readFileSync(
    fileURLToPath(new URL(`../../../e2e/diagrams/flowchart/${rel}`, import.meta.url)),
    'utf8'
  );

/** Renders `source` with the package registered; the graph ELK got and the model it gave. */
async function laidOut(
  source: string,
  extra?: { theme?: ThemeName; themeVariables?: Record<string, string | number> }
): Promise<{ graph: LayoutGraph; model: LayoutModel }> {
  const laid: { graph: LayoutGraph; model: LayoutModel }[] = [];
  const m = createMermaid();
  m.initialize({ deterministic: true, ...extra });
  m.registerLayoutLoaders(
    elkLayouts.map((l) => ({
      ...l,
      loader: async () => {
        const engine = await l.loader();
        return (graph: LayoutGraph, ctx?: LayoutContext) => {
          const model = engine(graph, ctx);
          laid.push({ graph, model });
          return model;
        };
      },
    }))
  );
  await m.render('d', source);
  expect(laid).toHaveLength(1);
  return laid[0]!;
}

/** Rounding left by subtracting two route coordinates. */
const EPS = 1e-9;

const elk = (body: string): string => `---\nconfig:\n  layout: elk\n---\n${body}`;

/** The side of node `id`'s box that `p` lies on, or undefined when it is on none. */
function sideAt(model: LayoutModel, id: string, p: Point): Side | undefined {
  const n = model.nodes.get(id)!;
  const [x0, x1, y0, y1] = [
    n.x - n.width / 2,
    n.x + n.width / 2,
    n.y - n.height / 2,
    n.y + n.height / 2,
  ];
  const within = (v: number, a: number, b: number) => v > a && v < b;
  if (Math.abs(p.x - x0) < 0.5 && within(p.y, y0, y1)) return 'left';
  if (Math.abs(p.x - x1) < 0.5 && within(p.y, y0, y1)) return 'right';
  if (Math.abs(p.y - y0) < 0.5 && within(p.x, x0, x1)) return 'top';
  if (Math.abs(p.y - y1) < 0.5 && within(p.x, x0, x1)) return 'bottom';
  return undefined;
}

/** Every edge end on `side` of `node`, sorted along the side, with the smallest gap between two. */
function endsOnSide(
  { graph, model }: { graph: LayoutGraph; model: LayoutModel },
  node: string,
  side: Side,
  ends: readonly ('source' | 'target')[] = ['source', 'target']
): { count: number; heads: number; gap: number; edges: string[] } {
  const hits: { edge: string; along: number; hasHead: boolean }[] = [];
  for (const e of graph.edges) {
    if (e.source === e.target) continue;
    const pts = model.edges.get(e.id)!.points;
    for (const end of ends) {
      if (e[end] !== node) continue;
      const p = end === 'source' ? pts[0]! : pts.at(-1)!;
      if (sideAt(model, node, p) !== side) continue;
      const along = side === 'left' || side === 'right' ? p.y : p.x;
      const hasHead = end === 'source' ? (e.heads?.source ?? false) : (e.heads?.target ?? true);
      hits.push({ edge: e.id, along, hasHead });
    }
  }
  hits.sort((a, b) => a.along - b.along);
  const gaps = hits.slice(1).map((h, i) => h.along - hits[i]!.along);
  return {
    count: hits.length,
    heads: hits.filter((h) => h.hasHead).length,
    gap: gaps.length ? Math.min(...gaps) : Infinity,
    edges: hits.map((h) => h.edge),
  };
}

/** The tips of the edges into `target`, all on `side` of it, and the smallest gap between two. */
function tips(
  laid: { graph: LayoutGraph; model: LayoutModel },
  target: string,
  side: Side
): { count: number; gap: number } {
  for (const e of laid.graph.edges) {
    if (e.target !== target || e.source === target) continue;
    const p = laid.model.edges.get(e.id)!.points.at(-1)!;
    expect(sideAt(laid.model, target, p), JSON.stringify(p)).toBe(side);
  }
  const { count, gap } = endsOnSide(laid, target, side, ['target']);
  return { count, gap };
}

describe('arrowheads into one side of a node under ELK (#683 row 5)', () => {
  it('keeps the four tips of the fixture an arrowhead apart', async () => {
    const laid = await laidOut(fixture('pr-check/elk-fan-in-arrowheads.mmd'));
    expect(laid.graph.nodes.find((n) => n.id === 'M')!.height).toBeLessThan(4 * ARROWHEAD_WIDTH);
    const { count, gap } = tips(laid, 'M', 'left');
    expect(count).toBe(4);
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('spreads three arrowheads on the right side of Ledger in the reversed-edge fixture', async () => {
    const laid = await laidOut(fixture('nightly-check/elk-fan-in-arrowheads-reversed-edge.mmd'));
    const right = endsOnSide(laid, 'L', 'right');
    expect(right.count).toBe(3);
    expect(right.heads).toBe(3);
    expect(right.gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('leaves a connected neighbor alone when the reversed edge ends on Ledger instead', async () => {
    const laid = await laidOut(
      elk(
        [
          'flowchart LR',
          '  subgraph Core["Core services"]',
          '    A["Intake"] --> B["Validate"]',
          '    L["Ledger"]',
          '  end',
          '  B --> X["Audit"]',
          '  X --> L',
          '  L <--> D1["Billing"]',
          '  L <--> D2["Reports"]',
          '  D1 <--> T1["T1"]',
          '  D1 <--> T2["T2"]',
        ].join('\n')
      )
    );
    const ledgerRight = endsOnSide(laid, 'L', 'right');
    expect(ledgerRight.count).toBe(3);
    expect(ledgerRight.heads).toBe(3);
    expect(ledgerRight.gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    const billingLeft = endsOnSide(laid, 'D1', 'left');
    expect(billingLeft.count).toBe(1);
    expect(billingLeft.heads).toBe(1);
    const billingRight = endsOnSide(laid, 'D1', 'right');
    expect(billingRight.count).toBe(2);
    expect(billingRight.heads).toBe(2);
    expect(billingRight.gap).toBeLessThan(ARROWHEAD_WIDTH - 1);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('spreads four inputs in the top-down fixture', async () => {
    const laid = await laidOut(fixture('nightly-check/elk-fan-in-arrowheads-top-down.mmd'));
    expect(laid.graph.nodes.find((n) => n.id === 'Q')!.width).toBeLessThan(4 * ARROWHEAD_WIDTH);
    const { count, gap } = tips(laid, 'Q', 'top');
    expect(count).toBe(4);
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('keeps three circle markers apart in the circle-markers fixture', async () => {
    const laid = await laidOut(fixture('nightly-check/elk-fan-in-circle-markers.mmd'));
    const { count, gap } = tips(laid, 'M', 'left');
    expect(count).toBe(3);
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('keeps three arrows and an open link apart in order in the open-link fixture', async () => {
    const laid = await laidOut(fixture('nightly-check/elk-fan-in-open-link.mmd'));
    const left = endsOnSide(laid, 'M', 'left');
    expect(left.count).toBe(4);
    expect(left.heads).toBe(3);
    expect(left.edges.map((id) => laid.graph.edges.find((e) => e.id === id)!.source)).toEqual([
      'A',
      'B',
      'C',
      'D',
    ]);
    expect(left.gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it.each([
    ['LR', 3, 'left'],
    ['RL', 4, 'right'],
  ] as const)('keeps %s fan-in of %i an arrowhead apart', async (dir, inputs, side) => {
    const sources = ['P', 'Q', 'R', 'S'].slice(0, inputs);
    const laid = await laidOut(
      elk(`flowchart ${dir}\n${sources.map((s) => `  ${s}[${s}] --> M[Hub]`).join('\n')}\n`)
    );
    const { count, gap } = tips(laid, 'M', side);
    expect(count).toBe(inputs);
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it.each([
    ['four inputs into a two-line node', 4, 'Order<br/>queue'],
    ['five inputs into a two-line node', 5, 'Order<br/>queue'],
    ['six inputs into a three-line node', 6, 'Order<br/>intake<br/>queue'],
  ] as const)('keeps %s an arrowhead apart', async (_name, inputs, label) => {
    const sources = Array.from({ length: inputs }, (_, i) => `S${i}`);
    const laid = await laidOut(
      elk(
        `flowchart LR\n${sources.map((s) => `  ${s}[${s}] --> M["${label}"]`).join('\n')}\n  M --> X[Fulfil]\n`
      )
    );
    const { count, gap } = tips(laid, 'M', 'left');
    expect(count).toBe(inputs);
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('spreads four inputs on the narrow top of a top-down node', async () => {
    const laid = await laidOut(
      elk('flowchart TB\n  P --> Q((Q))\n  R --> Q\n  S --> Q\n  T --> Q\n  Q --> X\n')
    );
    expect(laid.graph.nodes.find((n) => n.id === 'Q')!.width).toBeLessThan(4 * ARROWHEAD_WIDTH);
    const { gap } = tips(laid, 'Q', 'top');
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
  });

  it('spreads four inputs on the narrow bottom of a bottom-to-top node', async () => {
    const laid = await laidOut(
      elk('flowchart BT\n  P --> Q((Q))\n  R --> Q\n  S --> Q\n  T --> Q\n  Q --> X\n')
    );
    expect(laid.graph.nodes.find((n) => n.id === 'Q')!.width).toBeLessThan(4 * ARROWHEAD_WIDTH);
    const { count, gap } = tips(laid, 'Q', 'bottom');
    expect(count).toBe(4);
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it.each([
    ['TB', 'top'],
    ['BT', 'bottom'],
  ] as const)('leaves four inputs on a wide %s node to ELK', async (dir, side) => {
    const laid = await laidOut(
      elk(
        `flowchart ${dir}\n  P --> M["A wide destination hub node"]\n  R --> M\n  S --> M\n  T --> M\n  M --> X\n`
      )
    );
    const { count, gap } = tips(laid, 'M', side);
    expect(count).toBe(4);
    expect(gap).toBeGreaterThan(ARROWHEAD_WIDTH);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it.each([
    ['circle', '--o'],
    ['cross', '--x'],
  ] as const)('keeps three %s ends on a one-line node an arrowhead apart', async (_, arrow) => {
    const laid = await laidOut(
      elk(`flowchart LR\n  P ${arrow} M[Hub]\n  Q ${arrow} M\n  R ${arrow} M\n  M --> X\n`)
    );
    const { count, gap } = tips(laid, 'M', 'left');
    expect(count).toBe(3);
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('keeps an open link on the other side from crowding the arrowhead side', async () => {
    const laid = await laidOut(
      elk(
        [
          'flowchart LR',
          '  A["Web shop"] --> M["Order<br/>queue"]',
          '  B["Mobile app"] --> M',
          '  C["Phone desk"] --> M',
          '  M --> X["Fulfil"]',
          '  M --- Other["Audit"]',
        ].join('\n')
      )
    );
    const left = endsOnSide(laid, 'M', 'left');
    const right = endsOnSide(laid, 'M', 'right');
    expect(left.count).toBe(3);
    expect(left.gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(right.count).toBe(2);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('leaves four open links with no arrowhead to ELK', async () => {
    const laid = await laidOut(
      elk('flowchart LR\n  P --- M[Hub]\n  Q --- M\n  R --- M\n  S --- M\n  M --- X\n')
    );
    const left = endsOnSide(laid, 'M', 'left');
    expect(left.count).toBe(4);
    expect(left.heads).toBe(0);
    expect(left.gap).toBeLessThan(ARROWHEAD_WIDTH - 1);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('spreads three start arrowheads on bidirectional edges leaving a hub', async () => {
    const laid = await laidOut(
      elk('flowchart LR\n  M[Hub] <--> P[P]\n  M <--> Q[Q]\n  M <--> R[R]\n')
    );
    const right = endsOnSide(laid, 'M', 'right');
    expect(right.count).toBe(3);
    expect(right.heads).toBe(3);
    expect(right.gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('keeps the same arrowhead spread across classic (default) and neo (redux-color) themes (D154)', async () => {
    const source = fixture('pr-check/elk-fan-in-arrowheads.mmd');
    const classic = await laidOut(source, { theme: 'default' });
    const neo = await laidOut(source, { theme: 'redux-color' });
    expect(tips(classic, 'M', 'left').gap).toBeCloseTo(ARROWHEAD_WIDTH);
    expect(tips(neo, 'M', 'left').gap).toBeCloseTo(ARROWHEAD_WIDTH);
    const classicHeads = await laidOut(source, {
      theme: 'redux-color',
      themeVariables: { arrowheadWidth: 8, circleArrowheadSize: 11, crossArrowheadSize: 9 },
    });
    expect([...classicHeads.model.nodes]).toEqual([...neo.model.nodes]);
    expect([...classicHeads.model.edges]).toEqual([...neo.model.edges]);
  });

  it('matches the widest built-in point arrowhead width (redux-color)', async () => {
    const theme = createTheme(await loadTheme('redux-color'));
    expect(ARROWHEAD_WIDTH).toBe(theme.number('arrowheadWidth'));
  });

  it('spreads the inputs of a node inside a subgraph with its own direction', async () => {
    const laid = await laidOut(
      elk(
        'flowchart TB\n  subgraph G\n    direction LR\n    P --> M[Hub]\n    Q --> M\n    R --> M\n  end\n'
      )
    );
    const { count, gap } = tips(laid, 'M', 'left');
    expect(count).toBe(3);
    expect(gap).toBeGreaterThanOrEqual(ARROWHEAD_WIDTH - EPS);
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });

  it('keeps a node with a loop on it laid out', async () => {
    const laid = await laidOut(
      elk('flowchart LR\n  P --> M[Hub]\n  Q --> M\n  R --> M\n  M --> M\n')
    );
    expect(validateLayout(laid.graph, laid.model)).toEqual([]);
  });
});

// Which ends `crowdedEnds` moves, on a laid-out picture: node boxes and the route of each edge.
describe('the nodes the engine spreads', () => {
  const box = (x: number, y: number, width = 100, height = 40) => ({ x, y, width, height });
  /** `n` edges from the left into the left side of `M` (at 200, 0, 100 × 40), `step` apart. */
  const fanIn = (n: number, step: number) => {
    const boxes = new Map([['M', box(200, 0)]]);
    const routes = new Map<string, Point[]>();
    const edges: LayoutGraph['edges'] = [];
    const first = 20 - (step * (n - 1)) / 2;
    for (let i = 0; i < n; i++) {
      const id = `S${i}`;
      boxes.set(id, box(0, i * 60 - 60));
      edges.push({ id: `e${i}`, source: id, target: 'M', minLen: 1 });
      routes.set(`e${i}`, [
        { x: 100, y: i * 60 - 40 },
        { x: 150, y: i * 60 - 40 },
        { x: 150, y: first + i * step },
        { x: 200, y: first + i * step },
      ]);
    }
    return { boxes, routes, edges };
  };

  it('spreads three or more arrowheads closer than an arrowhead', () => {
    const { boxes, routes, edges } = fanIn(3, 6);
    const pinned = crowdedEnds(edges, boxes, routes, new Set());
    const ports = pinned.get('M')!;
    expect(ports.map((p) => p.edge)).toEqual(['e0', 'e1', 'e2']);
    expect(ports.every((p) => p.side === 'left' && p.x === 0)).toBe(true);
    expect(ports[1]!.y - ports[0]!.y).toBeCloseTo(ARROWHEAD_WIDTH);
    expect(ports[2]!.y - ports[1]!.y).toBeCloseTo(ARROWHEAD_WIDTH);
    // About where ELK had them: the middle one stays put.
    expect(ports[1]!.y).toBeCloseTo(20);
  });

  it('leaves two arrowheads to ELK', () => {
    const { boxes, routes, edges } = fanIn(2, 6);
    expect(crowdedEnds(edges, boxes, routes, new Set()).size).toBe(0);
  });

  it('leaves arrowheads that are already an arrowhead apart', () => {
    const { boxes, routes, edges } = fanIn(3, ARROWHEAD_WIDTH);
    expect(crowdedEnds(edges, boxes, routes, new Set()).size).toBe(0);
  });

  it('leaves the source of a fan-out alone: its ends carry no arrowhead', () => {
    const { boxes, routes, edges } = fanIn(3, 6);
    const out = edges.map((e) => ({ ...e, source: e.target, target: e.source }));
    const back = new Map([...routes].map(([id, r]) => [id, [...r].reverse()]));
    expect(crowdedEnds(out, boxes, back, new Set()).size).toBe(0);
  });

  it('counts the start markers an edge names', () => {
    const { boxes, routes, edges } = fanIn(3, 6);
    const marker = { length: 10, width: 10 };
    const out = edges.map((e) => ({
      ...e,
      source: e.target,
      target: e.source,
      startMarker: marker,
    }));
    const back = new Map([...routes].map(([id, r]) => [id, [...r].reverse()]));
    const ports = crowdedEnds(out, boxes, back, new Set()).get('M')!;
    expect(ports.map((p) => p.end)).toEqual(['source', 'source', 'source']);
  });

  it('counts start arrowheads named in heads even without a start marker', () => {
    const { boxes, routes, edges } = fanIn(3, 6);
    const out = edges.map((e) => ({
      ...e,
      source: e.target,
      target: e.source,
      heads: { source: true, target: false },
    }));
    const back = new Map([...routes].map(([id, r]) => [id, [...r].reverse()]));
    const ports = crowdedEnds(out, boxes, back, new Set()).get('M')!;
    expect(ports.map((p) => p.end)).toEqual(['source', 'source', 'source']);
    expect(ports[1]!.y - ports[0]!.y).toBeCloseTo(ARROWHEAD_WIDTH);
    expect(ports[2]!.y - ports[1]!.y).toBeCloseTo(ARROWHEAD_WIDTH);
  });

  it('leaves four open links without arrowheads alone', () => {
    const { boxes, routes, edges } = fanIn(4, 6);
    const open = edges.map((e) => ({ ...e, heads: { source: false, target: false } }));
    expect(crowdedEnds(open, boxes, routes, new Set()).size).toBe(0);
  });

  it('keeps an open link in order with the arrowheads on a crowded side', () => {
    const { boxes, routes, edges } = fanIn(4, 6);
    boxes.set('M', box(200, 0, 100, 60));
    const mixed = edges.map((e, i) =>
      i === 3 ? { ...e, heads: { source: false, target: false } } : e
    );
    const ports = crowdedEnds(mixed, boxes, routes, new Set()).get('M')!;
    expect(ports.map((p) => p.edge)).toEqual(['e0', 'e1', 'e2', 'e3']);
    for (let i = 1; i < ports.length; i++) {
      expect(ports[i]!.y - ports[i - 1]!.y).toBeCloseTo(ARROWHEAD_WIDTH);
    }
  });

  it('leaves an uncrowded arrowhead side alone when an open link is on the other side', () => {
    const { boxes, routes, edges } = fanIn(3, ARROWHEAD_WIDTH);
    boxes.set('X', box(400, 0));
    edges.push({
      id: 'open',
      source: 'M',
      target: 'X',
      minLen: 1,
      heads: { source: false, target: false },
    });
    routes.set('open', [
      { x: 300, y: 20 },
      { x: 400, y: 20 },
    ]);
    expect(crowdedEnds(edges, boxes, routes, new Set()).size).toBe(0);
  });

  it('keeps the ends a marker wider than an arrowhead apart by its width', () => {
    const { boxes, routes, edges } = fanIn(3, 6);
    const wide = edges.map((e) => ({ ...e, endMarker: { length: 14, width: 14 } }));
    const ports = crowdedEnds(wide, boxes, routes, new Set()).get('M')!;
    expect(ports[1]!.y - ports[0]!.y).toBeCloseTo(14);
  });

  it('skips the nodes it is told to (groups, nodes with ports of their own)', () => {
    const { boxes, routes, edges } = fanIn(3, 6);
    expect(crowdedEnds(edges, boxes, routes, new Set(['M'])).size).toBe(0);
  });

  it('pins every other end of a spread node where ELK put it', () => {
    const { boxes, routes, edges } = fanIn(3, 6);
    boxes.set('X', box(400, 0));
    edges.push({ id: 'out', source: 'M', target: 'X', minLen: 1 });
    routes.set('out', [
      { x: 300, y: 17 },
      { x: 400, y: 17 },
    ]);
    const ports = crowdedEnds(edges, boxes, routes, new Set()).get('M')!;
    expect(ports.find((p) => p.edge === 'out')).toEqual({
      edge: 'out',
      end: 'source',
      side: 'right',
      x: 100,
      y: 17,
    });
  });

  it('fits the ends inside a side too short for an arrowhead between each', () => {
    const { boxes, routes, edges } = fanIn(4, 3);
    boxes.set('M', box(200, 10, 100, 20));
    const ports = crowdedEnds(edges, boxes, routes, new Set()).get('M')!;
    for (const p of ports) {
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(20);
    }
    expect(ports[1]!.y - ports[0]!.y).toBeGreaterThan(3);
  });
});
