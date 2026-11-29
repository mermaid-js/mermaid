// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_policy.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_policy.go (d2 411e9ce52):
// the gaps and paddings the transaction checks and the container fit read. The constants that
// placement scoring reads are in geometry-policy.ts (#1470).

import { CONNECTED_NODE_GAP } from './geometry-policy.ts';

/** Go's `NodeGap`: the least gap between two nodes that no edge joins. */
export const NODE_GAP = 20;

/** Go's `TableNodeGap`: room for routing along a table's rows. */
export const TABLE_NODE_GAP = 2 * CONNECTED_NODE_GAP;

/** Go's `ContainerPadding`: the usual padding on each side of a container. */
export const CONTAINER_PADDING = 60;

/** Go's `MaxIconSize`: the largest icon TALA places. */
export const MAX_ICON_SIZE = 64;
