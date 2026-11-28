// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_policy.go, graph.go and
// node.go (d2 411e9ce52): the constants that placement scoring reads.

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
