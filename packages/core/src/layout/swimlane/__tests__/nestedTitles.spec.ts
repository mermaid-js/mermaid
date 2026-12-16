// A title wider than its group, with a route just past the group's far border: only that border is
// in the title's way. Too rare a geometry to reach from a graph, so the step runs on its own.
import { describe, expect, it } from 'vitest';
import type { LayoutData, Node } from '../layoutData.ts';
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
