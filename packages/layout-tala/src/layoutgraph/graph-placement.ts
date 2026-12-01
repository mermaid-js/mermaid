// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/graph.go, hierarchy_access.go,
// packing_access.go, placement_access.go, structure_api.go and existing_overlaps.go
// (d2 411e9ce52): the graph questions node placement asks. `WouldOverlapWithWorkGuard` with
// `existingOverlapSetFromMap`, `syncNested` (exported as `SyncNestedGeometry`),
// `allDescendantNodes` and `allDescendantNodesGuarded` (`AllDescendantNodes`,
// `AllDescendantNodesWithWorkGuard`), `isTreeSentinel`, `CopyEntitiesFrom`, `unroundedBounds`,
// `area` and `ContainerRDFSOrderUnbounded`. `doesOverlapWithDimensionsContext` is
// graph-validation.ts's `doesOverlapWithDimensions` (#1488); `isSequence` is graph-costs.ts's
// `isSequenceVessel`; `bounds` (`BoundingBox`) is bounds.ts's `boundingBox`.

import { round } from '../go-math/index.ts';
import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { WorkGuard } from '../limits/work.ts';
import { syncClusterGeometry } from './cluster-geometry.ts';
import { edgeBoundingBoxValues } from './edge-labels.ts';
import { ExistingOverlapSet } from './existing-overlaps.ts';
import { containerRdfsOrder } from './graph.ts';
import type { Graph } from './graph.ts';
import { doesOverlapWithDimensions } from './graph-validation.ts';
import { appendDescendantNodesGuarded } from './graph-walk.ts';
import { containerPadding, fixedBounds, positionContainerChildren } from './node-fit.ts';
import type { Bounds } from './node-fit.ts';
import { unroundedFixedBounds } from './node-fit-placement.ts';
import { moveNodeWithChildren } from './node-overlap.ts';
import type { Node } from './node.ts';
import { syncSequenceGeometry } from './sequence-geometry.ts';
import { UNBOUNDED_WORK } from './work.ts';
import type { WorkStepper } from './work.ts';

/**
 * Go's `existingOverlapSetFromMap`: a caller's pairwise exceptions, directional from each key,
 * answering `nearExceptionsOf` as Go's set does. The answers are membership only, so they do
 * not depend on the order Go's map is read in.
 */
class PairwiseOverlapSet extends ExistingOverlapSet {
  private readonly pairs: ReadonlyMap<Node, ReadonlySet<Node>>;

  constructor(pairs: ReadonlyMap<Node, ReadonlySet<Node>>) {
    super();
    this.pairs = pairs;
  }

  override nearExceptionsOf(node: Node): ((other: Node) => boolean) | undefined {
    const others = this.pairs.get(node);
    if (others === undefined || others.size === 0) return undefined;
    return (other) => others.has(other);
  }
}

/**
 * Go's `(*Graph).WouldOverlapWithWorkGuard`: `node`, placed at `point`, overlaps a graph node
 * that is not excepted, charging the whole comparison to `guard`. Go sizes a nil node 0 by 0
 * and then reports the nil node as an invariant violation; the port takes a node.
 */
export function wouldOverlapWithWorkGuard(
  g: Graph,
  node: Node,
  point: Point,
  exceptions: readonly Node[],
  pairwiseExceptions: ReadonlyMap<Node, ReadonlySet<Node>> | undefined,
  guard: WorkGuard
): boolean {
  const pairwise =
    pairwiseExceptions === undefined || pairwiseExceptions.size === 0
      ? undefined
      : new PairwiseOverlapSet(pairwiseExceptions);
  return doesOverlapWithDimensions(
    g,
    node,
    { p: point, width: node.width, height: node.height },
    exceptions,
    pairwise,
    guard
  );
}

/**
 * Go's `(*Graph).syncNested` (`SyncNestedGeometry`): puts each container around its children,
 * each cluster and sequence in shape, and the children of a cluster member container inside
 * its padding.
 */
export function syncNestedGeometry(g: Graph): void {
  for (const n of g.nodes) {
    if (n.isContainer) positionContainerChildren(n, true);
    if (n.isClusterVessel) syncVesselGeometry(g, n);
    const seq = g.sequences.get(n);
    if (seq !== undefined) syncSequenceGeometry(seq);
  }
}

