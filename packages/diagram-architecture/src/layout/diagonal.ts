/**
 * Diagonal facing edges (D954, mermaid-js/mermaid#9426): a facing edge (`R`–`L` or `T`–`B`)
 * whose ends are not in line is one straight line from port to port, as v12 drew it, where
 * `compass` routes it with square corners. Amends D507: such a route has no bend in v12, so it
 * keeps v12's look.
 *
 * Only an edge between two services or junctions with its target ahead is drawn so, and only
 * where the line clears every node it does not end on and every group title, and does not run
 * along another edge; otherwise `compass`'s route stays, which D720 and D721 already keep clear.
 * Crossing another edge is allowed (line hops draw it). Edges that share a port meet there at
 * different angles, as v12's did. Applied after `compass` only: no other engine, and no other
 * diagram type, is changed.
 */
import type {
  LayoutEdge,
  LayoutGraph,
  LayoutModel,
  LayoutModelEdge,
  Point,
  Side,
} from '@mermaid-js/core/layout';
import { OPPOSITE_SIDE } from './invariants.ts';
import { ARCHITECTURE_METRICS } from './metrics.ts';

// Floating-point noise, not a length (core's `validateLayout` slack).
const SLACK = 0.5;
const CLEARANCE = ARCHITECTURE_METRICS.diagonalClearance;

export interface Rect {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const around = (b: { x: number; y: number; width: number; height: number }, pad: number): Rect => ({
  x0: b.x - b.width / 2 - pad,
  y0: b.y - b.height / 2 - pad,
  x1: b.x + b.width / 2 + pad,
  y1: b.y + b.height / 2 + pad,
});

/** Whether segment `a`–`b` meets the inside of `r` (Liang–Barsky). */
export function segmentMeets(a: Point, b: Point, r: Rect): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, a.x - r.x0],
    [dx, r.x1 - a.x],
    [-dy, a.y - r.y0],
    [dy, r.y1 - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q <= 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return false;
  }
  return true;
}

/** Whether segments `a`–`b` and `c`–`d` lie on one line and share more than a point. */
function runAlong(a: Point, b: Point, c: Point, d: Point): boolean {
  const ux = b.x - a.x;
  const uy = b.y - a.y;
  const len = Math.hypot(ux, uy);
  if (len === 0) return false;
  const off = (p: Point): number => Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux) / len;
  if (off(c) > SLACK || off(d) > SLACK) return false;
  const along = (p: Point): number => ((p.x - a.x) * ux + (p.y - a.y) * uy) / len;
  const lo = Math.max(0, Math.min(along(c), along(d)));
  const hi = Math.min(len, Math.max(along(c), along(d)));
  return hi - lo > SLACK;
}

/** The end of a facing edge is ahead of its start and out of line with it. */
function outOfLine(side: Side, s: Point, e: Point): boolean {
  const across = side === 'left' || side === 'right';
  const dir = side === 'right' || side === 'bottom' ? 1 : -1;
  const ahead = across ? (e.x - s.x) * dir : (e.y - s.y) * dir;
  const off = across ? Math.abs(e.y - s.y) : Math.abs(e.x - s.x);
  return ahead > SLACK && off > SLACK;
}

/** The title boxes of the groups that have one. */
function titleBoxes(graph: LayoutGraph, model: LayoutModel): Rect[] {
  const out: Rect[] = [];
  for (const g of graph.groups) {
    const placed = model.groups.get(g.id);
    if (!g.title || !placed) continue;
    out.push(around({ ...placed.title, ...g.title }, CLEARANCE));
  }
  return out;
}

/** The source side of `e` when its two sides face each other; else undefined. */
function facingSide(e: LayoutEdge): Side | undefined {
  const s = e.sides?.source;
  const t = e.sides?.target;
  return s && t && OPPOSITE_SIDE[s] === t ? s : undefined;
}

/** Whether `e` joins two different nodes of `model`, with no `{group}` end. */
function betweenNodes(e: LayoutEdge, model: LayoutModel): boolean {
  if (e.source === e.target || e.border?.source === true || e.border?.target === true) return false;
  return model.nodes.has(e.source) && model.nodes.has(e.target);
}

/** The source side of a facing edge between two nodes, with no `{group}` end and no self loop. */
function facingNodes(e: LayoutEdge, model: LayoutModel): Side | undefined {
  return betweenNodes(e, model) ? facingSide(e) : undefined;
}

/** The route of facing edge `e`, out of line, as one line from port to port; else undefined. */
function diagonalOf(e: LayoutEdge, scene: Scene): LayoutModelEdge | undefined {
  const route = scene.edges.get(e.id);
  const side = facingNodes(e, scene.model);
  if (!route || !side || route.points.length <= 2) return undefined;
  const a = route.points[0]!;
  const b = route.points[route.points.length - 1]!;
  if (!outOfLine(side, a, b) || !clear(e.id, a, b, { ...scene, ends: [e.source, e.target] }))
    return undefined;
  return {
    ...route,
    points: [a, b],
    ...(route.label ? { label: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } } : {}),
  };
}

/** `model` with each facing edge out of line drawn straight where it is clear, as above. */
export function diagonalFacing(graph: LayoutGraph, model: LayoutModel): LayoutModel {
  const edges = new Map(model.edges);
  const scene = { model, edges, titles: titleBoxes(graph, model), ends: ['', ''] as const };
  let changed = false;
  for (const e of graph.edges) {
    const straight = diagonalOf(e, scene);
    if (!straight) continue;
    edges.set(e.id, straight);
    changed = true;
  }
  return changed ? { ...model, edges } : model;
}

interface Scene {
  readonly model: LayoutModel;
  /** The routes as they stand, the diagonals drawn so far included. */
  readonly edges: ReadonlyMap<string, LayoutModelEdge>;
  readonly titles: readonly Rect[];
  readonly ends: readonly string[];
}

/** Whether line `a`–`b` of edge `id` clears every other node, every title and every edge. */
function clear(id: string, a: Point, b: Point, { model, edges, titles, ends }: Scene): boolean {
  for (const [n, box] of model.nodes)
    if (!ends.includes(n) && segmentMeets(a, b, around(box, CLEARANCE))) return false;
  if (titles.some((r) => segmentMeets(a, b, r))) return false;
  for (const [other, route] of edges) {
    if (other === id) continue;
    const pts = route.points;
    for (let i = 1; i < pts.length; i++) if (runAlong(a, b, pts[i - 1]!, pts[i]!)) return false;
  }
  return true;
}
