// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/optimization_guard.go (d2 411e9ce52):
// the optimizer's guarded ancestry walks, `optimizerIsDescendantOf`, `optimizerTreeRoot` and
// `optimizerFixedOrigin`.

import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { nodeFixedOrigin } from '../layoutgraph/node-fit.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import type { OptimizationWorkGuard } from '../limits/optimization.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';

/**
 * Go's `optimizerIsDescendantOf`: whether `ancestor` is on the chain of containers and cluster
 * or sequence vessels above `descendant` (or is `descendant`). The root, `undefined`, is above
 * every node.
 */
export function optimizerIsDescendantOf(
  descendant: Node | undefined,
  ancestor: Node | undefined,
  guard: OptimizationWorkGuard
): boolean {
  const seen = new Set<Node>();
  for (let current = descendant; ; ) {
    guard.step();
    if (current === ancestor) return true;
    if (current === undefined) return ancestor === undefined;
    if (seen.has(current)) {
      throw new Error(
        `TALA ${guard.location} found a cycle in node ancestry at ${String(current.id)}`
      );
    }
    if (seen.size >= MAX_ENGINE_NODES) {
      throw new Error(`TALA ${guard.location} ancestry exceeds node limit ${MAX_ENGINE_NODES}`);
    }
    seen.add(current);
    if (current.container !== undefined) {
      current = current.container;
    } else if (current.cluster !== undefined) {
      current = current.cluster.vessel;
    } else if (current.sequence !== undefined) {
      current = current.sequence.vessel;
    } else {
      current = undefined;
    }
  }
}

/** Go's `optimizerTreeRoot`: the root of `tree`'s tree. */
export function optimizerTreeRoot(
  start: Tree | undefined,
  guard: OptimizationWorkGuard
): Tree | undefined {
  let tree = start;
  const seen = new Set<Tree>();
  while (tree?.parent !== undefined) {
    guard.step();
    if (seen.has(tree)) {
      throw new Error(`TALA ${guard.location} found a cycle in tree ancestry`);
    }
    if (seen.size >= MAX_ENGINE_NODES) {
      throw new Error(
        `TALA ${guard.location} tree ancestry exceeds node limit ${MAX_ENGINE_NODES}`
      );
    }
    seen.add(tree);
    tree = tree.parent;
  }
  return tree;
}

/**
 * Go's `optimizerFixedOrigin`: the fixed origin of the first pinned node whose owning container
 * is `container`, as a new point, or `undefined`.
 */
export function optimizerFixedOrigin(
  g: Graph | undefined,
  container: Node | undefined,
  guard: OptimizationWorkGuard
): Point | undefined {
  if (g === undefined) {
    throw new Error(`TALA ${guard.location} fixed-origin lookup requires a graph`);
  }
  if (g.nodes.length > MAX_ENGINE_NODES) {
    throw new Error(
      `TALA ${guard.location} fixed-origin node count exceeds limit ${MAX_ENGINE_NODES}`
    );
  }
  for (const node of g.nodes) {
    guard.step();
    if (owningContainer(node) !== container) continue;
    const origin = nodeFixedOrigin(node);
    if (origin !== undefined) return origin;
  }
  return undefined;
}
