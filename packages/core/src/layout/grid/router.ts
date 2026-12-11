/**
 * The `grid` engine's router (D877, mermaid-js/mermaid-v13#1651): every edge gets a route at
 * right angles that runs through no node, through no group that holds neither of its ends and
 * through no group title. It is written for v13's layout contract after v12's grid router by
 * timmy-wright (develop a9d92c6abe, `layout-algorithms/grid/routerSession.ts`,
 * `routerSparse.ts` and `routerPlanning.ts`), of whose two routers it follows the sparse one
 * (D877): a search over lines through the free space, here one sparse lattice for the whole
 * diagram, with fewer lines when the lattice of every line would have more than `FINE` crossings.
 *
 * Edges are routed one after another, in an order that does not depend on the order they are
 * given in: edges whose ends face each other first, then by length. Each route takes its ports
 * and its lines, and later routes pay to share them, so parallel and reverse edges get ports and
 * lanes of their own. A route between boxes in different groups crosses the group borders
 * between them; an edge may end on a group, from outside it or from a box inside it.
 *
 * All state is in the `Routing` of one call. The search budget counts expanded states (D877):
 * an edge whose search runs out of it gets a direct route, which may cross a box, and so does
 * every edge when the lattice would have more crossings than `Limits.vertices`; the engine then
 * warns once (`GRID_ROUTE_BUDGET_EXHAUSTED`). Where there is no route at all, the layout rejects with
 * `GRID_ROUTE_NOT_FOUND`.
 */
import { MermaidError } from '../../pipeline/errors.ts';
import type {
  LayoutContext,
  LayoutEdge,
  LayoutGraph,
  LayoutModel,
  LayoutModelEdge,
  Side,
} from '../types.ts';
import { route, toRoute, type Rect } from './edges.ts';
import { buildLattice, isLevel, mark, type Lattice } from './lattice.ts';
import { CORNER, latticeLines, SLOT, type Demand } from './lines.ts';
import { loopOn, mastOn, type Loop } from './loops.ts';
import { portsOf, sideOf, type End, type Taken } from './ports.ts';
import { around, buildScene, type Scene } from './scene.ts';
import { search, workspace, type Budget, type Query, type Workspace } from './search.ts';

/** The bounds of one layout's routing, all counts of work and none of time (D877). */
export interface Limits {
  /** The most crossings the lattice may have. */
  vertices: number;
  /** The most states one search may expand. */
  search: number;
  /** The states after which a search takes the best route it has found so far. */
  enough: number;
  /** The most states all the searches of one layout may expand. */
  total: number;
}

export const LIMITS: Limits = {
  vertices: 300_000,
  search: 100_000,
  enough: 2_000,
  total: 2_000_000,
};

/** The most edges for which every search may turn anywhere (v12 has the same count of 64 plans). */
const MANY = 64;
/**
 * The most crossings a lattice of every line may have (v12's cap on the vertices of one
 * container's graph); a larger diagram gets coarse lines.
 */
const FINE = 50_000;
/** How far beside a box's row or column a route of a large diagram may turn. */
const BAND = 64;

/** One edge as the router sees it. */
export interface Plan {
  edge: LayoutEdge;
  /** The edge's index in the graph. */
  index: number;
  /** The boxes of its source and target, by scene index. */
  s: number;
  t: number;
  /** The two boxes it joins, whichever way round. */
  pair: string;
  /** Its lane's offset from the middle of its bundle of parallel edges. */
  lane: number;
  /** Its route as lattice crossings, one per arc, when the search found one. */
  path?: number[];
  /** The ports its route took, at its source and its target. */
  taken?: [Taken, Taken];
}

/** The state of one layout's routing. */
export interface Routing {
  graph: LayoutGraph;
  scene: Scene;
  plans: Plan[];
  /** The plans that are not self-loops, in routing order. */
  order: Plan[];
  /** The lattice, unless it would be too large. */
  l?: Lattice;
  ws?: Workspace;
  budget: Budget;
  /** The ports taken on each box, by scene index. */
  taken: Map<number, Taken[]>;
  /** How many loops each side of each box has. */
  loops: Map<string, number>;
  /** The edges the budget did not reach, which got a direct route. */
  direct: string[];
  /** Where each self-loop's label goes. */
  loopLabels: Map<string, { x: number; y: number }>;
  edges: Map<string, LayoutModelEdge>;
}

