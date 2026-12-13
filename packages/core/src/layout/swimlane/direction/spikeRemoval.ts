import type { Point } from '../../types.ts';
import type { Edge } from '../layoutData.ts';
import { dedupeConsecutivePoints } from './geometry.ts';

const EPS = 1e-3;

/** Whether the route goes from `a` to `b` and turns straight back along the same line to `c`. */
function isSpike(a: Point, b: Point, c: Point): boolean {
  const first = { x: b.x - a.x, y: b.y - a.y };
  const second = { x: c.x - b.x, y: c.y - b.y };
  const firstLength = Math.hypot(first.x, first.y);
  // The cross product over the first leg is how far `c` lies from the line through `a` and `b`.
  return (
    firstLength > 0 &&
    Math.abs(first.x * second.y - first.y * second.x) / firstLength < EPS &&
    first.x * second.x + first.y * second.y < 0
  );
}

/** The route without the points where it runs out along a line and straight back on it. */
export function withoutSpikes(route: Point[]): Point[] {
  let points = dedupeConsecutivePoints(route);
  let at = spikeAt(points);
  while (at >= 0) {
    points = dedupeConsecutivePoints(points.filter((_, i) => i !== at));
    at = spikeAt(points);
  }
  return points;
}

/** The index of the first point where the route doubles back on itself, or -1. */
function spikeAt(points: Point[]): number {
  return points.findIndex(
    (point, i) => i > 0 && i < points.length - 1 && isSpike(points[i - 1]!, point, points[i + 1]!)
  );
}

/** Cuts the spikes out of every route, as other passes can leave one where they reroute. */
export function collapseRouteSpikes(edges: Edge[]): void {
  for (const edge of edges) {
    const points = edge.points;
    if (edge.isLayoutOnly || !points || points.length < 3) {
      continue;
    }
    const collapsed = withoutSpikes(points);
    if (collapsed.length !== dedupeConsecutivePoints(points).length) {
      edge.points = collapsed;
    }
  }
}
