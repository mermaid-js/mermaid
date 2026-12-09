// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/route_stage_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/route_stage_guard.go (d2 411e9ce52):
// `routeStageGraphBoundingBox`, the bounds of a routed subgraph, charged to the stage's guard.
// It is beside its one caller, `RouteGraphWithWorkLimit` (graph-stage.ts), because it needs
// `graphbounds/`. Go's `guard.finish()` only polls a context.

import { round } from '../go-math/index.ts';
import { fixedBoundingBox } from '../graphbounds/bounds.ts';
import { UNSET } from '../label/position.ts';
import { edgeBoundingBoxValues } from '../layoutgraph/edge-labels.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Bounds } from '../layoutgraph/node-fit.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';

/**
 * The edge's bounding box scans the route once. The positioned edge label scans it twice and
 * each arrowhead label three times. Go charges those scans before it calls the geometry.
 */
function chargeRouteScans(edge: Edge, guard: RouteWorkGuard): void {
  const points = edge.points.length;
  let scans = 1;
  if (points !== 0) {
    if (edge.label !== undefined && edge.label.position !== UNSET) scans += 2;
    if (edge.sourceArrowheadLabel !== undefined) scans += 3;
    if (edge.targetArrowheadLabel !== undefined) scans += 3;
  }
  for (let i = 0; i < scans; i++) guard.add(points);
}

/**
 * Go's `routeStageGraphBoundingBox`: `Graph.BoundingBox` of the subgraph (its nodes with their
 * outside labels, icons and fixed origin, its routes with their labels), rounded, with every
 * scan charged to the stage.
 */
export function routeStageGraphBoundingBox(g: Graph, guard: RouteWorkGuard): Bounds {
  const { tl, br } = fixedBoundingBox(g.nodes, guard);
  let minX = tl.x;
  let minY = tl.y;
  let maxX = br.x;
  let maxY = br.y;
  for (const edge of g.edges) {
    guard.step();
    chargeRouteScans(edge, guard);
    const edgeBounds = edgeBoundingBoxValues(edge);
    if (Math.abs(edgeBounds.tl.x) !== Infinity) {
      minX = Math.min(minX, edgeBounds.tl.x);
      minY = Math.min(minY, edgeBounds.tl.y);
      maxX = Math.max(maxX, edgeBounds.br.x);
      maxY = Math.max(maxY, edgeBounds.br.y);
    }
  }
  return { tl: { x: round(minX), y: round(minY) }, br: { x: round(maxX), y: round(maxY) } };
}
