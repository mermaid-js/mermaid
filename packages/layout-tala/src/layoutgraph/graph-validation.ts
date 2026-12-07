// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go (d2 411e9ce52): the
// checks a transaction runs on a candidate. `structurallyBadCounted`,
// `structurallyBadCountedWithOrigins`, `fixedOriginCache`, `containerFixedOrigin`,
// `isPointPastFixedOrigin`, `isBadStateContext`, `isBadStateWithOrigins`,
// `hasBadOverlapStateContext`, `doesOverlapWithDimensionsContext`, `AddNode` and
// `isOccupied`; `IsBadStateWithWorkGuard` of packing_access.go.

import { InvariantError } from '../invariant/errors.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import type { Graph } from './graph.ts';
import { addNodeUnchecked } from './graph.ts';
import { appendAncestorsGuarded, appendDescendantNodesGuarded } from './graph-walk.ts';
import type { ExistingOverlapSet } from './existing-overlaps.ts';
import { nodeFixedOrigin } from './node-fit.ts';
import { deltaToCounted, surrounds } from './node-overlap.ts';
import { owningContainer } from './node.ts';
import type { Node } from './node.ts';
import type { SnapshotSlots } from './snapshot-slots.ts';
import { BatchedSteps } from './work-batch.ts';
import type { WorkStepper } from './work.ts';
import { graphOf } from './node-deref.ts';

/** What the checks read of a transaction's rollback point. */
export interface CheckedState {
  readonly slots: SnapshotSlots;
  readonly existingOverlaps: ExistingOverlapSet | undefined;
}

/** Go's `(*Graph).containerFixedOrigin`: the origin of the first pinned node in `container`. */
export function containerFixedOrigin(graph: Graph, container: Node | undefined): Point | undefined {
  for (const node of graph.nodes) {
    if (owningContainer(node) !== container) continue;
    const origin = nodeFixedOrigin(node);
    if (origin !== undefined) return origin;
  }
  return undefined;
}

/** Go's `(*Node).isPointPastFixedOrigin`. */
export function isPointPastFixedOrigin(
  node: Node,
  x: number,
  y: number,
  includeSizes: boolean
): boolean {
  const graph = graphOf(node);
  const origin = containerFixedOrigin(graph, owningContainer(node));
  if (origin === undefined) return false;
  if (!includeSizes) {
    origin.x = round(origin.x / graph.cellSize);
    origin.y = round(origin.y / graph.cellSize);
  }
  return x < origin.x || y < origin.y;
}

/**
 * Go's `fixedOriginCache`: `containerFixedOrigin` answers for one pass of checks during which
 * no node moves.
 */
export class FixedOriginCache {
  private graph: Graph | undefined;
  private hasFixed = false;
  private ready = false;
  private readonly origins = new Map<Node | undefined, Point | undefined>();

  lookup(node: Node): Point | undefined {
    const graph = graphOf(node);
    if (graph !== this.graph || !this.ready) {
      this.graph = graph;
      this.hasFixed = graph.nodes.some((n) => n.fixedTopLeft !== undefined);
      this.origins.clear();
      this.ready = true;
    }
    if (!this.hasFixed) return undefined;
    const container = owningContainer(node);
    if (this.origins.has(container)) return this.origins.get(container);
    const origin = containerFixedOrigin(graph, container);
    this.origins.set(container, origin);
    return origin;
  }
}

/** How `structurallyBad` finds a node's fixed origin. */
export type FixedOriginSource =
  | { readonly cached: Point | undefined }
  | { readonly cache: FixedOriginCache }
  | undefined;

/** The answer of `structurallyBad`. */
export interface StructuralVerdict {
  bad: boolean;
  skipOverlapCheck: boolean;
}

function containmentBad(graph: Graph, node: Node, steps: BatchedSteps): boolean {
  const container = owningContainer(node);
  if (container?.topLeft !== undefined && !surrounds(container, node, 0)) return true;
  if (!node.isContainer) return false;
  for (const child of graph.containers.get(node) ?? []) {
    steps.step();
    if (child.topLeft === undefined) {
      steps.flushThrow(new InvariantError('transaction container has an incomplete child'));
    }
    if (!surrounds(node, child, 0)) return true;
  }
  return false;
}

function pastFixedOrigin(node: Node, topLeft: Point, origin: FixedOriginSource): boolean {
  if (origin === undefined) return isPointPastFixedOrigin(node, topLeft.x, topLeft.y, true);
  const point = 'cached' in origin ? origin.cached : origin.cache.lookup(node);
  return point !== undefined && (topLeft.x < point.x || topLeft.y < point.y);
}

/**
 * Go's `(*Graph).structurallyBadCountedWithOrigins` (and `structurallyBadCounted`): the
 * invariants of `node` that no other non-descendant node takes part in, with the units in
 * `steps`. A cluster member is left to its vessel (`skipOverlapCheck`).
 */
