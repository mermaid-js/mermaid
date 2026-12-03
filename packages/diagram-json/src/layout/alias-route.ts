/**
 * Port resolution and obstacle-avoiding orthogonal routing for YAML alias edges (#1632, D870):
 * keeps forward `layered` routes that already connect their exact ports without box intersections,
 * and re-routes self-cycles, back edges, and any misrouted alias edges cleanly around all boxes.
 */
import type {
  LayoutModel,
  LayoutModelEdge,
  LayoutModelNode,
  Point,
  RoutePoint,
  Side,
} from '@mermaid-js/core/layout';

const EPS = 1e-4;
const DEFAULT_STUB = 16;
const LANE_STEP = 8;
const TURN_COST = 25;
const OVERLAP_COST = 400;
const CROSS_COST = 60;

export interface AliasEdgeSpec {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly sourceOffset: number;
  readonly targetSide: Side;
  readonly targetOffset: number;
  readonly rowTargets: readonly string[];
  readonly singleTargetOfBox: boolean;
}

interface BoxRect {
  readonly id: string;
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

interface WallSeg {
  readonly flat: boolean;
  readonly a: number;
  readonly b0: number;
  readonly b1: number;
}

const OUTWARD: Readonly<Record<Side, Point>> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

function portPoint(b: LayoutModelNode, side: Side, offset: number): Point {
  const l = b.x - b.width / 2;
  const t = b.y - b.height / 2;
  if (side === 'left') return { x: l, y: t + offset };
  if (side === 'right') return { x: l + b.width, y: t + offset };
  if (side === 'top') return { x: l + offset, y: t };
  return { x: l + offset, y: t + b.height };
}

function facingSide(spec: AliasEdgeSpec, model: LayoutModel): Side {
  const src = model.nodes.get(spec.source)!;
  const xs = spec.rowTargets
    .map((id) => model.nodes.get(id)?.x)
    .filter((x): x is number => x !== undefined);
  const mid = xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : src.x;
  if (model.direction === 'TB' || model.direction === 'BT') {
    return spec.singleTargetOfBox || mid >= src.x ? 'right' : 'left';
  }
  if (mid > src.x + EPS) return 'right';
  if (mid < src.x - EPS) return 'left';
  return model.direction === 'RL' ? 'left' : 'right';
}

function rectOf(id: string, n: LayoutModelNode): BoxRect {
  return {
    id,
    x0: n.x - n.width / 2,
    y0: n.y - n.height / 2,
    x1: n.x + n.width / 2,
    y1: n.y + n.height / 2,
  };
}

function segHitsRect(u: Point, v: Point, r: BoxRect, pad: number): boolean {
  return (
    Math.min(u.x, v.x) < r.x1 + pad &&
    Math.max(u.x, v.x) > r.x0 - pad &&
    Math.min(u.y, v.y) < r.y1 + pad &&
    Math.max(u.y, v.y) > r.y0 - pad
  );
}

function segmentDir(u: Point, v: Point): Point | undefined {
  const dx = v.x - u.x;
  const dy = v.y - u.y;
  if (Math.abs(dx) < EPS && Math.abs(dy) < EPS) return undefined;
  return { x: Math.abs(dx) < EPS ? 0 : Math.sign(dx), y: Math.abs(dy) < EPS ? 0 : Math.sign(dy) };
}

function endpointsMatch(
  pts: readonly RoutePoint[],
  ps: Point,
  sSide: Side,
  pt: Point,
  tSide: Side
): boolean {
  if (Math.hypot(pts[0]!.x - ps.x, pts[0]!.y - ps.y) > 0.5) return false;
  if (Math.hypot(pts.at(-1)!.x - pt.x, pts.at(-1)!.y - pt.y) > 0.5) return false;
  const firstDir = pts
    .slice(1)
    .map((p) => segmentDir(pts[0]!, p))
    .find(Boolean);
  const last = pts.at(-1)!;
  const lastDir = [...pts]
    .slice(0, -1)
    .reverse()
    .map((p) => segmentDir(p, last))
    .find(Boolean);
  const outS = OUTWARD[sSide];
  const outT = OUTWARD[tSide];
  return (
    firstDir !== undefined &&
    lastDir !== undefined &&
    firstDir.x === outS.x &&
    firstDir.y === outS.y &&
    lastDir.x === -outT.x &&
    lastDir.y === -outT.y
  );
}

function segmentsClear(
  pts: readonly RoutePoint[],
  source: string,
  target: string,
  rects: readonly BoxRect[]
): boolean {
  let prev: Point | undefined;
  for (let i = 0; i + 1 < pts.length; i++) {
    const u = pts[i]!;
    const v = pts[i + 1]!;
    if (Math.abs(u.x - v.x) >= 0.01 && Math.abs(u.y - v.y) >= 0.01) return false;
    const dir = segmentDir(u, v);
    if (dir && prev && dir.x * prev.x + dir.y * prev.y < 0) return false;
    if (dir) prev = dir;
    for (const r of rects) {
      const endTouch =
        (i === 0 && r.id === source) || (i + 1 === pts.length - 1 && r.id === target);
      if (segHitsRect(u, v, r, endTouch ? -0.5 : 0.5)) return false;
    }
  }
  return true;
}

function isValidExisting(
  route: LayoutModelEdge | undefined,
  spec: AliasEdgeSpec,
  sSide: Side,
  ps: Point,
  pt: Point,
  rects: readonly BoxRect[]
): boolean {
  if (!route || spec.source === spec.target || route.points.length < 2) return false;
  if (route.ports.source !== sSide || route.ports.target !== spec.targetSide) return false;
  if (!endpointsMatch(route.points, ps, sSide, pt, spec.targetSide)) return false;
  return segmentsClear(route.points, spec.source, spec.target, rects);
}

function addWalls(pts: readonly Point[], walls: WallSeg[]): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const u = pts[i]!;
    const v = pts[i + 1]!;
    if (Math.abs(u.y - v.y) < EPS) {
      walls.push({ flat: true, a: u.y, b0: Math.min(u.x, v.x), b1: Math.max(u.x, v.x) });
    } else if (Math.abs(u.x - v.x) < EPS) {
      walls.push({ flat: false, a: u.x, b0: Math.min(u.y, v.y), b1: Math.max(u.y, v.y) });
    }
  }
}

