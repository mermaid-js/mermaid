// Shared flow-direction descriptors and coordinate transforms for TB, BT, LR, and RL layouts.
import type { Dir, Point, RoutePoint, Side } from '@mermaid-js/core/layout';

/** Axis-aligned rectangle in layout coordinates. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Flow geometry for a canonical layout direction (`TB`, `BT`, `LR`, `RL`). */
export interface DirectionSpec {
  readonly horizontal: boolean;
  readonly axis: 'h' | 'v';
  readonly sign: 1 | -1;
  readonly fx: -1 | 0 | 1;
  readonly fy: -1 | 0 | 1;
  readonly exitPort: Side;
  readonly entryPort: Side;
}

const DIRECTION_SPECS: Readonly<Record<Dir, DirectionSpec>> = {
  TB: {
    horizontal: false,
    axis: 'v',
    sign: 1,
    fx: 0,
    fy: 1,
    exitPort: 'bottom',
    entryPort: 'top',
  },
  BT: {
    horizontal: false,
    axis: 'v',
    sign: -1,
    fx: 0,
    fy: -1,
    exitPort: 'top',
    entryPort: 'bottom',
  },
  LR: {
    horizontal: true,
    axis: 'h',
    sign: 1,
    fx: 1,
    fy: 0,
    exitPort: 'right',
    entryPort: 'left',
  },
  RL: {
    horizontal: true,
    axis: 'h',
    sign: -1,
    fx: -1,
    fy: 0,
    exitPort: 'left',
    entryPort: 'right',
  },
};

/** Returns the flow descriptor for `direction`. */
export const directionSpec = (direction: Dir): DirectionSpec => DIRECTION_SPECS[direction];

/** Maps canonical `(breadthCenter, depthCenter)` coordinates into diagram `(x, y)` space. */
export function toDiagramCoords(direction: Dir, breadthCenter: number, depthCenter: number): Point {
  const { horizontal, sign } = DIRECTION_SPECS[direction];
  return horizontal
    ? { x: sign * depthCenter, y: breadthCenter }
    : { x: breadthCenter, y: sign * depthCenter };
}

/** Returns the centre point on a box's exit or entry face for `direction`. */
export function portPointOnBox(box: Rect, direction: Dir, kind: 'exit' | 'entry'): RoutePoint {
  const { horizontal, axis, sign } = DIRECTION_SPECS[direction];
  const useMax = kind === 'exit' ? sign > 0 : sign < 0;
  if (horizontal) {
    return { x: useMax ? box.x1 : box.x0, y: (box.y0 + box.y1) / 2, axis };
  }
  return { x: (box.x0 + box.x1) / 2, y: useMax ? box.y1 : box.y0, axis };
}