/** Part of Go's `SyncNestedGeometry`: a cluster vessel's cluster, and its members' children. */
function syncVesselGeometry(g: Graph, n: Node): void {
  const c = g.clusters.get(n);
  if (c === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
  syncClusterGeometry(c);
  // A member may be a container: its children keep the container's padding.
  for (const cn of c.nodes) {
    if (!cn.isContainer) continue;
    const padding = containerPadding(g, cn, true);
    for (const child of g.containers.get(cn) ?? []) {
      moveNodeWithChildren(child, padding.left, padding.top);
    }
  }
}

/**
 * Go's `(*Graph).allDescendantNodesGuarded` (`AllDescendantNodesWithWorkGuard`): the
 * descendants of `node`, not `node` itself, as a new list.
 */
export function allDescendantNodesWithWorkGuard(
  g: Graph,
  node: Node | undefined,
  includeClusterNodes: boolean,
  guard: WorkStepper
): Node[] {
  return appendDescendantNodesGuarded(g, [], node, includeClusterNodes, guard);
}

/**
 * Go's `(*Graph).allDescendantNodes` (`AllDescendantNodes`): with cluster members when the
 * purpose is to move every node, without (vessels only) to pick nodes to work on.
 */
export function allDescendantNodes(
  g: Graph,
  node: Node | undefined,
  includeClusterNodes: boolean
): Node[] {
  return allDescendantNodesWithWorkGuard(g, node, includeClusterNodes, UNBOUNDED_WORK);
}

/** Go's `(*Graph).isTreeSentinel` (`IsTreeSentinel`). */
export function isTreeSentinel(g: Graph, n: Node | undefined): boolean {
  return g.trees.has(n);
}

/**
 * Go's `(*Graph).CopyEntitiesFrom`: shares `other`'s containers, clusters, trees, sequences,
 * hubs, directions and common uncles (the same maps, as Go assigns them).
 */
export function copyEntitiesFrom(g: Graph, other: Graph): void {
  g.containers = other.containers;
  g.clusters = other.clusters;
  g.trees = other.trees;
  g.nodeToTree = other.nodeToTree;
  g.sequences = other.sequences;
  g.hubs = other.hubs;
  g.directions = other.directions;
  g.commonUncleSiblings = other.commonUncleSiblings;
  g.isRootHierarchy = other.isRootHierarchy;
  if (other.renderBudget !== undefined) g.renderBudget = other.renderBudget;
}

/** Go's `(*Graph).boundingBox(roundNodeDimensions)`. */
function graphBoundingBox(g: Graph, roundNodeDimensions: boolean): Bounds | undefined {
  const nodes = roundNodeDimensions ? fixedBounds(g.nodes) : unroundedFixedBounds(g.nodes);
  if (nodes === undefined) return undefined;
  let minX = nodes.tl.x;
  let minY = nodes.tl.y;
  let maxX = nodes.br.x;
  let maxY = nodes.br.y;
  for (const edge of g.edges) {
    const { tl, br } = edgeBoundingBoxValues(edge);
    if (Math.abs(tl.x) !== Infinity) {
      minX = Math.min(minX, tl.x);
      minY = Math.min(minY, tl.y);
      maxX = Math.max(maxX, br.x);
      maxY = Math.max(maxY, br.y);
    }
  }
  return { tl: { x: minX, y: minY }, br: { x: maxX, y: maxY } };
}

/** Go's `(*Graph).unroundedBounds`: the nodes' and edges' box, nothing rounded. */
export function graphUnroundedBounds(g: Graph): Bounds | undefined {
  return graphBoundingBox(g, false);
}

/** Go's `(*Graph).bounds` with each corner rounded; bounds.ts's `boundingBox` is the same. */
export function graphRoundedBounds(g: Graph): Bounds | undefined {
  const b = graphBoundingBox(g, true);
  if (b === undefined) return undefined;
  return {
    tl: { x: round(b.tl.x), y: round(b.tl.y) },
    br: { x: round(b.br.x), y: round(b.br.y) },
  };
}

/** Go's `(*Graph).area` (`Area`): the unrounded box's area; 0 for no nodes. */
export function graphArea(g: Graph): number {
  if (g.nodes.length === 0) return 0;
  const b = graphUnroundedBounds(g);
  if (b === undefined) throw new GoPanic('TALA Area found an unplaced node');
  return Math.abs(b.tl.x - b.br.x) * Math.abs(b.tl.y - b.br.y);
}

/** Go's `(*Graph).ContainerRDFSOrderUnbounded`: `containerRdfsOrder` without a budget. */
export function containerRdfsOrderUnbounded(g: Graph, root: Node | undefined): Node[] {
  return containerRdfsOrder(g, root, UNBOUNDED_WORK);
}
