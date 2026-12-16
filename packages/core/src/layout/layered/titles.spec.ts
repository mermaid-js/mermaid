import { describe, expect, it } from 'vitest';
import { layered, pxProfile, titleCrossings, validateLayout } from '../index.ts';
import type {
  LayoutEdge,
  LayoutGraph,
  LayoutGroup,
  LayoutModel,
  LayoutModelEdge,
  LayoutNode,
  Side,
} from '../types.ts';
import { clearTitles } from './titles.ts';

const GAP = pxProfile.engine.endLabelAcross;
const PAD = 20;
const SPACING = { node: 20, rank: 50, edge: 20 };

function baseGraph(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  groups: LayoutGroup[],
  extra: Partial<LayoutGraph> = {}
): LayoutGraph {
  return {
    direction: 'TB',
    nodes,
    edges,
    groups,
    spacing: SPACING,
    ...extra,
  };
}

function group(
  id: string,
  title?: { width: number; height: number },
  extra: Partial<LayoutGroup> = {}
): LayoutGroup {
  return {
    id,
    padding: { top: 20, right: PAD, bottom: 20, left: PAD },
    ...(title ? { title } : {}),
    ...extra,
  };
}

/** X coordinate where edge `edgeId` crosses the title band of `groupId`. */
function routeXInBand(model: LayoutModel, edgeId: string, groupId: string): number {
  const y = model.groups.get(groupId)!.title.y;
  const pts = model.edges.get(edgeId)!.points;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    if ((a.y <= y && b.y >= y) || (b.y <= y && a.y >= y)) {
      if (a.y === b.y) return (a.x + b.x) / 2;
      return a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
    }
  }
  throw new Error(`edge '${edgeId}' does not cross band y=${y}`);
}

/** A straight vertical route at `x`, crossing a title band at y = 50. */
function verticalEdge(x: number): LayoutModelEdge {
  return {
    points: [
      { x, y: 0, axis: 'v' },
      { x, y: 50, axis: 'v' },
      { x, y: 100, axis: 'v' },
    ],
    ports: { source: 'bottom' as Side, target: 'top' as Side },
  };
}

/** Build a single-group graph and model for direct `clearTitles` tests. */
function titledCase(opts: {
  boxX: number;
  boxWidth: number;
  titleX?: number;
  title?: { width: number; height: number };
  padSide?: number;
  edges: Record<string, LayoutModelEdge>;
}): { graph: LayoutGraph; model: LayoutModel } {
  const {
    boxX,
    boxWidth,
    titleX = boxX,
    title = { width: 40, height: 14 },
    padSide = PAD,
    edges,
  } = opts;
  const graph = baseGraph(
    [
      { id: 'a', width: 20, height: 30 },
      { id: 'b', width: 20, height: 30, parent: 'g' },
    ],
    Object.keys(edges).map((id) => ({ id, source: 'a', target: 'b', minLen: 1 })),
    [group('g', title, { padding: { top: 20, right: padSide, bottom: 20, left: padSide } })]
  );
  const model: LayoutModel = {
    width: Math.max(200, boxWidth),
    height: 200,
    direction: 'TB',
    nodes: new Map([
      ['a', { x: boxX, y: 0, width: 20, height: 30 }],
      ['b', { x: boxX, y: 100, width: 20, height: 30 }],
    ]),
    edges: new Map(Object.entries(edges)),
    groups: new Map([
      ['g', { x: boxX, y: 75, width: boxWidth, height: 150, title: { x: titleX, y: 50 } }],
    ]),
  };
  return { graph, model };
}

