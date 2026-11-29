// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/postprocess.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/postprocess.go (d2 411e9ce52): the
// `BalanceEdgeSegments` stage (`BalanceEdgeSegments`, `balanceEdgeSegmentsWithLimit`,
// `balanceEdgeSegmentsGuarded`) and `isSpecialEdgeForBalancing`. `balanceRegularEdgesGuarded`
// is in postprocess-balance.ts and postprocess-balance-batch.ts, `FixClusterEdgeBranching` in
// postprocess-cluster-branching.ts.

import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Point } from '../geo/point.ts';
import { RoutingError } from './errors.ts';
import { balanceRegularEdgesGuarded } from './postprocess-balance.ts';
import { balancePortInteriorsGuarded } from './port-interior-balance.ts';
import { DIAMOND_TYPE } from './port-interior-balance-ports.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, runAtomicRouteStage } from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';

/** Go's `BalanceEdgeSegments`: spreads parallel route segments evenly in their corridors. */
export function routingBalanceEdgeSegments(g: Graph): void {
  balanceEdgeSegmentsWithLimit(g, MAX_ROUTE_STAGE_WORK_UNITS);
}

/** Go's `balanceEdgeSegmentsWithLimit`. */
export function balanceEdgeSegmentsWithLimit(g: Graph, workLimit: number): void {
  runAtomicRouteStage('BalanceEdgeSegments', g, [], workLimit, (guard) => {
    balanceEdgeSegmentsGuarded(g, guard);
  });
}

/** Go's `balanceEdgeSegmentsGuarded`: special routes stay, the rest are balanced. */
export function balanceEdgeSegmentsGuarded(g: Graph, guard: RouteWorkGuard): void {
  const specialEdges: Edge[] = [];
  const regularEdges: Edge[] = [];
  for (const e of g.edges) {
    guard.step();
    if (e.points.length < 2) {
      throw new RoutingError(
        `TALA BalanceEdgeSegments edge ${String(e.id)} has an incomplete route`
      );
    }
    if (isSpecialEdgeForBalancing(g, e)) specialEdges.push(e);
    else regularEdges.push(e);
  }
  balanceRegularEdgesGuarded(g, specialEdges, regularEdges, guard);
  balancePortInteriorsGuarded(g, guard);
}

/**
 * Go's `isSpecialEdgeForBalancing`: routes whose ports or rule-made geometry balancing leaves
 * as they are: tree and table-column edges, loops, diamond ends, and routes whose ends are one
 * unit apart (an even and an odd node width can leave centers misaligned by 1).
 */
export function isSpecialEdgeForBalancing(g: Graph, e: Edge): boolean {
  if (g.nodeToTree.has(e.from) || g.nodeToTree.has(e.to)) return true;
  if (hasTableColumn(e) || isLoop(e)) return true;
  if (e.from.shape.type === DIAMOND_TYPE || e.to.shape.type === DIAMOND_TYPE) return true;
  const first = e.points[0] as Point;
  const last = e.points[e.points.length - 1] as Point;
  return Math.abs(first.x - last.x) === 1 || Math.abs(first.y - last.y) === 1;
}
