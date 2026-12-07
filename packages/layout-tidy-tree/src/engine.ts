// cspell:ignore Ploeg
import type {
  Dir,
  LayoutContext,
  LayoutEngine,
  LayoutGraph,
  LayoutModelEdge,
  LayoutModelNode,
  Point,
} from '@mermaid-js/core/layout';
import {
  createTidyNode,
  isVirtualNode,
  layoutContourTree,
  VIRTUAL_LABEL_INDEX,
} from './algorithm.ts';
import type { TidyNode } from './algorithm.ts';
import { checkGraph } from './check.ts';
import { directionSpec, toDiagramCoords } from './direction.ts';
import type { Rect } from './direction.ts';
import { buildForest } from './forest.ts';
import type { Forest } from './forest.ts';
import {
  buildGroupHierarchy,
  buildModelGroups,
  computeGroupWidenModes,
  groupBoundaryDepthGap,
  populateAllGroupBoxes,
  separateOverlappingGroups,
} from './groups.ts';
import type { GroupHierarchy } from './groups.ts';
import { note } from './notes.ts';
import {
  attachAllEdgeLabels,
  edgeLabelBreadth,
  edgeLabelDepth,
  routeNonTreeEdge,
  routeTreeEdge,
} from './routes.ts';
import type { RoutedEdge } from './routes.ts';

interface TreeInput {
  readonly graph: LayoutGraph;
  readonly forest: Forest;
  readonly hierarchy: GroupHierarchy;
}

interface SubtreeContext extends TreeInput {
  readonly direction: Dir;
}

function parentDepthGap(
  ctx: SubtreeContext,
  parentIdx: number,
  childIndices: readonly number[]
): number {
  const { horizontal } = directionSpec(ctx.direction);
  const parentId = ctx.graph.nodes[parentIdx]!.id;
  let gap = ctx.graph.spacing.rank;
  for (const childIdx of childIndices) {
    const edgeIdx = ctx.forest.via[childIdx]!;
    if (edgeIdx >= 0) {
      const labelNeed = edgeLabelDepth(
        ctx.graph.edges[edgeIdx]!,
        horizontal,
        ctx.graph.headRoom ?? 0,
        ctx.graph.routing === 'stepped'
      );
      if (labelNeed > gap) gap = labelNeed;
    }
    if (ctx.graph.groups.length > 0) {
      const groupNeed = groupBoundaryDepthGap(
        ctx.hierarchy,
        parentId,
        ctx.graph.nodes[childIdx]!.id,
        ctx.direction,
        ctx.graph.spacing.node
      );
      if (groupNeed > gap) gap = groupNeed;
    }
  }
  return gap;
}

function wrapChildWithLabel(
  ctx: SubtreeContext,
  childIdx: number,
  childNode: TidyNode,
  labelY: number,
  gap: number
): { node: TidyNode; virtual?: TidyNode } {
  const edgeIdx = ctx.forest.via[childIdx]!;
  if (edgeIdx < 0) return { node: childNode };
  const { horizontal } = directionSpec(ctx.direction);
  const labelB = edgeLabelBreadth(ctx.graph.edges[edgeIdx]!, horizontal);
  if (labelB <= 0) return { node: childNode };
  const childRaw = ctx.graph.nodes[childIdx]!;
  const childBreadth = horizontal ? childRaw.height : childRaw.width;
  const width = Math.max(labelB, childBreadth) + ctx.graph.spacing.node;
  const virtual = createTidyNode(VIRTUAL_LABEL_INDEX, width, gap, labelY, [childNode]);
  return { node: virtual, virtual };
}

