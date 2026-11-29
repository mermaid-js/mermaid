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
// and all of them right when they reach one node. Once placed, where a facing end's side does not
// agree with where the other end's box landed, the graph is laid out again with the sides that do,
// up to 4 times (D799).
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
 * Where one end of an edge goes: its side, how far `layered` holds it off the middle across the
 * flow, and its way out: `0` along the flow, `1` out of a side beside it, `2` back round.
 */
export interface PortPlan {
  side: Side;
  dx: number;
  way: number;
  offset: number;
}

/** Each edge's two ends, source first, where it has a port. */
export type Plans = (PortPlan | undefined)[][];

/** The facing ends' sides, by `edge * 2 + end` (end 0 the source, 1 the target). */
export type Sides = Map<number, Side>;

const FLOW_OUT: Readonly<Record<Dir, Side>> = { TB: 'bottom', BT: 'top', LR: 'right', RL: 'left' };
const OPPOSITE: Readonly<Record<Side, Side>> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};
const vertical = (dir: Dir): boolean => dir === 'TB' || dir === 'BT';

// An end in a list of ends: its plan, its node and its other end's node, and where its row
// sorts, furthest from the other end's rank first.
interface End {
  plan: PortPlan;
  i: number;
  o: number;
  far: number;
}

// Adds `u` to the list under `key`.
function add<K>(lists: Map<K, End[]>, key: K, u: End): void {
  lists.set(key, [...(lists.get(key) ?? []), u]);
}

// The distinct rows of `list`, furthest from the other rank first.
const rows = (list: readonly End[]): number[] =>
  [...new Set(list.map((u) => u.far))].sort((a, b) => a - b);

// Whether every end of `list` reaches one node.
const one = (list: readonly End[]): boolean => list.every((u) => u.o === list[0]!.o);

/**
 * The `widen` of {@link planPorts} for `boxes`, the laid-out boxes of `graph`'s nodes: it grows a
 * box across the flow, its height where `sideways` says the node's flow runs across.
 */
export function widener(
  boxes: { w: number; h: number }[],
  graph: LayoutGraph,
  sideways: (i: number) => boolean
): (i: number, room: number) => void {
  return (i, room) => {
    const [c, n] = [boxes[i]!, graph.nodes[i]!];
    if (sideways(i)) c.h = Math.max(c.h, n.height + 2 * room);
    else c.w = Math.max(c.w, n.width + 2 * room);
  };
}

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
    const { plan, i } = u;
    const out = FLOW_OUT[dirOf(i)];
    const flow = end ? OPPOSITE[out] : out;
    if (plan.side === flow) return;
    const back = plan.side === OPPOSITE[flow];
    plan.way = back ? 2 : 1;
    const sign = back ? 1 : OUTWARD[plan.side].sign;
    add(beside, `${i} ${end} ${sign}`, back ? { ...u, far: -Infinity } : u);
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
      const plan: PortPlan = { side: 'top', dx: 0, way: 0, offset: port.offset };
      (plans[k] ??= [])[end] = plan;
      const u = { plan, i, o, far };
      const side = sides?.get(2 * k + end) ?? (port.side === 'facing' ? undefined : port.side);
      if (side === undefined && vertical(dir)) return add(facing, 2 * i + end, u);
      plan.side = side ?? (end ? OPPOSITE[FLOW_OUT[dir]] : FLOW_OUT[dir]);
      file(u, end);
    });
  });
  for (const [key, list] of facing) {
    const order = rows(list);
    const left = one(list) ? 0 : order.length >> 1;
    for (const u of list) {
      u.plan.side = order.indexOf(u.far) < left ? 'left' : 'right';
      file(u, key & 1);
    }
  }
  for (const [key, list] of beside) {
    const order = rows(list);
    const sign = key.endsWith('-1') ? -1 : 1;
    for (const u of list) {
      const step = order.length - 1 - order.indexOf(u.far);
      u.plan.dx = sign * (half(u.i) + M.corner + step * M.portPitch);
    }
    widen(list[0]!.i, 2 * M.corner + (order.length - 1) * M.portPitch);
  }
  plans.forEach((pair, k) =>
    pair.forEach((plan, end) => {
      if (plan && !plan.way) plan.dx = plan.offset - half(ends[k]![end]!);
    })
  );
  return plans;
}

