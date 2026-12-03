/**
 * Where a `grid` route may leave or reach a box (D877, mermaid-js/mermaid-v13#1651): on any of
 * its four sides, at any lattice line that crosses the side clear of its corners. Each place has
 * a price, so the search picks the side: the further from where the edge wants to be, the
 * dearer; dearer still next to a port another edge has taken, and under a group's title.
 *
 * The rules are those of v12's router by timmy-wright (develop a9d92c6abe,
 * `layout-algorithms/grid/routerPlanning.ts`): 6 px off the corners, parallel edges 8 px apart,
 * other edges 24 px apart where the side has the room, and no port on a group's title.
 */
import type { Side } from '../types.ts';
import type { Rect } from './edges.ts';
import { lowerBound, type Lattice } from './lattice.ts';
import { APART, CORNER, SLOT } from './lines.ts';
import type { Port } from './search.ts';

/** What a port pays for, in px of route length. */
const PRICE = {
  /** Per px from where the edge wants its port. */
  off: 0.5,
  /** Less than `APART` from a port of another edge, or less than a slot from a parallel edge's. */
  near: 60,
  /** On a port another edge has taken. */
  taken: 300,
  /** Under or over a group's title. */
  title: 200,
} as const;

/** A port an edge has taken on a box. */
export interface Taken {
  side: Side;
  /** Where on the side: x on top and bottom, y on left and right. */
  at: number;
  /** The two boxes the edge joins, so parallel edges know each other. */
  pair: string;
}

/** One end of an edge. */
export interface End {
  box: Rect;
  /** The route runs inside the box: the box is a group around the other end. */
  inside: boolean;
  /** Where the edge wants its port: `x` on the top and bottom sides, `y` on the left and right. */
  want: { x: number; y: number };
  pair: string;
  taken: readonly Taken[];
  /** The box's title, when it is a group with one. */
  title?: Rect;
}

/** The four sides in the order ports are listed, with the direction that leaves each. */
export const SIDES: readonly Side[] = ['right', 'bottom', 'left', 'top'];

function crowding(end: End, side: Side, at: number): number {
  let cost = 0;
  for (const t of end.taken) {
    if (t.side !== side) continue;
    const d = Math.abs(t.at - at);
    if (d < 0.5) cost = Math.max(cost, PRICE.taken);
    else if (d < (t.pair === end.pair ? SLOT : APART) - 0.5) cost = Math.max(cost, PRICE.near);
  }
  return cost;
}

/** Whether a port at `at` on `side` of a group points at its title. */
function atTitle(end: End, side: Side, at: number): boolean {
  const t = end.title;
  if (!t || side === 'left' || side === 'right') return false;
  const low = t.y0 - end.box.y0 > end.box.y1 - t.y1;
  return (side === 'bottom') === low && at >= t.x0 - CORNER && at <= t.x1 + CORNER;
}

/**
 * The ports of `end`: `leaving` for the source, whose ports point away from the box (into it for
 * an `inside` end), else for the target, whose ports point the way the route arrives.
 */
export function portsOf(l: Lattice, end: End, leaving: boolean): Port[] {
  // The route runs out of the box at its source and into it at its target, or the other way
  // round where it runs inside the box.
  return SIDES.flatMap((side, outward) =>
    sidePorts(l, end, side, leaving !== end.inside ? outward : outward ^ 2)
  );
}

/** One side of a box on the lattice. */
interface SideLine {
  /** The lattice lines that cross the side, and the stretch of them the side spans. */
  lines: Float64Array;
  lo: number;
  hi: number;
  /** A crossing on the side is `base + k * stride` for the crossing line `k`. */
  base: number;
  stride: number;
}

function sideLine(l: Lattice, b: Rect, side: Side): SideLine {
  if (side === 'left' || side === 'right') {
    const base = lowerBound(l.xs, side === 'left' ? b.x0 : b.x1);
    return { lines: l.ys, lo: b.y0, hi: b.y1, base, stride: l.nx };
  }
  const base = lowerBound(l.ys, side === 'top' ? b.y0 : b.y1) * l.nx;
  return { lines: l.xs, lo: b.x0, hi: b.x1, base, stride: 1 };
}

/** The ports on one `side` of `end`, for a route that runs in direction `dir` there. */
function sidePorts(l: Lattice, end: End, side: Side, dir: number): Port[] {
  const out: Port[] = [];
  const { lines, lo, hi, base, stride } = sideLine(l, end.box, side);
  const clear = Math.min(CORNER, (hi - lo) / 2);
  const want = stride === 1 ? end.want.x : end.want.y;
  for (let k = lowerBound(lines, lo + clear - 1e-9); k < lines.length; k++) {
    const at = lines[k]!;
    if (at > hi - clear + 1e-9) break;
    const title = atTitle(end, side, at) ? PRICE.title : 0;
    const cost = PRICE.off * Math.abs(at - want) + crowding(end, side, at) + title;
    out.push({ at: base + k * stride, dir, cost });
  }
  return out;
}

/** The side of `end`'s box that a route running in direction `dir` there leaves or reaches. */
export function sideOf(end: End, dir: number, leaving: boolean): Side {
  return SIDES[leaving !== end.inside ? dir : dir ^ 2]!;
}
