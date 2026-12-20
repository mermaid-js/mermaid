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
import {
  addWalls,
  assignTargetOffsets,
  hasWallOverlap,
  LANE_CLEAR,
  ROUTE_EPS,
  segmentSpan,
  wallOverlaps,
  type PortSpec,
  type WallSeg,
  type WallSet,
} from './alias-ports.ts';

const EPS = ROUTE_EPS;
const DEFAULT_STUB = 16;
const LANE_STEP = 8;
const TURN_COST = 25;
const OVERLAP_COST = 400;
const SOLID_OVERLAP_COST = 10000;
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

const rectOf = (id: string, n: LayoutModelNode): BoxRect => ({
  id,
  x0: n.x - n.width / 2,
  y0: n.y - n.height / 2,
  x1: n.x + n.width / 2,
  y1: n.y + n.height / 2,
});

const segHitsRect = (u: Point, v: Point, r: BoxRect, pad: number): boolean =>
  Math.min(u.x, v.x) < r.x1 + pad &&
  Math.max(u.x, v.x) > r.x0 - pad &&
  Math.min(u.y, v.y) < r.y1 + pad &&
  Math.max(u.y, v.y) > r.y0 - pad;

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

const isAxisAligned = (u: Point, v: Point): boolean =>
  Math.abs(u.x - v.x) < 0.01 || Math.abs(u.y - v.y) < 0.01;

function segmentHitsAnyRect(
  u: Point,
  v: Point,
  rects: readonly BoxRect[],
  allowTouch: (id: string) => boolean
): boolean {
  for (const r of rects) {
    if (segHitsRect(u, v, r, allowTouch(r.id) ? -0.5 : 0.5)) return true;
  }
  return false;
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
    if (!isAxisAligned(u, v)) return false;
    const dir = segmentDir(u, v);
    if (dir && prev && dir.x * prev.x + dir.y * prev.y < 0) return false;
    if (dir) prev = dir;
    const allow = (id: string) =>
      (i === 0 && id === source) || (i + 1 === pts.length - 1 && id === target);
    if (segmentHitsAnyRect(u, v, rects, allow)) return false;
  }
  return true;
}

function isValidExisting(
  route: LayoutModelEdge | undefined,
  spec: AliasEdgeSpec,
  ports: { readonly sSide: Side; readonly ps: Point; readonly pt: Point },
  rects: readonly BoxRect[],
  walls: WallSet
): boolean {
  if (!route || spec.source === spec.target || route.points.length < 2) return false;
  if (route.ports.source !== ports.sSide || route.ports.target !== spec.targetSide) return false;
  if (!endpointsMatch(route.points, ports.ps, ports.sSide, ports.pt, spec.targetSide)) return false;
  if (hasWallOverlap(route.points, walls.solid) || hasWallOverlap(route.points, walls.alias)) {
    return false;
  }
  return segmentsClear(route.points, spec.source, spec.target, rects);
}

function axisSlice(p: Point, out: Point, r: BoxRect) {
  if (out.x !== 0) {
    return { cross: p.y, c0: r.y0, c1: r.y1, main: p.x, sign: out.x, b0: r.x0, b1: r.x1 };
  }
  return { cross: p.x, c0: r.x0, c1: r.x1, main: p.y, sign: out.y, b0: r.y0, b1: r.y1 };
}

function clearanceAhead(p: Point, out: Point, r: BoxRect): number | undefined {
  const s = axisSlice(p, out, r);
  if (s.cross < s.c0 - 2 || s.cross > s.c1 + 2) return undefined;
  const d = s.sign > 0 ? s.b0 - s.main : s.main - s.b1;
  return d >= 0 ? d - 3 : undefined;
}

function parallelWallAhead(p: Point, out: Point, w: WallSeg): number | undefined {
  const stubFlat = out.x !== 0;
  if (w.flat !== stubFlat) return undefined;
  const cross = stubFlat ? p.y : p.x;
  if (Math.abs(cross - w.a) >= LANE_CLEAR) return undefined;
  const main = stubFlat ? p.x : p.y;
  const dist = out.x + out.y > 0 ? w.b0 - main : main - w.b1;
  return dist >= 2 ? dist - 2 : undefined;
}

