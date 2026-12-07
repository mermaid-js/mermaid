// cspell:ignore Ploeg
import type {
  Dir,
  LayoutContext,
  LayoutEdge,
  LayoutEngine,
  LayoutGraph,
  LayoutModelEdge,
  LayoutModelNode,
  Point,
  Side,
} from '@mermaid-js/core/layout';
import { boxExit } from '@mermaid-js/core/layout/box-exit';
import { createTidyNode, layoutContourTree } from './algorithm.ts';
import type { TidyNode } from './algorithm.ts';
import { checkGraph } from './check.ts';
import { note } from './notes.ts';

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Forest {
  readonly via: Int32Array;
  readonly children: number[][];
  readonly roots: number[];
}

/** Builds a spanning forest in source order, breaking cycles at their earliest node. */
function buildForest(graph: LayoutGraph, nodeIndex: Map<string, number>): Forest {
  const n = graph.nodes.length;
  const parent = new Int32Array(n).fill(-1);
  const via = new Int32Array(n).fill(-1);

  graph.edges.forEach((edge, edgeIndex) => {
    const s = nodeIndex.get(edge.source);
    const t = nodeIndex.get(edge.target);
    if (s === undefined || t === undefined || s === t || via[t] !== -1) return;
    parent[t] = s;
    via[t] = edgeIndex;
  });

  // 0 unseen, 1 on current walk, 2 settled.
  const state = new Uint8Array(n);
  const walk: number[] = [];
  for (let i = 0; i < n; i++) {
    walk.length = 0;
    let v = i;
    while (v !== -1 && state[v] === 0) {
      state[v] = 1;
      walk.push(v);
      v = parent[v]!;
    }
    if (v !== -1 && state[v] === 1) {
      let root = v;
      for (let k = walk.indexOf(v); k < walk.length; k++) {
        root = Math.min(root, walk[k]!);
      }
      via[root] = -1;
    }
    for (const u of walk) state[u] = 2;
  }

  const children: number[][] = Array.from({ length: n }, () => []);
  const roots: number[] = [];
  for (let i = 0; i < n; i++) {
    if (via[i] === -1) {
      roots.push(i);
    } else {
      const edge = graph.edges[via[i]!]!;
      children[nodeIndex.get(edge.source)!]!.push(i);
    }
  }
  return { via, children, roots };
}

function buildSubtree(
  graph: LayoutGraph,
  forest: Forest,
  rootIndex: number,
  horizontal: boolean,
  startY: number
): { root: TidyNode; nodes: TidyNode[] } {
  const { node: siblingGap, rank: levelGap } = graph.spacing;
  const order: { index: number; y: number }[] = [];
  const stack: { index: number; y: number }[] = [{ index: rootIndex, y: startY }];

  while (stack.length > 0) {
    const item = stack.pop()!;
    order.push(item);
    const raw = graph.nodes[item.index]!;
    const depth = horizontal ? raw.width : raw.height;
    const childY = item.y + depth + levelGap;
    const kids = forest.children[item.index]!;
    for (let i = kids.length - 1; i >= 0; i--) {
      stack.push({ index: kids[i]!, y: childY });
    }
  }

  const byIndex = new Map<number, TidyNode>();
  const built: TidyNode[] = [];
  for (let k = order.length - 1; k >= 0; k--) {
    const { index, y } = order[k]!;
    const raw = graph.nodes[index]!;
    const breadth = horizontal ? raw.height : raw.width;
    const depth = horizontal ? raw.width : raw.height;
    const childNodes = forest.children[index]!.map((c) => byIndex.get(c)!);
    const tidy = createTidyNode(index, breadth + siblingGap, depth + levelGap, y, childNodes);
    byIndex.set(index, tidy);
    built.push(tidy);
  }

  return { root: byIndex.get(rootIndex)!, nodes: built };
}

