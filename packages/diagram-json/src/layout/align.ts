/**
 * Rank alignment (#1539): the boxes of one rank share the side their incoming edges enter, as on
 * the design canvas. `layered` centres the boxes of a rank that both receives and sends edges on
 * one line, but places the others (the root's rank, the leaves) by their own sizes, so the
 * sides of a rank are ragged; this pass moves each box along the rank axis to the rank's
 * incoming side, and moves with it the ends of the routes that lie in its rank's band.
 *
 * A box's rank is its depth along the edges: a box no edge enters is rank 0, and an edge's
 * target is one rank past its source (the JSON graph is a tree). A rank's band runs from the
 * lowest side of its boxes to the highest along the rank axis. Under an engine whose bands
 * overlap, the ranks are not columns, and nothing moves. A box only moves inside its rank's band, so the drawing keeps its size and the gaps between ranks, where the routes change
 * lanes, stay as they were. A route is moved at its start while its points lie in its source's
 * band and at its end while they lie in its target's band. The segment that leaves a band
 * crosses the band's side, so on a square route it runs along the rank axis: it only gets longer
 * or shorter, and the route stays square.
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

/** Aligns the ranks of `model` on their incoming side. `edges` are the graph's edges. */
export function alignRanks(model: LayoutModel, edges: readonly LayoutEdge[]): LayoutModel {
  const across = model.direction === 'TB' || model.direction === 'BT';
  const at = (p: { x: number; y: number }): number => (across ? p.y : p.x);
  const half = (n: LayoutModelNode): number => (across ? n.height : n.width) / 2;
  const lead = leadsLow(model.direction);
  const ranks = ranksOf(model, edges, at, lead);
  const rank = (id: string): number => ranks.get(id) ?? 0;
  const bands = new Map<number, Band>();
  for (const [id, n] of model.nodes) {
    const band = bands.get(rank(id)) ?? { lo: Infinity, hi: -Infinity };
    band.lo = Math.min(band.lo, at(n) - half(n));
    band.hi = Math.max(band.hi, at(n) + half(n));
    bands.set(rank(id), band);
  }
  // An engine that does not keep the ranks apart along the rank axis is left as it placed them.
  if (overlap([...bands.values()])) return model;
  const shift = (id: string, n: LayoutModelNode): number => {
    const band = bands.get(rank(id))!;
    return lead ? band.lo - (at(n) - half(n)) : band.hi - (at(n) + half(n));
  };
  const move = <P extends { x: number; y: number }>(p: P, d: number): P =>
    across ? { ...p, y: p.y + d } : { ...p, x: p.x + d };

  const nodes = new Map<string, LayoutModelNode>();
  for (const [id, n] of model.nodes) nodes.set(id, move(n, shift(id, n)));
  const routes = new Map<string, LayoutModelEdge>(model.edges);
  for (const e of edges) {
    const route = model.edges.get(e.id);
    const source = model.nodes.get(e.source);
    const target = model.nodes.get(e.target);
    if (!route || !source || !target) continue;
    const ds = shift(e.source, source);
    const dt = shift(e.target, target);
    if (e.source === e.target) {
      routes.set(e.id, { ...route, points: route.points.map((p) => move(p, ds)) });
      continue;
    }
    if (rank(e.source) === rank(e.target)) continue;
    const inside = (p: RoutePoint, id: string): boolean => {
      const band = bands.get(rank(id))!;
      return at(p) >= band.lo - EPS && at(p) <= band.hi + EPS;
    };
    const points = [...route.points];
    for (let i = 0; i < points.length && inside(points[i]!, e.source); i++)
      points[i] = move(points[i]!, ds);
    for (let i = points.length - 1; i >= 0 && inside(route.points[i]!, e.target); i--)
      points[i] = move(points[i]!, dt);
    routes.set(e.id, { ...route, points });
  }
  return { ...model, nodes, edges: routes };
}

/** Whether two bands share a stretch of the rank axis. */
function overlap(bands: Band[]): boolean {
  const sorted = bands.sort((a, b) => a.lo - b.lo);
  return sorted.some((b, i) => i > 0 && b.lo < sorted[i - 1]!.hi - EPS);
}

/**
 * The rank of each node along forward edges (`target` strictly past `source` in the flow),
 * computed in topological flow order so cycles, back edges, and cross-rank aliases never
 * collapse or distort ranks.
 */
function ranksOf(
  model: LayoutModel,
  edges: readonly LayoutEdge[],
  at: (p: { x: number; y: number }) => number,
  lead: boolean
): Map<string, number> {
  const forward = new Map<string, string[]>();
  for (const e of edges) {
    const s = model.nodes.get(e.source);
    const t = model.nodes.get(e.target);
    if (!s || !t || e.source === e.target) continue;
    if (lead ? at(t) <= at(s) + EPS : at(t) >= at(s) - EPS) continue;
    const list = forward.get(e.source);
    if (list) list.push(e.target);
    else forward.set(e.source, [e.target]);
  }
  const order = [...model.nodes.keys()].sort((a, b) => {
    const da = at(model.nodes.get(a)!);
    const db = at(model.nodes.get(b)!);
    return lead ? da - db : db - da;
  });
  const ranks = new Map<string, number>();
  for (const id of order) ranks.set(id, 0);
  for (const id of order) {
    const nextRank = ranks.get(id)! + 1;
    for (const next of forward.get(id) ?? []) {
      if (nextRank > (ranks.get(next) ?? 0)) ranks.set(next, nextRank);
    }
  }
  return ranks;
}

/** Whether the incoming side is the low end of the rank axis: the left in `LR`, the top in `TB`. */
const leadsLow = (direction: Dir): boolean => direction === 'LR' || direction === 'TB';