function safeStub(
  p: Point,
  side: Side,
  selfId: string,
  desired: number,
  rects: readonly BoxRect[],
  solidWalls: readonly WallSeg[]
): number {
  let limit = Infinity;
  const out = OUTWARD[side];
  for (const r of rects) {
    if (r.id === selfId) continue;
    const gap = clearanceAhead(p, out, r);
    if (gap !== undefined) limit = Math.min(limit, gap);
  }
  for (const w of solidWalls) {
    const gap = parallelWallAhead(p, out, w);
    if (gap !== undefined) limit = Math.min(limit, gap);
  }
  return Math.max(2, Math.min(desired, Number.isFinite(limit) ? limit : desired));
}

function stepOut(p: Point, side: Side, dist: number): Point {
  const out = OUTWARD[side];
  return { x: p.x + out.x * dist, y: p.y + out.y * dist };
}

function keepCoord(prev: number | undefined, v: number, keepA: number, keepB: number): boolean {
  if (prev !== undefined && Math.abs(v - prev) < EPS) return false;
  return (
    prev === undefined || v - prev >= 0.5 || Math.abs(v - keepA) < EPS || Math.abs(v - keepB) < EPS
  );
}

function dedupeCoords(values: number[], keepA: number, keepB: number): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    if (keepCoord(out.at(-1), v, keepA, keepB)) out.push(v);
  }
  return out;
}

