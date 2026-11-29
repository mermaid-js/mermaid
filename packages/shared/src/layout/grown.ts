/**
 * `@mermaid-js/shared/layout/grown`: a node drawn in a layout box that is larger than the node
 * was measured (D785). TALA grows a node whose sides are too short for the edges that meet it
 * and ends its routes on the box it grew, so a diagram draws the node at the box's size, with
 * its content kept at its measured size in the middle. No other layout reports such a box, so a
 * node of any other layout is drawn as before.
 */
import type { Size } from '@mermaid-js/core/layout';

/** How much larger than measured a box must be to count as grown, so that rounding is not. */
const EPSILON = 0.01;

/** A node as drawn: its frame's size, and where its measured content starts inside the frame. */
export interface GrownBox {
  /** The frame's size: the box's where it is larger than measured, else the measured size. */
  readonly width: number;
  readonly height: number;
  /** The content's offset from the frame's top-left corner (0 when the box was not grown). */
  readonly dx: number;
  readonly dy: number;
}

/**
 * The size the node is drawn at in `box`, a layout's box for a node `measured` in size. A box
 * that is no larger than measured on an axis leaves that axis alone.
 */
export function grownBox(measured: Size, box: Size | undefined): GrownBox {
  const width = box && box.width > measured.width + EPSILON ? box.width : measured.width;
  const height = box && box.height > measured.height + EPSILON ? box.height : measured.height;
  return { width, height, dx: (width - measured.width) / 2, dy: (height - measured.height) / 2 };
}

/**
 * The fraction of the way from `p` (about the node's centre, as a layout box's side) to the
 * centre at which the line first meets the outline `polygons` (flat coordinates about the
 * centre); 1 when it meets none (a shape that draws nothing: the end meets the centre).
 */
export function towardCentre(p: { x: number; y: number }, polygons: readonly number[][]): number {
  let best = 1;
  for (const c of polygons) {
    for (let i = 0; i < c.length; i += 2) {
      const j = (i + 2) % c.length;
      const [ax, ay, bx, by] = [c[i]!, c[i + 1]!, c[j]!, c[j + 1]!];
      // p + s (-p) = a + u (b - a), for s and u in [0, 1].
      const ex = bx - ax;
      const ey = by - ay;
      const den = -p.x * ey + p.y * ex;
      if (den === 0) continue;
      const s0 = ((ax - p.x) * ey - (ay - p.y) * ex) / den;
      const u = ((ax - p.x) * -p.y - (ay - p.y) * -p.x) / den;
      if (s0 >= 0 && s0 <= 1 && u >= 0 && u <= 1) best = Math.min(best, s0);
    }
  }
  return best;
}

/**
 * `p`, an end on the side of a box a layout grew, taken straight toward the node's centre to the
 * outline of the node as it is drawn (a symbol or a glyph of a fixed size): where TALA put the
 * end on the grown side, the drawing is not there (D785). `at` is the box's centre.
 */
export function endOnOutline<P extends { x: number; y: number }>(
  p: P,
  at: { x: number; y: number },
  polygons: readonly number[][]
): P {
  const local = { x: p.x - at.x, y: p.y - at.y };
  const s = towardCentre(local, polygons);
  return { ...p, x: p.x - s * local.x, y: p.y - s * local.y };
}

/** A `width` × `height` rectangle about the centre, as a polygon for {@link towardCentre}. */
export const rectPolygon = (width: number, height: number): number[][] => [
  [-width / 2, -height / 2, width / 2, -height / 2, width / 2, height / 2, -width / 2, height / 2],
];