function safeStub(
  p: Point,
  side: Side,
  selfId: string,
  desired: number,
  rects: readonly BoxRect[]
): number {
  let limit = Infinity;
  const out = OUTWARD[side];
  for (const r of rects) {
    if (r.id === selfId) continue;
    if (out.x !== 0 && p.y >= r.y0 - 2 && p.y <= r.y1 + 2) {
      const d = out.x > 0 ? r.x0 - p.x : p.x - r.x1;
      if (d > 0) limit = Math.min(limit, d - 3);
    } else if (out.y !== 0 && p.x >= r.x0 - 2 && p.x <= r.x1 + 2) {
      const d = out.y > 0 ? r.y0 - p.y : p.y - r.y1;
      if (d > 0) limit = Math.min(limit, d - 3);
    }
  }
  return Math.max(2, Math.min(desired, limit > 0 ? limit : desired));
}

function stepOut(p: Point, side: Side, dist: number): Point {
  const out = OUTWARD[side];
  return { x: p.x + out.x * dist, y: p.y + out.y * dist };
}

function dedupeCoords(values: number[], keepA: number, keepB: number): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (
      out.length === 0 ||
      v - out.at(-1)! >= 0.5 ||
      Math.abs(v - keepA) < EPS ||
      Math.abs(v - keepB) < EPS
    ) {
      if (out.length > 0 && Math.abs(v - out.at(-1)!) < EPS) continue;
      out.push(v);
    }
  }
  return out;
}

function buildCoords(
  qs: Point,
  qt: Point,
  rects: readonly BoxRect[]
): { xs: number[]; ys: number[] } {
  const xs = [qs.x, qt.x];
  const ys = [qs.y, qt.y];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x0);
    maxX = Math.max(maxX, r.x1);
    minY = Math.min(minY, r.y0);
    maxY = Math.max(maxY, r.y1);
    xs.push(r.x0 - 12, r.x1 + 12, r.x0 - 20, r.x1 + 20);
    ys.push(r.y0 - 12, r.y1 + 12, r.y0 - 20, r.y1 + 20);
  }
  xs.push(minX - 28, maxX + 28);
  ys.push(minY - 28, maxY + 28);
  addGapMids(rects, true, xs);
  addGapMids(rects, false, ys);
  return { xs: dedupeCoords(xs, qs.x, qt.x), ys: dedupeCoords(ys, qs.y, qt.y) };
}

