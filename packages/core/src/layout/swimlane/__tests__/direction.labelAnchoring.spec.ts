// `anchorLabelsToPolyline` (`direction/labelAnchoring.ts`): where an edge's label box sits on its
// route. Each case builds a small layout by hand and asserts the label's centre and lane, so the
// file can be split (#709) without a layout snapshot standing in for these rules.
import { describe, expect, it } from 'vitest';
import type { Point } from '../../types.ts';
import type { Edge, Node } from '../layoutData.ts';
import { EDGE_ROUTING } from '../config.ts';
import { anchorLabelsToPolyline } from '../direction/labelAnchoring.ts';
import { node } from './internalData.ts';

/** `LABEL_ENDPOINT_CLEARANCE` in labelAnchoring.ts: free run kept between a label and a route end. */
const END_GAP = 12;
/** `LABEL_BEND_CLEARANCE` in labelAnchoring.ts: v12's corner margin (`CORNER_RADIUS * sqrt(2)`). */
const CORNER_REACH = EDGE_ROUTING.CORNER_RADIUS * Math.SQRT2;
/** `LABEL_PLACEMENT_BUFFER`: margin around a label inside which a foreign node or edge blocks it. */
const BUFFER = 3;
/** The label sizes the cases use: wide (long axis horizontal), tall, and square. */
const WIDE = { width: 40, height: 16 };
const TALL = { width: 16, height: 40 };
const SQUARE = { width: 30, height: 30 };
/** Where a label starts: far outside every lane, so a label that is still here was not anchored. */
const UNPLACED = { x: -500, y: -500, parentId: 'unplaced' };

/** A lane: a group with no parent, as the lane model reads it, given by its four sides. */
const lane = (id: string, left: number, top: number, right: number, bottom: number): Node =>
  node({
    id,
    isGroup: true,
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  });
/** One lane that holds every route below: 400 across, 200 down. */
const lane0 = () => lane('lane', 0, 0, 400, 200);
/** A placed obstacle node, given by its four sides. */
const block = (id: string, left: number, top: number, right: number, bottom: number): Node =>
  node({
    id,
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width: right - left,
    height: bottom - top,
  });
const labelBox = (size: { width: number; height: number }, id = 'L'): Node =>
  node({ id, isEdgeLabel: true, ...size, ...UNPLACED });
const route = (...xy: [number, number][]): Point[] => xy.map(([x, y]) => ({ x, y }));
const labelled = (points: Point[] | undefined, id = 'e', labelNodeId = 'L'): Edge => ({
  id,
  start: `${id}-from`,
  end: `${id}-to`,
  points,
  labelNodeId,
});
/** An edge with no label: only an obstacle for the others. */
const bare = (points: Point[], id = 'F'): Edge => ({ id, start: 'X', end: 'Y', points });

function anchor(nodes: Node[], edges: Edge[]): Map<string, Node> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  anchorLabelsToPolyline(edges, byId);
  return byId;
}
const where = (byId: Map<string, Node>, id = 'L') => {
  const n = byId.get(id)!;
  return { x: n.x, y: n.y, parentId: n.parentId };
};
const stays = { x: UNPLACED.x, y: UNPLACED.y, parentId: UNPLACED.parentId };
/** Anchor one labelled edge on `route` in the default lane, with `extra` nodes and edges. */
const anchoredOn = (points: Point[], size = WIDE, extra: { nodes?: Node[]; edges?: Edge[] } = {}) =>
  where(
    anchor(
      [lane0(), labelBox(size), ...(extra.nodes ?? [])],
      [labelled(points), ...(extra.edges ?? [])]
    )
  );
const inLane = (x: number, y: number) => ({ x, y, parentId: 'lane' });