const codeUnits = (a: string, b: string): number => Number(a > b) - Number(a < b);

const centre = (r: Rect): { x: number; y: number } => ({
  x: (r.x0 + r.x1) / 2,
  y: (r.y0 + r.y1) / 2,
});

/** The middle of the stretch two spans share, when they share one. */
function shared(a0: number, a1: number, b0: number, b1: number): number | undefined {
  const lo = Math.max(a0, b0);
  const hi = Math.min(a1, b1);
  return lo < hi ? (lo + hi) / 2 : undefined;
}

/** Each edge's plan, with parallel and reverse edges given lanes `SLOT` apart about the middle. */
function plansOf(graph: LayoutGraph, scene: Scene): Plan[] {
  const plans = graph.edges.map((edge, index): Plan => {
    const s = scene.at.get(edge.source)!;
    const t = scene.at.get(edge.target)!;
    return { edge, index, s, t, pair: `${Math.min(s, t)}:${Math.max(s, t)}`, lane: 0 };
  });
  const bundles = new Map<string, Plan[]>();
  for (const p of plans) {
    if (p.s === p.t) continue;
    const list = bundles.get(p.pair);
    if (list) list.push(p);
    else bundles.set(p.pair, [p]);
  }
  for (const bundle of bundles.values()) {
    // One way first, then the other, each by id.
    bundle.sort((a, b) => Number(a.s > a.t) - Number(b.s > b.t) || codeUnits(a.edge.id, b.edge.id));
    bundle.forEach((p, k) => {
      p.lane = (k - (bundle.length - 1) / 2) * SLOT;
    });
  }
  return plans;
}

/** Whether the two boxes of `p` face each other: their spans on one axis overlap. */
function facing(scene: Scene, p: Plan): boolean {
  const a = scene.boxes[p.s]!;
  const b = scene.boxes[p.t]!;
  return (
    shared(a.x0, a.x1, b.x0, b.x1) !== undefined || shared(a.y0, a.y1, b.y0, b.y1) !== undefined
  );
}

/** The plans that are not self-loops, in the order they are routed. */
function ordered(scene: Scene, plans: readonly Plan[]): Plan[] {
  const length = (p: Plan): number => {
    const a = centre(scene.boxes[p.s]!);
    const b = centre(scene.boxes[p.t]!);
    return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  };
  const keyed = plans
    .filter((p) => p.s !== p.t)
    .map((p) => ({ p, facing: facing(scene, p), length: length(p) }));
  keyed.sort(
    (a, b) =>
      Number(b.facing) - Number(a.facing) ||
      a.length - b.length ||
      codeUnits(a.p.edge.source, b.p.edge.source) ||
      codeUnits(a.p.edge.target, b.p.edge.target) ||
      codeUnits(a.p.edge.id, b.p.edge.id)
  );
  return keyed.map((k) => k.p);
}

/** Where `p` wants its ports: the middle of what its boxes share on an axis, else each box's own. */
function wants(scene: Scene, p: Plan): { x?: number; y?: number } {
  const a = scene.boxes[p.s]!;
  const b = scene.boxes[p.t]!;
  const x = shared(a.x0, a.x1, b.x0, b.x1);
  const y = shared(a.y0, a.y1, b.y0, b.y1);
  // A group and a box in it share both; neither then says where the edge should run.
  return x !== undefined && y !== undefined
    ? {}
    : { ...(x === undefined ? {} : { x }), ...(y === undefined ? {} : { y }) };
}

