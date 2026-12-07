// Tree and non-tree edge routing (2-point port-to-port, 4-point stepped orthogonal bus, straight
// border-to-border, self-loops) and collision-free edge label placement.
import type {
  Dir,
  EdgeRouting,
  LayoutEdge,
  LayoutGraph,
  LayoutModelEdge,
  Point,
  RoutePoint,
  Side,
  Size,
} from '@mermaid-js/core/layout';
import { boxExit } from '@mermaid-js/core/layout/box-exit';

/** Axis-aligned rectangle in layout coordinates. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const LABEL_GAP = 4;
const CLEAR_SLACK = 0.25;

function sizeDepth(size: Size | undefined, horizontal: boolean): number {
  if (!size) return 0;
  return horizontal ? size.width : size.height;
}

function sizeBreadth(size: Size | undefined, horizontal: boolean): number {
  if (!size) return 0;
  return horizontal ? size.height : size.width;
}

/** Depth extent reserved along a tree edge for its `label`, `startLabel`, and `endLabel`. */
export function edgeLabelDepth(edge: LayoutEdge, horizontal: boolean): number {
  const dm = sizeDepth(edge.label, horizontal);
  const ds = sizeDepth(edge.startLabel, horizontal);
  const de = sizeDepth(edge.endLabel, horizontal);
  if (dm === 0 && ds === 0 && de === 0) return 0;
  if (ds === 0 && de === 0) return dm;
  if (dm === 0) {
    return ds + de + (ds > 0 ? LABEL_GAP : 0) + (de > 0 ? LABEL_GAP : 0) + LABEL_GAP;
  }
  const startHalf = ds > 0 ? ds + 2 * LABEL_GAP + dm / 2 : dm / 2;
  const endHalf = de > 0 ? de + 2 * LABEL_GAP + dm / 2 : dm / 2;
  return 2 * Math.max(startHalf, endHalf);
}

/** Breadth extent reserved across a tree edge for its `label`, `startLabel`, and `endLabel`. */
export function edgeLabelBreadth(edge: LayoutEdge, horizontal: boolean): number {
  return Math.max(
    sizeBreadth(edge.label, horizontal),
    sizeBreadth(edge.startLabel, horizontal),
    sizeBreadth(edge.endLabel, horizontal)
  );
}

function treeEndpoints(
  direction: Dir,
  sourceBox: Rect,
  targetBox: Rect
): { start: RoutePoint; end: RoutePoint; ports: { source: Side; target: Side } } {
  const sx = (sourceBox.x0 + sourceBox.x1) / 2;
  const sy = (sourceBox.y0 + sourceBox.y1) / 2;
  const tx = (targetBox.x0 + targetBox.x1) / 2;
  const ty = (targetBox.y0 + targetBox.y1) / 2;

  switch (direction) {
    case 'TB':
      return {
        start: { x: sx, y: sourceBox.y1, axis: 'v' },
        end: { x: tx, y: targetBox.y0, axis: 'v' },
        ports: { source: 'bottom', target: 'top' },
      };
    case 'BT':
      return {
        start: { x: sx, y: sourceBox.y0, axis: 'v' },
        end: { x: tx, y: targetBox.y1, axis: 'v' },
        ports: { source: 'top', target: 'bottom' },
      };
    case 'LR':
      return {
        start: { x: sourceBox.x1, y: sy, axis: 'h' },
        end: { x: targetBox.x0, y: ty, axis: 'h' },
        ports: { source: 'right', target: 'left' },
      };
    case 'RL':
      return {
        start: { x: sourceBox.x0, y: sy, axis: 'h' },
        end: { x: targetBox.x1, y: ty, axis: 'h' },
        ports: { source: 'left', target: 'right' },
      };
  }
}

/** Routes a tree edge either as a 2-point port-to-port segment or a 4-point orthogonal bus. */
export function routeTreeEdge(
  direction: Dir,
  sourceBox: Rect,
  targetBox: Rect,
  routing: EdgeRouting | undefined
): LayoutModelEdge {
  const { start, end, ports } = treeEndpoints(direction, sourceBox, targetBox);
  if (routing !== 'stepped') {
    return { points: [start, end], ports };
  }
  if (start.axis === 'v') {
    const midY = (start.y + end.y) / 2;
    return {
      points: [start, { x: start.x, y: midY, axis: 'v' }, { x: end.x, y: midY, axis: 'h' }, end],
      ports,
    };
  }
  const midX = (start.x + end.x) / 2;
  return {
    points: [start, { x: midX, y: start.y, axis: 'h' }, { x: midX, y: end.y, axis: 'v' }, end],
    ports,
  };
}