describe('anchorLabelsToPolyline: which leg hosts the label', () => {
  it('uses the middle leg of a three-leg route, not a longer end leg', () => {
    expect(anchoredOn(route([20, 50], [150, 50], [150, 150], [380, 150]))).toEqual(
      inLane(150, 100)
    );
  });

  it('may use any leg of a route with fewer than three, preferring the label long axis', () => {
    const lShape = route([20, 50], [300, 50], [300, 150]);
    expect(anchoredOn(lShape, WIDE)).toEqual(inLane(160, 50));
    expect(anchoredOn(lShape, TALL)).toEqual(inLane(300, 100));
  });

  describe('among the middle legs of a staircase', () => {
    const staircase = route([20, 20], [60, 20], [60, 60], [200, 60], [200, 160], [380, 160]);
    it('a wide label takes the horizontal leg although a vertical one is longer', () => {
      expect(anchoredOn(staircase, WIDE)).toEqual(inLane(130, 60));
    });
    it('a tall label takes the longest vertical leg', () => {
      expect(anchoredOn(staircase, TALL)).toEqual(inLane(200, 110));
    });
    it('a square label counts as wide', () => {
      expect(anchoredOn(staircase, SQUARE)).toEqual(inLane(130, 60));
    });
  });

  it.each([
    {
      name: 'the shorter leg first',
      steps: route(
        [20, 20],
        [60, 20],
        [60, 40],
        [120, 40],
        [120, 80],
        [300, 80],
        [300, 120],
        [380, 120]
      ),
      expected: inLane(210, 80),
    },
    {
      name: 'the longer leg first',
      steps: route(
        [20, 20],
        [60, 20],
        [60, 40],
        [240, 40],
        [240, 80],
        [300, 80],
        [300, 120],
        [380, 120]
      ),
      expected: inLane(150, 40),
    },
  ])('takes the longest of the horizontal middle legs: $name', (c) => {
    expect(anchoredOn(c.steps)).toEqual(c.expected);
  });

  // Neither horizontal middle leg is as long as the 40-wide label, so neither can hold it clear of
  // its two bends: the label goes to the last leg, whichever order the short legs come in.
  it.each([
    {
      name: 'the shorter leg first',
      steps: route(
        [20, 20],
        [60, 20],
        [60, 40],
        [99, 40],
        [99, 60],
        [140, 60],
        [140, 80],
        [300, 80]
      ),
      expected: inLane(220, 80),
    },
    {
      name: 'the longer leg first',
      steps: route(
        [20, 20],
        [60, 20],
        [60, 40],
        [101, 40],
        [101, 60],
        [140, 60],
        [140, 80],
        [300, 80]
      ),
      expected: inLane(220, 80),
    },
  ])('leaves two horizontal legs too short for the label clear of their bends: $name', (c) => {
    expect(anchoredOn(c.steps)).toEqual(c.expected);
  });

  it('leaves two equally long horizontal legs that cannot hold the label clear of their bends', () => {
    // 42 is the label's 40 plus the 2 units of slack it needs to count as fitting, short of the
    // 54 it needs with room for the rounded corner at either end.
    const steps = route(
      [20, 20],
      [60, 20],
      [60, 40],
      [102, 40],
      [102, 60],
      [144, 60],
      [144, 80],
      [300, 80]
    );
    expect(anchoredOn(steps)).toEqual(inLane(222, 80));
  });

  it.each([
    {
      name: 'the shorter leg first',
      steps: route([20, 20], [60, 20], [60, 40], [100, 40], [100, 70], [300, 70]),
      expected: inLane(80, 40),
    },
    {
      name: 'the longer leg first',
      steps: route([20, 20], [60, 20], [60, 50], [100, 50], [100, 70], [300, 70]),
      expected: inLane(80, 50),
    },
  ])(
    'takes a horizontal leg when neither vertical leg holds a tall label clear of its bends: $name',
    (c) => {
      expect(anchoredOn(c.steps, TALL)).toEqual(c.expected);
    }
  );

  it('ignores a repeated last point when counting legs', () => {
    expect(anchoredOn(route([20, 50], [150, 50], [150, 150], [380, 150], [380, 150]))).toEqual(
      inLane(150, 100)
    );
  });

  it('ignores a slanted leg and anchors on the straight ones', () => {
    expect(anchoredOn(route([20, 50], [150, 50], [290, 150], [290, 190]))).toEqual(inLane(85, 50));
  });

  it('anchors a route of two points', () => {
    expect(anchoredOn(route([50, 100], [350, 100]))).toEqual(inLane(200, 100));
  });

  it.each([
    { name: 'only a slanted leg', points: route([20, 20], [120, 120]) },
    { name: 'a single point', points: route([20, 20]) },
    { name: 'no points', points: [] },
    { name: 'no route yet', points: undefined },
    { name: 'a repeated point only', points: route([60, 60], [60, 60]) },
  ])('leaves the label where it was for an edge with $name', (c) => {
    const byId = anchor([lane0(), labelBox(WIDE)], [labelled(c.points)]);
    expect(where(byId)).toEqual(stays);
  });
});

