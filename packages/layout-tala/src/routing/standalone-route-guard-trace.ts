// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/standalone_route_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/standalone_route_guard.go
// (d2 411e9ce52): `traceToShapeBorderGuarded` (#1477), which `TraceEdgesToShapeBorder`
// (trace.ts) runs on each edge. The rest of that Go file is in standalone-route-guard.ts and
// the files beside it.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { restorePointer, snapshotPointer } from './snapshot.ts';
import { routeTouchingPins, routingTraceToShapeBorder } from './trace.ts';

/**
 * Go's `traceToShapeBorderGuarded`: one step, the trace, and a second step. A route the trace
 * shrank to one point goes round the touching pins. A throw puts both nodes' positions back
 * (Go's deferred recover, which panics again).
 */
export function traceToShapeBorderGuarded(edge: Edge | undefined, guard: RouteWorkGuard): void {
  guard.step();
  if (edge === undefined || edge.points.length < 2) return;
  const fromPosition = snapshotPointer(edge.from.topLeft);
  const toPosition = snapshotPointer(edge.to.topLeft);
  try {
    routingTraceToShapeBorder(edge);
    const [first, second] = edge.points as [Point, Point];
    if (edge.points.length === 2 && first.x === second.x && first.y === second.y) {
      routeTouchingPins(edge);
    }
  } catch (error) {
    edge.from.topLeft = restorePointer(fromPosition);
    edge.to.topLeft = restorePointer(toPosition);
    throw error;
  }
  guard.step();
}