function buildTidyTree(
  graph: LayoutGraph,
  forest: Forest,
  horizontal: boolean
): { root: TidyNode; nodes: TidyNode[] } {
  if (forest.roots.length === 1) {
    return buildSubtree(graph, forest, forest.roots[0]!, horizontal, 0);
  }
  const built: TidyNode[] = [];
  const rootChildren: TidyNode[] = [];
  for (const r of forest.roots) {
    const sub = buildSubtree(graph, forest, r, horizontal, 0);
    rootChildren.push(sub.root);
    built.push(...sub.nodes);
  }
  return { root: createTidyNode(-1, 0, 0, 0, rootChildren), nodes: built };
}

/** Measures the contour-packed unpadded vertical height of a horizontal child subtree. */
function measureSubtreeHeight(graph: LayoutGraph, forest: Forest, childIndex: number): number {
  const { root, nodes } = buildSubtree(graph, forest, childIndex, true, 0);
  layoutContourTree(root);
  const siblingGap = graph.spacing.node;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const top = node.x;
    const bottom = node.x + node.width - siblingGap;
    if (top < minY) minY = top;
    if (bottom > maxY) maxY = bottom;
  }
  return maxY - minY;
}

/**
 * D283 contiguous height-balanced split: first branches go right, remaining branches go left,
 * cut where total side heights are closest (earlier cut wins on ties), preserving source order.
 */
function splitRootChildren(
  childIndices: readonly number[],
  heights: readonly number[],
  siblingGap: number
): { right: readonly number[]; left: readonly number[] } {
  const count = childIndices.length;
  if (count <= 1) return { right: childIndices, left: [] };

  let total = 0;
  for (const h of heights) total += h;

  let bestCut = 1;
  let bestDiff = Infinity;
  let rightSum = 0;
  for (let k = 1; k < count; k++) {
    rightSum += heights[k - 1]!;
    const diff = Math.abs(2 * rightSum - total + (2 * k - count) * siblingGap);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestCut = k;
    }
  }
  return {
    right: childIndices.slice(0, bestCut),
    left: childIndices.slice(bestCut),
  };
}

interface PlacedSide {
  readonly index: number;
  readonly x: number;
  readonly y: number;
}

function placeTwoSidedHalf(
  graph: LayoutGraph,
  forest: Forest,
  rootIndex: number,
  childIndices: readonly number[],
  sign: 1 | -1
): PlacedSide[] {
  if (childIndices.length === 0) return [];
  const { node: siblingGap, rank: levelGap } = graph.spacing;
  const rootRaw = graph.nodes[rootIndex]!;
  const startY = rootRaw.width + levelGap;

  const childRoots: TidyNode[] = [];
  const descendants: TidyNode[] = [];
  for (const childIndex of childIndices) {
    const sub = buildSubtree(graph, forest, childIndex, true, startY);
    childRoots.push(sub.root);
    descendants.push(...sub.nodes);
  }

  const sideRoot = createTidyNode(
    rootIndex,
    rootRaw.height + siblingGap,
    rootRaw.width + levelGap,
    0,
    childRoots
  );
  layoutContourTree(sideRoot);

  const rootCenterY = sideRoot.x + sideRoot.width / 2;
  const halfRootW = rootRaw.width / 2;
  return descendants.map((tidy) => {
    const raw = graph.nodes[tidy.index]!;
    return {
      index: tidy.index,
      x: sign * (tidy.y + raw.width / 2 - halfRootW),
      y: tidy.x + tidy.width / 2 - rootCenterY,
    };
  });
}

interface Placement {
  readonly centres: Map<string, { x: number; y: number }>;
  readonly boxes: Map<string, Rect>;
  readonly side?: Int8Array;
}