describe('anchorLabelsToPolyline: where along the leg', () => {
  // The middle leg is 160 long: the positions near its ends are within the bend clearance.
  const vertical = route([20, 20], [150, 20], [150, 180], [380, 180]);
  const across = (y: number) => bare(route([100, y], [200, y]), `F${y}`);

  it.each([
    { blockedAt: [], expectedY: 100 },
    { blockedAt: [100], expectedY: 60 },
    { blockedAt: [100, 60], expectedY: 140 },
    { blockedAt: [100, 60, 140], expectedY: 44 },
    { blockedAt: [100, 60, 140, 44], expectedY: 156 },
  ])('walks the leg in a fixed order of positions: blocked at $blockedAt', (c) => {
    expect(anchoredOn(vertical, WIDE, { edges: c.blockedAt.map(across) })).toEqual(
      inLane(150, c.expectedY)
    );
  });

  it('ignores a foreign edge that has no usable route', () => {
    const noRoute: Edge = { id: 'G', start: 'X', end: 'Y' };
    const stub = bare(route([150, 100]), 'H');
    expect(anchoredOn(vertical, WIDE, { edges: [noRoute, stub] })).toEqual(inLane(150, 100));
  });

  it('is not blocked by a layout-only edge or by its own route', () => {
    const steering = { ...across(100), isLayoutOnly: true };
    expect(anchoredOn(vertical, WIDE, { edges: [steering] })).toEqual(inLane(150, 100));
  });

  describe('keeping clear of the route ends', () => {
    const exact = WIDE.width + 2 * END_GAP;
    it('puts a label on the first leg no closer to the start than half its length plus the gap', () => {
      const firstLeg = (length: number) => route([20, 100], [20 + length, 100], [20 + length, 180]);
      // The midpoint of a leg of exactly `exact` is just far enough; one unit shorter is not.
      expect(anchoredOn(firstLeg(exact))).toEqual(inLane(20 + exact / 2, 100));
      // Two units shorter, the midpoint no longer clears the start; the one stretch that clears
      // both the start and the bend is sampled instead.
      const short = anchoredOn(firstLeg(exact - 2));
      expect(short.y).toBe(100);
      expect(short.x).toBeCloseTo(20 + (END_GAP + exact - 2 - CORNER_REACH) / 2, 6);
    });

    it('measures the last leg the same way: a leg of exactly that length is just enough', () => {
      expect(anchoredOn(route([20, 20], [20, 100], [20 + exact, 100]))).toEqual(
        inLane(20 + exact / 2, 100)
      );
    });

    it('takes the one stretch of a short last leg that clears its bend and its end', () => {
      const label = anchoredOn(route([20, 20], [20, 100], [80, 100]));
      expect(label.y).toBe(100);
      expect(label.x).toBeCloseTo(20 + (CORNER_REACH + 60 - END_GAP) / 2, 6);
    });

    it('measures a vertical first leg by the label height', () => {
      const exactTall = TALL.height + 2 * END_GAP;
      expect(
        anchoredOn(route([100, 20], [100, 20 + exactTall], [300, 20 + exactTall]), TALL)
      ).toEqual(inLane(100, 20 + exactTall / 2));
    });

    it('measures a vertical last leg by the label height', () => {
      const exactTall = TALL.height + 2 * END_GAP;
      expect(anchoredOn(route([20, 100], [150, 100], [150, 100 + exactTall]), TALL)).toEqual(
        inLane(150, 100 + exactTall / 2)
      );
    });

    it('counts the first leg that is drawn when the route starts with a repeated point', () => {
      expect(anchoredOn(route([20, 100], [20, 100], [20 + exact, 100], [20 + exact, 180]))).toEqual(
        inLane(20 + exact / 2, 100)
      );
    });

    it('takes the midpoint of a lone leg that cannot clear both ends', () => {
      expect(anchoredOn(route([100, 100], [160, 100]))).toEqual(inLane(130, 100));
    });
  });
});

