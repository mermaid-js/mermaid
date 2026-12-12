// A pass over the pixel model, after the routes are final (D850, #675). A group's title sits in
// its top (or bottom, with `titlePosition`) padding (`groupModels`), where routes entering or
// leaving the group there can run. A title that a route runs through moves along its band to the
// nearest place `endLabelAcross` clear of every route, inside the group's side padding; on a tie
// the left side wins. When no such place exists, falls back to the uncrossed place with the most
// clearance (#9127). A title no route runs through, or one with no such place, stays. Routes and
// sizes do not change. On the grid `placeTitles` does this.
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
    if (!size) continue;
    const { x, y } = box.title;
    const half = size.width / 2;
    const taken = spans((cut ??= pieces(model)), y, size.height / 2, gap + half);
    // Covered, `d` inside a span's ends: d = gap where a route runs through the title itself.
    const hit = (c: number, d: number): boolean =>
      taken.some(([lo, hi]) => c > lo + d && c < hi - d);
    // Only a crossed title looks for a place: that checks every span end against every span.
    if (!hit(x, gap)) continue;
    const room = box.width / 2 - Math.max(g.padding.left, g.padding.right) - half;
    // #9127: guard tight-group where padding exceeds half-width minus title half
    if (room < 0) continue;
    // The gap between a title centre and the nearest span, negative inside one.
    const clearance = (c: number): number => {
      let min = Infinity;
      for (const [spanLo, spanHi] of taken) {
        let d: number;
        if (c < spanLo) d = spanLo - c + gap;
        else if (c > spanHi) d = c - spanHi + gap;
        else d = gap - Math.min(c - spanLo, spanHi - c);
        if (d < min) min = d;
      }
      return min;
    };
    // titleCrossings allows 0.5px SLACK, so a title already within that tolerance is not moved
    // at all, by either branch (#9127).
    if (clearance(x) >= -SLACK) continue;
    // The nearest end of a span that no span covers, left side on a tie.
    const fits = taken.flat().filter((c) => Math.abs(c - box.x) <= room && !hit(c, 0));
    if (fits.length > 0) {
      box.title.x = fits.sort((a, b) => Math.abs(a - x) - Math.abs(b - x) || a - b)[0]!;
    } else {
      // #9127: fallback to the uncrossed position with the most clearance when no 6px-clear
      // place exists. The obstacles are the stretches of title centres whose title would
      // overlap a route: a span shrunk by `gap` at each end. Sweeping them in start order,
      // keeping the running furthest end, puts a candidate at the middle of every gap
      // between merged obstacles, and at the point where two obstacles merely touch. That
      // finds the single clear point that raw span ends and consecutive-pair midpoints miss,
      // and handles three or more overlapping spans in one pass.
      const lo = box.x - room;
      const hi = box.x + room;
      const candidates = [lo, hi];
      const obstacles = taken
        .map(([a, b]) => [a + gap, b - gap] as const)
        .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      // The first span's start passes below and adds `lo`, already a candidate; a duplicate
      // cannot win the `best` sort.
      let reach = -Infinity;
      for (const [start, end] of obstacles) {
        // A gap narrower than 2 * SLACK still counts: a centre there clears the routes by
        // clearance >= -SLACK, which titleCrossings already treats as uncrossed.
        if (start >= reach - 2 * SLACK)
          candidates.push(Math.max(lo, Math.min(hi, (reach + start) / 2)));
        reach = Math.max(reach, end);
      }
      // `taken` is non-empty: the hit test above proves the title's own centre is inside a span.
      // titleCrossings allows 0.5px SLACK, so accept clearance >= -0.5
      const best = candidates
        .map((c) => ({ c, clr: clearance(c) }))
        .filter(({ clr }) => clr >= -SLACK)
        .sort((a, b) => b.clr - a.clr || Math.abs(a.c - x) - Math.abs(b.c - x) || a.c - b.c)[0];
      // The guard above took only a title crossed past SLACK, so every accepted candidate is
      // better than where the title is.
      if (best) box.title.x = best.c;
    }
  }
  return model;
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
