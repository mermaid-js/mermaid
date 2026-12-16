// Edge ports in `layered` (D794): an edge end at a point on a side of its node, a JSON row's.
// Before placement each end gets a side and the offset across the flow `layered` holds it at
// (`LEdge.tailDx`, fixed), which crossing reduction reads, so a node's children follow its ports.
// A port on the side the flow leaves by (`right` in LR) is held at the port itself. One on a side
// along the flow (`left` or `right` in TB) is held past that side, further out the further its row
// is from the other end's rank, and the route runs out of the side to there: the edges nest and
// never cross. The node is laid out wider by as much, and `corner` more, so no other box is in
// the way. One on the side the flow comes in by goes out of it and round, outermost on the right
// or bottom. `facing` takes the side the flow leaves by in LR and RL. In TB and BT the rows
// of a node's facing ends split: the half furthest from the other rank go left, the rest right,
// and all of them right when they reach one node. The ends that share a port take one side, from
// the mean centre of their other ends (D828). Once placed, where a facing end's side does not
// agree with where the other end's box landed, the graph is laid out again with the sides that do,
// up to 4 times (D841).
import type {
  Dir,
  LayoutGraph,
  LayoutModel,
  LayoutModelEdge,
  LayoutModelNode,
  Point,
  Side,
} from '../types.ts';
import type { LayoutMetrics } from '../units.ts';
import { OUTWARD } from './end-markers.ts';

/**
 * Where one end of an edge goes: `[side, dx, way, offset]` (`way`: `0` along the flow, `1` out of
 * a side beside it, `2` back round).
 */
export type PortPlan = [side: Side, dx: number, way: number, offset: number];

/** Each edge's two ends, source first, where it has a port. */
export type Plans = (PortPlan | undefined)[][];

/** The facing ends' sides, by `edge * 2 + end` (end 0 the source, 1 the target). */
export type Sides = Map<number, Side>;

export const FLOW_OUT: Readonly<Record<Dir, Side>> = {
  TB: 'bottom',
  BT: 'top',
  LR: 'right',
  RL: 'left',
};
export const OPPOSITE: Readonly<Record<Side, Side>> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};
const vertical = (dir: Dir): boolean => dir === 'TB' || dir === 'BT';
const flowSide = (dir: Dir, end: number): Side => (end ? OPPOSITE[FLOW_OUT[dir]] : FLOW_OUT[dir]);

// An end in a list of ends: `[plan, node, otherNode, far]` (furthest from the other rank first).
type End = readonly [plan: PortPlan, i: number, o: number, far: number];

// Adds `u` to the list under `key`.
function add<K>(lists: Map<K, End[]>, key: K, u: End): void {
  let list = lists.get(key);
  if (!list) lists.set(key, (list = []));
  list.push(u);
}

// The distinct rows of `list`, furthest from the other rank first.
const rows = (list: readonly End[]): number[] =>
  [...new Set(list.map((u) => u[3]))].sort((a, b) => a - b);

// Whether every end of `list` reaches one node.
const one = (list: readonly End[]): boolean => list.every((u) => u[2] === list[0]![2]);

/**
 * The plan of every end of `graph`'s edges with a port, or undefined where none has one. `ends`
 * gives each edge's source and target index (groups after the nodes, which ignore ports), `dirOf`
 * a node's flow direction, `sides` the sides of the facing ends where a layout is done again.
 * `widen` gets, for each node that ends are held past, how far past either side of it the room
 * laid out for it reaches: past its furthest end by `corner`, so that no other box comes nearer.
 */
export function planPorts(
  graph: LayoutGraph,
  ends: readonly (readonly [number, number])[],
  dirOf: (i: number) => Dir,
  M: LayoutMetrics,
  widen: (i: number, room: number) => void,
  sides?: Sides
): Plans | undefined {
  if (!graph.edges.some((e) => e.ports)) return undefined;
  const plans: Plans = [];
  // Half a node's size across the flow.
  const half = (i: number): number => {
    const b = graph.nodes[i]!;
    return (vertical(dirOf(i)) ? b.width : b.height) / 2;
  };
  // The ends beside or behind their node, by node, end and way out; and the facing ends in TB
  // and BT, by node and end.
  const beside = new Map<string, End[]>();
  const facing = new Map<number, End[]>();
  const file = (u: End, end: number): void => {
    const [plan, i] = u;
    const flow = flowSide(dirOf(i), end);
    if (plan[0] === flow) return;
    const back = plan[0] === OPPOSITE[flow];
    plan[2] = back ? 2 : 1;
    const sign = back ? 1 : OUTWARD[plan[0]].sign;
    add(beside, `${i} ${end} ${sign}`, back ? [plan, i, u[2], -Infinity] : u);
  };
  graph.edges.forEach((e, k) => {
    const [s, t] = ends[k]!;
    const n = graph.nodes.length;
    if (s === t || s >= n || t >= n) return;
    [e.ports?.source, e.ports?.target].forEach((port, end) => {
      if (!port) return;
      const [i, o] = end ? [t, s] : [s, t];
      const dir = dirOf(i);
      // Rows further from the other rank first: the top rows of a TB source, and so on.
      const far = (end === 1) === (dir === 'BT' || dir === 'RL') ? port.offset : -port.offset;
      const plan: PortPlan = ['top', 0, 0, port.offset];
      (plans[k] ??= [])[end] = plan;
      const u: End = [plan, i, o, far];
      const side = sides?.get(2 * k + end) ?? (port.side === 'facing' ? undefined : port.side);
      if (side === undefined && vertical(dir)) return add(facing, 2 * i + end, u);
      plan[0] = side ?? flowSide(dir, end);
      file(u, end);
    });
  });
  for (const [key, list] of facing) {
    const order = rows(list);
    const left = one(list) ? 0 : order.length >> 1;
    for (const u of list) {
      u[0][0] = order.indexOf(u[3]) < left ? 'left' : 'right';
      file(u, key & 1);
    }
  }
  for (const [key, list] of beside) {
    const order = rows(list);
    const sign = key.endsWith('-1') ? -1 : 1;
    for (const u of list) {
      const step = order.length - 1 - order.indexOf(u[3]);
      u[0][1] = sign * (half(u[1]) + M.corner + step * M.portPitch);
    }
    widen(list[0]![1], 2 * M.corner + (order.length - 1) * M.portPitch);
  }
  plans.forEach((pair, k) =>
    pair.forEach((plan, end) => {
      if (plan && !plan[2]) plan[1] = plan[3] - half(ends[k]![end]!);
    })
  );
  return plans;
}