describe('anchorLabelsToPolyline: arrowhead room at the route ends', () => {
  /** Tall enough to reach into the arrowhead room beside a short leg, without being a tall label. */
  const BOX = { width: 40, height: 24 };
  const BOX_TALL = { width: 24, height: 40 };

  it.each([
    {
      name: 'start, pointing right',
      steps: route([20, 100], [45, 100], [45, 130], [150, 130]),
      expected: inLane(97.5, 130),
    },
    {
      name: 'start, pointing left',
      steps: route([200, 100], [175, 100], [175, 130], [70, 130]),
      expected: inLane(122.5, 130),
    },
    {
      name: 'end, reached going left',
      steps: route([150, 130], [45, 130], [45, 100], [20, 100]),
      expected: inLane(97.5, 130),
    },
  ])('takes the far leg when the leg beside a horizontal end is too short, at the $name', (c) => {
    // The middle leg is too short to hold the label clear of its bends, and its midpoint and quarter
    // point both touch the arrowhead box: the label takes the far leg.
    expect(anchoredOn(c.steps, BOX)).toEqual(c.expected);
  });

  it.each([
    {
      name: 'start, pointing down',
      steps: route([100, 20], [100, 45], [130, 45], [130, 150]),
      expected: inLane(130, 97.5),
    },
    {
      name: 'start, pointing up',
      steps: route([100, 180], [100, 155], [130, 155], [130, 50]),
      expected: inLane(130, 102.5),
    },
    {
      name: 'end, reached going up',
      steps: route([130, 150], [130, 45], [100, 45], [100, 20]),
      expected: inLane(130, 97.5),
    },
  ])('takes the far leg when the leg beside a vertical end is too short, at the $name', (c) => {
    expect(anchoredOn(c.steps, BOX_TALL)).toEqual(c.expected);
  });

  it.each([
    {
      name: 'start, pointing right, leg turning up',
      steps: route([20, 100], [45, 100], [45, 70], [150, 70]),
      size: BOX,
      expected: inLane(97.5, 70),
    },
    {
      name: 'start, pointing down, leg turning left',
      steps: route([150, 20], [150, 45], [120, 45], [120, 150]),
      size: BOX_TALL,
      expected: inLane(120, 97.5),
    },
  ])('keeps off the bends beside an end leg: $name', (c) => {
    expect(anchoredOn(c.steps, c.size)).toEqual(c.expected);
  });

  // A leg beside an end already keeps its label further from the tip than the arrowhead reaches,
  // so these routes come back past their start.
  it('moves a label off the arrowhead room where a later horizontal leg passes it', () => {
    const back = route([200, 100], [260, 100], [260, 115], [150, 115]);
    expect(anchoredOn(back, BOX)).toEqual(inLane(232.5, 115));
  });

  it('moves a label off the arrowhead room where a later vertical leg passes it', () => {
    const back = route([200, 40], [200, 100], [215, 100], [215, -10]);
    expect(anchoredOn(back, BOX_TALL).x).toBe(215);
    expect(anchoredOn(back, BOX_TALL).y).not.toBeCloseTo(45, 6);
  });

  describe('a slanted end leg: the box around its tip and inner point is arrowhead room', () => {
    // The only straight leg starts where the slanted one ends and doubles back along it, so
    // the one spot that clears both ends sits over the slant's bounding box.
    it('beside the leg, where the slant tip is wider than the label: the label goes below it', () => {
      const spike = route([80, 130], [50, 100], [50, 190]);
      const label = where(anchor([lane0(), labelBox(TALL)], [labelled(spike)]));
      // Clear of the box around the slant (down to y 130) and of 12 units before the end at y 190.
      expect(label.x).toBe(50);
      expect(label.y).toBeDefined();
      expect(label.y! - TALL.height / 2).toBeGreaterThanOrEqual(130);
      expect(label.y! + TALL.height / 2).toBeLessThanOrEqual(190 - END_GAP);
    });

    it('below the leg, where the slant tip is taller than the label', () => {
      const spike = route([20, 160], [50, 100], [50, 190]);
      expect(where(anchor([lane0(), labelBox(WIDE)], [labelled(spike)]))).toEqual(stays);
    });
  });
});

