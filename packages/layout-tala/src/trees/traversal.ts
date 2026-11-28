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