function layoutTwoSided(graph: LayoutGraph, forest: Forest): Placement {
  const centres = new Map<string, { x: number; y: number }>();
  const boxes = new Map<string, Rect>();
  const side = new Int8Array(graph.nodes.length);
  let cursor = 0;

  forest.roots.forEach((rootIndex, treeIdx) => {
    const childIndices = forest.children[rootIndex]!;
    const heights = childIndices.map((c) => measureSubtreeHeight(graph, forest, c));
    const { right, left } = splitRootChildren(childIndices, heights, graph.spacing.node);

    const placed: PlacedSide[] = [{ index: rootIndex, x: 0, y: 0 }];
    for (const item of placeTwoSidedHalf(graph, forest, rootIndex, right, 1)) {
      side[item.index] = 1;
      placed.push(item);
    }
    for (const item of placeTwoSidedHalf(graph, forest, rootIndex, left, -1)) {
      side[item.index] = -1;
      placed.push(item);
    }

    let minY = Infinity;
    let maxY = -Infinity;
    for (const item of placed) {
      const hh = graph.nodes[item.index]!.height / 2;
      if (item.y - hh < minY) minY = item.y - hh;
      if (item.y + hh > maxY) maxY = item.y + hh;
    }

    const shiftY = treeIdx === 0 ? 0 : cursor - minY;
    for (const item of placed) {
      const raw = graph.nodes[item.index]!;
      const y = item.y + shiftY;
      centres.set(raw.id, { x: item.x, y });
      boxes.set(raw.id, {
        x0: item.x - raw.width / 2,
        y0: y - raw.height / 2,
        x1: item.x + raw.width / 2,
        y1: y + raw.height / 2,
      });
    }
    cursor = maxY + shiftY + graph.spacing.node;
  });

  return { centres, boxes, side };
}

function toDiagramCoords(
  direction: Dir,
  breadthCenter: number,
  depthCenter: number
): { x: number; y: number } {
  switch (direction) {
    case 'TB':
      return { x: breadthCenter, y: depthCenter };
    case 'BT':
      return { x: breadthCenter, y: -depthCenter };
    case 'LR':
      return { x: depthCenter, y: breadthCenter };
    case 'RL':
      return { x: -depthCenter, y: breadthCenter };
  }
}

function treeEdgeRoute(direction: Dir, sourceBox: Rect, targetBox: Rect): LayoutModelEdge {
  const sx = (sourceBox.x0 + sourceBox.x1) / 2;
  const sy = (sourceBox.y0 + sourceBox.y1) / 2;
  const tx = (targetBox.x0 + targetBox.x1) / 2;
  const ty = (targetBox.y0 + targetBox.y1) / 2;

  switch (direction) {
    case 'TB':
      return {
        points: [
          { x: sx, y: sourceBox.y1, axis: 'v' },
          { x: tx, y: targetBox.y0, axis: 'v' },
        ],
        ports: { source: 'bottom', target: 'top' },
      };
    case 'BT':
      return {
        points: [
          { x: sx, y: sourceBox.y0, axis: 'v' },
          { x: tx, y: targetBox.y1, axis: 'v' },
        ],
        ports: { source: 'top', target: 'bottom' },
      };
    case 'LR':
      return {
        points: [
          { x: sourceBox.x1, y: sy, axis: 'h' },
          { x: targetBox.x0, y: ty, axis: 'h' },
        ],
        ports: { source: 'right', target: 'left' },
      };
    case 'RL':
      return {
        points: [
          { x: sourceBox.x0, y: sy, axis: 'h' },
          { x: targetBox.x1, y: ty, axis: 'h' },
        ],
        ports: { source: 'left', target: 'right' },
      };
  }
}

function exitPoint(
  box: Rect,
  dx: number,
  dy: number
): { point: { x: number; y: number; axis: 'h' | 'v' }; side: Side } {
  const hw = (box.x1 - box.x0) / 2;
  const hh = (box.y1 - box.y0) / 2;
  const cx = box.x0 + hw;
  const cy = box.y0 + hh;
  const t = boxExit(hw, hh, dx, dy);
  const px = cx + dx * t;
  const py = cy + dy * t;
  const horizontal = Math.abs(dx) * hh >= Math.abs(dy) * hw;
  let side: Side;
  if (horizontal) {
    side = dx >= 0 ? 'right' : 'left';
  } else {
    side = dy >= 0 ? 'bottom' : 'top';
  }
  return { point: { x: px, y: py, axis: horizontal ? 'h' : 'v' }, side };
}