describe('anchorLabelsToPolyline: other nodes and edges', () => {
  const vertical = route([20, 20], [150, 20], [150, 180], [380, 180]);
  const labelLeft = 150 + WIDE.width / 2;

  it('keeps off a node that covers the midpoint and its neighbours on the leg', () => {
    expect(anchoredOn(vertical, WIDE, { nodes: [block('N', 135, 70, 165, 130)] })).toEqual(
      inLane(150, 44)
    );
  });

  it.each([
    { gap: BUFFER, expected: inLane(150, 100) },
    { gap: BUFFER - 1, expected: inLane(150, 60) },
  ])('keeps $gap units clear of a node beside the label, no more and no less', (c) => {
    const beside = block('N', labelLeft + c.gap, 90, labelLeft + c.gap + 20, 110);
    expect(anchoredOn(vertical, WIDE, { nodes: [beside] })).toEqual(c.expected);
  });

  it('is not blocked by a nested group, another label, or a node with no size', () => {
    const nested = node({
      id: 'G',
      isGroup: true,
      parentId: 'lane',
      x: 150,
      y: 100,
      width: 60,
      height: 60,
    });
    const otherLabel = node({ id: 'M', isEdgeLabel: true, x: 150, y: 100, width: 60, height: 60 });
    const unsized = node({ id: 'Z', x: 150, y: 100 });
    expect(anchoredOn(vertical, WIDE, { nodes: [nested, otherLabel, unsized] })).toEqual(
      inLane(150, 100)
    );
  });

  it('is not blocked by its own box, even where the node is not flagged as a label', () => {
    const unflagged = node({ id: 'L', ...WIDE, x: 160, y: 104, parentId: UNPLACED.parentId });
    const byId = anchor([lane0(), unflagged], [labelled(vertical)]);
    expect(where(byId)).toEqual(inLane(150, 100));
  });

  it('skips a lane that has no size', () => {
    const ghost = node({ id: 'ghost', isGroup: true });
    const byId = anchor([ghost, lane0(), labelBox(WIDE)], [labelled(vertical)]);
    expect(where(byId)).toEqual(inLane(150, 100));
  });

  it('keeps one label off the box of a label placed before it', () => {
    const first = route([50, 100], [350, 100]);
    const second = route([50, 114], [350, 114]);
    const byId = anchor(
      [lane0(), labelBox(WIDE, 'L1'), labelBox(WIDE, 'L2')],
      [labelled(first, 'e1', 'L1'), labelled(second, 'e2', 'L2')]
    );
    // Neither route is within reach of the other's label, but the two midpoints would overlap.
    expect([where(byId, 'L1'), where(byId, 'L2')]).toEqual([inLane(200, 100), inLane(125, 114)]);
  });

  it('places every label again from the routes alone when it runs a second time', () => {
    const nodes = [lane0(), labelBox(WIDE, 'L1'), labelBox(WIDE, 'L2')];
    const edges = [
      labelled(route([50, 100], [350, 100]), 'e1', 'L1'),
      labelled(route([50, 114], [350, 114]), 'e2', 'L2'),
    ];
    const byId = anchor(nodes, edges);
    const once = [where(byId, 'L1'), where(byId, 'L2')];
    anchorLabelsToPolyline(edges, byId);
    expect([where(byId, 'L1'), where(byId, 'L2')]).toEqual(once);
  });

  it('is not blocked by an edge that only steers the layout, and does not anchor its label', () => {
    const steering = { ...labelled(route([50, 100], [350, 100]), 'v', 'V'), isLayoutOnly: true };
    const byId = anchor(
      [lane0(), labelBox(WIDE), labelBox(WIDE, 'V')],
      [steering, labelled(route([50, 106], [350, 106]))]
    );
    expect(where(byId, 'V')).toEqual(stays);
    expect(where(byId)).toEqual(inLane(200, 106));
  });

  it.each([
    { name: 'a label node that is not in the layout', labelNodeId: 'ghost' },
    { name: 'no label node id', labelNodeId: undefined },
  ])('skips an edge with $name and still anchors the others', (c) => {
    // Its route runs well clear of the labelled one, so only the skip is under test.
    const lost = { ...labelled(route([20, 190], [380, 190]), 'lost'), labelNodeId: c.labelNodeId };
    const byId = anchor([lane0(), labelBox(WIDE)], [lost, labelled(vertical)]);
    expect(where(byId)).toEqual(inLane(150, 100));
  });

  it.each([
    { name: 'no width', size: { height: 16 } },
    { name: 'no height', size: { width: 40 } },
    { name: 'zero width', size: { width: 0, height: 16 } },
    { name: 'zero height', size: { width: 40, height: 0 } },
  ])('leaves a label with $name where it was', (c) => {
    const byId = anchor(
      [lane0(), node({ id: 'L', isEdgeLabel: true, ...c.size, ...UNPLACED })],
      [labelled(vertical)]
    );
    expect(where(byId)).toEqual(stays);
  });
});

describe('anchorLabelsToPolyline: when the usual spots are all taken', () => {
  const straight = route([50, 100], [350, 100]);
  /** A foreign edge close enough beside the route to block every position along it. */
  const hugging = bare(route([30, 105], [370, 105]));

  it('gives up the clearance from foreign edges rather than leave the label unplaced', () => {
    expect(anchoredOn(straight, WIDE, { edges: [hugging] })).toEqual(inLane(200, 100));
  });

  it('does not give up the clearance from nodes', () => {
    const wall = block('N', 40, 90, 360, 110);
    expect(anchoredOn(straight, WIDE, { edges: [hugging], nodes: [wall] })).toEqual(stays);
  });

  it('gives up the clearance from the route ends together with that from foreign edges', () => {
    const lone = route([100, 100], [160, 100]);
    expect(anchoredOn(lone, WIDE, { edges: [bare(route([80, 105], [180, 105]))] })).toEqual(
      inLane(130, 100)
    );
  });

  it('takes a spot clear of foreign edges, even close to a route end, before one that is not', () => {
    // The long first leg is blocked along its whole length, and the upper stretch of the short
    // tail (where full endpoint clearance holds) is also blocked by the foreign edge. Relaxing
    // endpoint clearance lets the tail's midpoint (y 118.5) clear the bend, marker and edge.
    const withTail = route([50, 100], [350, 100], [350, 137]);
    const lowerHugging = bare(route([30, 107], [370, 107]));
    expect(anchoredOn(withTail, WIDE, { edges: [lowerHugging] })).toEqual(inLane(350, 118.5));
  });

  it('walks every leg when the middle legs are blocked, not only the midpoints', () => {
    const steps = route([20, 50], [150, 50], [150, 150], [380, 150]);
    const wall = block('N', 135, 40, 165, 160);
    const crossing = bare(route([265, 120], [265, 180]));
    // The longest end leg is blocked at its midpoint: its quarter point is free.
    expect(anchoredOn(steps, WIDE, { nodes: [wall], edges: [crossing] })).toEqual(
      inLane(207.5, 150)
    );
  });

  it('expands to the end legs when no middle leg can host the label', () => {
    const steps = route([30, 50], [30, 100], [250, 100], [250, 150]);
    const cover = block('N', 20, 90, 260, 110);
    expect(anchoredOn(steps, WIDE, { nodes: [cover] })).toEqual(inLane(30, 75));
  });
});

