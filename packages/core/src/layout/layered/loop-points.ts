import type { RoutePoint } from '../types.ts';

// The route of a self-loop: out of a side at `at`, as far as `out`, and back, from `lo` to `hi`
// along that side. `below` is a loop out of the top or bottom side.
export function loopPoints(
  below: boolean,
  lo: number,
  hi: number,
  at: number,
  out: number
): RoutePoint[] {
  return below
    ? [
        { x: lo, y: at, axis: 'v' },
        { x: lo, y: out, axis: 'v' },
        { x: hi, y: out, axis: 'h' },
        { x: hi, y: at, axis: 'v' },
      ]
    : [
        { x: at, y: lo, axis: 'h' },
        { x: out, y: lo, axis: 'h' },
        { x: out, y: hi, axis: 'v' },
        { x: at, y: hi, axis: 'h' },
      ];
}
