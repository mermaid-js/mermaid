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
// Hanan-style visibility grid: original port stubs, rectangle boundaries,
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
  const w = xs.length,
    h = ys.length,
    sx = xs.indexOf(a.x),
    sy = ys.indexOf(a.y),
    tx = xs.indexOf(b.x),
    ty = ys.indexOf(b.y);
  if (sx < 0 || sy < 0 || tx < 0 || ty < 0 || obstacles.some((r) => inside(a, r) || inside(b, r)))
    return null;
  const start = (sy * w + sx) * 4 + startDir,
    target = (ty * w + tx) * 4;
  const from = new Map<number, number>(),
    best = new Map([[start, 0]]),
    todo: [number, number][] = [[0, start]];
  const dirs = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ] as const;
  function pos(k: number) {
    const i = Math.floor(k / 4);
    return { x: xs[i % w]!, y: ys[Math.floor(i / w)]! };
  }
  while (todo.length) {
    todo.sort((p, q) => q[0] - p[0]);
    const [cost, key] = todo.pop()!;
    if (cost !== best.get(key)) continue;
    const d = key % 4,
      i = Math.floor(key / 4),
      x = i % w,
      y = Math.floor(i / w);
    if (i * 4 === target && (d + 2) % 4 !== endDir) {
      const out = [];
      for (let k: number | undefined = key; k !== undefined; k = from.get(k)) out.push(pos(k));
      return out.reverse();
    }
    for (let nd = 0; nd < 4; nd++) {
      if (nd === (d + 2) % 4) continue; // no doubling back into a port/stub
      const [dx, dy] = dirs[nd]!;
      const nx = x + dx,
        ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const p = { x: xs[x]!, y: ys[y]! },
        q = { x: xs[nx]!, y: ys[ny]! };
      if (obstacles.some((r) => intersect(p, q, r))) continue;
      const nk = (ny * w + nx) * 4 + nd,
        nc = cost + len(p, q) + (d !== nd ? 15 : 0);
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
