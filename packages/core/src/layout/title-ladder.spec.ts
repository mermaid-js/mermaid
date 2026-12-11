import { describe, expect, it } from 'vitest';
import { titlePoint } from './title.ts';
import { layoutTitles } from './title-ladder.ts';
import type {
  LayoutContext,
  LayoutEngine,
  LayoutGraph,
  LayoutGroup,
  LayoutModel,
  LayoutModelEdge,
  LayoutModelGroup,
  Point,
} from './types.ts';
import { titleCrossings } from './validate.ts';

// The `auto` title position (D899, mermaid-js/mermaid-v13#1700) at core's seam, with a stub
// engine: every group's frame is 200 wide and 100 high, side by side in the graph's order, and
// the routes are the vertical lines of the test. A 60 wide title is at x 10 to 70 at the left,
// 70 to 130 in the middle and 130 to 190 at the right of its frame, in the top 20 or the bottom
// 20 of it.
const TITLE = { width: 60, height: 10 };
const [LEFT, MIDDLE, RIGHT] = [40, 100, 160];
/** Down a frame: through its top band only, or through both bands. */
const TOP: [number, number] = [0, 25];
const BOTH: [number, number] = [0, 100];

function group(id: string, extra: Partial<LayoutGroup> = {}): LayoutGroup {
  return { id, padding: { top: 30, right: 10, bottom: 12, left: 10 }, title: TITLE, ...extra };
}

function graphOf(...groups: LayoutGroup[]): LayoutGraph {
  return {
    direction: 'TB',
    nodes: [],
    edges: [],
    groups,
    spacing: { node: 20, rank: 20, edge: 20 },
  };
}

interface Stub {
  engine: LayoutEngine;
  /** The graph of each call. */
  graphs: LayoutGraph[];
  models: LayoutModel[];
}

/**
 * An engine that draws `lines` (each an x and the y it runs between) and puts each title where
 * its `titlePosition` says, or always in the middle at the top with `fixed`. It warns `PLACED`
 * with the positions it was given.
 */
function stub(lines: [x: number, y: [number, number]][], fixed = false): Stub {
  const graphs: LayoutGraph[] = [];
  const models: LayoutModel[] = [];
  const engine: LayoutEngine = (graph, ctx) => {
    graphs.push(graph);
    const groups = graph.groups.map((g, i): [string, LayoutModelGroup] => {
      const x0 = i * 200;
      const title: Point = fixed
        ? { x: x0 + 100, y: 10 }
        : titlePoint(g, [x0, 0, x0 + 200, 100], 10, 10);
      return [g.id, { x: x0 + 100, y: 50, width: 200, height: 100, title }];
    });
    const model: LayoutModel = {
      width: 200 * graph.groups.length,
      height: 100,
      nodes: new Map(),
      edges: new Map(
        lines.map(([x, [y0, y1]], i): [string, LayoutModelEdge] => [
          `e${i}`,
          {
            points: [
              { x, y: y0, axis: 'v' },
              { x, y: y1, axis: 'v' },
            ],
            ports: { source: 'bottom', target: 'top' },
          },
        ])
      ),
      groups: new Map(groups),
      direction: 'TB',
    };
    ctx?.warn?.({
      code: 'PLACED',
      message: graph.groups.map((g) => g.titlePosition ?? 'unset').join(' '),
    });
    models.push(model);
    return model;
  };
  return { engine, graphs, models };
}

const places = (s: Stub, id = 'g') =>
  s.graphs.map((graph) => graph.groups.find((g) => g.id === id)!.titlePosition);

