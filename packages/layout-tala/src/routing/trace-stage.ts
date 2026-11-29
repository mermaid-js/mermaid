// Ported from d2 d2layouts/d2talalayout/internal/routing/trace.go (d2 411e9ce52): the stage,
// `TraceEdgesToShapeBorder` and `traceEdgesToShapeBorderWithWorkLimit` (#1477). The trace
// itself is in trace.ts.

import type { Graph } from '../layoutgraph/graph.ts';
import { MAX_ROUTE_STAGE_WORK_UNITS, runAtomicRouteStage } from './route-stage-guard.ts';
import { traceToShapeBorderGuarded } from './standalone-route-guard-trace.ts';

/** Go's `TraceEdgesToShapeBorder`: trims every route endpoint to the drawn shape. */
export function routingTraceEdgesToShapeBorder(graph: Graph): void {
  traceEdgesToShapeBorderWithWorkLimit(graph, MAX_ROUTE_STAGE_WORK_UNITS);
}

/** Go's `traceEdgesToShapeBorderWithWorkLimit`: one atomic route stage over every edge. */
export function traceEdgesToShapeBorderWithWorkLimit(graph: Graph, workLimit: number): void {
  runAtomicRouteStage('TraceEdgesToShapeBorder', graph, [], workLimit, (guard) => {
    for (const edge of graph.edges) traceToShapeBorderGuarded(edge, guard);
  });
}
