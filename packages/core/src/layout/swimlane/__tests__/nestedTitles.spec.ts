// A title wider than its group, with a route just past the group's far border: only that border is
// in the title's way. Too rare a geometry to reach from a graph, so the step runs on its own.
import { describe, expect, it } from 'vitest';
import type { Edge, LayoutData, Node } from '../layoutData.ts';
import { spanOf } from '../laneFit.ts';
import { placeNestedTitles } from '../nestedTitles.ts';

const node = (id: string, x: number, y: number, width: number, height: number): Node => ({
  id,
  x,
  y,
  width,
  height,
  isGroup: false,
});

/** Group G spans x 0 to 100, its title needs 8 to 93 and 8 beyond it, and a route runs at 107. */
function dataOf(others: Node[]): { data: LayoutData; group: Node } {
  const group: Node = {
    ...node('G', 50, 160, 100, 120),
    isGroup: true,
    parentId: 'L',
    paddingBox: { top: 8, right: 8, bottom: 8, left: 8 },
    titleSize: { width: 85, height: 20 },
  };
  const lane: Node = { ...node('L', 100, 200, 400, 400), isGroup: true };
  const member: Node = { ...node('b', 50, 180, 40, 40), parentId: 'G' };
  const route = [
    { x: 107, y: 0 },
    { x: 107, y: 390 },
  ];
  const data: LayoutData = {
    direction: 'TB',
    nodes: [lane, group, member, ...others],
    edges: [{ id: 'e', start: 'u', end: 'v', points: route }],
  } as LayoutData;
  return { data, group };
}

describe('a title wider than its group, beside a route past the far border', () => {
  it.each<[string, Node[]]>([
    ['', []],
    [', with a node over the near border', [{ ...node('u', 4, 30, 30, 30), parentId: 'L' }]],
  ])('widens the group by what the title lacks%s', (_name, others) => {
    const { data, group } = dataOf(others);
    placeNestedTitles(data);
    const left = group.x! - group.width! / 2;
    expect([left, left + group.width!]).toEqual([0, 101]);
    expect(group.groupTitleRect).toMatchObject({ left: 8, right: 93 });
    expect(data.edges[0]!.points![0]!.x).toBe(108);
  });
});

const boxNode = (id: string, left: number, right: number, top: number, bottom: number): Node =>
  node(id, (left + right) / 2, (top + bottom) / 2, right - left, bottom - top);

const pad8 = { top: 8, right: 8, bottom: 8, left: 8 };

