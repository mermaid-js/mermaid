// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/standalone_router.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/standalone_router.go (d2 411e9ce52):
// `hasCompleteEdgeRoute`. The standalone router itself (`RouteEdges`, `routeEdgesWithBudgets`)
// reroutes chosen edges of a laid-out graph for D2's editor; the spec leaves it out, since
// Mermaid's layout contract has no such entry point. What it calls of the coordinator
// (`routeAdditionalEdgesWithResourceLimits`) is in coordinator-additional.ts.

import type { Edge } from '../layoutgraph/edge.ts';

/** Go's `hasCompleteEdgeRoute`: a route has two points or more (a point is never nil here). */
export function hasCompleteEdgeRoute(edge: Edge): boolean {
  return edge.points.length >= 2;
}
