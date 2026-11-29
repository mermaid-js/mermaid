// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/traversal.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/traversal.go (d2 411e9ce52):
// `Descendants`.

import type { Tree } from '../layoutgraph/tree.ts';

/**
 * Go's `trees.Descendants`: the descendants of `root`, breadth first, in the order restored
 * tree nodes and edges are copied back into the graph that owns them. Go's nil root gives nil,
 * here `undefined`.
 */
export function descendants(root: Tree | undefined): Tree[] | undefined {
  if (root === undefined) return undefined;
  const result: Tree[] = [];
  const queue: Tree[] = [root];
  // The loop reaches the trees it appends: an array's iterator reads its length each step.
  for (const current of queue) {
    for (const child of current.children) {
      result.push(child);
      queue.push(child);
    }
  }
  return result;
}