function collectSubtreeOrder(
  ctx: SubtreeContext,
  rootIndex: number,
  startY: number
): { index: number; y: number; gap: number }[] {
  const { horizontal } = directionSpec(ctx.direction);
  const order: { index: number; y: number; gap: number }[] = [];
  const stack: { index: number; y: number }[] = [{ index: rootIndex, y: startY }];

  while (stack.length > 0) {
    const item = stack.pop()!;
    const raw = ctx.graph.nodes[item.index]!;
    const depth = horizontal ? raw.width : raw.height;
    const kids = ctx.forest.children[item.index]!;
    const gap = parentDepthGap(ctx, item.index, kids);
    order.push({ index: item.index, y: item.y, gap });
    const childY = item.y + depth + gap;
    for (let i = kids.length - 1; i >= 0; i--) {
      stack.push({ index: kids[i]!, y: childY });
    }
  }
  return order;
}

function buildSubtree(
  ctx: SubtreeContext,
  rootIndex: number,
  startY: number
): { root: TidyNode; nodes: TidyNode[] } {
  const { horizontal } = directionSpec(ctx.direction);
  const siblingGap = ctx.graph.spacing.node;
  const order = collectSubtreeOrder(ctx, rootIndex, startY);
  const byIndex = new Map<number, TidyNode>();
  const built: TidyNode[] = [];

  for (let k = order.length - 1; k >= 0; k--) {
    const { index, y, gap } = order[k]!;
    const raw = ctx.graph.nodes[index]!;
    const breadth = horizontal ? raw.height : raw.width;
    const depth = horizontal ? raw.width : raw.height;
    let hasVirtual = false;
    const childNodes: TidyNode[] = [];
    for (const c of ctx.forest.children[index]!) {
      const wrapped = wrapChildWithLabel(ctx, c, byIndex.get(c)!, y + depth, gap);
      if (wrapped.virtual) {
        hasVirtual = true;
        built.push(wrapped.virtual);
      }
      childNodes.push(wrapped.node);
    }
    const tidy = createTidyNode(
      index,
      breadth + siblingGap,
      hasVirtual ? depth : depth + gap,
      y,
      childNodes
    );
    byIndex.set(index, tidy);
    built.push(tidy);
  }

  return { root: byIndex.get(rootIndex)!, nodes: built };
}

/** Returns the unpadded breadth extent `[minB, maxB]` of a laid-out contour subtree. */
function subtreeBreadthSpan(nodes: readonly TidyNode[], siblingGap: number): [number, number] {
  const halfGap = siblingGap / 2;
  let minB = Infinity;
  let maxB = -Infinity;
  for (const node of nodes) {
    const start = node.x + halfGap;
    const end = node.x + node.width - halfGap;
    if (start < minB) minB = start;
    if (end > maxB) maxB = end;
  }
  return [minB, maxB];
}

/** Measures the contour-packed unpadded vertical height of a horizontal child subtree. */
function measureSubtreeHeight(input: TreeInput, childIndex: number): number {
  const { root, nodes } = buildSubtree({ ...input, direction: 'LR' }, childIndex, 0);
  layoutContourTree(root);
  const [minY, maxY] = subtreeBreadthSpan(nodes, input.graph.spacing.node);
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
  input: TreeInput,
  rootIndex: number,
  childIndices: readonly number[],
  sign: 1 | -1
): PlacedSide[] {
  if (childIndices.length === 0) return [];
  const subCtx: SubtreeContext = { ...input, direction: sign === 1 ? 'LR' : 'RL' };
  const siblingGap = input.graph.spacing.node;
  const rootRaw = input.graph.nodes[rootIndex]!;
  const rootGap = parentDepthGap(subCtx, rootIndex, childIndices);
  const startY = rootRaw.width + rootGap;

  const childRoots: TidyNode[] = [];
  const descendants: TidyNode[] = [];
  let hasVirtual = false;
  for (const childIndex of childIndices) {
    const sub = buildSubtree(subCtx, childIndex, startY);
    const wrapped = wrapChildWithLabel(subCtx, childIndex, sub.root, rootRaw.width, rootGap);
    if (wrapped.virtual) hasVirtual = true;
    childRoots.push(wrapped.node);
    descendants.push(...sub.nodes);
  }

  const sideRoot = createTidyNode(
    rootIndex,
    rootRaw.height + siblingGap,
    hasVirtual ? rootRaw.width : rootRaw.width + rootGap,
    0,
    childRoots
  );
  layoutContourTree(sideRoot);

  const rootCenterY = sideRoot.x + sideRoot.width / 2;
  const halfRootW = rootRaw.width / 2;
  const placed: PlacedSide[] = [];
  for (const tidy of descendants) {
    if (isVirtualNode(tidy.index)) continue;
    const raw = input.graph.nodes[tidy.index]!;
    placed.push({
      index: tidy.index,
      x: sign * (tidy.y + raw.width / 2 - halfRootW),
      y: tidy.x + tidy.width / 2 - rootCenterY,
    });
  }
  return placed;
}