describe('layoutTitles: the auto title position (D899)', () => {
  it('calls the engine once, with the graph and the context as given, when no group is on the ladder', () => {
    const s = stub([[MIDDLE, TOP]]);
    const graph = graphOf(group('g'), group('h', { titlePosition: 'top-right' }));
    const ctx: LayoutContext = { options: {} };
    const model = layoutTitles(s.engine, graph, ctx);
    expect(s.graphs).toHaveLength(1);
    expect(s.graphs[0]).toEqual(graph);
    expect(s.graphs[0]!.groups[0]).toBe(graph.groups[0]);
    expect(model).toBe(s.models[0]);
    // The crossed title is not core's to move.
    expect(titleCrossings(graph, model)).toEqual(['e0 x g']);
  });

  it('still gives a bottom title its room when no group is on the ladder', () => {
    const s = stub([]);
    layoutTitles(s.engine, graphOf(group('g', { titlePosition: 'bottom-left' })));
    expect(s.graphs[0]!.groups[0]!.padding).toMatchObject({ top: 12, bottom: 30 });
  });

  it('keeps a title nothing crosses at the top left, in one call', () => {
    const s = stub([[MIDDLE, BOTH]]);
    const model = layoutTitles(s.engine, graphOf(group('g', { titleLadder: 'bottom-center' })));
    expect(places(s)).toEqual(['top-left']);
    expect(model).toBe(s.models[0]);
  });

  it('walks top-left, top-center, top-right, bottom-center and stops at the first clear place', () => {
    const ladder = group('g', { titleLadder: 'bottom-center' });
    const center = stub([[LEFT, TOP]]);
    expect(layoutTitles(center.engine, graphOf(ladder))).toBe(center.models[1]);
    expect(places(center)).toEqual(['top-left', 'top-center']);

    const right = stub([
      [LEFT, TOP],
      [MIDDLE, TOP],
    ]);
    expect(layoutTitles(right.engine, graphOf(ladder))).toBe(right.models[2]);
    expect(places(right)).toEqual(['top-left', 'top-center', 'top-right']);

    const bottom = stub([
      [LEFT, TOP],
      [MIDDLE, TOP],
      [RIGHT, TOP],
    ]);
    expect(layoutTitles(bottom.engine, graphOf(ladder))).toBe(bottom.models[3]);
    expect(places(bottom)).toEqual(['top-left', 'top-center', 'top-right', 'bottom-center']);
  });

  it('moves only the groups whose title is still crossed', () => {
    // Lines through the first frame only, at its left and its middle.
    const s = stub([
      [LEFT, TOP],
      [MIDDLE, TOP],
    ]);
    const graph = graphOf(
      group('g', { titleLadder: 'bottom-center' }),
      group('free', { titleLadder: 'bottom-center' }),
      group('fixed', { titlePosition: 'top-center' })
    );
    layoutTitles(s.engine, graph);
    expect(places(s)).toEqual(['top-left', 'top-center', 'top-right']);
    expect(places(s, 'free')).toEqual(['top-left', 'top-left', 'top-left']);
    expect(places(s, 'fixed')).toEqual(['top-center', 'top-center', 'top-center']);
  });

  it('gives the engine a position and never the ladder mark, and leaves the graph as it was', () => {
    const s = stub([
      [LEFT, TOP],
      [MIDDLE, TOP],
      [RIGHT, TOP],
    ]);
    const graph = graphOf(group('g', { titleLadder: 'bottom-center' }), group('plain'));
    const before = JSON.parse(JSON.stringify(graph)) as LayoutGraph;
    layoutTitles(s.engine, graph);
    expect(graph).toEqual(before);
    expect(s.graphs).toHaveLength(4);
    for (const seen of s.graphs) {
      expect(seen.groups.some((g) => 'titleLadder' in g)).toBe(false);
      expect(seen.groups[0]!.titlePosition).toMatch(/^(top|bottom)-(left|center|right)$/);
      expect(seen.groups[1]).toBe(graph.groups[1]);
    }
  });

  it('swaps the top and bottom padding for the bottom-center step only', () => {
    const s = stub([
      [LEFT, TOP],
      [MIDDLE, TOP],
      [RIGHT, TOP],
    ]);
    layoutTitles(s.engine, graphOf(group('g', { titleLadder: 'bottom-center' })));
    expect(s.graphs.map((graph) => graph.groups[0]!.padding)).toEqual([
      { top: 30, right: 10, bottom: 12, left: 10 },
      { top: 30, right: 10, bottom: 12, left: 10 },
      { top: 30, right: 10, bottom: 12, left: 10 },
      { top: 12, right: 10, bottom: 30, left: 10 },
    ]);
  });

  it('lays out at most four times, and three where the ladder ends at top-right', () => {
    const lines: [number, [number, number]][] = [
      [LEFT, BOTH],
      [MIDDLE, BOTH],
      [RIGHT, BOTH],
    ];
    const four = stub(lines);
    layoutTitles(four.engine, graphOf(group('g', { titleLadder: 'bottom-center' })));
    expect(places(four)).toEqual(['top-left', 'top-center', 'top-right', 'bottom-center']);
    const three = stub(lines);
    layoutTitles(three.engine, graphOf(group('g', { titleLadder: 'top-right' })));
    expect(places(three)).toEqual(['top-left', 'top-center', 'top-right']);
  });

  it('caps the walk at four layouts even when a different group is crossed each round', () => {
    // Five ladder groups; on call k the engine crosses only group k % 5 at its current title.
    // Without a hard round cap this would take 3 * 5 + 1 = 16 calls.
    const groups = Array.from({ length: 5 }, (_, i) =>
      group(`g${i}`, { titleLadder: 'bottom-center' })
    );
    const seen: LayoutGraph[] = [];
    const models: LayoutModel[] = [];
    const engine: LayoutEngine = (graph) => {
      const round = seen.length;
      seen.push(graph);
      const placed = graph.groups.map((g, i): [string, LayoutModelGroup] => {
        const x0 = i * 200;
        const title = titlePoint(g, [x0, 0, x0 + 200, 100], 10, 10);
        return [g.id, { x: x0 + 100, y: 50, width: 200, height: 100, title }];
      });
      const target = placed[round % placed.length]![1].title.x;
      const model: LayoutModel = {
        width: 200 * graph.groups.length,
        height: 100,
        nodes: new Map(),
        edges: new Map([
          [
            'e0',
            {
              points: [
                { x: target, y: 0, axis: 'v' },
                { x: target, y: 100, axis: 'v' },
              ],
              ports: { source: 'bottom', target: 'top' },
            },
          ],
        ]),
        groups: new Map(placed),
        direction: 'TB',
      };
      models.push(model);
      return model;
    };
    const model = layoutTitles(engine, graphOf(...groups));
    expect(seen.length).toBeLessThanOrEqual(4);
    expect(seen).toHaveLength(4);
    // Every layout has one crossing, so the earliest wins.
    expect(model).toBe(models[0]);
  });

  it('stops when a layout puts the titles where the one before did', () => {
    // An engine that ignores the position: the second layout is the first again.
    const s = stub([[MIDDLE, TOP]], true);
    const model = layoutTitles(s.engine, graphOf(group('g', { titleLadder: 'bottom-center' })));
    expect(places(s)).toEqual(['top-left', 'top-center']);
    expect(model).toBe(s.models[0]);
  });

  it('takes a place that differs by rounding only as the same place', () => {
    // As ELK returns a title at 172.34 and then at 172.34000000000003.
    const s = stub([[MIDDLE, TOP]], true);
    const noisy: LayoutEngine = (graph, ctx) => {
      const model = s.engine(graph, ctx);
      for (const g of model.groups.values()) g.title.x += s.graphs.length * 3e-14 * g.title.x;
      return model;
    };
    layoutTitles(noisy, graphOf(group('g', { titleLadder: 'bottom-center' })));
    expect(places(s)).toEqual(['top-left', 'top-center']);
  });

  it('takes the layout with the fewest routes through titles when none is clear', () => {
    // Two lines through the left, one through the middle, two through the right.
    const s = stub([
      [LEFT - 5, BOTH],
      [LEFT + 5, BOTH],
      [MIDDLE, BOTH],
      [RIGHT - 5, BOTH],
      [RIGHT + 5, BOTH],
    ]);
    const graph = graphOf(group('g', { titleLadder: 'bottom-center' }));
    const model = layoutTitles(s.engine, graph);
    // top-center and bottom-center have one each: the earlier wins.
    expect(s.models).toHaveLength(4);
    expect(model).toBe(s.models[1]);
    expect(titleCrossings(s.graphs[1]!, model)).toEqual(['e2 x g']);
  });

  it('counts the routes through every title, also one that is not on the ladder', () => {
    // The second frame is at x 200 to 400. Its title, which is not on the ladder, is at the
    // bottom right, x 330 to 390: a line there runs through it only in the bottom band.
    const s = stub([
      [LEFT, BOTH],
      [MIDDLE, BOTH],
      [RIGHT, BOTH],
      [360, BOTH],
    ]);
    const graph = graphOf(
      group('g', { titleLadder: 'top-right' }),
      group('fixed', { titlePosition: 'bottom-right' })
    );
    const model = layoutTitles(s.engine, graph);
    expect(places(s, 'fixed')).toEqual(['bottom-right', 'bottom-right', 'bottom-right']);
    // Two routes through titles in every layout: the first wins.
    expect(model).toBe(s.models[0]);
    expect(titleCrossings(s.graphs[0]!, model)).toEqual(['e0 x g', 'e3 x fixed']);
  });

  it('takes the first layout with no crossed ladder title over one with fewer routes through titles', () => {
    // The ladder title is clear in the middle. A line through the fixed title stays.
    const s = stub([
      [LEFT, TOP],
      [300, BOTH],
    ]);
    const graph = graphOf(
      group('g', { titleLadder: 'bottom-center' }),
      group('fixed', { titlePosition: 'top-center' })
    );
    expect(layoutTitles(s.engine, graph)).toBe(s.models[1]);
  });

  it("passes on the warnings of the layout it keeps, and the context's other fields", () => {
    const s = stub([
      [LEFT, TOP],
      [MIDDLE, TOP],
    ]);
    const warnings: string[] = [];
    const options = { a: 1 };
    const seen: (LayoutContext | undefined)[] = [];
    const engine: LayoutEngine = (graph, ctx) => (seen.push(ctx), s.engine(graph, ctx));
    layoutTitles(engine, graphOf(group('g', { titleLadder: 'bottom-center' })), {
      options,
      warn: (w) => {
        warnings.push(w.message);
      },
    });
    expect(s.graphs).toHaveLength(3);
    expect(warnings).toEqual(['top-right']);
    for (const ctx of seen) expect(ctx!.options).toBe(options);
  });

  it('needs no context', () => {
    const s = stub([[LEFT, TOP]]);
    expect(layoutTitles(s.engine, graphOf(group('g', { titleLadder: 'top-right' })))).toBe(
      s.models[1]
    );
  });

  describe('a title that fills its frame, so every top place is the same', () => {
    const WIDE = { width: 180, height: 10 };

    it('goes straight to the bottom', () => {
      const s = stub([[MIDDLE, TOP]]);
      const graph = graphOf(group('g', { title: WIDE, titleLadder: 'bottom-center' }));
      const model = layoutTitles(s.engine, graph);
      expect(places(s)).toEqual(['top-left', 'bottom-center']);
      expect(model).toBe(s.models[1]);
    });

    it('goes straight to top-right where the ladder ends there', () => {
      const s = stub([[MIDDLE, TOP]]);
      layoutTitles(s.engine, graphOf(group('g', { title: WIDE, titleLadder: 'top-right' })));
      expect(places(s)).toEqual(['top-left', 'top-right']);
    });

    it('takes two layouts under an engine that ignores the position', () => {
      const s = stub([[MIDDLE, TOP]], true);
      layoutTitles(s.engine, graphOf(group('g', { title: WIDE, titleLadder: 'bottom-center' })));
      expect(s.graphs).toHaveLength(2);
    });
  });
});
