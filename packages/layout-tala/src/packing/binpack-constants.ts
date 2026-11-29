// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/binpack.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/binpack.go (d2 411e9ce52): its
// constants `subgraphPadding` and `subgraphSquareDampener`, which `CombineSubgraphs`, the
// packing score and `Pack` share.

/** Go's `subgraphPadding`: the gap kept round a packed subgraph. */
export const SUBGRAPH_PADDING = 20.0;
/** Go's `subgraphSquareDampener`: the weight of a footprint's distance from a square. */
export const SUBGRAPH_SQUARE_DAMPENER = 0.5;