function addGapMids(rects: readonly BoxRect[], xAxis: boolean, out: number[]): void {
  const starts = [...new Set(rects.map((r) => (xAxis ? r.x0 : r.y0)))].sort((a, b) => a - b);
  const ends = [...new Set(rects.map((r) => (xAxis ? r.x1 : r.y1)))].sort((a, b) => a - b);
  for (const e of ends) {
    const next = starts.find((s) => s > e + 4);
    if (next !== undefined) out.push((e + next) / 2);
  }
}

function segmentWallCost(
  flat: boolean,
  a: number,
  b0: number,
  b1: number,
  walls: readonly WallSeg[]
): number {
  let cost = 0;
  for (const w of walls) {
    if (w.flat === flat) {
      if (Math.abs(a - w.a) < 4 && b1 > w.b0 - 2 && b0 < w.b1 + 2) cost += OVERLAP_COST;
    } else if (w.a > b0 && w.a < b1 && a > w.b0 && a < w.b1) {
      cost += CROSS_COST;
    }
  }
  return cost;
}

function heapPush(heap: number[], costs: Float64Array, state: number): void {
  let i = heap.length;
  heap.push(state);
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (costs[heap[p]!]! <= costs[state]!) break;
    heap[i] = heap[p]!;
    i = p;
  }
  heap[i] = state;
}

function heapPop(heap: number[], costs: Float64Array): number {
  const top = heap[0]!;
  const last = heap.pop()!;
  if (heap.length > 0) {
    let i = 0;
    const n = heap.length;
    for (let l = 1; l < n; l = 2 * i + 1) {
      const r = l + 1;
      const best = r < n && costs[heap[r]!]! < costs[heap[l]!]! ? r : l;
      if (costs[last]! <= costs[heap[best]!]!) break;
      heap[i] = heap[best]!;
      i = best;
    }
    heap[i] = last;
  }
  return top;
}

const STEP_DIRS: readonly (readonly [number, number, number])[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 1],
  [0, -1, 1],
];

interface GridContext {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly w: number;
  readonly h: number;
  readonly tx: number;
  readonly ty: number;
  readonly sSide: Side;
  readonly tSide: Side;
  readonly rects: readonly BoxRect[];
  readonly walls: readonly WallSeg[];
  readonly pad: number;
  readonly dist: Float64Array;
  readonly prev: Int32Array;
  readonly heap: number[];
}

function relaxNeighbors(g: GridContext, cur: number, xi: number, yi: number, d: number): void {
  const { xs, ys, w, h, tx, ty, sSide, tSide, rects, walls, pad, dist, prev, heap } = g;
  const curCost = dist[cur]!;
  const backStart = OUTWARD[sSide];
  const badEnd = OUTWARD[tSide];
  const u = { x: xs[xi]!, y: ys[yi]! };
  for (const [dx, dy, nd] of STEP_DIRS) {
    if (d === 2 && dx === -backStart.x && dy === -backStart.y) continue;
    const nx = xi + dx;
    const ny = yi + dy;
    if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
    if (nx === tx && ny === ty && dx === badEnd.x && dy === badEnd.y) continue;
    const v = { x: xs[nx]!, y: ys[ny]! };
    if (rects.some((r) => segHitsRect(u, v, r, pad))) continue;
    const flat = dy === 0;
    const a = flat ? u.y : u.x;
    const b0 = flat ? Math.min(u.x, v.x) : Math.min(u.y, v.y);
    const b1 = flat ? Math.max(u.x, v.x) : Math.max(u.y, v.y);
    const turn = d !== 2 && d !== nd ? TURN_COST : 0;
    const nextCost = curCost + (b1 - b0) + turn + segmentWallCost(flat, a, b0, b1, walls);
    const next = (ny * w + nx) * 3 + nd;
    if (nextCost >= dist[next]!) continue;
    dist[next] = nextCost;
    prev[next] = cur;
    heapPush(heap, dist, next);
  }
}

function tracePath(
  prev: Int32Array,
  goal: number,
  xs: readonly number[],
  ys: readonly number[],
  w: number
): Point[] {
  const rev: Point[] = [];
  for (let s = goal; s >= 0; s = prev[s]!) {
    const cell = Math.floor(s / 3);
    const xi = cell % w;
    rev.push({ x: xs[xi]!, y: ys[(cell - xi) / w]! });
  }
  return rev.reverse();
}