describe('sideRoom guards and border tracking', () => {
  it.each([
    ['far', 'L1', 50, 190],
    ['near', 'L2', 210, 350],
  ] as const)(
    'does not widen a group across its %s lane border over a straddling edge label',
    (_side, laneId, gLeft, gRight) => {
      const l1: Node = { ...boxNode('L1', 0, 200, 0, 300), isGroup: true };
      const l2: Node = { ...boxNode('L2', 200, 400, 0, 300), isGroup: true };
      const group: Node = {
        ...boxNode('G', gLeft, gRight, 150, 250),
        isGroup: true,
        parentId: laneId,
        paddingBox: pad8,
        titleSize: { width: 100, height: 21 },
      };
      const mid = (gLeft + gRight) / 2;
      const member: Node = { ...node('b', mid, 210, 40, 40), parentId: 'G' };
      const label: Node = { ...boxNode('lbl', 170, 230, 80, 100), isEdgeLabel: true };
      const enter: Edge = {
        id: 'e1',
        start: 'a',
        end: 'b',
        points: [
          { x: mid, y: 50 },
          { x: mid, y: 190 },
        ],
      };
      const data = {
        direction: 'TB',
        nodes: [l1, l2, group, member, label],
        edges: [enter],
      } as LayoutData;

      placeNestedTitles(data);

      const gSpan = spanOf(group, 'x');
      const ownLane = spanOf(laneId === 'L1' ? l1 : l2, 'x');
      const otherLane = spanOf(laneId === 'L1' ? l2 : l1, 'x');
      expect(gSpan.lo).toBeGreaterThanOrEqual(ownLane.lo);
      expect(gSpan.hi).toBeLessThanOrEqual(ownLane.hi);
      expect(gSpan.lo >= otherLane.hi || gSpan.hi <= otherLane.lo).toBe(true);
      const r = group.groupTitleRect!;
      const ex = enter.points![0]!.x;
      expect(r.right <= ex - 10 || r.left >= ex + 10).toBe(true);
    }
  );

  it('rejects a side whose strip holds a foreign route under a wider node', () => {
    const lane: Node = { ...boxNode('L', 0, 400, 0, 350), isGroup: true };
    const group: Node = {
      ...boxNode('G', 100, 200, 150, 250),
      isGroup: true,
      parentId: 'L',
      paddingBox: pad8,
      titleSize: { width: 100, height: 21 },
    };
    const member: Node = { ...node('b', 150, 210, 40, 40), parentId: 'G' };
    const wide: Node = { ...boxNode('u', 50, 260, 50, 90), parentId: 'L' };
    const r1: Edge = {
      id: 'r1',
      start: 'u',
      end: 'b',
      points: [
        { x: 150, y: 90 },
        { x: 150, y: 190 },
      ],
    };
    const r2: Edge = {
      id: 'r2',
      start: 'x',
      end: 'y',
      points: [
        { x: 220, y: 90 },
        { x: 220, y: 300 },
      ],
    };
    const data = {
      direction: 'TB',
      nodes: [lane, group, member, wide],
      edges: [r1, r2],
    } as LayoutData;

    placeNestedTitles(data);

    const gSpan = spanOf(group, 'x');
    const r2x = r2.points![0]!.x;
    const r1x = r1.points![0]!.x;
    expect(gSpan.hi).toBeLessThan(r2x);
    const t = group.groupTitleRect!;
    expect(t.left).toBeGreaterThanOrEqual(gSpan.lo);
    expect(t.right).toBeLessThanOrEqual(r1x - 10);
  });

  it('moves edge endpoints attached to a group border widened under a wider node (far side)', () => {
    const lane: Node = { ...boxNode('L', 0, 450, 0, 350), isGroup: true };
    const group: Node = {
      ...boxNode('G', 100, 200, 150, 250),
      isGroup: true,
      parentId: 'L',
      paddingBox: pad8,
      titleSize: { width: 100, height: 21 },
    };
    const member: Node = { ...node('b', 150, 210, 40, 40), parentId: 'G' };
    const wide: Node = { ...boxNode('u', 50, 260, 50, 90), parentId: 'L' };
    const target: Node = { ...node('d', 370, 210, 40, 40), parentId: 'L' };
    const enter: Edge = {
      id: 'r1',
      start: 'u',
      end: 'b',
      points: [
        { x: 150, y: 90 },
        { x: 150, y: 190 },
      ],
    };
    const out: Edge = {
      id: 'gd',
      start: 'G',
      end: 'd',
      points: [
        { x: 200, y: 210 },
        { x: 350, y: 210 },
      ],
    };
    const data = {
      direction: 'TB',
      nodes: [lane, group, member, wide, target],
      edges: [enter, out],
    } as LayoutData;

    placeNestedTitles(data);

    const gSpan = spanOf(group, 'x');
    expect(gSpan.hi).toBe(268);
    expect(out.points![0]!.x).toBe(gSpan.hi);
  });

  it('moves edge endpoints attached to a group border widened under a wider node (near side)', () => {
    const lane: Node = { ...boxNode('L', -100, 450, 0, 350), isGroup: true };
    const group: Node = {
      ...boxNode('G', 100, 200, 150, 250),
      isGroup: true,
      parentId: 'L',
      paddingBox: pad8,
      titleSize: { width: 100, height: 21 },
    };
    const member: Node = { ...node('b', 150, 210, 40, 40), parentId: 'G' };
    const wide: Node = { ...boxNode('u', 40, 260, 50, 90), parentId: 'L' };
    const blocker: Node = { ...boxNode('blk', 210, 250, 180, 220), parentId: 'L' };
    const source: Node = { ...node('d', -20, 210, 40, 40), parentId: 'L' };
    const enter: Edge = {
      id: 'r1',
      start: 'u',
      end: 'b',
      points: [
        { x: 150, y: 90 },
        { x: 150, y: 190 },
      ],
    };
    const incoming: Edge = {
      id: 'dg',
      start: 'd',
      end: 'G',
      points: [
        { x: 0, y: 210 },
        { x: 100, y: 210 },
      ],
    };
    const data = {
      direction: 'TB',
      nodes: [lane, group, member, wide, blocker, source],
      edges: [enter, incoming],
    } as LayoutData;

    placeNestedTitles(data);

    const gSpan = spanOf(group, 'x');
    expect(incoming.points!.at(-1)!.x).toBeCloseTo(gSpan.lo, 6);
  });

  it('does not widen the diagram when enough free room already exists under a wider node', () => {
    const lane: Node = { ...boxNode('L', 0, 450, 0, 350), isGroup: true };
    const group: Node = {
      ...boxNode('G', 100, 200, 150, 250),
      isGroup: true,
      parentId: 'L',
      paddingBox: pad8,
      titleSize: { width: 100, height: 21 },
    };
    const member: Node = { ...node('b', 150, 210, 40, 40), parentId: 'G' };
    const wide: Node = { ...boxNode('u', 50, 320, 50, 90), parentId: 'L' };
    const sibling: Node = { ...node('s', 380, 210, 40, 40), parentId: 'L' };
    const enter: Edge = {
      id: 'r1',
      start: 'u',
      end: 'b',
      points: [
        { x: 150, y: 90 },
        { x: 150, y: 190 },
      ],
    };
    const data = {
      direction: 'TB',
      nodes: [lane, group, member, wide, sibling],
      edges: [enter],
    } as LayoutData;

    placeNestedTitles(data);

    expect(spanOf(group, 'x')).toEqual({ lo: 100, hi: 268 });
    expect(sibling.x).toBe(380);
  });

  it('ignores sub-pixel vertical leg drift when opening space above a horizontal leg', () => {
    const lane: Node = { ...boxNode('L', 0, 300, 0, 300), isGroup: true };
    const group: Node = {
      ...boxNode('G', 100, 200, 100, 220),
      isGroup: true,
      parentId: 'L',
      paddingBox: pad8,
      titleSize: { width: 60, height: 20 },
    };
    const member: Node = { ...node('b', 150, 170, 40, 40), parentId: 'G' };
    const horiz: Edge = {
      id: 'h',
      start: 'x',
      end: 'y',
      points: [
        { x: 80, y: 115 },
        { x: 220, y: 115 },
      ],
    };
    const skewedVert: Edge = {
      id: 'v',
      start: 'a',
      end: 'b',
      points: [
        { x: 150, y: 80 },
        { x: 150.2, y: 200 },
      ],
    };
    const data = {
      direction: 'TB',
      nodes: [lane, group, member],
      edges: [horiz, skewedVert],
    } as LayoutData;

    placeNestedTitles(data);

    expect(group.groupTitleRect!.top).toBeGreaterThanOrEqual(115 + 4);
  });

  it('expands on the near side when there are no blockers and the far side is blocked', () => {
    const lane: Node = { ...boxNode('L', 0, 700, 0, 350), isGroup: true };
    const wide: Node = { ...boxNode('u', 50, 650, 50, 90), parentId: 'L' };
    const leftGroup: Node = {
      ...boxNode('GL', 300, 356, 150, 250),
      isGroup: true,
      parentId: 'L',
      paddingBox: pad8,
      titleSize: { width: 200, height: 21 },
    };
    const rightGroup: Node = {
      ...boxNode('GR', 396, 452, 150, 250),
      isGroup: true,
      parentId: 'L',
      paddingBox: pad8,
      titleSize: { width: 40, height: 21 },
    };
    const leftMember: Node = { ...node('bl', 328, 210, 40, 40), parentId: 'GL' };
    const rightMember: Node = { ...node('br', 424, 210, 40, 40), parentId: 'GR' };
    const data = {
      direction: 'TB',
      nodes: [lane, wide, leftGroup, rightGroup, leftMember, rightMember],
      edges: [] as Edge[],
    } as LayoutData;

    placeNestedTitles(data);

    const glSpan = spanOf(leftGroup, 'x');
    const grSpan = spanOf(rightGroup, 'x');
    const glTitle = leftGroup.groupTitleRect!;
    expect(glTitle.left).toBeGreaterThanOrEqual(glSpan.lo);
    expect(glTitle.right).toBeLessThanOrEqual(glSpan.hi);
    expect(glSpan.hi).toBeLessThanOrEqual(grSpan.lo);
    expect(glTitle.right).toBeLessThanOrEqual(rightGroup.groupTitleRect!.left);
  });
});
