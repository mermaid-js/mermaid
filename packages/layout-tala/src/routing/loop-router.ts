// Ported from d2 d2layouts/d2talalayout/internal/routing/loop_router.go (d2 411e9ce52):
// `makeLoopRoute`.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVG } from './ovg.ts';
import type { Route } from './route.ts';

/**
 * Go's `makeLoopRoute`: a `Route` from a self-loop's points, between its node's center twice.
 * Each point gets an OVG node of its own, which shares the point with the edge.
 */
export function makeLoopRoute(e: Edge, points: readonly Point[], ovg: OVG): Route {
  return {
    gEdge: e,
    fromPort: { ...(points[0] as Point) },
    toPort: { ...(points[points.length - 1] as Point) },
    ovgNodes: [
      ovg.centers.get(e.from) as OVGNode,
      ...points.map((p) => newOVGNode(p)),
      ovg.centers.get(e.to) as OVGNode,
    ],
  };
}