/** What the edges ask of the lines through their boxes, by box. */
function demandsOf(scene: Scene, plans: readonly Plan[]): Map<number, Demand> {
  const demands = new Map<number, Demand>();
  const demand = (box: number): Demand => {
    let d = demands.get(box);
    if (!d) demands.set(box, (d = { degree: 0, offsets: new Set(), xs: [], ys: [] }));
    return d;
  };
  for (const p of plans) {
    const w = p.s === p.t ? {} : wants(scene, p);
    for (const box of [p.s, p.t]) {
      const d = demand(box);
      d.degree++;
      if (p.lane !== 0) d.offsets.add(p.lane);
      if (w.x !== undefined) d.xs.push(w.x + p.lane);
      if (w.y !== undefined) d.ys.push(w.y + p.lane);
    }
  }
  return demands;
}

/** Starts the routing of `graph`, whose boxes are `placed`; `depth` is each group's nesting depth. */
export function startRouting(
  graph: LayoutGraph,
  placed: Pick<LayoutModel, 'nodes' | 'groups'>,
  depth: ReadonlyMap<string, number>,
  limits: Limits
): Routing {
  const scene = buildScene(graph, placed, depth);
  const plans = plansOf(graph, scene);
  const r: Routing = {
    graph,
    scene,
    plans,
    order: ordered(scene, plans),
    budget: { total: limits.total, search: limits.search, enough: limits.enough },
    taken: new Map(),
    loops: new Map(),
    direct: [],
    loopLabels: new Map(),
    edges: new Map(),
  };
  if (r.order.length === 0) return r;
  // Every line where the lattice stays small; else the coarse lines.
  const demands = demandsOf(scene, plans);
  r.l =
    buildLattice(scene, latticeLines(scene, demands, false), Math.min(FINE, limits.vertices)) ??
    buildLattice(scene, latticeLines(scene, demands, true), limits.vertices);
  if (r.l) r.ws = workspace(r.l, scene.boxes.length);
  return r;
}

/** One end of `p`: its source when `leaving`. */
function endOf(r: Routing, p: Plan, leaving: boolean): End {
  const { scene } = r;
  const [own, other] = leaving ? [p.s, p.t] : [p.t, p.s];
  const box = scene.boxes[own]!;
  const mid = centre(box);
  const w = wants(scene, p);
  const title = scene.titles.get(own);
  return {
    box,
    inside: around(scene, other).includes(own),
    want: { x: (w.x ?? mid.x) + p.lane, y: (w.y ?? mid.y) + p.lane },
    pair: p.pair,
    taken: r.taken.get(own) ?? [],
    ...(title === undefined ? {} : { title: scene.boxes[title]! }),
  };
}

function notFound(e: LayoutEdge, why: string): MermaidError {
  const message = `No route for edge "${e.id}" from "${e.source}" to "${e.target}": ${why}. Give the boxes more room with grid.rowGap, grid.columnGap or grid.cellGap, or place them in other cells.`;
  return new MermaidError('SEMANTIC', message, {
    diagnostics: [
      { severity: 'error', code: 'GRID_ROUTE_NOT_FOUND', message, range: { start: 0, end: 0 } },
    ],
  });
}

/** The crossings of `path` as flat `[x, y, …]`, the ones a straight run passes left out. */
function turnsOf(l: Lattice, path: readonly number[]): number[] {
  const out: number[] = [];
  path.forEach((v, k) => {
    const turn =
      k === 0 ||
      k === path.length - 1 ||
      isLevel(l, path[k - 1]!, v) !== isLevel(l, v, path[k + 1]!);
    if (turn) out.push(l.x[v]!, l.y[v]!);
  });
  return out;
}

/** The direction of the arc from crossing `a` to its neighbour `b`. */
function heading(l: Lattice, a: number, b: number): number {
  if (isLevel(l, a, b)) return l.x[b]! > l.x[a]! ? 0 : 2;
  return l.y[b]! > l.y[a]! ? 1 : 3;
}

function take(r: Routing, box: number, t: Taken): void {
  const list = r.taken.get(box);
  if (list) list.push(t);
  else r.taken.set(box, [t]);
}

function release(r: Routing, box: number, t: Taken): void {
  const list = r.taken.get(box)!;
  list.splice(list.indexOf(t), 1);
}

