import type { Point } from '../../types.ts';
import type { Edge } from '../layoutData.ts';
import { dedupeConsecutivePoints, simplifyPolyline } from './geometry.ts';

const EPS = 1e-3;

/** Whether the route goes from `a` to `b` and turns straight back along the same line to `c`. */
function isSpike(a: Point, b: Point, c: Point): boolean {
  const first = { x: b.x - a.x, y: b.y - a.y };
  const second = { x: c.x - b.x, y: c.y - b.y };
  const shorter = Math.min(Math.hypot(first.x, first.y), Math.hypot(second.x, second.y));
  // The cross product over the shorter leg is how far the end of the longer one lies off its line,
  // the same whichever way the route is read.
  return (
    shorter > 0 &&
    Math.abs(first.x * second.y - first.y * second.x) / shorter < EPS &&
    first.x * second.x + first.y * second.y < 0
  );
}

/** Cuts spikes from an already-deduped route, simplifying collinear leftovers only when a cut ran. */
function cutSpikes(given: Point[]): Point[] {
  let points = given;
  let at = spikeAt(points);
  while (at >= 0) {
    points = dedupeConsecutivePoints(points.filter((_, i) => i !== at));
    at = spikeAt(points);
  }
  // A cut can leave a point in the middle of a straight leg; later passes expect none.
  return points === given ? points : simplifyPolyline(points);
}

/** The route without the points where it runs out along a line and straight back on it. */
export function withoutSpikes(route: Point[]): Point[] {
  return cutSpikes(dedupeConsecutivePoints(route));
}

/** The index of the first point where the route doubles back on itself, or -1. */
function spikeAt(points: Point[]): number {
  return points.findIndex(
    (point, i) => i > 0 && i < points.length - 1 && isSpike(points[i - 1]!, point, points[i + 1]!)
  );
}

/** Cuts the spikes out of every route, returning whether any route changed. */
export function collapseRouteSpikes(edges: Edge[]): boolean {
  let changed = false;
  for (const edge of edges) {
    const points = edge.points;
    if (edge.isLayoutOnly || !points || points.length < 3) {
      continue;
    }
    const given = dedupeConsecutivePoints(points);
    const collapsed = cutSpikes(given);
    // A route that only goes out and back would be left with one point, which is no route.
    if (collapsed.length >= 2 && collapsed !== given) {
      edge.points = collapsed;
      changed = true;
    }
  }
  return changed;
}