function nonTreeEdgeRoute(sourceBox: Rect, targetBox: Rect, loopReach: number): LayoutModelEdge {
  if (sourceBox === targetBox) {
    const q = (sourceBox.y1 - sourceBox.y0) / 4;
    const cy = (sourceBox.y0 + sourceBox.y1) / 2;
    return {
      points: [
        { x: sourceBox.x1, y: cy - q, axis: 'h' },
        { x: sourceBox.x1 + loopReach, y: cy - q, axis: 'h' },
        { x: sourceBox.x1 + loopReach, y: cy + q, axis: 'v' },
        { x: sourceBox.x1, y: cy + q, axis: 'h' },
      ],
      ports: { source: 'right', target: 'right' },
    };
  }
  let dx = (targetBox.x0 + targetBox.x1 - sourceBox.x0 - sourceBox.x1) / 2;
  const dy = (targetBox.y0 + targetBox.y1 - sourceBox.y0 - sourceBox.y1) / 2;
  if (dx === 0 && dy === 0) dx = 1;
  const a = exitPoint(sourceBox, dx, dy);
  const b = exitPoint(targetBox, -dx, -dy);
  return {
    points: [a.point, { ...b.point, axis: a.point.axis }],
    ports: { source: a.side, target: b.side },
  };
}

function attachEdgeLabels(edge: LayoutEdge, route: LayoutModelEdge): LayoutModelEdge {
  const first = route.points[0]!;
  const last = route.points[route.points.length - 1]!;
  const along = (u: number): Point => ({
    x: first.x + (last.x - first.x) * u,
    y: first.y + (last.y - first.y) * u,
  });
  return {
    ...route,
    ...(edge.label ? { label: along(0.5) } : {}),
    ...(edge.startLabel ? { startLabel: along(0.25) } : {}),
    ...(edge.endLabel ? { endLabel: along(0.75) } : {}),
  };
}

function computeBounds(
  graph: LayoutGraph,
  boxes: Map<string, Rect>,
  routes: LayoutModelEdge[]
): Rect {
  const all: Rect = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const include = (x0: number, y0: number, x1: number, y1: number): void => {
    all.x0 = Math.min(all.x0, x0);
    all.y0 = Math.min(all.y0, y0);
    all.x1 = Math.max(all.x1, x1);
    all.y1 = Math.max(all.y1, y1);
  };
  for (const box of boxes.values()) include(box.x0, box.y0, box.x1, box.y1);
  graph.edges.forEach((edge, i) => {
    const route = routes[i]!;
    for (const p of route.points) include(p.x, p.y, p.x, p.y);
    for (const [size, p] of [
      [edge.label, route.label],
      [edge.startLabel, route.startLabel],
      [edge.endLabel, route.endLabel],
    ] as const) {
      if (size && p) {
        include(
          p.x - size.width / 2,
          p.y - size.height / 2,
          p.x + size.width / 2,
          p.y + size.height / 2
        );
      }
    }
  });
  return all.x0 > all.x1 ? { x0: 0, y0: 0, x1: 0, y1: 0 } : all;
}

function layoutDirectional(graph: LayoutGraph, forest: Forest, direction: Dir): Placement {
  const horizontal = direction === 'LR' || direction === 'RL';
  const { root, nodes: tidyNodes } = buildTidyTree(graph, forest, horizontal);
  layoutContourTree(root);

  const boxes = new Map<string, Rect>();
  const centres = new Map<string, { x: number; y: number }>();
  for (const tidy of tidyNodes) {
    const raw = graph.nodes[tidy.index]!;
    const depth = horizontal ? raw.width : raw.height;
    const pos = toDiagramCoords(direction, tidy.x + tidy.width / 2, tidy.y + depth / 2);
    centres.set(raw.id, pos);
    boxes.set(raw.id, {
      x0: pos.x - raw.width / 2,
      y0: pos.y - raw.height / 2,
      x1: pos.x + raw.width / 2,
      y1: pos.y + raw.height / 2,
    });
  }
  return { centres, boxes };
}

/** Warning emitted when `tidyTree.orientation` holds an unrecognised value. */
const TIDY_TREE_CONFIG_IGNORED = 'TIDY_TREE_CONFIG_IGNORED';

/** Effective layout mode after resolving `tidyTree.orientation` against `graph`. */
type EffectiveOrientation = 'two-sided' | Dir;

const EXPLICIT_ORIENTATIONS: ReadonlySet<string> = new Set<EffectiveOrientation>([
  'two-sided',
  'TB',
  'BT',
  'LR',
  'RL',
]);

