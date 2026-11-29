// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go),
// Copyright 2022 Terrastruct Inc.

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
  const { tl, br } = nodes;
  for (const edge of graph.edges) {
    const edgeBox = edgeBoundingBoxValues(edge);
    // Go skips an edge without points, whose box is infinite.
    if (Math.abs(edgeBox.tl.x) === Infinity) continue;
    tl.x = Math.min(tl.x, edgeBox.tl.x);
    tl.y = Math.min(tl.y, edgeBox.tl.y);
    br.x = Math.max(br.x, edgeBox.br.x);
    br.y = Math.max(br.y, edgeBox.br.y);
  }
  return { tl: newPoint(round(tl.x), round(tl.y)), br: newPoint(round(br.x), round(br.y)) };
}
