// Tree and non-tree edge routing (2-point port-to-port, 4-point stepped orthogonal bus, straight
// border-to-border, self-loops) and collision-free edge label placement.
import type {
  Dir,
  EdgeRouting,
  EndMarker,
  LayoutEdge,
  LayoutGraph,
  LayoutModelEdge,
  Point,
  RoutePoint,
  Side,
  Size,
} from '@mermaid-js/core/layout';
import { boxExit } from '@mermaid-js/core/layout/box-exit';
import { directionSpec, portPointOnBox } from './direction.ts';
import type { Rect } from './direction.ts';

/** A routed edge together with its tree direction (when a tree edge) and self-loop flag. */
export interface RoutedEdge {
  readonly route: LayoutModelEdge;
  readonly treeDir: Dir | undefined;
  readonly isSelfLoop: boolean;
}

const LABEL_GAP = 4;
const CLEAR_SLACK = 0.25;
const OWN_EPS = 1e-6;

function sizeDepth(size: Size | undefined, horizontal: boolean): number {
  if (!size) return 0;
  return horizontal ? size.width : size.height;
}

function sizeBreadth(size: Size | undefined, horizontal: boolean): number {
  if (!size) return 0;
  return horizontal ? size.height : size.width;
}

function endReserves(edge: LayoutEdge, headRoom: number): { start: number; end: number } {
  return {
    start: edge.startMarker?.length ?? 0,
    end: Math.max(edge.endMarker?.length ?? 0, headRoom),
  };
}

/**
 * Depth extent reserved along a tree edge for its `label`, `startLabel`, `endLabel`, and end
 * markers. A `stepped` route bends at the middle of that depth, so there each half is sized for
 * its own terminal label, as with a middle label; a straight route only needs room for both.
 */
