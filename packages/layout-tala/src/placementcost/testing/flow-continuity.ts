// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// Test support for flow-continuity.spec.ts and flow-continuity-integration.spec.ts: Go's
// `flowFixture` and `appendFlowFixtureEdge` (flow_continuity_test.go, d2 411e9ce52).

import { newPoint } from '../../geo/point.ts';
import type { Point } from '../../geo/point.ts';
import { TRIANGLE_ARROWHEAD } from '../../layoutgraph/edge-style.ts';
import { newEdge } from '../../layoutgraph/edge.ts';
import { resetTurnCost } from '../../layoutgraph/graph-costs.ts';
import { addNodeUnchecked, newGraph } from '../../layoutgraph/graph.ts';
import { newNode } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';
import type { EdgeReplacements } from '../flow-continuity.ts';

/** A node at the origin with one neighbor at each of `points` (centers), as Go's `flowFixture`. */
export function flowFixture(
  points: readonly Point[],
  incoming: readonly boolean[]
): { node: Node; s: EdgeReplacements } {
  const g = newGraph();
  g.cellSize = 40;
  resetTurnCost(g);
  const center = newNode(1, 40, 40);
  addNodeUnchecked(g, center);
  center.topLeft = newPoint(-20, -20);
  const s: EdgeReplacements = { nRepl: [], aRepl: [] };
  points.forEach((p, i) => {
    const adj = newNode(i + 2, 40, 40);
    addNodeUnchecked(g, adj);
    adj.topLeft = newPoint(p.x - 20, p.y - 20);
    const e = newEdge(center, adj);
    if (incoming[i] === true) {
      e.from = adj;
      e.to = center;
    }
    e.targetArrowhead = TRIANGLE_ARROWHEAD;
    center.edges.push(e);
    adj.edges.push(e);
    g.edges.push(e);
    s.nRepl.push(center);
    s.aRepl.push(adj);
  });
  return { node: center, s };
}

/** Go's `appendFlowFixtureEdge`. */
export function appendFlowFixtureEdge(
  node: Node,
  s: EdgeReplacements,
  adjacent: Node,
  incoming: boolean
): void {
  const e = newEdge(node, adjacent);
  if (incoming) {
    e.from = adjacent;
    e.to = node;
  }
  e.targetArrowhead = TRIANGLE_ARROWHEAD;
  node.edges.push(e);
  adjacent.edges.push(e);
  node.graph?.edges.push(e);
  s.nRepl.push(node);
  s.aRepl.push(adjacent);
}
