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
    // Craft a model where clearTitles has no position with >= 6px clearance,
    // but some positions have clearance >= -0.5 (within SLACK tolerance).
    // The fallback should move to the position with max clearance.
    const titleW = 40,
      titleH = 14;
    const padSide = 20;
    // Group: width 120, centered at 100 → x range [40, 160]
    // Title half = 20, room = 60 - 20 - 20 = 20 → center range [80, 120]
    // Edge at x=100 → span [74, 126] (= [100 - (6+20), 100 + (6+20)])
    // Candidates in room: [80, 120] (span endpoints 74, 126 are outside room)
    // Both are hit (inside span), so fits is empty → fallback fires.
    //
    // Clearance at c=80: inside span [74, 126] → 6 - min(80-74, 126-80) = 6 - 6 = 0
    // Clearance at c=120: inside span [74, 126] → 6 - min(120-74, 126-120) = 6 - 6 = 0
    // Both have clearance 0 (tie), left wins → c=80.
    //
    // Without fallback: title stays at x=100 (crossed).
    // With fallback: title moves to x=80 (clearance 0, just at the edge of SLACK tolerance).

    const graph: LayoutGraph = {
      direction: 'TB',
      nodes: [
        { id: 'a', width: 40, height: 30 },
        { id: 'b', width: 40, height: 30, parent: 'g' },
      ],
      edges: [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      groups: [
        {
          id: 'g',
          title: { width: titleW, height: titleH },
          padding: { top: 20, right: padSide, bottom: 20, left: padSide },
        },
      ],
      spacing: { node: 20, rank: 50, edge: 20 },
    };

    // Build a model with edge at x=100 crossing the title band at y=50
    const model: LayoutModel = {
      width: 120,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 100, y: 0, width: 40, height: 30 }],
        ['b', { x: 100, y: 100, width: 40, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        [
          'e',
          {
            points: [
              { x: 100, y: 0, axis: 'v' },
              { x: 100, y: 50, axis: 'v' },
              { x: 100, y: 100, axis: 'v' },
            ],
            ports: { source: 'bottom' as Side, target: 'top' as Side },
          },
        ],
      ]),
      groups: new Map([
        [
          'g',
          {
            x: 100,
            y: 75,
            width: 120,
            height: 150,
            title: { x: 100, y: 50 },
          },
        ],
      ]),
    };

    // Before fix: title stays at x=100 (crossed by edge)
    // After fix: title moves to x=80 (max clearance within room, 0px clearance)
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    // Title should have moved left to the position with max clearance
    expect(box.title.x).toBeLessThan(100);
    // Should be at x=80 (left edge of valid range)
    expect(box.title.x).toBeCloseTo(80, 4);
    // And the title should no longer cross the edge (within SLACK tolerance)
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('picks a midpoint between close spans for max clearance (#9127)', () => {
    // Group 160px wide, title 40px, padding 20px, box centered at x=100.
    // Three routes at x=60, 100, 142 crossing the title band.
    // reach = 6 + 20 = 26 → spans: [34,86], [74,126], [116,168].
    // room = 80 - 20 - 20 = 40 → valid center range [60, 140].
    // All span endpoints within room (74, 86, 116) are inside another span → fits empty.
    // Candidates: bounds 60, 140 and gap midpoints 80 and 121.
    // Clearance at 121: min(6-min(47,5), 6-min(5,47)) = 1 px — the best.
    // Without midpoints, no candidate has clearance >= -0.5 → title stuck at 100.
    const titleW = 40,
      titleH = 14;
    const padSide = 20;
    const graph: LayoutGraph = {
      direction: 'TB',
      nodes: [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b', minLen: 1 },
        { id: 'e2', source: 'a', target: 'b', minLen: 1 },
        { id: 'e3', source: 'a', target: 'b', minLen: 1 },
      ],
      groups: [
        {
          id: 'g',
          title: { width: titleW, height: titleH },
          padding: { top: 20, right: padSide, bottom: 20, left: padSide },
        },
      ],
      spacing: { node: 20, rank: 50, edge: 20 },
    };
    const model: LayoutModel = {
      width: 160,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 100, y: 0, width: 20, height: 30 }],
        ['b', { x: 100, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        [
          'e1',
          {
            points: [
              { x: 60, y: 0, axis: 'v' },
              { x: 60, y: 50, axis: 'v' },
              { x: 60, y: 100, axis: 'v' },
            ],
            ports: { source: 'bottom' as Side, target: 'top' as Side },
          },
        ],
        [
          'e2',
          {
            points: [
              { x: 100, y: 0, axis: 'v' },
              { x: 100, y: 50, axis: 'v' },
              { x: 100, y: 100, axis: 'v' },
            ],
            ports: { source: 'bottom' as Side, target: 'top' as Side },
          },
        ],
        [
          'e3',
          {
            points: [
              { x: 142, y: 0, axis: 'v' },
              { x: 142, y: 50, axis: 'v' },
              { x: 142, y: 100, axis: 'v' },
            ],
            ports: { source: 'bottom' as Side, target: 'top' as Side },
          },
        ],
      ]),
      groups: new Map([
        [
          'g',
          {
            x: 100,
            y: 75,
            width: 160,
            height: 150,
            title: { x: 100, y: 50 },
          },
        ],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    // Title should move to x=121 (midpoint between spans [74,126] and [116,168])
    expect(box.title.x).toBeCloseTo(121, 4);
  });

  it('uses the single clear point where merged obstacles touch, not raw span ends (#9127)', () => {
    // Touching-obstacle case: title 40 wide, room of centres [100, 124] around box.x = 112,
    // routes at x = 86, 94, 134 (reach = 6 + 20 = 26 -> spans [60,112], [68,120], [108,160]).
    // The obstacle stretches a title centre must avoid are the spans shrunk by GAP:
    // [66,106], [74,114], [114,154]. Merged they touch at x = 114, the one crossing-free
    // centre (the route at 94 sits on the title's left edge, the one at 134 on its right).
    // Raw span ends and consecutive-pair midpoints all land inside an obstacle and cross.
    const titleW = 40,
      titleH = 14;
    const padSide = 20;
    const graph: LayoutGraph = {
      direction: 'TB',
      nodes: [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b', minLen: 1 },
        { id: 'e2', source: 'a', target: 'b', minLen: 1 },
        { id: 'e3', source: 'a', target: 'b', minLen: 1 },
      ],
      groups: [
        {
          id: 'g',
          title: { width: titleW, height: titleH },
          padding: { top: 20, right: padSide, bottom: 20, left: padSide },
        },
      ],
      spacing: { node: 20, rank: 50, edge: 20 },
    };
    const model: LayoutModel = {
      width: 200,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 112, y: 0, width: 20, height: 30 }],
        ['b', { x: 112, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        ['e1', verticalEdge(86)],
        ['e2', verticalEdge(94)],
        ['e3', verticalEdge(134)],
      ]),
      groups: new Map([
        [
          'g',
          {
            x: 112,
            y: 75,
            width: 104,
            height: 150,
            title: { x: 112, y: 50 },
          },
        ],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(114, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('finds the optimal centre across three overlapping spans (#9127)', () => {
    // Narrow-gap case: title 40 wide, room of centres [60, 110] around box.x = 85,
    // routes at x = 60, 101, 109 (reach 26 -> spans [34,86], [75,127], [83,135]).
    // Shrunk by GAP the obstacles are [40,80], [81,121], [89,129]. Merged, the first two
    // leave a 1 px gap (80, 81) whose midpoint 80.5 is equidistant from the routes at 60
    // and 101 (+0.5 px clearance). Sorted span ends only offer 79 and 84.5, both worse.
    const titleW = 40,
      titleH = 14;
    const padSide = 20;
    const graph: LayoutGraph = {
      direction: 'TB',
      nodes: [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b', minLen: 1 },
        { id: 'e2', source: 'a', target: 'b', minLen: 1 },
        { id: 'e3', source: 'a', target: 'b', minLen: 1 },
      ],
      groups: [
        {
          id: 'g',
          title: { width: titleW, height: titleH },
          padding: { top: 20, right: padSide, bottom: 20, left: padSide },
        },
      ],
      spacing: { node: 20, rank: 50, edge: 20 },
    };
    const model: LayoutModel = {
      width: 200,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 85, y: 0, width: 20, height: 30 }],
        ['b', { x: 85, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        ['e1', verticalEdge(60)],
        ['e2', verticalEdge(101)],
        ['e3', verticalEdge(109)],
      ]),
      groups: new Map([
        [
          'g',
          {
            x: 85,
            y: 75,
            width: 130,
            height: 150,
            title: { x: 85, y: 50 },
          },
        ],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(80.5, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('keeps a crossed title that is already clearance-free rather than moving it worse (#9127)', () => {
    // Regression: title 40 wide, box.x = 100, room = 0.3 ([99.7, 100.3]), routes at 80.2
    // and 119.8. The initial centre x = 100 has clearance -0.2 (already uncrossed under the
    // 0.5 SLACK), but the clamped sweep only offers the bounds 99.7 and 100.3, both -0.5.
    // The fallback must keep x = 100, not regress to 99.7.
    const titleW = 40,
      titleH = 14;
    const graph = baseGraph(
      [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [group('g', { width: titleW, height: titleH })]
    );
    const model: LayoutModel = {
      width: 120,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 100, y: 0, width: 20, height: 30 }],
        ['b', { x: 100, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        ['e1', verticalEdge(80.2)],
        ['e2', verticalEdge(119.8)],
      ]),
      groups: new Map([
        ['g', { x: 100, y: 75, width: 80.6, height: 150, title: { x: 100, y: 50 } }],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(100, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('keeps a sub-SLACK crossed title even when a clear span end fits (#9127)', () => {
    // Regression: title 40 wide, box.x = 100, room = 30 ([70, 130]), one route at x = 100.
    // reach = 6 + 20 = 26 -> span [74, 126]; the title sits at x = 80.2, clearance -0.2, which
    // titleCrossings already treats as uncrossed. Both span ends 74 and 126 are inside room
    // and clear at d = 0, so the fits branch has a place to move to (74, nearest). The SLACK
    // guard must fire before the branch and leave the title at 80.2.
    const titleW = 40,
      titleH = 14;
    const graph = baseGraph(
      [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [group('g', { width: titleW, height: titleH })]
    );
    const model: LayoutModel = {
      width: 140,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 100, y: 0, width: 20, height: 30 }],
        ['b', { x: 100, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([['e', verticalEdge(100)]]),
      groups: new Map([
        ['g', { x: 100, y: 75, width: 140, height: 150, title: { x: 80.2, y: 50 } }],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(80.2, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('finds an interior gap narrower than 2*SLACK between merged obstacles (#9127)', () => {
    // Regression: title 40 wide, room = 30 ([70, 130]) around box.x = 100, routes at
    // 70, 109.4 and 140. Shrunk by GAP the obstacles are [50, 90], [89.4, 129.4] and
    // [120, 160]: the first two leave a 0.6 px gap whose midpoint 89.7 has clearance -0.3
    // (uncrossed under SLACK). With `start >= reach` the sweep dropped it and the title
    // stayed at 100 (clearance -10.6), cut by a route.
    const titleW = 40,
      titleH = 14;
    const graph = baseGraph(
      [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      [
        { id: 'e1', source: 'a', target: 'b', minLen: 1 },
        { id: 'e2', source: 'a', target: 'b', minLen: 1 },
        { id: 'e3', source: 'a', target: 'b', minLen: 1 },
      ],
      [group('g', { width: titleW, height: titleH })]
    );
    const model: LayoutModel = {
      width: 200,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 100, y: 0, width: 20, height: 30 }],
        ['b', { x: 100, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        ['e1', verticalEdge(70)],
        ['e2', verticalEdge(109.4)],
        ['e3', verticalEdge(140)],
      ]),
      groups: new Map([
        ['g', { x: 100, y: 75, width: 140, height: 150, title: { x: 100, y: 50 } }],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(89.7, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('sweeps a sub-SLACK gap to a crossing-free centre past a title-edge route (#9127)', () => {
    // Regression: title 40 wide, centre range [105, 125] around box.x = 115, routes at
    // x = 100 and 139.25. Shrunk obstacles are [80, 120] and [119.25, 159.25]: they leave a
    // 0.75 px gap whose midpoint 119.625 has clearance -0.375 (titleCrossings empty). The
    // initial centre 115 crosses route 100 (clearance -5), so the fallback must move it.
    const titleW = 40,
      titleH = 14;
    const graph = baseGraph(
      [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      [
        { id: 'e1', source: 'a', target: 'b', minLen: 1 },
        { id: 'e2', source: 'a', target: 'b', minLen: 1 },
      ],
      [group('g', { width: titleW, height: titleH })]
    );
    const model: LayoutModel = {
      width: 200,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 115, y: 0, width: 20, height: 30 }],
        ['b', { x: 115, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        ['e1', verticalEdge(100)],
        ['e2', verticalEdge(139.25)],
      ]),
      groups: new Map([
        ['g', { x: 115, y: 75, width: 100, height: 150, title: { x: 115, y: 50 } }],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(119.625, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('ignores a route in the outer SLACK of the band, as titleCrossings does (#9127)', () => {
    // Regression: a horizontal route at y = 56.8 sits 0.2 px inside the top of the 43..57
    // band, so titleCrossings, whose title box shrinks by SLACK at each side (43.5..56.5),
    // does not count it. `spans` tested the full band, so that route became an obstacle and
    // covered both 6 px-clear span ends (74, 126), leaving the title on the crossed vertical
    // route at x = 100. With the same SLACK in `spans`, only the vertical route is an
    // obstacle and the title moves to 74, a place titleCrossings already counts as clear.
    const titleW = 40,
      titleH = 14;
    const graph = baseGraph(
      [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      [
        { id: 'e1', source: 'a', target: 'b', minLen: 1 },
        { id: 'e2', source: 'a', target: 'b', minLen: 1 },
      ],
      [group('g', { width: titleW, height: titleH })]
    );
    const model: LayoutModel = {
      width: 200,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 100, y: 0, width: 20, height: 30 }],
        ['b', { x: 100, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        ['e1', verticalEdge(100)],
        [
          'e2',
          {
            points: [
              { x: 60, y: 56.8, axis: 'h' },
              { x: 140, y: 56.8, axis: 'h' },
            ],
            ports: { source: 'right' as Side, target: 'left' as Side },
          },
        ],
      ]),
      groups: new Map([
        ['g', { x: 100, y: 75, width: 140, height: 150, title: { x: 100, y: 50 } }],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    expect(box.title.x).toBeCloseTo(74, 6);
    expect(titleCrossings(graph, model)).toEqual([]);
  });

  it('keeps a crossed title in place when room < 0 (padding exceeds available space) (#9127)', () => {
    // Group with large padding relative to its width: room = box.width/2 - max(pad) - half < 0.
    // The fallback must not pick inverted bounds. Title stays at its initial position.
    const titleW = 40,
      titleH = 14;
    const graph: LayoutGraph = {
      direction: 'TB',
      nodes: [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      edges: [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      groups: [
        {
          id: 'g',
          title: { width: titleW, height: titleH },
          padding: { top: 20, right: 50, bottom: 20, left: 50 },
        },
      ],
      spacing: { node: 20, rank: 50, edge: 20 },
    };
    // box.width = 120, half = 20 → room = 60 - 50 - 20 = -10 (negative)
    const model: LayoutModel = {
      width: 120,
      height: 200,
      direction: 'TB',
      nodes: new Map([
        ['a', { x: 100, y: 0, width: 20, height: 30 }],
        ['b', { x: 100, y: 100, width: 20, height: 30 }],
      ]),
      edges: new Map<string, LayoutModelEdge>([
        [
          'e',
          {
            points: [
              { x: 100, y: 0, axis: 'v' },
              { x: 100, y: 50, axis: 'v' },
              { x: 100, y: 100, axis: 'v' },
            ],
            ports: { source: 'bottom' as Side, target: 'top' as Side },
          },
        ],
      ]),
      groups: new Map([
        [
          'g',
          {
            x: 100,
            y: 75,
            width: 120,
            height: 150,
            title: { x: 100, y: 50 },
          },
        ],
      ]),
    };
    clearTitles(graph, model);
    const box = model.groups.get('g')!;
    // Title must stay at its initial x (100) since room < 0
    expect(box.title.x).toBeCloseTo(100, 6);
  });

  it('keeps a crossed title centred via layered() when the group is too tight for any shift', () => {
    // End-to-end via layered(): group with large padding, narrow content, wide title.
    // room = box.width/2 - max(pad) - half < 0 → title must not shift to an invalid position.
    const titleW = 40,
      titleH = 14;
    const g = baseGraph(
      [
        { id: 'a', width: 20, height: 30 },
        { id: 'b', width: 20, height: 30, parent: 'g' },
      ],
      [{ id: 'e', source: 'a', target: 'b', minLen: 1 }],
      [
        group(
          'g',
          { width: titleW, height: titleH },
          {
            padding: { top: 20, right: 50, bottom: 20, left: 50 },
          }
        ),
      ]
    );
    const model = layered(g);
    const box = model.groups.get('g')!;
    // Title stays at the group's x centre (no valid room to shift into)
    expect(box.title.x).toBeCloseTo(box.x, 4);
    // Title left/right edges stay within the group frame
    expect(box.title.x - titleW / 2).toBeGreaterThanOrEqual(box.x - box.width / 2 - 1e-6);
    expect(box.title.x + titleW / 2).toBeLessThanOrEqual(box.x + box.width / 2 + 1e-6);
  });
});