function buildCoords(
  qs: Point,
  qt: Point,
  rects: readonly BoxRect[],
  walls: WallSet
): { xs: number[]; ys: number[] } {
  const xs = [
    qs.x,
    qt.x,
    qs.x - LANE_STEP,
    qs.x + LANE_STEP,
    qt.x - LANE_STEP,
    qt.x + LANE_STEP,
    qs.x - 12,
    qs.x + 12,
    qt.x - 12,
    qt.x + 12,
  ];
  const ys = [
    qs.y,
    qt.y,
    qs.y - LANE_STEP,
    qs.y + LANE_STEP,
    qt.y - LANE_STEP,
    qt.y + LANE_STEP,
    qs.y - 12,
    qs.y + 12,
    qt.y - 12,
    qt.y + 12,
  ];
  let minX = Math.min(qs.x, qt.x);
  let maxX = Math.max(qs.x, qt.x);
  let minY = Math.min(qs.y, qt.y);
  let maxY = Math.max(qs.y, qt.y);
  for (const r of rects) {
    minX = Math.min(minX, r.x0);
    maxX = Math.max(maxX, r.x1);
    minY = Math.min(minY, r.y0);
    maxY = Math.max(maxY, r.y1);
    xs.push(r.x0 - 12, r.x1 + 12, r.x0 - 20, r.x1 + 20);
    ys.push(r.y0 - 12, r.y1 + 12, r.y0 - 20, r.y1 + 20);
  }
  for (const w of [...walls.solid, ...walls.alias]) {
    if (w.flat) ys.push(w.a - LANE_STEP, w.a + LANE_STEP);
    else xs.push(w.a - LANE_STEP, w.a + LANE_STEP);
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

function wallPenalty(w: WallSeg, seg: WallSeg): number {
  if (w.flat === seg.flat) {
    return Math.abs(seg.a - w.a) < LANE_CLEAR && seg.b1 > w.b0 - 2 && seg.b0 < w.b1 + 2
      ? OVERLAP_COST
      : 0;
  }
  return w.a > seg.b0 && w.a < seg.b1 && seg.a > w.b0 && seg.a < w.b1 ? CROSS_COST : 0;
}

function solidWallPenalty(w: WallSeg, seg: WallSeg): number {
  if (w.flat === seg.flat) return wallOverlaps(seg, w) ? SOLID_OVERLAP_COST : 0;
  return w.a > seg.b0 && w.a < seg.b1 && seg.a > w.b0 && seg.a < w.b1 ? CROSS_COST : 0;
}

function segmentWallCost(seg: WallSeg, walls: WallSet): number {
  let cost = 0;
  for (const w of walls.alias) cost += wallPenalty(w, seg);
  for (const w of walls.solid) cost += solidWallPenalty(w, seg);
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

type AxisDir = 0 | 1 | 2;
const DIR_H: AxisDir = 0;
const DIR_V: AxisDir = 1;
const DIR_NONE: AxisDir = 2;
const AXIS_DIRS: readonly AxisDir[] = [DIR_H, DIR_V, DIR_NONE];
const DIR_COUNT = AXIS_DIRS.length;

const STEP_DIRS: readonly (readonly [number, number, AxisDir])[] = [
  [1, 0, DIR_H],
  [-1, 0, DIR_H],
  [0, 1, DIR_V],
  [0, -1, DIR_V],
];

interface StubSeg {
  readonly flat: boolean;
  readonly fixed: number;
  readonly lo: number;
  readonly hi: number;
  readonly tipMain: number;
}

function stubSeg(boxPt: Point, tip: Point): StubSeg {
  const flat = Math.abs(boxPt.y - tip.y) < EPS;
  const aMain = flat ? boxPt.x : boxPt.y;
  const tipMain = flat ? tip.x : tip.y;
  return {
    flat,
    fixed: flat ? tip.y : tip.x,
    lo: Math.min(aMain, tipMain),
    hi: Math.max(aMain, tipMain),
    tipMain,
  };
}

function parallelHitsStub(u: Point, v: Point, s: StubSeg): boolean {
  const stepFixed = s.flat ? u.y : u.x;
  if (Math.abs(stepFixed - s.fixed) >= 0.5) return false;
  const uLo = s.flat ? Math.min(u.x, v.x) : Math.min(u.y, v.y);
  const uHi = s.flat ? Math.max(u.x, v.x) : Math.max(u.y, v.y);
  return Math.min(uHi, s.hi) - Math.max(uLo, s.lo) > EPS;
}

function perpHitsStub(u: Point, v: Point, s: StubSeg): boolean {
  const c = s.flat ? u.x : u.y;
  if (c < s.lo - EPS || c > s.hi + EPS) return false;
  const vLo = s.flat ? Math.min(u.y, v.y) : Math.min(u.x, v.x);
  const vHi = s.flat ? Math.max(u.y, v.y) : Math.max(u.x, v.x);
  if (vLo > s.fixed + EPS || vHi < s.fixed - EPS) return false;
  const atTip = Math.abs(c - s.tipMain) < EPS && !(vLo < s.fixed - EPS && vHi > s.fixed + EPS);
  return !atTip;
}

function stepHitsStub(u: Point, v: Point, s: StubSeg): boolean {
  const stepFlat = Math.abs(u.y - v.y) < EPS;
  return stepFlat === s.flat ? parallelHitsStub(u, v, s) : perpHitsStub(u, v, s);
}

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
  readonly stubs: readonly StubSeg[];
  readonly walls: WallSet;
  readonly strictSolid: boolean;
  readonly pad: number;
  readonly dist: Float64Array;
  readonly prev: Int32Array;
  readonly heap: number[];
}

function stepCost(seg: WallSeg, d: AxisDir, nd: AxisDir, walls: WallSet): number {
  const turn = d !== DIR_NONE && d !== nd ? TURN_COST : 0;
  return seg.b1 - seg.b0 + turn + segmentWallCost(seg, walls);
}

const inGrid = (g: GridContext, x: number, y: number): boolean =>
  x >= 0 && x < g.w && y >= 0 && y < g.h;

function canStep(
  g: GridContext,
  xi: number,
  yi: number,
  d: AxisDir,
  dx: number,
  dy: number
): boolean {
  const backStart = OUTWARD[g.sSide];
  if (d === DIR_NONE && dx === -backStart.x && dy === -backStart.y) return false;
  const nx = xi + dx;
  const ny = yi + dy;
  if (!inGrid(g, nx, ny)) return false;
  const badEnd = OUTWARD[g.tSide];
  return !(nx === g.tx && ny === g.ty && dx === badEnd.x && dy === badEnd.y);
}

function relaxStep(
  g: GridContext,
  cur: number,
  xi: number,
  yi: number,
  d: AxisDir,
  step: readonly [number, number, AxisDir]
): void {
  const [dx, dy, nd] = step;
  if (!canStep(g, xi, yi, d, dx, dy)) return;
  const nx = xi + dx;
  const ny = yi + dy;
  const u = { x: g.xs[xi]!, y: g.ys[yi]! };
  const v = { x: g.xs[nx]!, y: g.ys[ny]! };
  if (
    g.rects.some((r) => segHitsRect(u, v, r, g.pad)) ||
    g.stubs.some((s) => stepHitsStub(u, v, s))
  ) {
    return;
  }
  const seg = segmentSpan(u, v);
  if (g.strictSolid && g.walls.solid.some((w) => wallOverlaps(seg, w))) return;
  const nextCost = g.dist[cur]! + stepCost(seg, d, nd, g.walls);
  const next = (ny * g.w + nx) * DIR_COUNT + nd;
  if (nextCost >= g.dist[next]!) return;
  g.dist[next] = nextCost;
  g.prev[next] = cur;
  heapPush(g.heap, g.dist, next);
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
    const cell = Math.floor(s / DIR_COUNT);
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
  readonly stubs: readonly StubSeg[];
  readonly walls: WallSet;
  readonly strictSolid: boolean;
  readonly pad: number;
}

function dijkstraPath(p: SearchParams): Point[] | undefined {
  const { xs, ys, qs, qt, sSide, tSide, rects, stubs, walls, strictSolid, pad } = p;
  const w = xs.length;
  const h = ys.length;
  const sx = xs.findIndex((x) => Math.abs(x - qs.x) < EPS);
  const sy = ys.findIndex((y) => Math.abs(y - qs.y) < EPS);
  const tx = xs.findIndex((x) => Math.abs(x - qt.x) < EPS);
  const ty = ys.findIndex((y) => Math.abs(y - qt.y) < EPS);
  if (sx < 0 || sy < 0 || tx < 0 || ty < 0) return undefined;

  const dist = new Float64Array(w * h * DIR_COUNT).fill(Infinity);
  const prev = new Int32Array(w * h * DIR_COUNT).fill(-1);
  const heap: number[] = [];
  const start = (sy * w + sx) * DIR_COUNT + DIR_NONE;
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
    stubs,
    walls,
    strictSolid,
    pad,
    dist,
    prev,
    heap,
  };

  while (heap.length > 0) {
    const cur = heapPop(heap, dist);
    const d = AXIS_DIRS[cur % DIR_COUNT]!;
    const cell = (cur - d) / DIR_COUNT;
    const xi = cell % w;
    const yi = (cell - xi) / w;
    if (xi === tx && yi === ty) return tracePath(prev, cur, xs, ys, w);
    for (const step of STEP_DIRS) relaxStep(g, cur, xi, yi, d, step);
  }
  return undefined;
}

const isCollinear = (pp: Point, prev: Point, p: Point): boolean =>
  (Math.abs(pp.x - prev.x) < EPS && Math.abs(prev.x - p.x) < EPS) ||
  (Math.abs(pp.y - prev.y) < EPS && Math.abs(prev.y - p.y) < EPS);

function stepAxis(i: number, out: readonly Point[], sAxis: 'h' | 'v'): 'h' | 'v' {
  if (i === 0) return sAxis;
  return Math.abs(out[i]!.y - out[i - 1]!.y) < EPS ? 'h' : 'v';
}

function simplify(pts: readonly Point[], sSide: Side): RoutePoint[] {
  const out: Point[] = [];
  for (const p of pts) {
    const prev = out.at(-1);
    if (prev && Math.hypot(p.x - prev.x, p.y - prev.y) < EPS) continue;
    const pp = out.at(-2);
    if (pp && prev && isCollinear(pp, prev, p)) out.pop();
    out.push(p);
  }
  const sAxis = OUTWARD[sSide].x !== 0 ? 'h' : 'v';
  return out.map((p, i) => ({ x: p.x, y: p.y, axis: stepAxis(i, out, sAxis) }));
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
  readonly walls: WallSet;
}

function routeOne(req: RouteRequest): RoutePoint[] {
  const { ps, sSide, sBox, sLane, pt, tSide, tBox, tLane, rects, walls } = req;
  const qs = stepOut(
    ps,
    sSide,
    safeStub(ps, sSide, sBox, DEFAULT_STUB + sLane * LANE_STEP, rects, walls.solid)
  );
  const qt = stepOut(
    pt,
    tSide,
    safeStub(pt, tSide, tBox, DEFAULT_STUB + tLane * LANE_STEP, rects, walls.solid)
  );
  const { xs, ys } = buildCoords(qs, qt, rects, walls);
  const stubs = [stubSeg(ps, qs), stubSeg(pt, qt)];
  const search: SearchParams = {
    xs,
    ys,
    qs,
    qt,
    sSide,
    tSide,
    rects,
    stubs,
    walls,
    strictSolid: true,
    pad: 2,
  };
  const path = dijkstraPath(search) ??
    dijkstraPath({ ...search, pad: 0.5 }) ??
    dijkstraPath({ ...search, pad: 0.5, strictSolid: false }) ?? [qs, qt];
  return simplify([ps, ...path, pt], sSide);
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const emptyBounds = (): Bounds => ({
  minX: Infinity,
  minY: Infinity,
  maxX: -Infinity,
  maxY: -Infinity,
});

function expandPoint(b: Bounds, x: number, y: number): void {
  b.minX = Math.min(b.minX, x);
  b.maxX = Math.max(b.maxX, x);
  b.minY = Math.min(b.minY, y);
  b.maxY = Math.max(b.maxY, y);
}

function contentBounds(model: LayoutModel): Bounds {
  const b = emptyBounds();
  for (const n of model.nodes.values()) {
    expandPoint(b, n.x - n.width / 2, n.y - n.height / 2);
    expandPoint(b, n.x + n.width / 2, n.y + n.height / 2);
  }
  for (const e of model.edges.values()) {
    for (const p of e.points) expandPoint(b, p.x, p.y);
  }
  return b;
}

function shiftModel(
  model: LayoutModel,
  dx: number,
  dy: number,
  width: number,
  height: number
): LayoutModel {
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

function growBounds(model: LayoutModel, padding: number): LayoutModel {
  const b = contentBounds(model);
  if (!Number.isFinite(b.minX)) return model;
  const dx = Math.max(0, padding - b.minX);
  const dy = Math.max(0, padding - b.minY);
  const width = Math.max(model.width + dx, b.maxX + dx + padding);
  const height = Math.max(model.height + dy, b.maxY + dy + padding);
  if (dx === 0 && dy === 0 && width === model.width && height === model.height) return model;
  return shiftModel(model, dx, dy, width, height);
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

interface PreparedSpec extends PortSpec {
  readonly spec: AliasEdgeSpec;
  readonly sSide: Side;
  readonly ps: Point;
}

function prepareSpecs(model: LayoutModel, specs: readonly AliasEdgeSpec[]): PreparedSpec[] {
  const prepared: PreparedSpec[] = [];
  for (const spec of specs) {
    const sNode = model.nodes.get(spec.source);
    const tNode = model.nodes.get(spec.target);
    if (!sNode || !tNode) continue;
    const sSide = facingSide(spec, model);
    const ps = portPoint(sNode, sSide, spec.sourceOffset);
    const horiz = spec.targetSide === 'top' || spec.targetSide === 'bottom';
    prepared.push({
      id: spec.id,
      target: spec.target,
      targetSide: spec.targetSide,
      targetOffset: spec.targetOffset,
      spec,
      tNode,
      sSide,
      ps,
      sourceCross: horiz ? ps.x : ps.y,
    });
  }
  return prepared;
}

function routePending(
  toRoute: readonly PendingRoute[],
  rects: readonly BoxRect[],
  walls: WallSet,
  edges: Map<string, LayoutModelEdge>
): void {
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
    addWalls(points, walls.alias);
    edges.set(item.spec.id, {
      points,
      ports: { source: item.sSide, target: item.spec.targetSide },
    });
  }
}

/**
 * Ensures every alias edge connects its exact source row port (`ports.source`) and a distinct
 * target box port (`ports.target`) with an orthogonal route clear of all boxes and never sharing
 * a lane with a differently-patterned solid tree edge.
 */
export function routeAliases(
  model: LayoutModel,
  specs: readonly AliasEdgeSpec[],
  padding: number
): LayoutModel {
  if (specs.length === 0) return model;
  const rects = [...model.nodes.entries()].map(([id, n]) => rectOf(id, n));
  const aliasIds = new Set(specs.map((s) => s.id));
  const walls: WallSet = { solid: [], alias: [] };
  const solid = walls.solid as WallSeg[];
  for (const [id, e] of model.edges) {
    if (!aliasIds.has(id)) addWalls(e.points, solid);
  }

  const prepared = prepareSpecs(model, specs);
  const targetOffsets = assignTargetOffsets(prepared, model, aliasIds);
  const edges = new Map<string, LayoutModelEdge>(model.edges);
  const toRoute: PendingRoute[] = [];
  for (const item of prepared) {
    const { spec, tNode, sSide, ps } = item;
    const pt = portPoint(tNode, spec.targetSide, targetOffsets.get(spec.id) ?? spec.targetOffset);
    const placed = edges.get(spec.id);
    if (isValidExisting(placed, spec, { sSide, ps, pt }, rects, walls)) {
      addWalls(placed!.points, walls.alias);
      continue;
    }
    toRoute.push({ spec, sSide, ps, pt });
  }

  routePending(toRoute, rects, walls, edges);
  return growBounds({ ...model, edges }, padding);
}
