import { describe, expect, it } from 'vitest';
import type { Edge, Node } from '../layoutData.ts';
import { resolveRenderedOrthogonalCrossings } from '../direction/materializedGeometry.ts';
import { countOrthogonalBends, dedupeConsecutivePoints } from '../direction/geometry.ts';
import type { Point } from '../../types.ts';

/**
 * The crossing cleanup (`resolveRenderedOrthogonalCrossings`) replaces one edge's route when the
 * new one leaves fewer crossings, or as many with fewer bends on a route that is no longer (D919).
 * `wall` is an edge between no nodes, so the cleanup has no other route for it: every crossing
 * with it that stays is one the moved edge keeps.
 */

const SIZE = 40;
/** Where the wall stands: right of the left-hand node, so every route to the right crosses it. */
const WALL_X = 70;
/** Far above and below every route the cleanup can build. */
const WALL_REACH = 1000;
/** A wall ending here leaves the track above the nodes (y = -40) clear. */
const SHORT_WALL_TOP = -35;

const node = (id: string, x: number, y: number): Node => ({
  id,
  isGroup: false,
  x,
  y,
  width: SIZE,
  height: SIZE,
});

const path = (...coords: [number, number][]): Point[] => coords.map(([x, y]) => ({ x, y }));

const length = (points: Point[]): number =>
  points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.abs(p.x - points[i]!.x) + Math.abs(p.y - points[i]!.y), 0);

/** How often `route` crosses a wall that starts at `wallTop`. */
const crossings = (route: Point[], wallTop = -WALL_REACH): number =>
  route.slice(1).filter((q, i) => {
    const p = route[i]!;
    const spans = Math.min(p.x, q.x) < WALL_X && Math.max(p.x, q.x) > WALL_X;
    return p.y === q.y && p.y > wallTop && spans;
  }).length;

/** The route of the edge from `a` to `b` after the cleanup, given its route and the wall's top. */
function cleanedUp(nodes: Node[], route: Point[], wallTop = -WALL_REACH): Point[] {
  const edges: Edge[] = [
    { id: 'a-b', start: 'a', end: 'b', points: route },
    { id: 'wall', start: '', end: '', points: path([WALL_X, wallTop], [WALL_X, WALL_REACH]) },
  ];
  resolveRenderedOrthogonalCrossings(edges, new Map(nodes.map((n) => [n.id, n])));
  return dedupeConsecutivePoints(edges[0]!.points!);
}

/** `a` and `b` on one row with `c` between them, which the route from `a` to `b` steps over. */
const ROW = [node('a', 0, 0), node('c', 100, 0), node('b', 200, 0)];
const OVER_C = path([20, 0], [40, 0], [40, -30], [160, -30], [160, 0], [180, 0]);

describe('what the crossing cleanup takes in place of a route (D919)', () => {
  it('keeps a route when a route with fewer bends and as many crossings is longer', () => {
    expect(crossings(OVER_C)).toBe(1);
    expect(cleanedUp(ROW, OVER_C)).toEqual(OVER_C);
  });

  it('takes fewer bends on as many crossings when the route gets no longer', () => {
    const stairs = path([20, 0], [60, 0], [60, 100], [140, 100], [140, 200], [180, 200]);

    const after = cleanedUp([node('a', 0, 0), node('b', 200, 200)], stairs);

    expect([countOrthogonalBends(stairs), countOrthogonalBends(after)]).toEqual([4, 1]);
    expect([crossings(stairs), crossings(after)]).toEqual([1, 1]);
    expect(length(after)).toBe(length(stairs));
  });

  it('takes a longer route that has one crossing fewer', () => {
    const after = cleanedUp(ROW, OVER_C, SHORT_WALL_TOP);

    expect([crossings(OVER_C, SHORT_WALL_TOP), crossings(after, SHORT_WALL_TOP)]).toEqual([1, 0]);
    expect(length(after)).toBeGreaterThan(length(OVER_C));
  });
});