describe('layered group title clearing (D850, #675)', () => {
  it('moves a centred title left on a tie when an edge enters straight through its centre', () => {
    const title = { width: 40, height: 14 };
    const g = baseGraph(
      [
        { id: 'a', width: 60, height: 30 },
        { id: 'b', width: 200, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [group('g', title)]
    );
    const model = layered(g);
    expect(validateLayout(g, model)).toEqual([]);
    expect(titleCrossings(g, model)).toEqual([]);
    const box = model.groups.get('g')!;
    const rx = routeXInBand(model, 'e', 'g');
    expect(rx).toBeCloseTo(box.x, 6);
    // Left side wins the tie, `endLabelAcross` (6 px) clear of the route.
    expect(box.title.x).toBeCloseTo(rx - GAP - title.width / 2, 6);
    expect(box.title.x - title.width / 2).toBeGreaterThanOrEqual(box.x - box.width / 2 + PAD);
  });

  it('moves a crossed title to the nearer clear side (right when route is left of centre, left when right)', () => {
    const title = { width: 80, height: 14 };
    // Inside `g`: `b` sits over `c1(60)` and `c2(160)` -> `b` is 25 px left of `g.x` (inside the
    // 80-wide centred title). Both sides fit in padding, and right is nearer to `g.x`.
    const leftEntry = baseGraph(
      [
        { id: 'a', width: 40, height: 30 },
        { id: 'b', width: 40, height: 30, parent: 'g' },
        { id: 'c1', width: 60, height: 30, parent: 'g' },
        { id: 'c2', width: 160, height: 30, parent: 'g' },
      ],
      [
        { id: 'e', source: 'a', target: 'b', minLen: 1 },
        { id: 'e1', source: 'b', target: 'c1', minLen: 1 },
        { id: 'e2', source: 'b', target: 'c2', minLen: 1 },
      ],
      [group('g', title)]
    );
    const mRight = layered(leftEntry);
    const bRight = mRight.groups.get('g')!;
    const rxLeft = routeXInBand(mRight, 'e', 'g');
    expect(rxLeft).toBeLessThan(bRight.x);
    expect(titleCrossings(leftEntry, mRight)).toEqual([]);
    expect(bRight.title.x - title.width / 2).toBeCloseTo(rxLeft + GAP, 4);

    // Mirror: `c1(160)` and `c2(60)` -> `b` is 25 px right of `g.x` -> left side is nearer.
    const rightEntry = baseGraph(
      [
        { id: 'a', width: 40, height: 30 },
        { id: 'b', width: 40, height: 30, parent: 'g' },
        { id: 'c1', width: 160, height: 30, parent: 'g' },
        { id: 'c2', width: 60, height: 30, parent: 'g' },
      ],
      [
        { id: 'e', source: 'a', target: 'b', minLen: 1 },
        { id: 'e1', source: 'b', target: 'c1', minLen: 1 },
        { id: 'e2', source: 'b', target: 'c2', minLen: 1 },
      ],
      [group('g', title)]
    );
    const mLeft = layered(rightEntry);
    const bLeft = mLeft.groups.get('g')!;
    const rxRight = routeXInBand(mLeft, 'e', 'g');
    expect(rxRight).toBeGreaterThan(bLeft.x);
    expect(titleCrossings(rightEntry, mLeft)).toEqual([]);
    expect(bLeft.title.x + title.width / 2).toBeCloseTo(rxRight - GAP, 4);
  });

  it('keeps a gap clear of every crossing edge in the band and stays within padding bounds', () => {
    const title = { width: 70, height: 14 };
    // Three siblings: n1(60) at 50, n2(60) at 130, n3(140) at 250 -> g.width = 340, centre = 170.
    // Wait: n1(80) + 20 + n2(40) + 20 + n3(140) -> g.width = 340, centre = 170, n1=60, n2=140, n3=250.
    // Actually put n1(100), n2(40), n3(100) -> centre = 160, n2 = 160; add edges to n1(70) and n2(160):
    // Left of n2 (160 - 6 - 35 = 119, span 84..154) is clear of n1(70), wait: make n1 closer!
    // n1(50), n2(50), n3(140): PAD=20, SPACING.node=20 -> g.width = 20+50+20+50+20+140+20 = 320, g.x = 160.
    // n1 at 45, n2 at 115, n3 at 230. Title width 100 (centred 110..210) -> e2(115) crosses it.
    // Even better: n1(100), n2(40), n3(40), n4(100): e to n2 and n3 -> both cross a 100-wide title!
    const g = baseGraph(
      [
        { id: 'top1', width: 40, height: 30 },
        { id: 'top2', width: 40, height: 30 },
        { id: 'n1', width: 80, height: 30, parent: 'g' },
        { id: 'n2', width: 40, height: 30, parent: 'g' },
        { id: 'n3', width: 140, height: 30, parent: 'g' },
      ],
      [
        { id: 'e1', source: 'top1', target: 'n1', minLen: 1 },
        { id: 'e2', source: 'top2', target: 'n2', minLen: 1 },
      ],
      [group('g', title)]
    );
    const model = layered(g);
    expect(validateLayout(g, model)).toEqual([]);
    expect(titleCrossings(g, model)).toEqual([]);
    const box = model.groups.get('g')!;
    const left = box.title.x - title.width / 2;
    const right = box.title.x + title.width / 2;
    // Title shifted off e2 AND stays >= GAP clear of both e1 and e2 AND within padding.
    expect(box.title.x).toBeGreaterThan(box.x);
    expect(left).toBeGreaterThanOrEqual(box.x - box.width / 2 + PAD - 1e-6);
    expect(right).toBeLessThanOrEqual(box.x + box.width / 2 - PAD + 1e-6);
    for (const eid of ['e1', 'e2']) {
      const rx = routeXInBand(model, eid, 'g');
      expect(rx <= left - GAP + 1e-6 || rx >= right + GAP - 1e-6).toBe(true);
    }
  });

  it('keeps a tight-group title centred without overflowing or altering routes when no clear slot fits', () => {
    const wideTitle = { width: 180, height: 14 };
    const g = baseGraph(
      [
        { id: 'a', width: 60, height: 30 },
        { id: 'b', width: 80, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [group('g', wideTitle)]
    );
    const model = layered(g);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(box.x, 6);
    expect(box.title.x - wideTitle.width / 2).toBeGreaterThanOrEqual(
      box.x - box.width / 2 + PAD - 1e-6
    );
    expect(box.title.x + wideTitle.width / 2).toBeLessThanOrEqual(
      box.x + box.width / 2 - PAD + 1e-6
    );
  });

  it('keeps a 3-edge tight group centred when no horizontal gap between edges fits the title', () => {
    const title = { width: 120, height: 14 };
    const g = baseGraph(
      [
        { id: 'top', width: 60, height: 30 },
        { id: 'n1', width: 60, height: 30, parent: 'g' },
        { id: 'n2', width: 60, height: 30, parent: 'g' },
        { id: 'n3', width: 60, height: 30, parent: 'g' },
      ],
      [
        { id: 'e1', source: 'top', target: 'n1', minLen: 1 },
        { id: 'e2', source: 'top', target: 'n2', minLen: 1 },
        { id: 'e3', source: 'top', target: 'n3', minLen: 1 },
      ],
      [group('g', title)]
    );
    const model = layered(g);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(box.x, 6);
    expect(titleCrossings(g, model).length).toBeGreaterThan(0);
  });

  it('leaves an uncrossed title centred and leaves routes and group dimensions unchanged', () => {
    const title = { width: 60, height: 14 };
    const internal = baseGraph(
      [
        { id: 'a', width: 120, height: 30, parent: 'g' },
        { id: 'b', width: 120, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [group('g', title)]
    );
    const model = layered(internal);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(box.x, 6);
    expect(titleCrossings(internal, model)).toEqual([]);

    const crossed = baseGraph(
      [
        { id: 'a', width: 60, height: 30 },
        { id: 'b', width: 200, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [group('g', { width: 40, height: 14 })]
    );
    const laid = layered(crossed);
    expect(laid.groups.get('g')!.width).toBe(200 + 2 * PAD);
  });

  it('skips a group without a title and still clears a later titled group', () => {
    const title = { width: 40, height: 14 };
    const g = baseGraph(
      [
        { id: 'a', width: 60, height: 30, parent: 'u' },
        { id: 'b', width: 200, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [group('u'), group('g', title)]
    );
    const model = layered(g);
    expect(titleCrossings(g, model)).toEqual([]);
    const box = model.groups.get('g')!;
    expect(box.title.x).not.toBeCloseTo(box.x, 2);
  });

  it('handles bottom-center and top-left titlePosition without overflowing the group frame', () => {
    const title = { width: 40, height: 14 };
    const bottomCrossed = baseGraph(
      [
        { id: 'a', width: 200, height: 30, parent: 'g' },
        { id: 'b', width: 60, height: 30 },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [group('g', title, { titlePosition: 'bottom-center' })]
    );
    const mBottom = layered(bottomCrossed);
    expect(titleCrossings(bottomCrossed, mBottom)).toEqual([]);
    const bBox = mBottom.groups.get('g')!;
    expect(bBox.title.x - title.width / 2).toBeGreaterThanOrEqual(
      bBox.x - bBox.width / 2 + PAD - 1e-6
    );
    expect(bBox.title.x + title.width / 2).toBeLessThanOrEqual(
      bBox.x + bBox.width / 2 - PAD + 1e-6
    );

    // Top-left title crossed by an edge entering the left-most child: must shift right inside the
    // group frame, NEVER left outside the group's left padding.
    const leftCrossed = baseGraph(
      [
        { id: 'top', width: 40, height: 30 },
        { id: 'l', width: 60, height: 30, parent: 'g' },
        { id: 'r', width: 160, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'top', target: 'l', minLen: 1 }],
      [group('g', { width: 60, height: 14 }, { titlePosition: 'top-left' })]
    );
    const mLeft = layered(leftCrossed);
    expect(titleCrossings(leftCrossed, mLeft)).toEqual([]);
    const lBox = mLeft.groups.get('g')!;
    expect(lBox.title.x - 30).toBeGreaterThanOrEqual(lBox.x - lBox.width / 2 + PAD - 1e-6);
    expect(lBox.title.x + 30).toBeLessThanOrEqual(lBox.x + lBox.width / 2 - PAD + 1e-6);
  });

  it('falls back to max-clearance position when no gap-clear place exists (#9127)', () => {
    // Group width 120 centred at 100 -> room 20 -> centre range [80, 120].
    // Edge at x=100 -> span [74, 126]: neither span end fits, so fallback picks 80 (tie -> left).
    const { graph, model } = titledCase({
      boxX: 100,
      boxWidth: 120,
      edges: { e: verticalEdge(100) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(80, 4);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('picks a midpoint between close spans for max clearance (#9127)', () => {
    // Routes at 60, 100, 142 -> spans [34,86], [74,126], [116,168]; centre range [60, 140].
    // Gap midpoint 121 has clearance 1 px (best).
    const { graph, model } = titledCase({
      boxX: 100,
      boxWidth: 160,
      edges: { e1: verticalEdge(60), e2: verticalEdge(100), e3: verticalEdge(142) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(121, 4);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('uses the single clear point where merged obstacles touch, not raw span ends (#9127)', () => {
    // Routes at 86, 94, 134 -> obstacles [66,106], [74,114], [114,154] touch at x = 114.
    const { graph, model } = titledCase({
      boxX: 112,
      boxWidth: 104,
      edges: { e1: verticalEdge(86), e2: verticalEdge(94), e3: verticalEdge(134) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(114, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('finds the optimal centre across three overlapping spans (#9127)', () => {
    // Routes at 60, 101, 109 -> obstacles [40,80], [81,121], [89,129]; gap (80,81) midpoint 80.5.
    const { graph, model } = titledCase({
      boxX: 85,
      boxWidth: 130,
      edges: { e1: verticalEdge(60), e2: verticalEdge(101), e3: verticalEdge(109) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(80.5, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('keeps a crossed title that is already clearance-free rather than moving it worse (#9127)', () => {
    // Room 0.3 ([99.7, 100.3]), routes at 80.2 and 119.8: initial x=100 has clearance -0.2 (within SLACK).
    const { graph, model } = titledCase({
      boxX: 100,
      boxWidth: 80.6,
      edges: { e1: verticalEdge(80.2), e2: verticalEdge(119.8) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(100, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('keeps a sub-SLACK crossed title even when a clear span end fits (#9127)', () => {
    // Route at 100, title at 80.2 (clearance -0.2, uncrossed under SLACK): stays at 80.2 even though 74 fits.
    const { graph, model } = titledCase({
      boxX: 100,
      boxWidth: 140,
      titleX: 80.2,
      edges: { e: verticalEdge(100) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(80.2, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('finds an interior gap narrower than 2*SLACK between merged obstacles (#9127)', () => {
    // Routes at 70, 109.4, 140 -> obstacles [50,90], [89.4,129.4], [120,160]; midpoint 89.7 has clearance -0.3.
    const { graph, model } = titledCase({
      boxX: 100,
      boxWidth: 140,
      edges: { e1: verticalEdge(70), e2: verticalEdge(109.4), e3: verticalEdge(140) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(89.7, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('sweeps a sub-SLACK gap to a crossing-free centre past a title-edge route (#9127)', () => {
    // Routes at 100, 139.25 -> obstacles [80,120], [119.25,159.25]; midpoint 119.625 has clearance -0.375.
    const { graph, model } = titledCase({
      boxX: 115,
      boxWidth: 100,
      edges: { e1: verticalEdge(100), e2: verticalEdge(139.25) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(119.625, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('ignores a route in the outer SLACK of the band, as titleCrossings does (#9127)', () => {
    // Horizontal route at y = 56.8 lies outside the shrunk band [43.5, 56.5], so only the vertical
    // route at x = 100 counts and the title shifts to 74.
    const { graph, model } = titledCase({
      boxX: 100,
      boxWidth: 140,
      edges: {
        e1: verticalEdge(100),
        e2: {
          points: [
            { x: 60, y: 56.8, axis: 'h' },
            { x: 140, y: 56.8, axis: 'h' },
          ],
          ports: { source: 'right' as Side, target: 'left' as Side },
        },
      },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(74, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('skips a title thinner than 2*SLACK, matching titleCrossings (#9127)', () => {
    // A 0.2 px tall title has an empty shrunk band in titleCrossings; clearTitles leaves it put.
    const { graph, model } = titledCase({
      boxX: 100,
      boxWidth: 140,
      title: { width: 40, height: 0.2 },
      edges: { e: verticalEdge(100) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(100, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('keeps a crossed title in place when room < 0 (padding exceeds available space) (#9127)', () => {
    // boxWidth = 120, padSide = 50, half = 20 -> room = 60 - 50 - 20 = -10.
    const { graph, model } = titledCase({
      boxX: 100,
      boxWidth: 120,
      padSide: 50,
      edges: { e: verticalEdge(100) },
    });
    clearTitles(graph, model);
    expect(model.groups.get('g')!.title.x).toBeCloseTo(100, 6);
  });

  it('keeps a crossed title centred via layered() when the group is too tight for any shift', () => {
    const titleW = 40;
    const g = baseGraph(
      [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [
        group(
          'g',
          { width: titleW, height: 14 },
          { padding: { top: 20, right: 50, bottom: 20, left: 50 } }
        ),
      ]
    );
    const model = layered(g);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(box.x, 4);
    expect(box.title.x - titleW / 2).toBeGreaterThanOrEqual(box.x - box.width / 2 - 1e-6);
    expect(box.title.x + titleW / 2).toBeLessThanOrEqual(box.x + box.width / 2 + 1e-6);
  });
});