describe('anchorLabelsToPolyline: lanes', () => {
  const side = (parentId: string) => ({ parentId });
  const twoColumns = () => [lane('A', 0, 0, 200, 200), lane('B', 200, 0, 400, 200)];
  const placedIn = (nodes: Node[], steps: Point[], size = WIDE, from = 'unplaced') => {
    const label = node({
      id: 'L',
      isEdgeLabel: true,
      ...size,
      x: UNPLACED.x,
      y: UNPLACED.y,
      parentId: from,
    });
    return where(anchor([...nodes, label], [labelled(steps)]));
  };

  it('moves the label into the lane that holds it', () => {
    const inB = route([230, 50], [300, 50], [300, 150], [380, 150]);
    expect(placedIn(twoColumns(), inB, WIDE, 'A')).toEqual({ x: 300, y: 100, ...side('B') });
    const inA = route([20, 50], [100, 50], [100, 150], [180, 150]);
    expect(placedIn(twoColumns(), inA, WIDE, 'B')).toEqual({ x: 100, y: 100, ...side('A') });
  });

  it('does not straddle a lane border: it moves along the leg until it fits in one lane', () => {
    const crossing = route([50, 50], [50, 100], [350, 100], [350, 150]);
    expect(placedIn(twoColumns(), crossing)).toEqual({ x: 125, y: 100, ...side('A') });
  });

  describe('a label whose box would cross a border but whose anchor is inside the lane', () => {
    const rows = () => [lane('P', 0, 0, 400, 100), lane('Q', 0, 100, 400, 200)];

    it.each([
      {
        name: 'right border',
        steps: route([30, 50], [30, 100], [350, 100], [350, 150]),
        expected: { x: 179, y: 100, ...side('A') },
        lanes: twoColumns,
      },
      {
        name: 'left border',
        steps: route([370, 50], [370, 100], [50, 100], [50, 150]),
        expected: { x: 221, y: 100, ...side('B') },
        lanes: twoColumns,
      },
      {
        name: 'bottom border',
        steps: route([50, 20], [150, 20], [150, 170], [300, 170]),
        expected: { x: 150, y: 79, ...side('P') },
        lanes: rows,
      },
      {
        name: 'top border',
        steps: route([300, 190], [150, 190], [150, 20], [50, 20]),
        expected: { x: 150, y: 121, ...side('Q') },
        lanes: rows,
      },
    ])('is shifted inside the lane, keeping the anchor under it: $name', (c) => {
      const size = c.steps[1]!.x === c.steps[2]!.x ? TALL : WIDE;
      expect(placedIn(c.lanes(), c.steps, size)).toEqual(c.expected);
    });
  });

  it.each([
    {
      name: 'right',
      lanes: [lane('W', 0, 0, 200, 200), lane('R', 200, 0, 600, 200)],
      steps: route([400, 50], [400, 100], [780, 100], [780, 150]),
      size: WIDE,
      expected: { x: 579, y: 100, ...side('R') },
    },
    {
      name: 'left',
      lanes: [lane('W', 400, 0, 600, 200), lane('R', 0, 0, 400, 200)],
      steps: route([120, 50], [120, 100], [-100, 100], [-100, 150]),
      size: WIDE,
      expected: { x: 21, y: 100, ...side('R') },
    },
    {
      name: 'below',
      lanes: [lane('W', 0, 0, 400, 100), lane('R', 0, 100, 400, 400)],
      steps: route([50, 330], [150, 330], [150, 450], [300, 450]),
      size: TALL,
      expected: { x: 150, y: 379, ...side('R') },
    },
    {
      name: 'above',
      lanes: [lane('W', 0, 300, 400, 400), lane('R', 0, 0, 400, 300)],
      steps: route([300, 50], [150, 50], [150, -30], [50, -30]),
      size: TALL,
      expected: { x: 150, y: 21, ...side('R') },
    },
  ])('finds the lane that holds the anchor when an earlier lane lies $name of it', (c) => {
    expect(placedIn(c.lanes, c.steps, c.size)).toEqual(c.expected);
  });

  it('keeps a label whose box exactly touches a lane border where the route puts it', () => {
    const atBorder = route([100, 50], [20, 50], [20, 150], [100, 150]);
    expect(placedIn([lane('lane', 0, 0, 400, 200)], atBorder)).toEqual({
      x: 20,
      y: 100,
      ...side('lane'),
    });
  });

  it.each([
    {
      name: 'as wide as the label plus its margin on both sides',
      lanes: [lane('tight', 100, 0, 142, 200)],
      steps: route([125, 30], [125, 170]),
      expected: { x: 121, y: 100, ...side('tight') },
    },
    {
      name: 'as tall as the label plus its margin on both sides',
      lanes: [lane('tight', 0, 92, 400, 110)],
      steps: route([50, 105], [350, 105]),
      expected: { x: 200, y: 101, ...side('tight') },
    },
  ])('centres a label in a lane $name', (c) => {
    expect(placedIn(c.lanes, c.steps)).toEqual(c.expected);
  });

  it('leaves a label whose route lies outside every lane', () => {
    expect(placedIn(twoColumns(), route([50, 300], [350, 300]))).toEqual(stays);
  });

  it.each([
    {
      name: 'narrower than the label',
      lanes: [lane('thin', 100, 0, 130, 200)],
      steps: route([115, 30], [115, 170]),
    },
    {
      name: 'shorter than the label',
      lanes: [lane('flat', 0, 93, 400, 107)],
      steps: route([50, 100], [350, 100]),
    },
  ])('leaves a label that cannot fit in a lane $name', (c) => {
    expect(placedIn(c.lanes, c.steps)).toEqual(stays);
  });
});