/** Takes `path` as the route of `p`: its lines, its ports and its place in the model. */
function commit(r: Routing, p: Plan, path: number[], ends: readonly [End, End]): void {
  const l = r.l!;
  mark(l, path, 1);
  const last = path.length - 1;
  const sides: [Side, Side] = [
    sideOf(ends[0], heading(l, path[0]!, path[1]!), true),
    sideOf(ends[1], heading(l, path[last - 1]!, path[last]!), false),
  ];
  const along = (side: Side, v: number): number =>
    side === 'left' || side === 'right' ? l.y[v]! : l.x[v]!;
  p.path = path;
  p.taken = [
    { side: sides[0], at: along(sides[0], path[0]!), pair: p.pair },
    { side: sides[1], at: along(sides[1], path[last]!), pair: p.pair },
  ];
  take(r, p.s, p.taken[0]);
  take(r, p.t, p.taken[1]);
  r.edges.set(p.edge.id, {
    points: toRoute(turnsOf(l, path)),
    ports: { source: sides[0], target: sides[1] },
  });
}

/** A route as `withdraw` hands it back, for `reinstate`. */
export interface Withdrawn {
  path: number[];
  taken: [Taken, Taken];
  edge: LayoutModelEdge;
}

/** Gives up the route of `p`, which the search found, so that it can be searched for again. */
export function withdraw(r: Routing, p: Plan): Withdrawn {
  const old = { path: p.path!, taken: p.taken!, edge: r.edges.get(p.edge.id)! };
  mark(r.l!, old.path, -1);
  release(r, p.s, old.taken[0]);
  release(r, p.t, old.taken[1]);
  return old;
}

/** Gives `p` the route back that `withdraw` took. */
export function reinstate(r: Routing, p: Plan, old: Withdrawn): void {
  mark(r.l!, old.path, 1);
  take(r, p.s, old.taken[0]);
  take(r, p.t, old.taken[1]);
  p.path = old.path;
  p.taken = old.taken;
  r.edges.set(p.edge.id, old.edge);
}

/**
 * Where a route of a large diagram tries to turn before it may turn anywhere. First within
 * `BAND` of its two boxes and where the row of one meets the column of the other; then anywhere
 * in the rows and columns of its two boxes.
 */
function turnZones(scene: Scene, p: Plan): [Rect[], Rect[]] {
  const [a, b] = [p.s, p.t].map((i) => {
    const box = scene.boxes[i]!;
    return { x0: box.x0 - BAND, y0: box.y0 - BAND, x1: box.x1 + BAND, y1: box.y1 + BAND };
  }) as [Rect, Rect];
  const row = (r: Rect): Rect => ({ ...r, x0: -Infinity, x1: Infinity });
  const column = (r: Rect): Rect => ({ ...r, y0: -Infinity, y1: Infinity });
  return [
    [a, b, { x0: a.x0, x1: a.x1, y0: b.y0, y1: b.y1 }, { x0: b.x0, x1: b.x1, y0: a.y0, y1: a.y1 }],
    [row(a), column(a), row(b), column(b)],
  ];
}

/** Searches for the route of `p`; the path, or why there is none. */
function find(r: Routing, p: Plan, ends: readonly [End, End]): number[] | 'none' | 'budget' {
  const { l, ws, scene } = r;
  if (!l || !ws) return 'budget';
  const open = [...around(scene, p.s), ...around(scene, p.t)];
  const q: Query = {
    from: portsOf(l, ends[0], true),
    to: portsOf(l, ends[1], false),
    goal: ends[1].box,
    inside: ends[1].inside,
    self: p.index + 1,
  };
  // In a large diagram a route first tries to turn only where a short route would, which bounds
  // the search by the diagram's width and height instead of its area.
  for (const turns of r.order.length > MANY ? turnZones(scene, p) : []) {
    for (const g of open) ws.open[g + 1] = ws.now + 1;
    const near = search(l, ws, { ...q, turns }, r.budget);
    if (near !== 'none') return near;
  }
  for (const g of open) ws.open[g + 1] = ws.now + 1;
  return search(l, ws, q, r.budget);
}

