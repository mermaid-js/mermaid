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