describe('anchorLabelsToPolyline: clear of the bends', () => {
  const LABEL = { width: 10, height: 21 };
  const box = (id: string, x: number, y: number) =>
    node({ id, parentId: 'L', x, y, width: 36, height: 45 });

  /** Anchors the label of an edge with `points` and returns where it lands. */
  const anchored = (
    points: [number, number][],
    size: { width: number; height: number } = LABEL
  ) => {
    const label = node({
      id: 'label',
      isEdgeLabel: true,
      parentId: 'L',
      x: 0,
      y: 0,
      ...size,
    });
    const nodes = [
      node({ id: 'L', isGroup: true, x: 200, y: 330, width: 400, height: 600 }),
      box('I', 192, 212.5),
      box('K', 192, 455.5),
      label,
    ];
    const edge: Edge = {
      id: 'L_I_K_0',
      start: 'I',
      end: 'K',
      labelNodeId: 'label',
      points: points.map(([x, y]): Point => ({ x, y })),
    };
    anchorLabelsToPolyline([edge], new Map(nodes.map((n) => [n.id, n])));
    return { x: label.x ?? Number.NaN, y: label.y ?? Number.NaN };
  };

  it('puts the label on the long middle leg, not on the short stub before the first bend', () => {
    // The renderer's pins repeat each end point, as they do after endpoint preparation.
    const label = anchored([
      [210, 212.5],
      [210, 212.5],
      [232.8, 212.5],
      [232.8, 455.5],
      [212.8, 455.5],
      [212.8, 455.5],
    ]);

    expect(label.x).toBe(232.8);
    expect(label.y).toBeGreaterThan(212.5 + LABEL.height / 2 + EDGE_ROUTING.CORNER_RADIUS);
  });

  it('keeps a label on a leg long enough to hold it clear of the bend', () => {
    const wide = { ...LABEL, width: 30 };
    const label = anchored(
      [
        [210, 212.5],
        [360, 212.5],
        [360, 455.5],
      ],
      wide
    );
    const bendClearance = wide.width / 2 + EDGE_ROUTING.CORNER_RADIUS * Math.SQRT2;

    expect(label.y).toBe(212.5);
    expect(label.x).toBeLessThanOrEqual(360 - bendClearance);
  });

  it('keeps a label clear of a bend after pulling it back inside the lane', () => {
    // The leg from (360, 300) to (430, 300) leaves the lane at x 400. Its midpoint, 35 from the
    // bend, is clear of it, but a label 40 wide centred there sticks out of the lane, and pulling
    // it back in puts its centre 19 from the bend.
    const wide = { ...LABEL, width: 40 };
    const legs: [number, number][] = [
      [210, 212.5],
      [360, 212.5],
      [360, 300],
      [430, 300],
      [430, 455.5],
      [210, 455.5],
    ];
    const label = anchored(legs, wide);

    // The label starts at (0, 0), which clears every bend: it must have been placed.
    expect(label).not.toEqual({ x: 0, y: 0 });
    for (const [x, y] of legs.slice(1, -1)) {
      const clearX =
        Math.abs(label.x - x) >= wide.width / 2 + EDGE_ROUTING.CORNER_RADIUS * Math.SQRT2;
      const clearY =
        Math.abs(label.y - y) >= wide.height / 2 + EDGE_ROUTING.CORNER_RADIUS * Math.SQRT2;
      expect(clearX || clearY).toBe(true);
    }
  });

  it('places a label on a straight leg that arrives split into short collinear pieces', () => {
    // The middle leg runs straight from y 212.5 to 455.5, but every 20 px it carries a point
    // where it does not turn. None of those points is a bend.
    const joins = Array.from({ length: 11 }, (_, i): [number, number] => [232.8, 232.5 + 20 * i]);
    const label = anchored([
      [210, 212.5],
      [232.8, 212.5],
      ...joins,
      [232.8, 455.5],
      [212.8, 455.5],
    ]);

    expect(label.x).toBe(232.8);
    expect(label.y).toBeGreaterThan(212.5 + LABEL.height / 2 + EDGE_ROUTING.CORNER_RADIUS);
    expect(label.y).toBeLessThan(455.5 - LABEL.height / 2 - EDGE_ROUTING.CORNER_RADIUS);
  });

  it('leaves the label where it is when no leg can hold it clear of its bends', () => {
    // The middle leg is 30 long; a label 21 high needs 10.5 + 5 * sqrt(2) clear of each bend.
    const label = anchored([
      [210, 212.5],
      [232.8, 212.5],
      [232.8, 242.5],
      [212.8, 242.5],
    ]);

    expect(label).toEqual({ x: 0, y: 0 });
  });

  it('keeps a later label off the box of one that stayed where it was', () => {
    // No leg of the first route can hold its label clear of the bends, so it keeps its place.
    const stuck = route([300, 150], [322.8, 150], [322.8, 180], [302.8, 180]);
    const second = route([50, 100], [350, 100]);
    const first = { ...labelBox(WIDE, 'L1'), x: 200, y: 100, parentId: 'lane' };
    const byId = anchor(
      [lane0(), first, labelBox(WIDE, 'L2')],
      [labelled(stuck, 'e1', 'L1'), labelled(second, 'e2', 'L2')]
    );

    expect(where(byId, 'L1')).toEqual(inLane(200, 100));
    const { x, y } = where(byId, 'L2');
    expect(Math.abs(x! - 200) >= WIDE.width || Math.abs(y! - 100) >= WIDE.height).toBe(true);
  });

  it('places a label on a straight leg whose collinear points are repeated', () => {
    const joins = Array.from({ length: 11 }, (_, i): [number, number] => [232.8, 232.5 + 20 * i]);
    const label = anchored([
      [210, 212.5],
      [232.8, 212.5],
      ...joins.flatMap((j): [number, number][] => [j, j]),
      [232.8, 455.5],
      [212.8, 455.5],
    ]);

    expect(label.x).toBe(232.8);
    expect(label.y).toBeGreaterThan(212.5 + LABEL.height / 2 + EDGE_ROUTING.CORNER_RADIUS);
    expect(label.y).toBeLessThan(455.5 - LABEL.height / 2 - EDGE_ROUTING.CORNER_RADIUS);
  });

  it('finds the one place on a first leg that clears both its start and its bend', () => {
    // A 40 wide label needs 32 from the start and 27.07 from the bend: only x 52 to 52.129.
    const wide = { width: 40, height: 16 };
    const label = anchored(
      [
        [20, 100],
        [79.2, 100],
        [79.2, 120],
      ],
      wide
    );

    expect(label.y).toBe(100);
    expect(label.x).toBeGreaterThanOrEqual(52);
    expect(label.x).toBeLessThanOrEqual(52.13);
  });

  it('tries the whole clear stretch of a leg, not only its middle, when a node blocks the middle', () => {
    // The label fits between x 52 and 62.9 on the first leg; a node near the start blocks the
    // middle of that stretch, and only its far end is free.
    const label = anchoredOn(
      route([20, 100], [90, 100], [90, 135]),
      { width: 40, height: 40 },
      { nodes: [block('N', 33, 85, 35, 87)] }
    );

    expect(label.y).toBe(100);
    expect(label.x).toBeGreaterThanOrEqual(52);
    expect(label.x).toBeLessThanOrEqual(62.94);
  });
});

