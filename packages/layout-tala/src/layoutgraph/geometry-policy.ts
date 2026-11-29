// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_policy.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_policy.go, graph.go and
// node.go (d2 411e9ce52): the constants that placement scoring and routing read.

/** Go's `ConnectedNodeGap`: the minimum gap between connected nodes. */
export const CONNECTED_NODE_GAP = 60;

/** Go's `CrossingCostWeight`: the shared penalty for one edge crossing. */
export const CROSSING_COST_WEIGHT = 0.48 * 0.48 * 0.48;

/** Go's `turnPenaltyMultiplier` (graph.go). */
export const TURN_PENALTY_MULTIPLIER = 0.125;

/** Go's `centerPortMultiplier` (graph.go): the exact value matters, route scoring depends on it. */
export const CENTER_PORT_MULTIPLIER = 0.04287499999999999;

/** Go's `threeDOffset` (node.go). */
export const THREE_D_OFFSET = 15;

/** Go's `multipleOffset` (node.go). */
export const MULTIPLE_OFFSET = 10;

/** Go's `MinPortClearance`: keeps the first route bend away from its port. */
export const MIN_PORT_CLEARANCE = 20.0;
/** Go's `MinRouteNodeClearance`: keeps visibility-graph points away from node bounds. */
export const MIN_ROUTE_NODE_CLEARANCE = 20.0;
/** Go's `TreeParentSpacing`. */
export const TREE_PARENT_SPACING = 100.0;

/** Go's `AxisAlignmentTolerance`: the most a coordinate may differ and still be on an axis (#1475). */
export const AXIS_ALIGNMENT_TOLERANCE = 1.0;

/** Go's `MinArrowheadClearance`: the shortest route that fits an arrowhead (#1475). */
export const MIN_ARROWHEAD_CLEARANCE = 20.0;