interface Placement {
  readonly centres: Map<string, { x: number; y: number }>;
  readonly boxes: Map<string, Rect>;
  readonly side?: Int8Array;
}

function layoutTwoSided(input: TreeInput): Placement {
  const { graph, forest } = input;
  const centres = new Map<string, { x: number; y: number }>();
  const boxes = new Map<string, Rect>();
  const side = new Int8Array(graph.nodes.length);
  let cursor = 0;

  forest.roots.forEach((rootIndex, treeIdx) => {
    const childIndices = forest.children[rootIndex]!;
    const heights = childIndices.map((c) => measureSubtreeHeight(input, c));
    const { right, left } = splitRootChildren(childIndices, heights, graph.spacing.node);

    const placed: PlacedSide[] = [{ index: rootIndex, x: 0, y: 0 }];
    for (const item of placeTwoSidedHalf(input, rootIndex, right, 1)) {
      side[item.index] = 1;
      placed.push(item);
    }
    for (const item of placeTwoSidedHalf(input, rootIndex, left, -1)) {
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

function layoutDirectional(input: TreeInput, direction: Dir): Placement {
  const { graph, forest } = input;
  const { horizontal } = directionSpec(direction);
  const siblingGap = graph.spacing.node;
  const boxes = new Map<string, Rect>();
  const centres = new Map<string, { x: number; y: number }>();
  let cursor = 0;

  const subCtx: SubtreeContext = { ...input, direction };
  forest.roots.forEach((rootIndex, treeIdx) => {
    const { root, nodes: tidyNodes } = buildSubtree(subCtx, rootIndex, 0);
    layoutContourTree(root);
    const [minB, maxB] = subtreeBreadthSpan(tidyNodes, siblingGap);
    const shiftB = treeIdx === 0 ? 0 : cursor - minB;
    for (const tidy of tidyNodes) {
      if (isVirtualNode(tidy.index)) continue;
      const raw = graph.nodes[tidy.index]!;
      const depth = horizontal ? raw.width : raw.height;
      const pos = toDiagramCoords(direction, tidy.x + shiftB + tidy.width / 2, tidy.y + depth / 2);
      centres.set(raw.id, pos);
      boxes.set(raw.id, {
        x0: pos.x - raw.width / 2,
        y0: pos.y - raw.height / 2,
        x1: pos.x + raw.width / 2,
        y1: pos.y + raw.height / 2,
      });
    }
    cursor = maxB + shiftB + siblingGap;
  });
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

function autoOrientation(graph: LayoutGraph): EffectiveOrientation {
  return graph.twoSided === true ? 'two-sided' : graph.direction;
}

function readRawOrientation(ctx: LayoutContext | undefined): unknown {
  const cfg = ctx?.config as { tidyTree?: { orientation?: unknown } } | undefined;
  return cfg?.tidyTree?.orientation;
}

function resolveOrientation(
  graph: LayoutGraph,
  ctx: LayoutContext | undefined
): EffectiveOrientation {
  const raw = readRawOrientation(ctx);
  if (raw === undefined || raw === 'auto') return autoOrientation(graph);
  if (typeof raw === 'string' && EXPLICIT_ORIENTATIONS.has(raw)) {
    return raw as EffectiveOrientation;
  }
  const warning = {
    code: TIDY_TREE_CONFIG_IGNORED,
    message: `Ignored tidyTree.orientation (${describeValue(raw)}): expected 'auto', 'two-sided', 'TB', 'BT', 'LR', or 'RL'; using 'auto'.`,
  };
  if (ctx?.warn) {
    ctx.warn(warning);
  } else {
    note(ctx?.config, warning);
  }
  return autoOrientation(graph);
}

function treeEdgeDirection(side: Int8Array | undefined, targetIdx: number, fallback: Dir): Dir {
  if (!side) return fallback;
  return side[targetIdx] === -1 ? 'RL' : 'LR';
}

function resolveEndpointBox(
  id: string,
  useBorder: boolean | undefined,
  nodeParent: ReadonlyMap<string, string | undefined>,
  hierarchy: GroupHierarchy,
  boxes: ReadonlyMap<string, Rect>
): { box: Rect; forcedBorder: boolean } {
  if (useBorder && !hierarchy.byId.has(id)) {
    const up = nodeParent.get(id);
    if (up !== undefined && hierarchy.byId.has(up)) {
      return { box: boxes.get(up)!, forcedBorder: true };
    }
  }
  return { box: boxes.get(id)!, forcedBorder: false };
}

/**
 * Pure TypeScript van der Ploeg (2014) directional and two-sided tidy-tree layout engine (`LayoutEngine`).
 */
export const tidyTreeEngine: LayoutEngine = (graph, ctx) => {
  const nodeIndex = checkGraph(graph);
  const pad = graph.diagramPadding ?? 0;
  const orientation = resolveOrientation(graph, ctx);
  const modelDirection: Dir = orientation === 'two-sided' ? graph.direction : orientation;

  if (graph.nodes.length === 0 && graph.groups.length === 0) {
    return {
      width: 2 * pad,
      height: 2 * pad,
      nodes: new Map(),
      edges: new Map(),
      groups: new Map(),
      direction: modelDirection,
    };
  }

  const input: TreeInput = {
    graph,
    forest: buildForest(graph, nodeIndex),
    hierarchy: buildGroupHierarchy(graph),
  };
  const { forest, hierarchy } = input;
  const { centres, boxes, side } =
    orientation === 'two-sided' ? layoutTwoSided(input) : layoutDirectional(input, orientation);

  const acrossY = orientation === 'two-sided' || directionSpec(orientation).horizontal;
  const widenModes = computeGroupWidenModes(graph, hierarchy, orientation, side);
  separateOverlappingGroups(
    { graph, forest, hierarchy, centres, boxes, acrossY, widenModes },
    orientation,
    side
  );
  populateAllGroupBoxes(graph, hierarchy, boxes, widenModes);

  const nodeParent = new Map<string, string | undefined>(graph.nodes.map((n) => [n.id, n.parent]));
  const loopReach = Math.max(graph.spacing.rank / 2, 10);
  const routedEdges: RoutedEdge[] = graph.edges.map((edge, edgeIndex) => {
    const targetIdx = nodeIndex.get(edge.target);
    const src = resolveEndpointBox(edge.source, edge.border?.source, nodeParent, hierarchy, boxes);
    const dst = resolveEndpointBox(edge.target, edge.border?.target, nodeParent, hierarchy, boxes);
    const isTree =
      !src.forcedBorder &&
      !dst.forcedBorder &&
      targetIdx !== undefined &&
      forest.via[targetIdx] === edgeIndex;
    if (isTree) {
      const treeDir = treeEdgeDirection(side, targetIdx, modelDirection);
      return {
        route: routeTreeEdge(treeDir, src.box, dst.box, graph.routing),
        treeDir,
        isSelfLoop: false,
      };
    }
    return {
      route: routeNonTreeEdge(src.box, dst.box, loopReach),
      treeDir: undefined,
      isSelfLoop: src.box === dst.box,
    };
  });

  const nodeRects = graph.nodes.map((n) => boxes.get(n.id)!);
  const routes = attachAllEdgeLabels(graph, routedEdges, nodeRects);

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
    groups: buildModelGroups(graph, boxes, dx, dy),
    direction: modelDirection,
  };
};