/** A route straight between the boxes of `p`, around nothing: what is left when the budget is spent. */
function direct(r: Routing, p: Plan): void {
  r.direct.push(p.edge.id);
  const d = route(r.scene.boxes[p.s]!, r.scene.boxes[p.t]!);
  r.edges.set(p.edge.id, { points: toRoute(d.points), ports: d.ports });
}

/** Routes `p`, again when it has a route: `false` when the search did not find one within its budget. */
export function routePlan(r: Routing, p: Plan): boolean {
  const ends = [endOf(r, p, true), endOf(r, p, false)] as const;
  const found = find(r, p, ends);
  if (found === 'none') throw notFound(p.edge, 'other boxes shut one of its ends in on every side');
  if (found === 'budget') return false;
  commit(r, p, found, ends);
  return true;
}

/** Whether a loop that covers `a` comes closer to the box `b` than a route may (`CORNER`). */
const overlap = (a: Rect, b: Rect): boolean =>
  a.x0 < b.x1 + CORNER && b.x0 - CORNER < a.x1 && a.y0 < b.y1 + CORNER && b.y0 - CORNER < a.y1;

/** The side each self-loop of `p`'s box is tried on: the least used first, never a group's title side. */
function loopSides(r: Routing, p: Plan): Side[] {
  const box = r.scene.boxes[p.s]!;
  const at = r.scene.titles.get(p.s);
  const title = at === undefined ? undefined : r.scene.boxes[at]!;
  const low = title && title.y0 - box.y0 > box.y1 - title.y1;
  const load = (side: Side): number =>
    (r.taken.get(p.s) ?? []).filter((t) => t.side === side).length +
    (r.loops.get(`${p.s}:${side}`) ?? 0);
  // v12's order; the sort is stable, so it breaks ties.
  return (['left', 'right', 'top', 'bottom'] as const)
    .filter((side) => !title || side !== (low ? 'bottom' : 'top'))
    .sort((a, b) => load(a) - load(b));
}

/** What a plain loop's two ports need of a side: v12's 18 between them and 4 off each end. */
const LOOP_ROOM = 26;

/** The middle of the widest stretch of `side` of box `i` that no port is on, and its length. */
function freeStretch(r: Routing, i: number, side: Side): [at: number, length: number] {
  const b = r.scene.boxes[i]!;
  const [lo, hi] = side === 'left' || side === 'right' ? [b.y0, b.y1] : [b.x0, b.x1];
  const ports = (r.taken.get(i) ?? []).filter((t) => t.side === side).map((t) => t.at);
  const stops = [lo, ...ports.sort((x, y) => x - y), hi];
  let best: [number, number] = [(lo + hi) / 2, 0];
  for (let k = 1; k < stops.length; k++) {
    const length = stops[k]! - stops[k - 1]!;
    if (length > best[1]) best = [(stops[k]! + stops[k - 1]!) / 2, length];
  }
  return best;
}

/** A loop to try: its side, its shape, and whether it carries its label. */
type Try = [side: Side, loop: Loop, labelled: boolean];

/** Whether `a` is inside `b`. */
const within = (a: Rect, b: Rect): boolean =>
  a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1;

/** The most levels a mast is tried at, each way. */
const LEVELS = 6;

/**
 * The masts to try for the labelled self-loop `p` (`mastOn`): on its left and right sides, up
 * and down, at the levels just clear of its box and of each of `walls` beyond it, the nearest
 * first, inside the group around the box.
 */
function masts(r: Routing, p: Plan, walls: readonly Rect[], sides: readonly Side[]): Try[] {
  const box = r.scene.boxes[p.s]!;
  const parent = r.scene.boxes[box.parent];
  const out: Try[] = [];
  const levels = (up: boolean): number[] => {
    const edges = [box, ...walls].map((w) => (up ? w.y0 : w.y1));
    const beyond = edges.filter((v) => (up ? v <= box.y0 : v >= box.y1));
    const sorted = [...new Set(beyond)].sort((a, b) => (up ? b - a : a - b));
    return sorted.slice(0, LEVELS).map((v) => v + (up ? -1 : 1) * (CORNER + 1));
  };
  // Up before down, and at each level away from the box before back over it.
  const places = [true, false].flatMap((up) =>
    levels(up).flatMap((level) => [true, false].map((away) => ({ level, up, away })))
  );
  for (const side of sides.filter((s) => s === 'left' || s === 'right')) {
    const [at, room] = freeStretch(r, p.s, side);
    for (const place of places) {
      const loop = mastOn(box, side, p.edge.label!, { at, room, ...place });
      if (!parent || loop.bounds.every((b) => within(b, parent))) out.push([side, loop, true]);
    }
  }
  return out;
}

