// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_policy.go, graph.go and
// node.go (d2 411e9ce52): the constants several stages share. Each has Go's name in upper
// snake case.

/** Go's `NodeGap`: the least gap between two nodes that no edge joins. */
export const NODE_GAP = 20;

/** Go's `ConnectedNodeGap`: the minimum gap between connected nodes. */
export const CONNECTED_NODE_GAP = 60;

/** Go's `TableNodeGap`: room for routing along a table's rows. */
export const TABLE_NODE_GAP = 2 * CONNECTED_NODE_GAP;

/** Go's `ContainerPadding`: the usual padding on each side of a container. */
export const CONTAINER_PADDING = 60;

/** Go's `MaxIconSize`: the largest icon TALA places. */
export const MAX_ICON_SIZE = 64;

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
