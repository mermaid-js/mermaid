// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go (d2 411e9ce52): `bounds`
// (exported as `BoundingBox`) and `boundingBox`, in part.
//
// What is missing: Go's node extent also covers a label or icon outside the node
// (`Node.boundingBoxValues`), the fixed origin of pinned nodes (`Nodes.fixedOrigin`), and an
// edge's label and arrowhead labels (`Edge.boundingBoxValues`). #1478 adds the label parts to
// this file with its label geometry, and #1473 adds the fixed origin with its pin handling;
// each adds its own lines to the one function and the other's stay as they are. Until then
// this extent can be smaller than Go's for a graph with such labels, and the pipeline's size
// check is that much less strict.

import { round } from '../go-math/index.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Graph } from './graph.ts';

/**
 * Go's `(*Graph).BoundingBox`: the top-left and bottom-right corners of the nodes and routes,
 * rounded as Go's `math.Round` rounds. `undefined` when a node has no position yet. An empty
 * graph gives Go's inverted infinite box.
 */
export function boundingBox(graph: Graph): { tl: Point; br: Point } | undefined {
  if (graph.nodes.length === 0) {
    return { tl: newPoint(-Infinity, -Infinity), br: newPoint(Infinity, Infinity) };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of graph.nodes) {
    if (node.topLeft === undefined) return undefined;
    minX = Math.min(minX, node.topLeft.x);
    minY = Math.min(minY, node.topLeft.y);
    maxX = Math.max(maxX, node.topLeft.x + node.width);
    maxY = Math.max(maxY, node.topLeft.y + node.height);
  }
  for (const edge of graph.edges) {
    for (const point of edge.points) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  return { tl: newPoint(round(minX), round(minY)), br: newPoint(round(maxX), round(maxY)) };
}