export function structurallyBad(
  graph: Graph,
  node: Node,
  state: CheckedState | undefined,
  ignoreContainerEscape: boolean,
  origin: FixedOriginSource,
  steps: BatchedSteps
): StructuralVerdict {
  const topLeft = node.topLeft;
  if (topLeft === undefined) {
    throw new InvariantError('transaction bad-state check received an incomplete node');
  }
  steps.step();
  if (node.cluster !== undefined) return { bad: false, skipOverlapCheck: true };
  if (!ignoreContainerEscape && containmentBad(graph, node, steps)) {
    return { bad: true, skipOverlapCheck: false };
  }
  if (pastFixedOrigin(node, topLeft, origin)) return { bad: true, skipOverlapCheck: false };
  if (node.fixedTopLeft !== undefined && state !== undefined) {
    const original = state.slots.lookup(node);
    const x = original?.topLeft === undefined ? 0 : original.x;
    const y = original?.topLeft === undefined ? 0 : original.y;
    if (topLeft.x !== x || topLeft.y !== y) return { bad: true, skipOverlapCheck: false };
  }
  return { bad: false, skipOverlapCheck: false };
}

/**
 * Go's `(*Graph).doesOverlapWithDimensionsContext`: `node`, at `p` with this size, overlaps a
 * node of the graph with its gap, leaving out `exceptions`, `node`'s existing near overlaps
 * and nodes past the 500-unit broad phase. One unit per exception and per graph node, plus
 * the spacing's units.
 */
export function doesOverlapWithDimensions(
  graph: Graph,
  node: Node,
  at: { readonly p: Point; readonly width: number; readonly height: number },
  exceptions: readonly Node[],
  pairwise: ExistingOverlapSet | undefined,
  guard: WorkStepper
): boolean {
  const { p, width: newWidth, height: newHeight } = at;
  const right = p.x + newWidth;
  const bottom = p.y + newHeight;
  const steps = new BatchedSteps(guard);
  steps.add(exceptions.length);
  const excepted = new Set(exceptions);
  const isNear = pairwise?.nearExceptionsOf(node);
  const maxSafeDelta = 500;
  for (const other of graph.nodes) {
    steps.step();
    if (other === node || other.topLeft === undefined) continue;
    const o = other.topLeft;
    if (
      p.x > o.x + other.width + maxSafeDelta ||
      p.x + newWidth + maxSafeDelta < o.x ||
      p.y > o.y + other.height + maxSafeDelta ||
      p.y + newHeight + maxSafeDelta < o.y
    ) {
      continue;
    }
    if (isNear?.(other) === true || excepted.has(other)) continue;
    const { delta, units } = deltaToCounted(node, other, p);
    steps.add(units);
    if (
      p.x < o.x + other.width + delta &&
      right + delta > o.x &&
      p.y < o.y + other.height + delta &&
      bottom + delta > o.y
    ) {
      steps.flush();
      return true;
    }
  }
  steps.flush();
  return false;
}

/** The descendants and the ancestors of `node`, which its overlap check leaves out. */
export function overlapExceptions(graph: Graph, node: Node, guard: WorkStepper): Node[] {
  let exceptions: Node[] = [];
  if (node.isContainer || node.isClusterVessel || graph.sequences.has(node)) {
    exceptions = appendDescendantNodesGuarded(graph, exceptions, node, true, guard);
  }
  if (node.container !== undefined || node.cluster !== undefined || node.sequence !== undefined) {
    exceptions = appendAncestorsGuarded(exceptions, node, guard);
  }
  return exceptions;
}

/**
 * Go's `(*Graph).hasBadOverlapStateContext`: `node` overlaps a node that is not its descendant,
 * its ancestor or an overlap the rollback point already had.
 */
export function hasBadOverlapState(
  graph: Graph,
  node: Node,
  state: CheckedState | undefined,
  guard: WorkStepper
): boolean {
  const topLeft = node.topLeft;
  if (topLeft === undefined) {
    throw new InvariantError('transaction overlap check received an incomplete node');
  }
  if (node.cluster !== undefined) return false;
  const exceptions = overlapExceptions(graph, node, guard);
  return doesOverlapWithDimensions(
    graph,
    node,
    { p: topLeft, width: node.width, height: node.height },
    exceptions,
    state?.existingOverlaps,
    guard
  );
}

/**
 * Go's `(*Graph).isBadStateWithOrigins` (and `isBadStateContext`, exported as
 * `IsBadStateWithWorkGuard`): the structural checks of `node`, then its overlap check.
 */
export function isBadState(
  graph: Graph,
  node: Node,
  state: CheckedState | undefined,
  ignoreContainerEscape: boolean,
  guard: WorkStepper,
  origins?: FixedOriginCache
): boolean {
  const steps = new BatchedSteps(guard);
  const verdict = structurallyBad(
    graph,
    node,
    state,
    ignoreContainerEscape,
    origins === undefined ? undefined : { cache: origins },
    steps
  );
  steps.flush();
  if (verdict.bad) return true;
  if (verdict.skipOverlapCheck) return false;
  return hasBadOverlapState(graph, node, state, guard);
}

/** Go's `(*Graph).isOccupied`: the node whose top-left is the point. */
function isOccupied(graph: Graph, p: Point | undefined): Node | undefined {
  if (p === undefined) return undefined;
  return graph.nodes.find(
    (n) => n.topLeft !== undefined && n.topLeft.x === p.x && n.topLeft.y === p.y
  );
}

/** Go's `(*Graph).AddNode`: adds `node`, unless a node already has its top-left (returned). */
export function addNode(graph: Graph, node: Node): Node {
  const occupant = isOccupied(graph, node.topLeft);
  if (occupant !== undefined) return occupant;
  addNodeUnchecked(graph, node);
  return node;
}