describe('anchorLabelsToPolyline: the last fallbacks and nearly straight runs', () => {
  it('finds a place off the middle of a leg when only that place clears the bend and the marker', () => {
    const label = anchoredOn(route([20, 100], [78, 100], [78, 120]));
    expect(label.y).toBe(100);
    expect(label.x).toBeGreaterThanOrEqual(50);
    expect(label.x).toBeLessThanOrEqual(78 - CORNER_REACH - WIDE.width / 2 + 0.001);
  });

  it('reads a leg with a hair of jitter as one straight leg', () => {
    const jittered = route([10, 50], [30, 50], [30, 100], [80, 100.0002], [130, 100], [130, 120]);
    expect(anchoredOn(jittered).y).toBeCloseTo(100, 2);
  });

  it('keeps middle-leg preference when endpoint pins repeat and a collinear join is stripped', () => {
    const pinned = route(
      [20, 50],
      [20, 50],
      [120, 50],
      [120, 100],
      [120, 180],
      [350, 180],
      [350, 180]
    );
    const plain = route([20, 50], [120, 50], [120, 180], [350, 180]);
    expect(anchoredOn(pinned, TALL)).toEqual(inLane(120, 115));
    expect(anchoredOn(pinned, TALL)).toEqual(anchoredOn(plain, TALL));
  });
});