// The point on `side` of box `b`, `offset` from its top or left.
function on(b: LayoutModelNode, side: Side, offset: number): Point {
  const { axis, sign } = OUTWARD[side];
  const p = { x: b.x - b.width / 2 + offset, y: b.y - b.height / 2 + offset };
  p[axis] = b[axis] + (sign * (axis === 'x' ? b.width : b.height)) / 2;
  return p;
}

// The points from the port of `plan` on box `b` to `q`, where `layered` held the end, first to last.
function lead(plan: PortPlan, b: LayoutModelNode, q: Point, M: LayoutMetrics): Point[] {
  const p = on(b, plan.side, plan.offset);
  const { axis, sign } = OUTWARD[plan.side];
  const cross = axis === 'x' ? 'y' : 'x';
  if (plan.way === 1) return [p, { ...p, [axis]: q[axis] }, q];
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
  if (s?.way) pts = [...lead(s, boxes[0]!, pts[0]!, M).slice(0, -1), ...pts];
  if (t?.way) pts = [...pts, ...lead(t, boxes[1]!, pts.at(-1)!, M).reverse().slice(1)];
  // A run that `layered` took as straight, under a pixel off square between two held ends, gets a
  // jog halfway along it (#1541).
  pts = pts.flatMap((p, i) => {
    const q = pts[i + 1];
    const [dx, dy] = q ? [Math.abs(q.x - p.x), Math.abs(q.y - p.y)] : [0, 0];
    if (Math.min(dx, dy) < 1e-9 || Math.min(dx, dy) >= 1) return [p];
    const x = (p.x + q!.x) / 2;
    const y = (p.y + q!.y) / 2;
    return dx > dy ? [p, { x, y: p.y }, { x, y: q!.y }] : [p, { x: p.x, y }, { x: q!.x, y }];
  });
  if (pts.length !== edge.points.length)
    edge.points = pts.map((p, i) => {
      const q = pts[i ? i - 1 : 1]!;
      return { x: p.x, y: p.y, axis: Math.abs(q.y - p.y) < 1e-9 ? 'h' : 'v' };
    });
  if (s) edge.ports.source = s.side;
  if (t) edge.ports.target = t.side;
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
      const u = { plan, i, o: end ? s : t, far: 0 };
      add(facing, 2 * i + end, u);
      keyed.push([2 * k + end, u]);
    })
  );
  const want: Sides = new Map();
  let wrong = 0;
  for (const [key, u] of keyed) {
    const list = facing.get(2 * u.i + (key & 1))!;
    // The ends that share this one's port take one side, from the middle of their other ends
    // (D807).
    const row = list.filter((v) => v.plan.offset === u.plan.offset);
    const mid = row.reduce((x, v) => x + box(v.o).x, 0) / row.length;
    const side = (vertical(dirOf(u.i)) && one(list)) || mid >= box(u.i).x ? 'right' : 'left';
    want.set(key, side);
    wrong += +(side !== u.plan.side);
  }
  return wrong ? want : undefined;
}

/** Every point of every route of `model`. */
export const routePoints = (model: LayoutModel): Point[] =>
  [...model.edges.values()].flatMap((r) => r.points);

// Grows the drawing where the `drawn` points reach into its `margin`, moving everything over.
export function grow(model: LayoutModel, drawn: readonly Point[], margin: number): LayoutModel {
  const [dx, dy] = (['x', 'y'] as const).map((k) =>
    Math.max(0, margin - Math.min(...drawn.map((p) => p[k])))
  ) as [number, number];
  model.width = Math.max(model.width, Math.max(...drawn.map((p) => p.x)) + margin) + dx;
  model.height = Math.max(model.height, Math.max(...drawn.map((p) => p.y)) + margin) + dy;
  if (!dx && !dy) return model;
  const mv = (p: Point): void => {
    p.x += dx;
    p.y += dy;
  };
  for (const n of model.nodes.values()) mv(n);
  for (const g of model.groups.values()) [g, g.title].forEach(mv);
  for (const p of model.edges.values()) [...p.points, ...(p.label ? [p.label] : [])].forEach(mv);
  return model;
}