interface SearchParams {
  readonly xs: readonly number[];
  readonly ys: readonly number[];
  readonly qs: Point;
  readonly qt: Point;
  readonly sSide: Side;
  readonly tSide: Side;
  readonly rects: readonly BoxRect[];
  readonly walls: readonly WallSeg[];
  readonly pad: number;
}

function dijkstraPath(p: SearchParams): Point[] | undefined {
  const { xs, ys, qs, qt, sSide, tSide, rects, walls, pad } = p;
  const w = xs.length;
  const h = ys.length;
  const sx = xs.findIndex((x) => Math.abs(x - qs.x) < EPS);
  const sy = ys.findIndex((y) => Math.abs(y - qs.y) < EPS);
  const tx = xs.findIndex((x) => Math.abs(x - qt.x) < EPS);
  const ty = ys.findIndex((y) => Math.abs(y - qt.y) < EPS);
  if (sx < 0 || sy < 0 || tx < 0 || ty < 0) return undefined;

  const dist = new Float64Array(w * h * 3).fill(Infinity);
  const prev = new Int32Array(w * h * 3).fill(-1);
  const heap: number[] = [];
  const start = (sy * w + sx) * 3 + 2;
  dist[start] = 0;
  heapPush(heap, dist, start);
  const g: GridContext = {
    xs,
    ys,
    w,
    h,
    tx,
    ty,
    sSide,
    tSide,
    rects,
    walls,
    pad,
    dist,
    prev,
    heap,
  };

  while (heap.length > 0) {
    const cur = heapPop(heap, dist);
    const d = cur % 3;
    const cell = (cur - d) / 3;
    const xi = cell % w;
    const yi = (cell - xi) / w;
    if (xi === tx && yi === ty) return tracePath(prev, cur, xs, ys, w);
    relaxNeighbors(g, cur, xi, yi, d);
  }
  return undefined;
}

function simplify(pts: readonly Point[], sSide: Side): RoutePoint[] {
  const out: Point[] = [];
  for (const p of pts) {
    const prev = out.at(-1);
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < EPS) continue;
    const pp = out.at(-2);
    if (pp && prev) {
      const sameX = Math.abs(pp.x - prev.x) < EPS && Math.abs(prev.x - p.x) < EPS;
      const sameY = Math.abs(pp.y - prev.y) < EPS && Math.abs(prev.y - p.y) < EPS;
      if (sameX || sameY) out.pop();
    }
    out.push(p);
  }
  const sAxis = OUTWARD[sSide].x !== 0 ? 'h' : 'v';
  return out.map((p, i) => {
    if (i === 0) return { x: p.x, y: p.y, axis: sAxis };
    const q = out[i - 1]!;
    return { x: p.x, y: p.y, axis: Math.abs(p.y - q.y) < EPS ? 'h' : 'v' };
  });
}

interface RouteRequest {
  readonly ps: Point;
  readonly sSide: Side;
  readonly sBox: string;
  readonly sLane: number;
  readonly pt: Point;
  readonly tSide: Side;
  readonly tBox: string;
  readonly tLane: number;
  readonly rects: readonly BoxRect[];
  readonly walls: readonly WallSeg[];
}

function routeOne(req: RouteRequest): RoutePoint[] {
  const { ps, sSide, sBox, sLane, pt, tSide, tBox, tLane, rects, walls } = req;
  const qs = stepOut(ps, sSide, safeStub(ps, sSide, sBox, DEFAULT_STUB + sLane * LANE_STEP, rects));
  const qt = stepOut(pt, tSide, safeStub(pt, tSide, tBox, DEFAULT_STUB + tLane * LANE_STEP, rects));
  const { xs, ys } = buildCoords(qs, qt, rects);
  const search: SearchParams = { xs, ys, qs, qt, sSide, tSide, rects, walls, pad: 2 };
  const path = dijkstraPath(search) ?? dijkstraPath({ ...search, pad: 0.5 }) ?? [qs, qt];
  return simplify([ps, ...path, pt], sSide);
}