export function edgeLabelDepth(
  edge: LayoutEdge,
  horizontal: boolean,
  headRoom = 0,
  stepped = false
): number {
  const dm = sizeDepth(edge.label, horizontal);
  const ds = sizeDepth(edge.startLabel, horizontal);
  const de = sizeDepth(edge.endLabel, horizontal);
  if (dm === 0 && ds === 0 && de === 0) return 0;
  if (ds === 0 && de === 0) return dm;
  const { start, end } = endReserves(edge, headRoom);
  if (dm === 0 && !stepped) {
    const startSpan = ds > 0 ? start + ds + LABEL_GAP : start;
    const endSpan = de > 0 ? end + de + LABEL_GAP : end;
    return startSpan + endSpan + LABEL_GAP;
  }
  const startHalf = ds > 0 ? start + ds + 2 * LABEL_GAP + dm / 2 : start + dm / 2;
  const endHalf = de > 0 ? end + de + 2 * LABEL_GAP + dm / 2 : end + dm / 2;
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
  const { exitPort, entryPort } = directionSpec(direction);
  return {
    start: portPointOnBox(sourceBox, direction, 'exit'),
    end: portPointOnBox(targetBox, direction, 'entry'),
    ports: { source: exitPort, target: entryPort },
  };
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

function outwardVector(side: Side): Point {
  if (side === 'left') return { x: -1, y: 0 };
  if (side === 'right') return { x: 1, y: 0 };
  return side === 'top' ? { x: 0, y: -1 } : { x: 0, y: 1 };
}

function markerEnvelope(
  anchor: Point,
  next: Point,
  side: Side,
  marker: EndMarker,
  followSegment: boolean
): Rect {
  let ux: number;
  let uy: number;
  const segLen = followSegment ? Math.hypot(next.x - anchor.x, next.y - anchor.y) : 0;
  if (segLen > 0) {
    ux = (next.x - anchor.x) / segLen;
    uy = (next.y - anchor.y) / segLen;
  } else {
    const out = outwardVector(side);
    ux = out.x;
    uy = out.y;
  }
  const tipX = anchor.x + ux * marker.length;
  const tipY = anchor.y + uy * marker.length;
  const halfW = marker.width / 2;
  const spreadX = Math.abs(uy) * halfW;
  const spreadY = Math.abs(ux) * halfW;
  return {
    x0: Math.min(anchor.x, tipX) - spreadX,
    y0: Math.min(anchor.y, tipY) - spreadY,
    x1: Math.max(anchor.x, tipX) + spreadX,
    y1: Math.max(anchor.y, tipY) + spreadY,
  };
}

function collectMarkerRects(graph: LayoutGraph, routed: readonly RoutedEdge[]): Rect[] {
  const rects: Rect[] = [];
  graph.edges.forEach((edge, i) => {
    const { route, treeDir, isSelfLoop } = routed[i]!;
    const pts = route.points;
    if (pts.length < 2) return;
    const followSegment = graph.routing === 'straight' || (!treeDir && !isSelfLoop);
    if (edge.startMarker) {
      rects.push(
        markerEnvelope(pts[0]!, pts[1]!, route.ports.source, edge.startMarker, followSegment)
      );
    }
    if (edge.endMarker) {
      const n = pts.length;
      rects.push(
        markerEnvelope(pts[n - 1]!, pts[n - 2]!, route.ports.target, edge.endMarker, followSegment)
      );
    }
  });
  return rects;
}

function isClear(rect: Rect, isEnd: boolean, ctx: LabelPlacementContext): boolean {
  for (const box of ctx.nodeRects) {
    if (rectsOverlap(rect, box)) return false;
  }
  for (const other of ctx.placed) {
    if (rectsOverlap(rect, other)) return false;
  }
  if (isEnd) {
    for (const marker of ctx.markerRects) {
      if (rectsOverlap(rect, marker)) return false;
    }
  }
  return true;
}

/** Whether segment `a`–`b` passes through the inside of `rect` (Liang–Barsky clipping). */
function segmentCrossesRect(a: Point, b: Point, rect: Rect): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges: readonly (readonly [number, number])[] = [
    [-dx, a.x - rect.x0],
    [dx, rect.x1 - a.x],
    [-dy, a.y - rect.y0],
    [dy, rect.y1 - a.y],
  ];
  for (const [p, q] of edges) {
    if (Math.abs(p) < OWN_EPS) {
      if (q <= OWN_EPS) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  return t1 - t0 > OWN_EPS;
}

/** The segment a terminal label sits beside: the route's first for `startLabel`, its last for `endLabel`. */
type OwnSegment = readonly [Point, Point] | undefined;

/** What a search for a label's place checks a candidate against. */
interface LabelSearch {
  readonly ctx: LabelPlacementContext;
  readonly size: Size;
  readonly isEnd: boolean;
  readonly own: OwnSegment;
}

/** As `isClear`, and for a terminal label also off its own segment. */
function isClearOf(at: Point, { ctx, size, isEnd, own }: LabelSearch): boolean {
  const rect = labelRectAt(at, size);
  return isClear(rect, isEnd, ctx) && !(own && segmentCrossesRect(own[0], own[1], rect));
}

function besideSegmentPoint(
  anchor: Point,
  ux: number,
  uy: number,
  size: Size,
  sideSign: 1 | -1
): Point {
  const nx = -uy * sideSign;
  const ny = ux * sideSign;
  const halfPerp = (Math.abs(nx) * size.width + Math.abs(ny) * size.height) / 2;
  const off = halfPerp + LABEL_GAP;
  return { x: anchor.x + nx * off, y: anchor.y + ny * off };
}

function preferredSteppedSide(cross: number, isStart: boolean): 1 | -1 {
  if (isStart) return cross > 1e-6 ? -1 : 1;
  return cross < -1e-6 ? -1 : 1;
}

function preferredChordSide(dotPlus: number, isStart: boolean): 1 | -1 {
  if (isStart) return dotPlus >= 0 ? 1 : -1;
  return dotPlus <= 0 ? 1 : -1;
}

function treeEndLabelCandidates(
  edge: LayoutEdge,
  ctx: LabelPlacementContext,
  dir: Dir,
  slot: 'startLabel' | 'endLabel',
  size: Size
): Point[] {
  const first = ctx.route.points[0]!;
  const last = ctx.route.points[ctx.route.points.length - 1]!;
  const { fx, fy, horizontal } = directionSpec(dir);
  const gap = (last.x - first.x) * fx + (last.y - first.y) * fy;
  const depth = horizontal ? size.width : size.height;
  const reserves = endReserves(edge, ctx.headRoom);
  const isStart = slot === 'startLabel';
  const offset = isStart
    ? reserves.start + LABEL_GAP + depth / 2
    : gap - (reserves.end + LABEL_GAP + depth / 2);

  if (ctx.stepped) {
    const base: Point = isStart
      ? { x: first.x + fx * offset, y: first.y + fy * offset }
      : { x: last.x - fx * (gap - offset), y: last.y - fy * (gap - offset) };
    const cross = (last.x - first.x) * -fy + (last.y - first.y) * fx;
    const preferred = preferredSteppedSide(cross, isStart);
    return [
      besideSegmentPoint(base, fx, fy, size, preferred),
      besideSegmentPoint(base, fx, fy, size, -preferred as 1 | -1),
    ];
  }

  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const len = Math.hypot(dx, dy);
  const ux = len > 0 ? dx / len : fx;
  const uy = len > 0 ? dy / len : fy;
  const fraction = gap > 0 ? offset / gap : 0.5;
  const base: Point = { x: first.x + dx * fraction, y: first.y + dy * fraction };
  // Prefer the perpendicular side leaning away from the endpoint's box along flow.
  const preferred = preferredChordSide(-uy * fx + ux * fy, isStart);
  return [
    besideSegmentPoint(base, ux, uy, size, preferred),
    besideSegmentPoint(base, ux, uy, size, -preferred as 1 | -1),
  ];
}

function treeLabelCandidates(
  edge: LayoutEdge,
  ctx: LabelPlacementContext,
  dir: Dir,
  slot: LabelSlot,
  size: Size
): Point[] {
  if (slot !== 'label') {
    return treeEndLabelCandidates(edge, ctx, dir, slot, size);
  }
  const first = ctx.route.points[0]!;
  const last = ctx.route.points[ctx.route.points.length - 1]!;
  const { fx, fy } = directionSpec(dir);
  const halfGap = ((last.x - first.x) * fx + (last.y - first.y) * fy) / 2;
  const onChildColumn: Point = { x: last.x - fx * halfGap, y: last.y - fy * halfGap };
  const onChord: Point = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
  return ctx.stepped ? [onChildColumn, onChord] : [onChord, onChildColumn];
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

function straightEdgeCandidates(
  edge: LayoutEdge,
  route: LayoutModelEdge,
  slot: LabelSlot,
  size: Size,
  headRoom: number
): Point[] {
  const first = route.points[0]!;
  const last = route.points[route.points.length - 1]!;
  if (slot === 'label') {
    return [{ x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 }];
  }
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const len = Math.hypot(dx, dy);
  const ux = len > 0 ? dx / len : 1;
  const uy = len > 0 ? dy / len : 0;
  const halfAlong = (Math.abs(ux) * size.width + Math.abs(uy) * size.height) / 2;
  const reserves = endReserves(edge, headRoom);
  const isStart = slot === 'startLabel';
  const reserve = isStart ? reserves.start : reserves.end;
  const rawAlong = reserve + LABEL_GAP + halfAlong;
  // Past the marker where the label fits on the segment; otherwise (no marker, or a short route)
  // no further than the middle, so the label never lies beyond the other end.
  const fits = reserve > 0 && rawAlong + halfAlong <= len;
  const along = fits ? rawAlong : Math.min(len / 2, rawAlong);
  const base: Point = isStart
    ? { x: first.x + ux * along, y: first.y + uy * along }
    : { x: last.x - ux * along, y: last.y - uy * along };
  return [besideSegmentPoint(base, ux, uy, size, 1), besideSegmentPoint(base, ux, uy, size, -1)];
}

function unionRects(groups: readonly (readonly Rect[])[]): Rect | undefined {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const list of groups) {
    for (const r of list) {
      x0 = Math.min(x0, r.x0);
      y0 = Math.min(y0, r.y0);
      x1 = Math.max(x1, r.x1);
      y1 = Math.max(y1, r.y1);
    }
  }
  return x0 <= x1 ? { x0, y0, x1, y1 } : undefined;
}

function clearBeyondBlockers(
  anchor: Point,
  normalX: number,
  normalY: number,
  search: LabelSearch
): Point {
  const { ctx, size, isEnd } = search;
  const bounds = unionRects(
    isEnd ? [ctx.nodeRects, ctx.placed, ctx.markerRects] : [ctx.nodeRects, ctx.placed]
  );
  if (!bounds) return anchor;

  const hw = size.width / 2;
  const hh = size.height / 2;
  const candidates: Point[] = [
    { x: bounds.x1 + hw + LABEL_GAP, y: anchor.y },
    { x: bounds.x0 - hw - LABEL_GAP, y: anchor.y },
    { x: anchor.x, y: bounds.y1 + hh + LABEL_GAP },
    { x: anchor.x, y: bounds.y0 - hh - LABEL_GAP },
  ];

  const corners: readonly Point[] = [
    { x: bounds.x0, y: bounds.y0 },
    { x: bounds.x1, y: bounds.y0 },
    { x: bounds.x0, y: bounds.y1 },
    { x: bounds.x1, y: bounds.y1 },
  ];
  const halfProj = Math.abs(normalX) * hw + Math.abs(normalY) * hh;
  for (const sign of [1, -1]) {
    const vx = normalX * sign;
    const vy = normalY * sign;
    let maxProj = 0;
    for (const c of corners) {
      const proj = (c.x - anchor.x) * vx + (c.y - anchor.y) * vy;
      if (proj > maxProj) maxProj = proj;
    }
    const dist = maxProj + halfProj + LABEL_GAP;
    candidates.push({ x: anchor.x + vx * dist, y: anchor.y + vy * dist });
  }

  candidates.sort(
    (a, b) =>
      Math.hypot(a.x - anchor.x, a.y - anchor.y) - Math.hypot(b.x - anchor.x, b.y - anchor.y)
  );
  for (const candidate of candidates) {
    if (isClearOf(candidate, search)) {
      return candidate;
    }
  }
  return candidates[0]!;
}

function searchOutward(
  anchor: Point,
  normalX: number,
  normalY: number,
  search: LabelSearch
): Point {
  const { size } = search;
  const step = Math.max(Math.min(size.width, size.height), 8) + LABEL_GAP;
  for (let ring = 1; ring <= 200; ring++) {
    const dist = ring * step;
    for (const sign of [1, -1]) {
      const candidate: Point = {
        x: anchor.x + normalX * dist * sign,
        y: anchor.y + normalY * dist * sign,
      };
      if (isClearOf(candidate, search)) {
        return candidate;
      }
    }
  }
  return clearBeyondBlockers(anchor, normalX, normalY, search);
}

function normalForSlot(
  route: LayoutModelEdge,
  slot: LabelSlot,
  isSelfLoop: boolean
): { nx: number; ny: number } {
  if (isSelfLoop) return { nx: 1, ny: 0 };
  const pts = route.points;
  const n = pts.length;
  let a = pts[0]!;
  let b = pts[n - 1]!;
  if (n >= 2 && slot === 'startLabel') {
    b = pts[1]!;
  } else if (n >= 2 && slot === 'endLabel') {
    a = pts[n - 2]!;
  }
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { nx: 1, ny: 0 };
  return { nx: -dy / len, ny: dx / len };
}

interface LabelPlacementContext {
  readonly route: LayoutModelEdge;
  readonly isSelfLoop: boolean;
  readonly stepped: boolean;
  readonly headRoom: number;
  readonly nodeRects: readonly Rect[];
  readonly markerRects: readonly Rect[];
  readonly placed: Rect[];
}

// A terminal label's own segment; none for the middle label, which sits on its line, or a self-loop.
function ownSegment(ctx: LabelPlacementContext, slot: LabelSlot): OwnSegment {
  const pts = ctx.route.points;
  if (slot === 'label' || ctx.isSelfLoop || pts.length < 2) return undefined;
  return slot === 'startLabel' ? [pts[0]!, pts[1]!] : [pts[pts.length - 2]!, pts[pts.length - 1]!];
}

function placeSingleLabel(
  candidates: readonly Point[],
  ctx: LabelPlacementContext,
  slot: LabelSlot,
  size: Size
): Point {
  const isEnd = slot !== 'label';
  for (const candidate of candidates) {
    const rect = labelRectAt(candidate, size);
    if (isClear(rect, isEnd, ctx)) {
      ctx.placed.push(rect);
      return candidate;
    }
  }
  const { nx, ny } = normalForSlot(ctx.route, slot, ctx.isSelfLoop);
  const own = ownSegment(ctx, slot);
  const chosen = searchOutward(candidates[0]!, nx, ny, { ctx, size, isEnd, own });
  ctx.placed.push(labelRectAt(chosen, size));
  return chosen;
}

function candidatesForSlot(
  edge: LayoutEdge,
  ctx: LabelPlacementContext,
  treeDir: Dir | undefined,
  slot: LabelSlot,
  size: Size
): Point[] {
  if (treeDir) return treeLabelCandidates(edge, ctx, treeDir, slot, size);
  if (ctx.isSelfLoop) return selfLoopCandidates(edge, ctx.route, slot, size);
  return straightEdgeCandidates(edge, ctx.route, slot, size, ctx.headRoom);
}

/** Places `label`, `startLabel`, and `endLabel` for every edge clear of nodes, markers, and clashing labels. */
export function attachAllEdgeLabels(
  graph: LayoutGraph,
  routed: readonly RoutedEdge[],
  nodeRects: readonly Rect[]
): LayoutModelEdge[] {
  const placed: Rect[] = [];
  const markerRects = collectMarkerRects(graph, routed);
  const stepped = graph.routing === 'stepped';
  const headRoom = graph.headRoom ?? 0;

  return graph.edges.map((edge, edgeIdx) => {
    const { route, treeDir, isSelfLoop } = routed[edgeIdx]!;
    const ctx: LabelPlacementContext = {
      route,
      isSelfLoop,
      stepped,
      headRoom,
      nodeRects,
      markerRects,
      placed,
    };
    const out: LayoutModelEdge = { points: route.points, ports: route.ports };

    const slots: readonly [LabelSlot, Size | undefined][] = [
      ['label', edge.label],
      ['startLabel', edge.startLabel],
      ['endLabel', edge.endLabel],
    ];
    for (const [slot, size] of slots) {
      if (!size) continue;
      const candidates = candidatesForSlot(edge, ctx, treeDir, slot, size);
      out[slot] = placeSingleLabel(candidates, ctx, slot, size);
    }
    return out;
  });
}