function exitPoint(box: Rect, dx: number, dy: number): { point: RoutePoint; side: Side } {
  const hw = (box.x1 - box.x0) / 2;
  const hh = (box.y1 - box.y0) / 2;
  const cx = box.x0 + hw;
  const cy = box.y0 + hh;
  const tx = dx === 0 ? Infinity : hw / Math.abs(dx);
  const ty = dy === 0 ? Infinity : hh / Math.abs(dy);
  const t = boxExit(hw, hh, dx, dy);
  const horizontal = tx <= ty;
  let side: Side;
  if (horizontal) {
    side = dx >= 0 ? 'right' : 'left';
  } else {
    side = dy >= 0 ? 'bottom' : 'top';
  }
  return {
    point: { x: cx + dx * t, y: cy + dy * t, axis: horizontal ? 'h' : 'v' },
    side,
  };
}

/** Routes a non-tree edge straight between borders, or as a right-side loop for a self-edge. */
export function routeNonTreeEdge(
  sourceBox: Rect,
  targetBox: Rect,
  loopReach: number
): LayoutModelEdge {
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

type LabelSlot = 'label' | 'startLabel' | 'endLabel';

interface PlacedLabel {
  readonly edgeIdx: number;
  readonly isEnd: boolean;
  readonly rect: Rect;
}

function labelRectAt(center: Point, size: Size): Rect {
  return {
    x0: center.x - size.width / 2,
    y0: center.y - size.height / 2,
    x1: center.x + size.width / 2,
    y1: center.y + size.height / 2,
  };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x0 < b.x1 - CLEAR_SLACK &&
    b.x0 < a.x1 - CLEAR_SLACK &&
    a.y0 < b.y1 - CLEAR_SLACK &&
    b.y0 < a.y1 - CLEAR_SLACK
  );
}

function isClear(
  rect: Rect,
  edgeIdx: number,
  isEnd: boolean,
  nodeRects: readonly Rect[],
  placed: readonly PlacedLabel[]
): boolean {
  for (const box of nodeRects) {
    if (rectsOverlap(rect, box)) return false;
  }
  for (const other of placed) {
    if (other.edgeIdx !== edgeIdx && !isEnd && !other.isEnd) continue;
    if (rectsOverlap(rect, other.rect)) return false;
  }
  return true;
}

function flowVector(dir: Dir): { fx: number; fy: number; horizontal: boolean } {
  switch (dir) {
    case 'TB':
      return { fx: 0, fy: 1, horizontal: false };
    case 'BT':
      return { fx: 0, fy: -1, horizontal: false };
    case 'LR':
      return { fx: 1, fy: 0, horizontal: true };
    case 'RL':
      return { fx: -1, fy: 0, horizontal: true };
  }
}

function treeLabelCandidates(
  route: LayoutModelEdge,
  dir: Dir,
  slot: LabelSlot,
  size: Size,
  stepped: boolean
): Point[] {
  const first = route.points[0]!;
  const last = route.points[route.points.length - 1]!;
  const { fx, fy, horizontal } = flowVector(dir);
  const gap = (last.x - first.x) * fx + (last.y - first.y) * fy;
  const depth = horizontal ? size.width : size.height;

  let offset = gap / 2;
  if (slot === 'startLabel') offset = Math.min(gap / 2, depth / 2 + LABEL_GAP);
  if (slot === 'endLabel') offset = Math.max(gap / 2, gap - depth / 2 - LABEL_GAP);

  const colBaseX = last.x - fx * gap;
  const colBaseY = last.y - fy * gap;
  const onColumn: Point = { x: colBaseX + fx * offset, y: colBaseY + fy * offset };
  const fraction = gap > 0 ? offset / gap : 0.5;
  const onChord: Point = {
    x: first.x + (last.x - first.x) * fraction,
    y: first.y + (last.y - first.y) * fraction,
  };
  return stepped ? [onColumn, onChord] : [onChord, onColumn];
}

function selfLoopCandidates(
  edge: LayoutEdge,
  route: LayoutModelEdge,
  slot: LabelSlot,
  size: Size
): Point[] {
  const outer = route.points[1]!;
  const outerEnd = route.points[2]!;
  const cy = (outer.y + outerEnd.y) / 2;
  const x = outer.x + size.width / 2 + LABEL_GAP;
  if (slot === 'label') return [{ x, y: cy }];
  const midHalf = edge.label ? edge.label.height / 2 + LABEL_GAP : LABEL_GAP;
  const dy = midHalf + size.height / 2;
  return [{ x, y: slot === 'startLabel' ? cy - dy : cy + dy }];
}

