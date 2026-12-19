import type { OrgChartNode } from './model.ts';

export interface OrgChartLayoutOptions {
  readonly nodeWidth: number;
  readonly nodeHeight: number;
  readonly siblingGap: number;
  readonly levelGap: number;
  readonly staffGap: number;
  readonly staffRowGap: number;
}

export interface PositionedNode {
  readonly node: OrgChartNode;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface OrgChartLayout {
  readonly nodes: PositionedNode[];
  readonly connectors: {
    kind: 'staff' | 'reporting';
    segments: [number, number, number, number][];
  }[];
  readonly width: number;
  readonly height: number;
}

interface Subtree {
  readonly left: number;
  readonly right: number;
  readonly children: readonly number[];
}

interface LevelNode {
  readonly node: OrgChartNode;
  readonly depth: number;
}

interface Place extends LevelNode {
  readonly centre: number;
}

type Connector = OrgChartLayout['connectors'][number];

function subtrees(
  nodes: readonly LevelNode[],
  o: OrgChartLayoutOptions
): Map<OrgChartNode, Subtree> {
  const result = new Map<OrgChartNode, Subtree>();
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]!.node;
    let left = node.staff.length ? o.staffGap + o.nodeWidth : o.nodeWidth / 2;
    let right = node.staff.length > 1 ? o.staffGap + o.nodeWidth : o.nodeWidth / 2;
    let cursor = 0;
    const centres: number[] = [];
    for (const child of node.children) {
      const bounds = result.get(child)!;
      const centre = cursor + bounds.left;
      centres.push(centre);
      cursor = centre + bounds.right + o.siblingGap;
    }
    const middle = centres.length ? (centres[0]! + centres[centres.length - 1]!) / 2 : 0;
    const children = centres.map((centre) => centre - middle);
    for (const [index, child] of node.children.entries()) {
      const bounds = result.get(child)!;
      left = Math.max(left, bounds.left - children[index]!);
      right = Math.max(right, bounds.right + children[index]!);
    }
    result.set(node, { left, right, children });
  }
  return result;
}

function collectLevels(root: OrgChartNode, o: OrgChartLayoutOptions) {
  const ordered: LevelNode[] = [];
  const pending: LevelNode[] = [{ node: root, depth: 0 }];
  const staffRows: number[] = [];
  while (pending.length) {
    const item = pending.pop()!;
    ordered.push(item);
    staffRows[item.depth] = Math.max(
      staffRows[item.depth] ?? 0,
      Math.ceil(item.node.staff.length / 2)
    );
    for (let i = item.node.children.length - 1; i >= 0; i--) {
      pending.push({ node: item.node.children[i]!, depth: item.depth + 1 });
    }
  }
  const levels = [0];
  for (const rows of staffRows) {
    const staffHeight = rows ? o.levelGap + rows * o.nodeHeight + (rows - 1) * o.staffRowGap : 0;
    levels.push(levels[levels.length - 1]! + o.nodeHeight + staffHeight + o.levelGap);
  }
  return { ordered, levels };
}

function placeStaff(
  node: OrgChartNode,
  centre: number,
  y: number,
  o: OrgChartLayoutOptions,
  nodes: PositionedNode[],
  connectors: Connector[]
): number {
  let height = y + o.nodeHeight;
  for (const [index, person] of node.staff.entries()) {
    const staffY =
      y + o.nodeHeight + o.levelGap + Math.floor(index / 2) * (o.nodeHeight + o.staffRowGap);
    const left = index % 2 === 0;
    const x = centre + (left ? -o.staffGap - o.nodeWidth : o.staffGap);
    nodes.push({ node: person, x, y: staffY, width: o.nodeWidth, height: o.nodeHeight });
    height = Math.max(height, staffY + o.nodeHeight);
    connectors.push({
      kind: 'staff',
      segments: [
        [centre, staffY + o.nodeHeight / 2, left ? x + o.nodeWidth : x, staffY + o.nodeHeight / 2],
      ],
    });
  }
  return height;
}

function placeReports(
  place: Place,
  levels: number[],
  bounds: Map<OrgChartNode, Subtree>,
  o: OrgChartLayoutOptions,
  places: Place[],
  connectors: Connector[]
): void {
  const { node, depth, centre } = place;
  const y = levels[depth]!;
  const childOffsets = bounds.get(node)!.children;
  if (node.children.length) {
    const childY = levels[depth + 1]!;
    const busY = childY - o.levelGap / 2;
    const segments: Connector['segments'] = [[centre, y + o.nodeHeight, centre, busY]];
    if (childOffsets.length > 1) {
      segments.push([
        centre + childOffsets[0]!,
        busY,
        centre + childOffsets[childOffsets.length - 1]!,
        busY,
      ]);
    }
    for (let i = node.children.length - 1; i >= 0; i--) {
      const x = centre + childOffsets[i]!;
      segments.push([x, busY, x, childY]);
      places.push({ node: node.children[i]!, depth: depth + 1, centre: x });
    }
    connectors.push({ kind: 'reporting', segments });
  } else if (node.staff.length) {
    const lastY =
      y +
      o.nodeHeight +
      o.levelGap +
      Math.floor((node.staff.length - 1) / 2) * (o.nodeHeight + o.staffRowGap) +
      o.nodeHeight / 2;
    connectors.push({ kind: 'reporting', segments: [[centre, y + o.nodeHeight, centre, lastY]] });
  }
}

export function layoutOrgChart(root: OrgChartNode, o: OrgChartLayoutOptions): OrgChartLayout {
  const { ordered, levels } = collectLevels(root, o);
  const bounds = subtrees(ordered, o);
  const rootBounds = bounds.get(root)!;
  const nodes: PositionedNode[] = [];
  const connectors: OrgChartLayout['connectors'] = [];
  const places: Place[] = [{ node: root, depth: 0, centre: rootBounds.left }];
  let height = 0;
  while (places.length) {
    const place = places.pop()!;
    const { node, depth, centre } = place;
    const y = levels[depth]!;
    nodes.push({ node, x: centre - o.nodeWidth / 2, y, width: o.nodeWidth, height: o.nodeHeight });
    height = Math.max(height, placeStaff(node, centre, y, o, nodes, connectors));
    placeReports(place, levels, bounds, o, places, connectors);
  }
  return { nodes, connectors, width: rootBounds.left + rootBounds.right, height };
}