// The points from the port of `plan` on box `b` to `q`, where `layered` held the end, first to last.
function lead(plan: PortPlan, b: LayoutModelNode, q: Point, M: LayoutMetrics): Point[] {
  const { axis, sign } = OUTWARD[plan[0]];
  const p = { x: b.x - b.width / 2 + plan[3], y: b.y - b.height / 2 + plan[3] };
  p[axis] = b[axis] + (sign * (axis === 'x' ? b.width : b.height)) / 2;
  const cross = axis === 'x' ? 'y' : 'x';
  if (plan[2] === 1) return [p, { ...p, [axis]: q[axis] }, q];
  const stub = { ...p, [axis]: p[axis] + sign * M.corner };
  return [p, stub, { ...stub, [cross]: q[cross] }, q];
}

/**
 * Puts the ends of `edge` with a plan on their ports: a route held beside or behind its node runs
 * from the port to where it was held. Sets the sides it reports.
 */
export function portEnds(
  edge: LayoutModelEdge,
  [s, t]: (PortPlan | undefined)[],
  boxes: readonly LayoutModelNode[],
  M: LayoutMetrics
): void {
  let pts: Point[] = edge.points;
  if (s?.[2]) pts = [...lead(s, boxes[0]!, pts[0]!, M).slice(0, -1), ...pts];
  if (t?.[2]) pts = [...pts, ...lead(t, boxes[1]!, pts.at(-1)!, M).reverse().slice(1)];
  if (pts !== edge.points)
    edge.points = pts.map((p, i) => {
      const q = pts[i ? i - 1 : 1]!;
      return { x: p.x, y: p.y, axis: Math.abs(q.y - p.y) < 1e-9 ? 'h' : 'v' };
    });
  if (s) edge.ports.source = s[0];
  if (t) edge.ports.target = t[0];
}

/**
 * The sides of every facing end of `graph`'s edges, from where `box` placed the nodes (D794),
 * when one of them is not the side its plan took; else undefined.
 */
export function misfits(
  graph: LayoutGraph,
  plans: Plans,
  ends: readonly (readonly [number, number])[],
  dirOf: (i: number) => Dir,
  box: (i: number) => LayoutModelNode
): Sides | undefined {
  const facing = new Map<number, End[]>();
  const keyed: [number, End][] = [];
  plans.forEach((pair, k) =>
    pair.forEach((plan, end) => {
      const [s, t] = ends[k]!;
      const i = end ? t : s;
      if (!plan || graph.edges[k]!.ports?.[end ? 'target' : 'source']?.side !== 'facing') return;
      const u: End = [plan, i, end ? s : t, 0];
      add(facing, 2 * i + end, u);
      keyed.push([2 * k + end, u]);
    })
  );
  const want: Sides = new Map();
  let wrong = 0;
  for (const [key, u] of keyed) {
    const list = facing.get(2 * u[1] + (key & 1))!;
    // The ends that share this one's port take one side, from the middle of their other ends
    // (D828).
    const row = list.filter((v) => v[0][3] === u[0][3]);
    const mid = row.reduce((x, v) => x + box(v[2]).x, 0) / row.length;
    const side = (vertical(dirOf(u[1])) && one(list)) || mid >= box(u[1]).x ? 'right' : 'left';
    want.set(key, side);
    wrong += +(side !== u[0][0]);
  }
  return wrong ? want : undefined;
}

// Grows the drawing where the `drawn` points reach into its `margin`, moving everything over.
export function grow(model: LayoutModel, drawn: readonly Point[], margin: number): LayoutModel {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of drawn) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const dx = Math.max(0, margin - minX);
  const dy = Math.max(0, margin - minY);
  model.width = Math.max(model.width, maxX + margin) + dx;
  model.height = Math.max(model.height, maxY + margin) + dy;
  if (!dx && !dy) return model;
  const mv = (p: Point): void => {
    p.x += dx;
    p.y += dy;
  };
  for (const n of model.nodes.values()) mv(n);
  for (const g of model.groups.values()) {
    mv(g);
    mv(g.title);
  }
  for (const e of model.edges.values()) {
    for (const pt of e.points) mv(pt);
    if (e.label) mv(e.label);
  }
  return model;
}