function describeValue(value: unknown): string {
  if (typeof value === 'string') return `'${value}'`;
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return String(value);
  }
  return typeof value;
}

function resolveOrientation(
  graph: LayoutGraph,
  ctx: LayoutContext | undefined
): EffectiveOrientation {
  const section = (ctx?.config as { tidyTree?: { orientation?: unknown } } | undefined)?.tidyTree;
  const raw = section?.orientation;
  if (raw === undefined || raw === 'auto') {
    return graph.twoSided === true ? 'two-sided' : graph.direction;
  }
  if (typeof raw === 'string' && EXPLICIT_ORIENTATIONS.has(raw)) {
    return raw as EffectiveOrientation;
  }
  note(ctx?.config, {
    code: TIDY_TREE_CONFIG_IGNORED,
    message: `Ignored tidyTree.orientation (${describeValue(raw)}): expected 'auto', 'two-sided', 'TB', 'BT', 'LR', or 'RL'; using 'auto'.`,
  });
  return graph.twoSided === true ? 'two-sided' : graph.direction;
}

function treeEdgeDirection(side: Int8Array | undefined, targetIdx: number, fallback: Dir): Dir {
  if (!side) return fallback;
  return side[targetIdx] === -1 ? 'RL' : 'LR';
}

/**
 * Pure TypeScript van der Ploeg (2014) directional and two-sided tidy-tree layout engine (`LayoutEngine`).
 */
export const tidyTreeEngine: LayoutEngine = (graph, ctx) => {
  const nodeIndex = checkGraph(graph);
  const pad = graph.diagramPadding ?? 0;
  const orientation = resolveOrientation(graph, ctx);
  const modelDirection: Dir = orientation === 'two-sided' ? graph.direction : orientation;

  if (graph.nodes.length === 0) {
    return {
      width: 2 * pad,
      height: 2 * pad,
      nodes: new Map(),
      edges: new Map(),
      groups: new Map(),
      direction: modelDirection,
    };
  }

  const forest = buildForest(graph, nodeIndex);
  const { centres, boxes, side } =
    orientation === 'two-sided'
      ? layoutTwoSided(graph, forest)
      : layoutDirectional(graph, forest, orientation);

  const loopReach = Math.max(graph.spacing.rank / 2, 10);
  const routes = graph.edges.map((edge, edgeIndex) => {
    const targetIdx = nodeIndex.get(edge.target);
    const sourceBox = boxes.get(edge.source)!;
    const targetBox = boxes.get(edge.target)!;
    const base =
      targetIdx !== undefined && forest.via[targetIdx] === edgeIndex
        ? treeEdgeRoute(treeEdgeDirection(side, targetIdx, modelDirection), sourceBox, targetBox)
        : nonTreeEdgeRoute(sourceBox, targetBox, loopReach);
    return attachEdgeLabels(edge, base);
  });

  const all = computeBounds(graph, boxes, routes);
  const dx = pad - all.x0;
  const dy = pad - all.y0;
  const shiftPoint = <P extends Point>(p: P): P => ({ ...p, x: p.x + dx, y: p.y + dy });

  const nodes = new Map<string, LayoutModelNode>();
  for (const raw of graph.nodes) {
    const pos = centres.get(raw.id)!;
    nodes.set(raw.id, { x: pos.x + dx, y: pos.y + dy, width: raw.width, height: raw.height });
  }

  const edges = new Map<string, LayoutModelEdge>();
  graph.edges.forEach((edge, i) => {
    const r = routes[i]!;
    edges.set(edge.id, {
      points: r.points.map(shiftPoint),
      ports: r.ports,
      ...(r.label ? { label: shiftPoint(r.label) } : {}),
      ...(r.startLabel ? { startLabel: shiftPoint(r.startLabel) } : {}),
      ...(r.endLabel ? { endLabel: shiftPoint(r.endLabel) } : {}),
    });
  });

  return {
    width: all.x1 - all.x0 + 2 * pad,
    height: all.y1 - all.y0 + 2 * pad,
    nodes,
    edges,
    groups: new Map(),
    direction: modelDirection,
  };
};
