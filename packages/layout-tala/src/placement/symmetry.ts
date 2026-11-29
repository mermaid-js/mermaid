// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/symmetry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/symmetry.go (d2 411e9ce52):
// `BalanceSymmetry`, `shareCenterAxis` and `isSimple` (#1472).

import { isVertical } from '../geo/orientation-methods.ts';
import { sameSide } from '../geo/orientation-sides.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isTreeSentinel } from '../layoutgraph/graph-placement.ts';
import { isSequenceVessel } from '../layoutgraph/graph-costs.ts';
import { nodesCenter } from '../layoutgraph/node-fit-placement.ts';
import { adjacent, center, orientation } from '../layoutgraph/node-geometry.ts';
import { moveNodeWithChildren } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { ensureTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  commitTransaction,
  newRequestTransactionWithWorkGuard,
  restoreGraphState,
} from '../layoutgraph/transaction.ts';
import type { GraphState } from '../layoutgraph/transaction-state.ts';
import type { WorkGuard } from '../limits/work.ts';
import { axisScore } from '../placementcost/index.ts';

/**
 * The distinct neighbours of `n` when every pair of its consecutive edges goes to one side of
 * it (edges at table columns are skipped), or `undefined` when they do not.
 */
function sameSideAdjacents(n: Node): Node[] | undefined {
  const adjacents = new Set<Node>();
  for (let i = 0; i < n.edges.length - 1; i++) {
    const e1 = n.edges[i];
    const e2 = n.edges[i + 1];
    if (e1 === undefined || e2 === undefined) break;
    if (e1.fromTableColumnIndex !== undefined || e1.toTableColumnIndex !== undefined) continue;
    if (e2.fromTableColumnIndex !== undefined || e2.toTableColumnIndex !== undefined) continue;
    const adj1 = adjacent(n, e1);
    const adj2 = adjacent(n, e2);
    if (!sameSide(orientation(n, adj1), orientation(n, adj2))) return undefined;
    adjacents.add(adj1);
    adjacents.add(adj2);
  }
  return [...adjacents];
}

/**
 * Whether the neighbours form a row or a column that `n` should be centred on: aligned
 * (`AxisScore` 1, or a shared centre line) and of similar sizes.
 */
function balancedRow(adjacents: Node[], guard: WorkGuard): boolean {
  // AxisScore weights smaller neighbours and can exceed one even on an aligned row; a shared
  // centre line qualifies directly.
  if (axisScore(adjacents) !== 1) {
    guard.add(adjacents.length);
    if (!shareCenterAxis(adjacents)) return false;
  }
  // Uneven neighbours do not look symmetrical.
  let maxArea = -Infinity;
  for (const adj of adjacents) maxArea = Math.max(maxArea, adj.width * adj.height);
  return !adjacents.some((adj) => adj.width * adj.height < 0.5 * maxArea);
}

/**
 * Go's `BalanceSymmetry`: centres each simple node on the row or column of its neighbours when
 * they are all on one side of it. Gap normalization handles neighbours on opposite sides. A
 * failure puts every node back.
 */
export function placementBalanceSymmetry(ctx: RunContext, g: Graph): void {
  const guard = ensureTransactionWorkGuard(ctx);
  if (g.nodes.length === 0) return;
  let rollbackState: GraphState | undefined;
  let complete = false;
  try {
    for (const n of g.nodes) {
      if (!isSimple(g, n) || n.edges.length < 2) continue;
      const adjacents = sameSideAdjacents(n);
      if (adjacents === undefined || adjacents.length < 2) continue;
      if (!balancedRow(adjacents, guard)) continue;
      const [first, second] = adjacents as [Node, Node];
      const horizontal = !isVertical(orientation(first, second));
      const txn = newRequestTransactionWithWorkGuard(g, ctx, guard, { affectContainers: true });
      rollbackState ??= txn.priorGraphState;
      addOp(txn, () => {
        const rowCenter = nodesCenter(adjacents);
        const nCenter = center(n);
        if (horizontal) moveNodeWithChildren(n, Math.floor(rowCenter.x - nCenter.x), 0);
        else moveNodeWithChildren(n, 0, Math.floor(rowCenter.y - nCenter.y));
      });
      // A rejected candidate leaves the node where it was.
      commitTransaction(txn);
    }
    complete = true;
  } finally {
    if (!complete && rollbackState !== undefined) restoreGraphState(g, rollbackState);
  }
}

/** Go's `shareCenterAxis`: every centre on one vertical or one horizontal line, not both. */
export function shareCenterAxis(nodes: readonly Node[]): boolean {
  const [head, ...rest] = nodes;
  if (head === undefined) throw new GoPanic('TALA shareCenterAxis needs a node');
  const first = center(head);
  let sameX = true;
  let sameY = true;
  for (const node of rest) {
    const c = center(node);
    sameX = sameX && c.x === first.x;
    sameY = sameY && c.y === first.y;
  }
  // Coincident centres do not identify a row or a column.
  return sameX !== sameY;
}

/**
 * Go's `isSimple`: the node takes part in placement as a plain node, not as or inside one of
 * the engine's structured forms (container, tree sentinel, cluster, sequence, hierarchy).
 */
export function isSimple(graph: Graph, node: Node): boolean {
  return !(
    node.isContainer ||
    isTreeSentinel(graph, node) ||
    node.isClusterVessel ||
    isSequenceVessel(graph, node) ||
    node.cluster !== undefined ||
    node.hierarchy !== undefined
  );
}
