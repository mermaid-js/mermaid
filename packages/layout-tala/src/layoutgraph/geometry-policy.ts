// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_policy.go (d2 411e9ce52):
// the gaps that several stages share. Each constant has Go's name in upper snake case.

/** Go's `NodeGap`: the least gap between two nodes that no edge joins. */
export const NODE_GAP = 20;
/** Go's `ConnectedNodeGap`: the least gap between two joined nodes. */
export const CONNECTED_NODE_GAP = 60;
/** Go's `TableNodeGap`: room for routing along a table's rows. */
export const TABLE_NODE_GAP = 2 * CONNECTED_NODE_GAP;
/** Go's `ContainerPadding`: the usual padding on each side of a container. */
export const CONTAINER_PADDING = 60;
/** Go's `MaxIconSize`: the largest icon TALA places. */
export const MAX_ICON_SIZE = 64;
