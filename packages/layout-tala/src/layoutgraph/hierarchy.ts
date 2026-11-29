// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/hierarchy.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/hierarchy.go (d2 411e9ce52).
// Finding and placing a hierarchy comes with #1468.

import type { Node } from './node.ts';

/**
 * Go's `layoutgraph.Hierarchy`: the level of each member of a directed, layered subgraph.
 * `levels` is Go's unexported `level` map (`Levels()` and `ReplaceLevels` read and replace it).
 */
export interface Hierarchy {
  levels: Map<Node, number>;
  levelCount: number;
}

/** Go's `NewHierarchy`. */
export function newHierarchy(): Hierarchy {
  return { levels: new Map(), levelCount: 0 };
}
