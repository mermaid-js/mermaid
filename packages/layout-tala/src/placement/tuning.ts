// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/tuning.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/tuning.go (d2 411e9ce52): the
// constants of node placement.

export const COMPACTION_FACTOR = 3.0;
export const NODE_PLACEMENT_ITERATIONS = 90;
export const PLACEMENT_PADDING = 1000.0;
export const LARGE_GAP_THRESHOLD = 0.5;
/** `Dejitter` straightens two bends at most this far apart (#1472). */
export const JITTER_THRESHOLD = 80.0;
/** `Dejitter` counts a move this close to a bend as passing it (#1472). */
export const SIGN_FLIP_PADDING = 5.0;
/**
 * Bounds the edge terms the sized optimizer's annealing scores in one level (passes times
 * twice the level's edges); a level above it runs as many passes as fit, over a compressed
 * schedule (see `placeNodesOrthogonally`).
 */
export const MAX_SIZED_PHASE_WORK = 48000;
/**
 * Ends the sized phase's annealing early, after that many passes in a row in which no node
 * moved, swapped or was transposed.
 */
export const MAX_QUIET_SIZED_PASSES = 20;
