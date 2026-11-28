// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go (d2 411e9ce52): `bounds`
// (exported as `BoundingBox`) and `boundingBox` with rounding: the nodes' fixed bounds
// (`fixedBounds`, node-fit.ts, with outside labels and icons and the fixed origin of pinned
// nodes) and each edge's route, label and arrowhead labels (`Edge.boundingBoxValues`,
// edge-labels.ts, #1478).

import { round } from '../go-math/index.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { edgeBoundingBoxValues } from './edge-labels.ts';
import type { Graph } from './graph.ts';
import { fixedBounds } from './node-fit.ts';

/**
 * Go's `(*Graph).BoundingBox`: the top-left and bottom-right corners of the nodes and edges,
 * rounded as Go's `math.Round` rounds. `undefined` when a node has no position yet. An empty
 * graph gives Go's inverted infinite box.
 */
export function boundingBox(graph: Graph): { tl: Point; br: Point } | undefined {
  const nodes = fixedBounds(graph.nodes);
  if (nodes === undefined) return undefined;
  let minX = nodes.tl.x;
  let minY = nodes.tl.y;
  let maxX = nodes.br.x;
  let maxY = nodes.br.y;
  for (const edge of graph.edges) {
    const { tl, br } = edgeBoundingBoxValues(edge);
    if (Math.abs(tl.x) !== Infinity) {
      minX = Math.min(minX, tl.x);
      minY = Math.min(minY, tl.y);
      maxX = Math.max(maxX, br.x);
      maxY = Math.max(maxY, br.y);
    }
  }
  return { tl: newPoint(round(minX), round(minY)), br: newPoint(round(maxX), round(maxY)) };
}
