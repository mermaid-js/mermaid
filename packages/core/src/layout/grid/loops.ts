/**
 * A `grid` self-loop (D877, mermaid-js/mermaid-v13#1651): out of one side of its box and back
 * into the same side. The shapes and their measures are those of v12's grid router by
 * timmy-wright (develop a9d92c6abe, `layout-algorithms/grid/routerCompatibility.ts`,
 * `routeSelfLoop` and `labelAwareSelfLoopCandidates`), written once for all four sides:
 *
 * - without a label, a U: its two ports `PORT_GAP` apart about the middle of the side, its far
 *   run `APPROACH + TRACK` out; each further loop on the side is wider and further out;
 * - with a label, the far run is long enough to carry the label and far enough out for the label
 *   to clear the box. Where the side is too short for ports that far apart, the loop keeps its
 *   ports and widens past the corners beyond `SHOULDER` (v12's "shoulder" route).
 */
import type { Point, Side, Size } from '../types.ts';
import type { Rect } from './edges.ts';

/** Between a loop's two ports (v12's `SELF_LOOP_PORT_GAP`). */
const PORT_GAP = 18;
/** How far a loop runs before it may turn (v12's `SELF_LOOP_APPROACH`). */
const APPROACH = 14;
/** Between the far runs of loops on one side (v12's `SELF_LOOP_TRACK_GAP`). */
const TRACK = 18;
/** How much further apart each further loop's ports are, per end (v12's `SELF_LOOP_PORT_OFFSET_STEP`). */
const STEP = 4;
/** How far a loop's ports keep from the corners (v12's `SELF_LOOP_CORNER_CLEARANCE`). */
const CORNER = 4;
/** Where a loop too wide for its side turns outwards (v12's `TERMINAL_APPROACH_PX`). */
const SHOULDER = 20;
/** Between a label and the box (v12's `GRID_LABEL_CLEARANCE`), and what a label needs beyond its length. */
const CLEAR = 6;
const MARGIN = 2;

export interface Loop {
  /** Flat `[x, y, …]`. */
  points: number[];
  /** Where the label goes: the middle of the far run. */
  label: Point;
  /** What the loop and its label cover. */
  bounds: Rect;
}

/**
 * The `index`-th loop on `side` of box `b`, made to carry a label of size `label` when it is
 * given one. It is about the middle of the side, or about `at` (x on top and bottom, y on left
 * and right); `tight` halves how far out it runs, for a side with a box close by.
 */
export function loopOn(
  b: Rect,
  side: Side,
  index: number,
  label?: Size,
  at?: number,
  tight = false
): Loop {
  const upright = side === 'left' || side === 'right';
  const [lo, hi] = upright ? [b.y0, b.y1] : [b.x0, b.x1];
  const mid = at ?? (lo + hi) / 2;
  // A label's length along the far run, and its depth across it.
  const size = label ?? { width: 0, height: 0 };
  const [along, across] = upright ? [size.height, size.width] : [size.width, size.height];
  const half = Math.min(PORT_GAP / 2 + index * STEP, mid - lo, hi - mid);
  const wide = label ? Math.max(half, (along + 2 * CLEAR + MARGIN) / 2) : half;
  let depth = (APPROACH + (index + 1) * TRACK) / (tight ? 2 : 1);
  if (label) depth = Math.max(depth, across / 2 + CLEAR);
  // `[along the side, out of it]` for each point.
  let local: [number, number][];
  if (wide <= half || mid - wide - lo >= CORNER) {
    local = [
      [mid - wide, 0],
      [mid - wide, depth],
      [mid + wide, depth],
      [mid + wide, 0],
    ];
  } else {
    depth = Math.max(depth, SHOULDER + across / 2 + CLEAR);
    local = [
      [mid - half, 0],
      [mid - half, SHOULDER],
      [mid - wide, SHOULDER],
      [mid - wide, depth],
      [mid + wide, depth],
      [mid + wide, SHOULDER],
      [mid + half, SHOULDER],
      [mid + half, 0],
    ];
  }
  const sign = side === 'left' || side === 'top' ? -1 : 1;
  const edge = { left: b.x0, right: b.x1, top: b.y0, bottom: b.y1 }[side];
  const world = (u: number, out: number): Point =>
    upright ? { x: edge + sign * out, y: u } : { x: u, y: edge + sign * out };
  const points = local.flatMap(([u, out]) => {
    const p = world(u, out);
    return [p.x, p.y];
  });
  const far = world(mid, depth + across / 2);
  const reach = Math.max(wide, along / 2);
  const corners = [world(mid - reach, 0), world(mid + reach, 0), far];
  return {
    points,
    label: world(mid, depth),
    bounds: {
      x0: Math.min(...corners.map((p) => p.x)),
      y0: Math.min(...corners.map((p) => p.y)),
      x1: Math.max(...corners.map((p) => p.x)),
      y1: Math.max(...corners.map((p) => p.y)),
    },
  };
}
