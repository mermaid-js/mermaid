/** Local geometric routing for flat flowchart gestures, in SVG user units. */
export interface Point {
  x: number;
  y: number;
}
export interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}

export const add = (p: Point, q: Point): Point => ({ x: p.x + q.x, y: p.y + q.y });
export const sub = (p: Point, q: Point): Point => ({ x: p.x - q.x, y: p.y - q.y });
export const scale = (p: Point, s: number): Point => ({ x: p.x * s, y: p.y * s });
export const dist = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);
const len = (p: Point, q: Point) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
const fmt = (p: Point) => p.x.toFixed(3) + ',' + p.y.toFixed(3);
export const offsetBox = (r: Box, d: Point, pad = 0): Box => ({
  l: r.l + d.x - pad,
  r: r.r + d.x + pad,
  t: r.t + d.y - pad,
  b: r.b + d.y + pad,
});
export const overlap = (a: Box, b: Box): boolean =>
  a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const inside = (p: Point, r: Box) => p.x > r.l && p.x < r.r && p.y > r.t && p.y < r.b;
export const intersect = (p: Point, q: Point, r: Box): boolean =>
  p.x === q.x
    ? p.x > r.l && p.x < r.r && Math.min(p.y, q.y) < r.b && Math.max(p.y, q.y) > r.t
    : p.y > r.t && p.y < r.b && Math.min(p.x, q.x) < r.r && Math.max(p.x, q.x) > r.l;
export function axis(p: Point): Point | null {
  if (Math.abs(p.x) > 0.01 && Math.abs(p.y) > 0.01) return null;
  if (Math.abs(p.x) > 0.01) return { x: Math.sign(p.x), y: 0 };
  if (Math.abs(p.y) > 0.01) return { x: 0, y: Math.sign(p.y) };
  return null;
}
// Rectilinear visibility grid: original port stubs, rectangle boundaries,
// shortest Manhattan route with a small bend penalty. All in SVG user units.
export function route(
  a: Point,
  b: Point,
  obstacles: Box[],
  startDir: number,
  endDir: number,
  view: Box
): Point[] | null {
  const xs = [...new Set([a.x, b.x, ...obstacles.flatMap((r) => [r.l, r.r])])]
    .filter((x) => x >= view.l && x <= view.r)
    .sort((x, y) => x - y);
  const ys = [...new Set([a.y, b.y, ...obstacles.flatMap((r) => [r.t, r.b])])]
    .filter((y) => y >= view.t && y <= view.b)
    .sort((x, y) => x - y);
  const w = xs.length;
  const index = (p: Point): number => {
    const x = xs.indexOf(p.x);
    const y = ys.indexOf(p.y);
    return x < 0 || y < 0 ? -1 : y * w + x;
  };
  const source = index(a);
  const finish = index(b);
  if (source < 0 || finish < 0 || obstacles.some((r) => inside(a, r) || inside(b, r))) return null;
  return searchGrid(xs, ys, obstacles, source * 4 + startDir, finish * 4, endDir);
}

const directions = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;
type Step = [key: number, cost: number];

function gridSteps(xs: number[], ys: number[], obstacles: Box[], key: number): Step[] {
  const w = xs.length;
  const cell = Math.floor(key / 4);
  const x = cell % w;
  const y = Math.floor(cell / w);
  const direction = key % 4;
  const p = { x: xs[x]!, y: ys[y]! };
  const steps: Step[] = [];
  for (const [nd, [dx, dy]] of directions.entries()) {
    if (nd === (direction + 2) % 4) continue;
    const nx = x + dx;
    const ny = y + dy;
    const qx = xs[nx];
    const qy = ys[ny];
    if (qx === undefined || qy === undefined) continue;
    const q = { x: qx, y: qy };
    if (obstacles.some((r) => intersect(p, q, r))) continue;
    steps.push([(ny * w + nx) * 4 + nd, len(p, q) + (direction === nd ? 0 : 15)]);
  }
  return steps;
}

function searchGrid(
  xs: number[],
  ys: number[],
  obstacles: Box[],
  start: number,
  target: number,
  endDir: number
): Point[] | null {
  const w = xs.length;
  const from = new Map<number, number>(),
    best = new Map([[start, 0]]),
    todo: [number, number][] = [[0, start]];
  function pos(k: number) {
    const i = Math.floor(k / 4);
    return { x: xs[i % w]!, y: ys[Math.floor(i / w)]! };
  }
  while (todo.length) {
    todo.sort((p, q) => q[0] - p[0]);
    const [cost, key] = todo.pop()!;
    if (cost !== best.get(key)) continue;
    if (Math.floor(key / 4) * 4 === target && ((key % 4) + 2) % 4 !== endDir) {
      const out = [];
      for (let k: number | undefined = key; k !== undefined; k = from.get(k)) out.push(pos(k));
      return out.reverse();
    }
    for (const [nk, stepCost] of gridSteps(xs, ys, obstacles, key)) {
      const nc = cost + stepCost;
      if (nc >= (best.get(nk) ?? Infinity)) continue;
      best.set(nk, nc);
      from.set(nk, key);
      todo.push([nc, nk]);
    }
  }
  return null;
}
export function dirIndex(p: Point): number {
  if (p.x === 1) return 0;
  if (p.y === 1) return 1;
  return p.x === -1 ? 2 : 3;
}
function simplify(points: Point[]) {
  const out: Point[] = [];
  for (const p of points) {
    const q = out.at(-1),
      r = out.at(-2);
    if (q && dist(q, p) < 1e-6) continue;
    if (r && q && ((r.x === q.x && q.x === p.x) || (r.y === q.y && q.y === p.y))) out.pop();
    out.push(p);
  }
  return out;
}
export function rounded(points: Point[]): string {
  const ps = simplify(points);
  let d = 'M' + fmt(ps[0]!);
  for (let i = 1; i < ps.length - 1; i++) {
    const a = ps[i - 1]!,
      b = ps[i]!,
      c = ps[i + 1]!,
      ab = dist(a, b),
      bc = dist(b, c),
      r = Math.min(5, ab / 2, bc / 2);
    d +=
      'L' +
      fmt(add(b, scale(sub(a, b), r / ab))) +
      'Q' +
      fmt(b) +
      ' ' +
      fmt(add(b, scale(sub(c, b), r / bc)));
  }
  return d + 'L' + fmt(ps.at(-1)!);
}
