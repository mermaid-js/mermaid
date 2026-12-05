/**
 * Rank alignment (#1539): the boxes of one rank share the side their incoming edges enter, as on
 * the design canvas. `layered` centres the boxes of a rank that both receives and sends edges on
 * one line, but places the others (the root's rank, the leaves) by their own sizes, so the
 * sides of a rank are ragged; this pass moves each box along the rank axis to the rank's
 * incoming side, and moves with it the ends of the routes that lie in its rank's band.
 *
 * A box's rank is its depth along the forward edges: a box no forward edge enters is rank 0, and a
 * forward edge's target is past its source along the flow axis. Back edges and cycles are skipped
 * when ranking so cycles never collapse ranks. A rank's band runs from the lowest side of its
 * boxes to the highest along the rank axis. Under an engine whose bands overlap, the ranks are not
 * columns, and nothing moves.
 */
import type {
  Dir,
  LayoutEdge,
  LayoutModel,
  LayoutModelEdge,
  LayoutModelNode,
  RoutePoint,
} from '@mermaid-js/core/layout';

const EPS = 1e-6;

interface Band {
  lo: number;
  hi: number;
}

interface AxisOps {
  readonly across: boolean;
  readonly lead: boolean;
  readonly at: (p: { x: number; y: number }) => number;
  readonly half: (n: LayoutModelNode) => number;
  readonly move: <P extends { x: number; y: number }>(p: P, d: number) => P;
}

const leadsLow = (direction: Dir): boolean => direction === 'LR' || direction === 'TB';

function axisOps(direction: Dir): AxisOps {
  const across = direction === 'TB' || direction === 'BT';
  return {
    across,
    lead: leadsLow(direction),
    at: (p) => (across ? p.y : p.x),
    half: (n) => (across ? n.height : n.width) / 2,
    move: (p, d) => (across ? { ...p, y: p.y + d } : { ...p, x: p.x + d }),
  };
}

function collectBands(
  model: LayoutModel,
  ranks: ReadonlyMap<string, number>,
  ops: AxisOps
): Map<number, Band> {
  const bands = new Map<number, Band>();
  for (const [id, n] of model.nodes) {
    const r = ranks.get(id) ?? 0;
    const band = bands.get(r) ?? { lo: Infinity, hi: -Infinity };
    const pos = ops.at(n);
    const half = ops.half(n);
    band.lo = Math.min(band.lo, pos - half);
    band.hi = Math.max(band.hi, pos + half);
    bands.set(r, band);
  }
  return bands;
}

function shiftFor(node: LayoutModelNode, band: Band, ops: AxisOps): number {
  const pos = ops.at(node);
  const half = ops.half(node);
  return ops.lead ? band.lo - (pos - half) : band.hi - (pos + half);
}

function alignEdgeRoute(
  e: LayoutEdge,
  route: LayoutModelEdge,
  shifts: ReadonlyMap<string, number>,
  ranks: ReadonlyMap<string, number>,
  bands: ReadonlyMap<number, Band>,
  ops: AxisOps
): LayoutModelEdge {
  const ds = shifts.get(e.source)!;
  const dt = shifts.get(e.target)!;
  if (e.source === e.target) {
    return { ...route, points: route.points.map((p) => ops.move(p, ds)) };
  }
  const sRank = ranks.get(e.source) ?? 0;
  const tRank = ranks.get(e.target) ?? 0;
  if (sRank === tRank) return route;
  const inside = (p: RoutePoint, r: number): boolean => {
    const band = bands.get(r)!;
    const pos = ops.at(p);
    return pos >= band.lo - EPS && pos <= band.hi + EPS;
  };
  const points = [...route.points];
  for (let i = 0; i < points.length && inside(points[i]!, sRank); i++) {
    points[i] = ops.move(points[i]!, ds);
  }
  for (let i = points.length - 1; i >= 0 && inside(route.points[i]!, tRank); i--) {
    points[i] = ops.move(points[i]!, dt);
  }
  return { ...route, points };
}

/** Aligns the ranks of `model` on their incoming side. `edges` are the graph's edges. */
export function alignRanks(model: LayoutModel, edges: readonly LayoutEdge[]): LayoutModel {
  const ops = axisOps(model.direction);
  const ranks = ranksOf(model, edges, ops);
  const bands = collectBands(model, ranks, ops);
  // An engine that does not keep the ranks apart along the rank axis is left as it placed them.
  if (overlap([...bands.values()])) return model;

  const shifts = new Map<string, number>();
  const nodes = new Map<string, LayoutModelNode>();
  for (const [id, n] of model.nodes) {
    const d = shiftFor(n, bands.get(ranks.get(id) ?? 0)!, ops);
    shifts.set(id, d);
    nodes.set(id, ops.move(n, d));
  }
  const routes = new Map<string, LayoutModelEdge>(model.edges);
  for (const e of edges) {
    const route = model.edges.get(e.id);
    if (!route || !shifts.has(e.source) || !shifts.has(e.target)) continue;
    routes.set(e.id, alignEdgeRoute(e, route, shifts, ranks, bands, ops));
  }
  return { ...model, nodes, edges: routes };
}

/** Whether two bands share a stretch of the rank axis. */
function overlap(bands: Band[]): boolean {
  const sorted = bands.sort((a, b) => a.lo - b.lo);
  return sorted.some((b, i) => i > 0 && b.lo < sorted[i - 1]!.hi - EPS);
}

const isForward = (s: LayoutModelNode, t: LayoutModelNode, ops: AxisOps): boolean =>
  ops.lead ? ops.at(t) > ops.at(s) + EPS : ops.at(t) < ops.at(s) - EPS;

function forwardEdgesOf(
  model: LayoutModel,
  edges: readonly LayoutEdge[],
  ops: AxisOps
): Map<string, string[]> {
  const forward = new Map<string, string[]>();
  for (const e of edges) {
    if (e.source === e.target) continue;
    const s = model.nodes.get(e.source);
    const t = model.nodes.get(e.target);
    if (!s || !t || !isForward(s, t, ops)) continue;
    const list = forward.get(e.source);
    if (list) list.push(e.target);
    else forward.set(e.source, [e.target]);
  }
  return forward;
}

/**
 * The rank of each node along forward edges (`target` strictly past `source` in the flow),
 * computed in topological flow order so cycles, back edges, and cross-rank aliases never
 * collapse or distort ranks.
 */
function ranksOf(
  model: LayoutModel,
  edges: readonly LayoutEdge[],
  ops: AxisOps
): Map<string, number> {
  const forward = forwardEdgesOf(model, edges, ops);
  const order = [...model.nodes.keys()].sort((a, b) => {
    const da = ops.at(model.nodes.get(a)!);
    const db = ops.at(model.nodes.get(b)!);
    return ops.lead ? da - db : db - da;
  });
  const ranks = new Map<string, number>();
  for (const id of order) ranks.set(id, 0);
  for (const id of order) {
    const nextRank = ranks.get(id)! + 1;
    for (const next of forward.get(id) ?? []) {
      if (nextRank > ranks.get(next)!) ranks.set(next, nextRank);
    }
  }
  return ranks;
}
