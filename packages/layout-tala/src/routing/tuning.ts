// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/tuning.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/tuning.go (d2 411e9ce52): routing's
// tuning constants. Later routing tickets use the ones the visibility graph does not.

export const BASICALLY_INFINITY = 10_000_000.0;
/** How many rings of points the visibility graph adds around its bounds. */
export const EXTRA_INTERESTING_POINT_LAYERS = 3.0;
/** The distance between those rings, and the grid step of hierarchy lanes. */
export const OVG_PADDING = 20.0;
/** How far an edge's fill points reach beyond the boxes of its two ends. */
export const OVERSHOOT_AMOUNT = 100.0;
export const PATH_NODE_PROXIMITY_FLOOR = 5.0;
/** Points closer than this to a port, on its lines, are flagged as near it. */
export const NODE_PROXIMITY_THRESHOLD = 30.0;
export const IDEAL_TURN_AXIS_TOLERANCE = 4.0;
export const IDEAL_TURN_MULTIPLIER = 0.98;
export const IDEAL_TURN_EVEN_CLUSTER_MULTIPLIER = 0.1;
export const NODE_PROXIMITY_PENALTY = 1.0;
export const TURN_ENDPOINT_CLEARANCE = 20.0;
export const LOWER_JITTER_THRESHOLD = 5.0;
export const MIN_STRAIGHT_EDGE_ANGLE = 30.0;
export const NON_ORTHOGONAL_FACTOR = 4.0;
export const TURN_PENALTY = 1.4;
/** The room one edge needs beside another: also the width of one tunnel. */
export const SEGMENT_SPACING_BUFFER = 40.0;
export const UNBOUNDED_SEGMENT_MOVE = 100.0;
/** How far apart two centers may be and still count as aligned in a tree. */
export const TREE_CHILD_ALIGNMENT_TOLERANCE = 10.0;
