// A pass over the pixel model, after the routes are final (D850, #675). A group's title sits in
// its top (or bottom, with `titlePosition`) padding (`groupModels`), where routes entering or
// leaving the group there can run. A title that a route runs through moves along its band to the
// nearest place `endLabelAcross` clear of every route, inside the group's side padding; on a tie
// the left side wins. When no such place exists, falls back to the uncrossed place with the most
// clearance (D917, #9127). A title no route runs through, or one with no such place, stays. Routes
// and sizes do not change. On the grid `placeTitles` does this.
import type { LayoutGraph, LayoutModel, Point } from '../types.ts';
import { pxProfile } from '../units.ts';

// The slack `titleCrossings` allows: a centre this close past a route counts as uncrossed.
const SLACK = 0.5;

export function clearTitles(graph: LayoutGraph, model: LayoutModel): LayoutModel {
  const gap = (graph.metrics ?? pxProfile.engine).endLabelAcross;
  let cut: Piece[] | undefined;
  for (const g of graph.groups) {
    const box = model.groups.get(g.id)!;
    const size = g.title;
    if (!size || size.width <= 2 * SLACK || size.height <= 2 * SLACK) continue;
    const { x, y } = box.title;
    const half = size.width / 2;
    const taken = spans((cut ??= pieces(model)), y, size.height / 2, gap + half);
    // Covered, `d` inside a span's ends: d = gap + SLACK matches `titleCrossings` slack.
    const hit = (c: number, d: number): boolean =>
      taken.some(([lo, hi]) => c > lo + d && c < hi - d);
    if (!hit(x, gap + SLACK)) continue;
    const room = box.width / 2 - Math.max(g.padding.left, g.padding.right) - half;
    if (room < 0) continue;
    // The nearest end of a span that no span covers, left side on a tie.
    const fits = taken.flat().filter((c) => Math.abs(c - box.x) <= room && !hit(c, 0));
    if (fits.length > 0) {
      box.title.x = fits.sort((a, b) => Math.abs(a - x) - Math.abs(b - x) || a - b)[0]!;
      continue;
    }
    box.title.x = bestClearanceX(taken, gap, box.x - room, box.x + room, x);
  }
  return model;
}

// D917: fall back to the uncrossed centre with the most clearance inside padding bounds. Shrinking
// each span by `gap` gives the obstacle stretch `[a + gap, b - gap]`; sweeping in start order puts
// a candidate at the midpoint of every gap (or touching point) between merged obstacles, plus the
// padding bounds `lo` and `hi`.
function bestClearanceX(
  taken: (readonly [number, number])[],
  gap: number,
  lo: number,
  hi: number,
  x: number
): number {
  taken.sort((a, b) => a[0] - b[0]);
  let bestX = x;
  let bestClr = -Infinity;
  const pick = (c: number, clr: number): void => {
    if (
      clr >= -SLACK &&
      (bestClr - clr || Math.abs(c - x) - Math.abs(bestX - x) || c - bestX) < 0
    ) {
      bestClr = clr;
      bestX = c;
    }
  };
  const boundClr = (c: number): number => {
    let min = Infinity;
    for (const [a, b] of taken) min = Math.min(min, Math.max(a + gap - c, c - b + gap));
    return min;
  };
  pick(lo, boundClr(lo));
  pick(hi, boundClr(hi));
  let reach = taken[0]![1] - gap;
  for (let i = 1; i < taken.length; i++) {
    const [a, b] = taken[i]!;
    const start = a + gap;
    const mid = (reach + start) / 2;
    if (mid > lo && mid < hi) pick(mid, (start - reach) / 2);
    reach = Math.max(reach, b - gap);
  }
  return bestX;
}

// The routes in pieces of at most 32 segments (the next piece starts where one ends), each with
// the top and bottom of its points, so a title passes over a piece that misses its band at once:
// reading every segment, 1,000 nested titles over 40 routes of 2,000 points took a third of a
// second.
type Piece = [points: readonly Point[], top: number, bottom: number];

function pieces(model: LayoutModel): Piece[] {
  const cut: Piece[] = [];
  for (const { points } of model.edges.values())
    for (let s = 1; s < points.length; s += 32) {
      const p = points.slice(s - 1, s + 32);
      let t = Infinity,
        b = -t;
      for (const { y } of p) {
        t = Math.min(t, y);
        b = Math.max(b, y);
      }
      cut.push([p, t, b]);
    }
  return cut;
}

// The open spans of title centres that would put a title, `reach` wide either side of its
// centre, over a route segment that runs in the band `half` above and below `y`, in route order.
// A piece that misses the band has no segment in it. The band shrinks by SLACK at each side,
// as the title box `titleCrossings` tests does, so a route in that outer sliver is no obstacle.
function spans(
  cut: Piece[],
  y: number,
  half: number,
  reach: number
): (readonly [number, number])[] {
  const out: (readonly [number, number])[] = [];
  const band = (lo: number, hi: number): boolean => lo < y + half - SLACK && hi > y - half + SLACK;
  for (const [p, top, bottom] of cut) {
    if (!band(top, bottom)) continue;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1]!;
      const b = p[i]!;
      if (band(Math.min(a.y, b.y), Math.max(a.y, b.y)))
        out.push([Math.min(a.x, b.x) - reach, Math.max(a.x, b.x) + reach]);
    }
  }
  return out;
}