/**
 * The loops to try for the self-loop `p`, the best first. With a label: a loop that carries it,
 * on each side, about the widest stretch between the ports where the side has ports (v12's
 * label-aware loop), then a mast. Then, with or without one, a plain loop on the side with the
 * most room between the ports, tighter when a box is close; its label is placed like any other
 * (v12's fallback).
 */
function loopTries(r: Routing, p: Plan, walls: readonly Rect[]): Try[] {
  const box = r.scene.boxes[p.s]!;
  const sides = loopSides(r, p);
  const count = (side: Side): number => r.loops.get(`${p.s}:${side}`) ?? 0;
  const ports = r.taken.get(p.s) ?? [];
  const tries: Try[] = [];
  for (const side of p.edge.label ? sides : []) {
    const at = ports.some((t) => t.side === side) ? freeStretch(r, p.s, side)[0] : undefined;
    tries.push([side, loopOn(box, side, count(side), p.edge.label, at), true]);
  }
  if (p.edge.label) tries.push(...masts(r, p, walls, sides));
  // The sides whose widest stretch holds the loop's two ports first; the sort is stable.
  const cramped = (side: Side): number =>
    Number(freeStretch(r, p.s, side)[1] < LOOP_ROOM + 2 * SLOT * count(side));
  const roomy = [...sides].sort((a, b) => cramped(a) - cramped(b));
  for (const side of roomy) {
    const at = freeStretch(r, p.s, side)[0];
    for (const tight of [false, true]) {
      tries.push([side, loopOn(box, side, count(side), undefined, at, tight), false]);
    }
  }
  return tries;
}

/** Routes the self-loop `p`: the first of its loops (`loopTries`) that is clear of every other box. */
function routeLoop(r: Routing, p: Plan): void {
  const { scene } = r;
  const open = new Set([p.s, ...around(scene, p.s)]);
  const walls = scene.boxes.filter((b, i) => !open.has(i) && i !== scene.titles.get(p.s));
  const hit = loopTries(r, p, walls).find(
    ([, loop]) => !walls.some((w) => loop.bounds.some((b) => overlap(w, b)))
  );
  if (!hit) throw notFound(p.edge, 'no side of the box has room for the loop');
  const [side, loop, labelled] = hit;
  const key = `${p.s}:${side}`;
  r.loops.set(key, (r.loops.get(key) ?? 0) + 1);
  if (labelled) r.loopLabels.set(p.edge.id, loop.label);
  r.edges.set(p.edge.id, { points: toRoute(loop.points), ports: { source: side, target: side } });
}

/**
 * Routes every edge of `r`. Warns through `warn` once when the budget was spent. The routes are
 * in `r.edges`, in no order; `r` stays good for `routePlan` to route an edge again.
 */
export function routeAll(r: Routing, warn: LayoutContext['warn']): void {
  for (const p of r.order) if (!routePlan(r, p)) direct(r, p);
  // Loops by id, so that they too come out the same whatever order the edges are given in.
  const loops = r.plans.filter((p) => p.s === p.t);
  for (const p of loops.sort((a, b) => codeUnits(a.edge.id, b.edge.id))) routeLoop(r, p);
  if (r.direct.length > 0) {
    const more = r.direct.length - 1;
    warn?.({
      code: 'GRID_ROUTE_BUDGET_EXHAUSTED',
      message: `The grid layout spent its routing budget: edge "${r.direct[0]}"${more > 0 ? ` and ${more} more` : ''} is drawn straight between its boxes and may cross other boxes.`,
    });
  }
}
