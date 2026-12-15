// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/types.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/types.go (d2 411e9ce52): the edge
// directions of a tree, `newWorkGuard` and `treeEdgeDirection`.

import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { isBidirectional, isUndirected } from '../layoutgraph/node-placement-access.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';

/** Go's `trees.TreeEdgeDirection`. */
export type TreeEdgeDirection =
  | typeof OUTWARDS
  | typeof INWARDS
  | typeof BIDIRECTIONAL
  | typeof UNDIRECTED;

/** Go's `trees.Outwards`. */
export const OUTWARDS = 'Outwards';
/** Go's `trees.Inwards`. */
export const INWARDS = 'Inwards';
/** Go's `trees.Bidirectional`. */
export const BIDIRECTIONAL = 'Bidirectional';
/** Go's `trees.Undirected`. */
export const UNDIRECTED = 'Undirected';

/** Go's `trees.newWorkGuard`: a guard with the engine's default budget. */
export function newWorkGuard(location: string, renderBudget?: RenderWorkBudget): WorkGuard {
  return new WorkGuard(location, MAX_ENGINE_WORK_UNITS, renderBudget);
}

/**
 * Go's `trees.treeEdgeDirection`: whether `edge` points from `node` toward its sentinel,
 * toward `node`, both ways or neither.
 */
export function treeEdgeDirection(node: Node, edge: Edge): TreeEdgeDirection {
  if (isBidirectional(edge)) return BIDIRECTIONAL;
  if (isUndirected(edge)) return UNDIRECTED;
  if (edge.to === node) return INWARDS;
  return OUTWARDS;
}

/** A tree's sentinel edge where Go dereferences it without a check (Go would panic on nil). */
export function requireSentinelEdge(tree: Tree): Edge {
  const edge = tree.sentinelEdge;
  if (edge === undefined) {
    throw new GoPanic(`TALA tree node ${String(tree.node.id)} has no sentinel edge`);
  }
  return edge;
}

/** A node's top-left where Go dereferences it without a check (Go would panic on nil). */
export function requireTopLeft(node: Node): Point {
  const topLeft = node.topLeft;
  if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
  return topLeft;
}