function straightEdgeCandidates(route: LayoutModelEdge, slot: LabelSlot): Point[] {
  const first = route.points[0]!;
  const last = route.points[route.points.length - 1]!;
  let u = 0.5;
  if (slot === 'startLabel') u = 0.25;
  if (slot === 'endLabel') u = 0.75;
  return [{ x: first.x + (last.x - first.x) * u, y: first.y + (last.y - first.y) * u }];
}

function searchOutward(
  anchor: Point,
  normalX: number,
  normalY: number,
  ctx: LabelPlacementContext,
  size: Size,
  isEnd: boolean
): Point {
  const step = Math.max(Math.min(size.width, size.height), 8) + LABEL_GAP;
  for (let ring = 1; ring <= 200; ring++) {
    const dist = ring * step;
    for (const sign of [1, -1]) {
      const candidate: Point = {
        x: anchor.x + normalX * dist * sign,
        y: anchor.y + normalY * dist * sign,
      };
      if (isClear(labelRectAt(candidate, size), ctx.edgeIdx, isEnd, ctx.nodeRects, ctx.placed)) {
        return candidate;
      }
    }
  }
  return anchor;
}

function normalForRoute(route: LayoutModelEdge, isSelfLoop: boolean): { nx: number; ny: number } {
  if (isSelfLoop) return { nx: 1, ny: 0 };
  const first = route.points[0]!;
  const last = route.points[route.points.length - 1]!;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { nx: 1, ny: 0 };
  return { nx: -dy / len, ny: dx / len };
}

interface LabelPlacementContext {
  readonly route: LayoutModelEdge;
  readonly isSelfLoop: boolean;
  readonly edgeIdx: number;
  readonly nodeRects: readonly Rect[];
  readonly placed: PlacedLabel[];
}

function placeSingleLabel(
  candidates: readonly Point[],
  ctx: LabelPlacementContext,
  size: Size,
  isEnd: boolean
): Point {
  for (const candidate of candidates) {
    const rect = labelRectAt(candidate, size);
    if (isClear(rect, ctx.edgeIdx, isEnd, ctx.nodeRects, ctx.placed)) {
      ctx.placed.push({ edgeIdx: ctx.edgeIdx, isEnd, rect });
      return candidate;
    }
  }
  const { nx, ny } = normalForRoute(ctx.route, ctx.isSelfLoop);
  const chosen = searchOutward(candidates[0]!, nx, ny, ctx, size, isEnd);
  ctx.placed.push({ edgeIdx: ctx.edgeIdx, isEnd, rect: labelRectAt(chosen, size) });
  return chosen;
}

function candidatesForSlot(
  edge: LayoutEdge,
  ctx: LabelPlacementContext,
  treeDir: Dir | undefined,
  slot: LabelSlot,
  size: Size,
  stepped: boolean
): Point[] {
  if (treeDir) return treeLabelCandidates(ctx.route, treeDir, slot, size, stepped);
  if (ctx.isSelfLoop) return selfLoopCandidates(edge, ctx.route, slot, size);
  return straightEdgeCandidates(ctx.route, slot);
}

/** Places `label`, `startLabel`, and `endLabel` for every edge clear of nodes and clashing labels. */
export function attachAllEdgeLabels(
  graph: LayoutGraph,
  routes: readonly LayoutModelEdge[],
  treeDirs: readonly (Dir | undefined)[],
  isSelfLoop: readonly boolean[],
  nodeRects: readonly Rect[]
): LayoutModelEdge[] {
  const placed: PlacedLabel[] = [];
  const stepped = graph.routing === 'stepped';

  return graph.edges.map((edge, edgeIdx) => {
    const route = routes[edgeIdx]!;
    const treeDir = treeDirs[edgeIdx];
    const selfLoop = isSelfLoop[edgeIdx] === true;
    const ctx: LabelPlacementContext = { route, isSelfLoop: selfLoop, edgeIdx, nodeRects, placed };
    const out: LayoutModelEdge = { points: route.points, ports: route.ports };

    const slots: readonly [LabelSlot, Size | undefined, boolean][] = [
      ['label', edge.label, false],
      ['startLabel', edge.startLabel, true],
      ['endLabel', edge.endLabel, true],
    ];
    for (const [slot, size, isEnd] of slots) {
      if (!size) continue;
      const candidates = candidatesForSlot(edge, ctx, treeDir, slot, size, stepped);
      out[slot] = placeSingleLabel(candidates, ctx, size, isEnd);
    }
    return out;
  });
}
