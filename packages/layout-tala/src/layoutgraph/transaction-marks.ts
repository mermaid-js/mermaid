// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_marks.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_marks.go
// (d2 411e9ce52): the descendant walk of a transaction's checks (`walkDescendants`,
// `pushDescendantChildren`) and the container check of a commit (`containerBad`,
// `containerOverlapBad`).
//
// Go stamps the excepted nodes with a generation (`slotMarks`) and caches each node's box and
// numbers for one pass of container checks (`containerPass`); the port keeps the excepted
// nodes in a set and reads the boxes from the nodes, which nothing moves during the pass.

import { InvariantError } from '../invariant/errors.ts';
import { appendAncestorsGuarded, appendDescendantNodesGuarded } from './graph-walk.ts';
import { structurallyBad } from './graph-validation.ts';
import type { FixedOriginCache, StructuralVerdict } from './graph-validation.ts';
import { deltaToCounted } from './node-overlap.ts';
import { boxesMayInteract, overlapsWithGap } from './transaction-boxes.ts';
import type { Node } from './node.ts';
import type { Transaction } from './transaction.ts';
import { BatchedSteps } from './work-batch.ts';

/**
 * Go's `walkDescendants`: the descendant walk of `allDescendantNodesGuarded` with cluster
 * members and sequence steps, which adds `node` and every descendant to `excepted`. Returns
 * the descendants in walk order and the walk's units (one per push and per pop), uncharged.
 */
export function walkDescendants(
  t: Transaction,
  node: Node,
  excepted: Set<Node>
): { descendants: Node[]; units: number } {
  const counter = { units: 0, step: (): void => void counter.units++ };
  const descendants = appendDescendantNodesGuarded(t.graph, [], node, true, counter);
  excepted.add(node);
  for (const descendant of descendants) excepted.add(descendant);
  return { descendants, units: counter.units };
}

/** The descendants and ancestors `containerOverlapBad` leaves out, charged as Go charges them. */
function containerExceptions(t: Transaction, node: Node): { excepted: Set<Node>; count: number } {
  const excepted = new Set<Node>();
  let count = 0;
  if (node.isContainer || node.isClusterVessel || t.graph.sequences.has(node)) {
    const walk = walkDescendants(t, node, excepted);
    if (walk.units !== 0) t.guard.add(walk.units);
    count += walk.descendants.length;
  }
  if (node.container !== undefined || node.cluster !== undefined || node.sequence !== undefined) {
    const ancestors = appendAncestorsGuarded([], node, t.guard);
    for (const ancestor of ancestors) excepted.add(ancestor);
    count += ancestors.length;
  }
  return { excepted, count };
}

/**
 * Go's `containerOverlapBad` (`hasBadOverlapStateContext` with its scan): `node` overlaps a
 * graph node that is not its descendant, its ancestor or an overlap it already had. The walks,
 * the exception units (one per exception), the scan and its units are Go's.
 */
export function containerOverlapBad(t: Transaction, node: Node): boolean {
  const p = node.topLeft;
  if (p === undefined) {
    throw new InvariantError('transaction overlap check received an incomplete node');
  }
  if (node.cluster !== undefined) return false;
  const { excepted, count } = containerExceptions(t, node);
  const right = p.x + node.width;
  const bottom = p.y + node.height;
  const steps = new BatchedSteps(t.guard);
  if (count > 0) steps.add(count);
  const set = t.priorGraphState.existingOverlaps;
  const isNear = set?.nearExceptionsOf(node);
  const box = { left: p.x, top: p.y, right, bottom };
  for (const [index, other] of t.graph.nodes.entries()) {
    const o = other.topLeft;
    if (other === node || o === undefined) continue;
    const otherBox = { left: o.x, top: o.y, right: o.x + other.width, bottom: o.y + other.height };
    if (!boxesMayInteract(box, otherBox)) continue;
    if (isNear?.(other) === true || (count > 0 && excepted.has(other))) continue;
    const { delta, units } = deltaToCounted(node, other, p);
    steps.add(units);
    if (overlapsWithGap(box, otherBox, delta)) {
      steps.add(index + 1);
      return steps.flushThen(true);
    }
  }
  steps.add(t.graph.nodes.length);
  return steps.flushThen(false);
}

/**
 * Go's `containerBad`: the structural checks of `container`, then its overlap check.
 */
export function containerBad(t: Transaction, container: Node, origins: FixedOriginCache): boolean {
  const steps = new BatchedSteps(t.guard);
  let verdict: StructuralVerdict;
  try {
    verdict = structurallyBad(
      t.graph,
      container,
      t.priorGraphState,
      t.options.ignoreContainerEscape,
      { cache: origins },
      steps
    );
  } catch (error) {
    return steps.flushThrow(error);
  }
  steps.flush();
  if (verdict.bad) return true;
  if (verdict.skipOverlapCheck) return false;
  return containerOverlapBad(t, container);
}