function growBounds(model: LayoutModel, padding: number): LayoutModel {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of model.nodes.values()) {
    minX = Math.min(minX, n.x - n.width / 2);
    maxX = Math.max(maxX, n.x + n.width / 2);
    minY = Math.min(minY, n.y - n.height / 2);
    maxY = Math.max(maxY, n.y + n.height / 2);
  }
  for (const e of model.edges.values()) {
    for (const p of e.points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  if (!Number.isFinite(minX)) return model;
  const dx = Math.max(0, padding - minX);
  const dy = Math.max(0, padding - minY);
  const width = Math.max(model.width + dx, maxX + dx + padding);
  const height = Math.max(model.height + dy, maxY + dy + padding);
  if (dx === 0 && dy === 0 && width === model.width && height === model.height) return model;

  const nodes = new Map<string, LayoutModelNode>();
  for (const [id, n] of model.nodes) nodes.set(id, { ...n, x: n.x + dx, y: n.y + dy });
  const edges = new Map<string, LayoutModelEdge>();
  for (const [id, e] of model.edges) {
    edges.set(id, {
      ...e,
      points: e.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    });
  }
  return { ...model, width, height, nodes, edges };
}

interface PendingRoute {
  readonly spec: AliasEdgeSpec;
  readonly sSide: Side;
  readonly ps: Point;
  readonly pt: Point;
}

function laneOrder(items: readonly PendingRoute[]): Map<string, number> {
  const lanes = new Map<string, number>();
  const bySide = new Map<string, PendingRoute[]>();
  for (const item of items) {
    const key = `${item.spec.source}:${item.sSide}`;
    const list = bySide.get(key);
    if (list) list.push(item);
    else bySide.set(key, [item]);
  }
  for (const list of bySide.values()) {
    const horiz = list[0]!.sSide === 'left' || list[0]!.sSide === 'right';
    const up = list.filter((i) => (horiz ? i.pt.y < i.ps.y : i.pt.x < i.ps.x));
    const down = list.filter((i) => (horiz ? i.pt.y >= i.ps.y : i.pt.x >= i.ps.x));
    const axisVal = (i: PendingRoute): number => (horiz ? i.ps.y : i.ps.x);
    up.sort((a, b) => axisVal(a) - axisVal(b));
    down.sort((a, b) => axisVal(b) - axisVal(a));
    up.forEach((item, idx) => void lanes.set(item.spec.id, idx));
    down.forEach((item, idx) => void lanes.set(item.spec.id, up.length + idx));
  }
  return lanes;
}

/**
 * Ensures every alias edge connects its exact source row port (`ports.source`) and target box
 * port (`ports.target`) with an orthogonal route clear of all boxes.
 */
export function routeAliases(
  model: LayoutModel,
  specs: readonly AliasEdgeSpec[],
  padding: number
): LayoutModel {
  if (specs.length === 0) return model;
  const rects = [...model.nodes.entries()].map(([id, n]) => rectOf(id, n));
  const aliasIds = new Set(specs.map((s) => s.id));
  const walls: WallSeg[] = [];
  for (const [id, e] of model.edges) {
    if (!aliasIds.has(id)) addWalls(e.points, walls);
  }

  const edges = new Map<string, LayoutModelEdge>(model.edges);
  const toRoute: PendingRoute[] = [];
  for (const spec of specs) {
    const sNode = model.nodes.get(spec.source);
    const tNode = model.nodes.get(spec.target);
    if (!sNode || !tNode) continue;
    const sSide = facingSide(spec, model);
    const ps = portPoint(sNode, sSide, spec.sourceOffset);
    const pt = portPoint(tNode, spec.targetSide, spec.targetOffset);
    const placed = edges.get(spec.id);
    if (isValidExisting(placed, spec, sSide, ps, pt, rects)) {
      addWalls(placed!.points, walls);
      continue;
    }
    toRoute.push({ spec, sSide, ps, pt });
  }

  const sLanes = laneOrder(toRoute);
  const tgtCount = new Map<string, number>();
  for (const item of toRoute) {
    const tKey = `${item.spec.target}:${item.spec.targetSide}`;
    const sLane = sLanes.get(item.spec.id) ?? 0;
    const tLane = tgtCount.get(tKey) ?? 0;
    tgtCount.set(tKey, tLane + 1);
    const points = routeOne({
      ps: item.ps,
      sSide: item.sSide,
      sBox: item.spec.source,
      sLane,
      pt: item.pt,
      tSide: item.spec.targetSide,
      tBox: item.spec.target,
      tLane,
      rects,
      walls,
    });
    addWalls(points, walls);
    edges.set(item.spec.id, {
      points,
      ports: { source: item.sSide, target: item.spec.targetSide },
    });
  }

  return growBounds({ ...model, edges }, padding);
}
