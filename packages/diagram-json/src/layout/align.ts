/**
 * Rank alignment (#1539): the boxes of one rank share the side their incoming edges enter, as on
 * the design canvas. `layered` centres each box in its rank, so boxes of different sizes have
 * ragged sides; this pass moves each box along the rank axis to the rank's incoming side, and
 * moves with it the ends of the routes that lie in its rank's band.
 *
 * A rank is the set of boxes whose centres sit on one line across the rank axis, which is how
 * `layered` places them; under another engine a box that shares its line with no other stays
 * where it is. A box only moves inside its rank's band, so the drawing keeps its size and the
 * gaps between ranks, where the routes change lanes, stay as they were. A route is moved at its
 * start while its points lie in its source's band and at its end while they lie in its target's
 * band. The segment that leaves a band crosses the band's side, so on a square route it runs
 * along the rank axis: it only gets longer or shorter, and the route stays square.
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
  const bands = new Map<string, Band>();
  const key = (n: LayoutModelNode): string => at(n).toFixed(3);
  for (const n of model.nodes.values()) {
    const band = bands.get(key(n)) ?? { lo: Infinity, hi: -Infinity };
    band.lo = Math.min(band.lo, at(n) - half(n));
    band.hi = Math.max(band.hi, at(n) + half(n));
    bands.set(key(n), band);
  }
  const lead = leadsLow(model.direction);
  const shift = (n: LayoutModelNode): number => {
    const band = bands.get(key(n))!;
    return lead ? band.lo - (at(n) - half(n)) : band.hi - (at(n) + half(n));
  };
  const move = <P extends { x: number; y: number }>(p: P, d: number): P =>
    across ? { ...p, y: p.y + d } : { ...p, x: p.x + d };

  const nodes = new Map<string, LayoutModelNode>();
  for (const [id, n] of model.nodes) nodes.set(id, move(n, shift(n)));
  const routes = new Map<string, LayoutModelEdge>(model.edges);
  for (const e of edges) {
    const route = model.edges.get(e.id);
    const source = model.nodes.get(e.source);
    const target = model.nodes.get(e.target);
    if (!route || !source || !target || key(source) === key(target)) continue;
    const inside = (p: RoutePoint, n: LayoutModelNode): boolean => {
      const band = bands.get(key(n))!;
      return at(p) >= band.lo - EPS && at(p) <= band.hi + EPS;
    };
    const points = [...route.points];
    const ds = shift(source);
    const dt = shift(target);
    for (let i = 0; i < points.length && inside(points[i]!, source); i++)
      points[i] = move(points[i]!, ds);
    for (let i = points.length - 1; i >= 0 && inside(route.points[i]!, target); i--)
      points[i] = move(points[i]!, dt);
    routes.set(e.id, { ...route, points });
  }
  return { ...model, nodes, edges: routes };
}

/** Whether the incoming side is the low end of the rank axis: the left in `LR`, the top in `TB`. */
const leadsLow = (direction: Dir): boolean => direction === 'LR' || direction === 'TB';
