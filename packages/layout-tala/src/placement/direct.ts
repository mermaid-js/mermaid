// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/direct.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/direct.go (d2 411e9ce52): mirroring
// a placed level toward its dominant edge direction: the direction counts, `transformsTo`,
// `containerEdgeDirections`, `distinctEdgeDirections`, `hasFixedDescendant`, `mirrorAxes` and
// `direct`.

import { getOpposite, isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { PRECISION, precisionCompare } from '../geo/precision.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { directedEndpoints } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { rdfsWalk } from '../layoutgraph/graph-walk.ts';
import { direction as graphDirection } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { positionContainerChildren } from '../layoutgraph/node-fit.ts';
import { effectiveContainer, orientation } from '../layoutgraph/node-geometry.ts';
import { allReachableNodesContext } from '../layoutgraph/node-reachability.ts';
import { mirrorNode } from '../layoutgraph/node-routing.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import {
  addOp,
  commitTransaction,
  newRequestTransaction,
  rollbackTransaction,
} from '../layoutgraph/transaction.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { edgeLength } from '../placementcost/index.ts';
import { restoreNodePositions, snapshotNodePositionsContext } from './types.ts';
import { sortStableFunc } from '../xsort/index.ts';

/** Go's `directionCounts`. */
export interface DirectionCounts {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const noCounts = (): DirectionCounts => ({ left: 0, right: 0, top: 0, bottom: 0 });

/** Go's `(*directionCounts).add`. */
function addDirectionCounts(counts: DirectionCounts, other: DirectionCounts): void {
  counts.left += other.left;
  counts.right += other.right;
  counts.top += other.top;
  counts.bottom += other.bottom;
}

/** Go's `edgeDirectionCounts`: the sides a directed edge runs toward. */
export function edgeDirectionCounts(edge: Edge): DirectionCounts {
  const counts = noCounts();
  const ends = directedEndpoints(edge);
  if (ends === undefined) return counts;
  switch (getOpposite(orientation(ends.from, ends.to))) {
    case Orientation.Left:
      counts.left++;
      break;
    case Orientation.TopLeft:
      counts.top++;
      counts.left++;
      break;
    case Orientation.BottomLeft:
      counts.bottom++;
      counts.left++;
      break;
    case Orientation.Right:
      counts.right++;
      break;
    case Orientation.TopRight:
      counts.top++;
      counts.right++;
      break;
    case Orientation.BottomRight:
      counts.bottom++;
      counts.right++;
      break;
    case Orientation.Top:
      counts.top++;
      break;
    case Orientation.Bottom:
      counts.bottom++;
      break;
    case Orientation.NONE:
      break;
  }
  return counts;
}

/** Go's `directionTransforms`. */
export interface DirectionTransforms {
  mirrorX: boolean;
  mirrorY: boolean;
}

export interface DirectionCount {
  direction: Orientation;
  count: number;
}

/** Go's `compareDirectionCounts`: by count, descending, then the preferred direction first. */
export function compareDirectionCounts(
  a: DirectionCount,
  b: DirectionCount,
  preferred: Orientation
): number {
  if (b.count !== a.count) return b.count < a.count ? -1 : 1;
  const aPreferred = a.direction === preferred;
  const bPreferred = b.direction === preferred;
  if (aPreferred && !bPreferred) return -1;
  if (!aPreferred && bPreferred) return 1;
  return 0;
}

/** Go's `(directionCounts).transformsTo`: the mirrors that turn the counts toward `dir`. */
export function transformsTo(counts: DirectionCounts, dir: Orientation): DirectionTransforms {
  const values: DirectionCount[] = [
    { direction: Orientation.Right, count: counts.right },
    { direction: Orientation.Bottom, count: counts.bottom },
    { direction: Orientation.Left, count: counts.left },
    { direction: Orientation.Top, count: counts.top },
  ];
  // Go's xsort.StableFunc.
  sortStableFunc(values, (a, b) => compareDirectionCounts(a, b, dir));
  const primary = values[0] as DirectionCount;
  let secondary = values[1] as DirectionCount;
  if (secondary.direction === getOpposite(primary.direction))
    secondary = values[2] as DirectionCount;
  let target = dir;
  if (target === Orientation.NONE) {
    target = isHorizontal(primary.direction) ? Orientation.Right : Orientation.Bottom;
  }
  let xDirection: Orientation = Orientation.Right;
  let yDirection: Orientation = Orientation.Bottom;
  if (isHorizontal(target)) xDirection = target;
  else yDirection = target;
  const transforms: DirectionTransforms = { mirrorX: false, mirrorY: false };
  if (isHorizontal(primary.direction)) transforms.mirrorX = primary.direction !== xDirection;
  else transforms.mirrorY = primary.direction !== yDirection;
  if (secondary.count > (values[3] as DirectionCount).count) {
    if (isHorizontal(secondary.direction)) transforms.mirrorX = secondary.direction !== xDirection;
    else transforms.mirrorY = secondary.direction !== yDirection;
  }
  return transforms;
}

/** Go's `containerEdgeDirections`: the counts of the container's edges, each once. */
function containerEdgeDirections(
  graph: Graph,
  container: Node | undefined
): { counts: DirectionCounts; counted: Set<Edge> } {
  const counted = new Set<Edge>();
  const counts = noCounts();
  for (const node of graph.containers.get(container) ?? []) {
    if (node.graph !== graph) continue;
    for (const edge of node.edges) {
      if (counted.has(edge)) continue;
      counted.add(edge);
      addDirectionCounts(counts, edgeDirectionCounts(edge));
    }
  }
  return { counts, counted };
}

/**
 * Go's `distinctEdgeDirections`: the counts with parallel visible edges counted once. Go
 * walks a map; the counts do not depend on the order.
 */
function distinctEdgeDirections(edges: ReadonlySet<Edge>): DirectionCounts {
  const counts = noCounts();
  const first = edges.values().next().value;
  const guard = new WorkGuard(
    'DistinctEdgeDirections',
    MAX_ENGINE_EDGES,
    first?.from.graph?.renderBudget
  );
  const seen = new Map<Node, Set<Node>>();
  for (const edge of edges) {
    guard.step();
    const ends = directedEndpoints(edge);
    if (ends === undefined) continue;
    if (!edge.isInvisible) {
      let targets = seen.get(ends.from);
      if (targets === undefined) {
        targets = new Set();
        seen.set(ends.from, targets);
      }
      if (targets.has(ends.to)) continue;
      targets.add(ends.to);
    }
    addDirectionCounts(counts, edgeDirectionCounts(edge));
  }
  return counts;
}

/** Part of Go's `hasFixedDescendant`: one of `nodes` has a fixed descendant. */
function anyFixedDescendant(nodes: Iterable<Node>): boolean {
  for (const child of nodes) if (hasFixedDescendant(child)) return true;
  return false;
}

/** Part of Go's `hasFixedDescendant`: the cluster's members, or else the sequence's nodes. */
function groupHasFixedDescendant(graph: Graph, node: Node): boolean {
  if (node.isClusterVessel) {
    const cluster = graph.clusters.get(node);
    if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
    return anyFixedDescendant(cluster.nodes);
  }
  const sequence = graph.sequences.get(node);
  return sequence !== undefined && anyFixedDescendant(sequence.nodes);
}

/** Go's `hasFixedDescendant`: the node or something inside it is pinned. */
export function hasFixedDescendant(node: Node): boolean {
  if (node.fixedTopLeft !== undefined) return true;
  const graph = node.graph;
  if (graph === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no graph`);
  if (node.isContainer && anyFixedDescendant(graph.containers.get(node) ?? [])) return true;
  return groupHasFixedDescendant(graph, node);
}

/** The containers that the graph's nodes reach through edges, containers and trees. */
function reachableContainers(graph: Graph, guard: WorkGuard): Set<Node | undefined> {
  const containers = new Set<Node | undefined>();
  const visited = new Set<Node>();
  const reach = { includeContainers: true, includeNears: true, traverseTrees: false };
  for (const node of graph.nodes) {
    if (visited.has(node)) continue;
    for (const current of allReachableNodesContext(node, reach, undefined, guard)) {
      visited.add(current);
      containers.add(current.container);
    }
  }
  return containers;
}

/**
 * Go's `mirrorAxes`: mirrors every node of a reachable container over the chosen axes (and
 * the trees' orientations with them). Puts the positions and orientations back if it throws.
 */
export function mirrorAxes(graph: Graph, mirrorX: boolean, mirrorY: boolean): void {
  const guard = new WorkGuard('MirrorAxesReachability', MAX_ENGINE_WORK_UNITS, graph.renderBudget);
  const containers = reachableContainers(graph, guard);
  const originalPositions = snapshotNodePositionsContext('MirrorAxes', graph.nodes);
  const originalTreeOrientations = new Map<Tree, Orientation>();
  for (const snapshot of originalPositions) {
    const tree = graph.nodeToTree.get(snapshot.node);
    if (tree !== undefined) originalTreeOrientations.set(tree, tree.orientation);
  }
  let complete = false;
  try {
    const mirrored = new Set<Node>();
    const mirror = (node: Node): void => {
      guard.step();
      if (mirrored.has(node)) return;
      if (containers.has(effectiveContainer(node))) {
        mirrorNode(node, mirrorX, mirrorY);
        mirrored.add(node);
        const tree = graph.nodeToTree.get(node);
        if (
          tree !== undefined &&
          ((mirrorX && isHorizontal(tree.orientation)) || (mirrorY && isVertical(tree.orientation)))
        ) {
          tree.orientation = getOpposite(tree.orientation);
        }
      }
      positionContainerChildren(node, true);
    };
    for (const node of graph.nodes) if (!mirrored.has(node)) rdfsWalk(node, mirror);
    complete = true;
  } finally {
    if (!complete) {
      restoreNodePositions(originalPositions);
      for (const [tree, o] of originalTreeOrientations) tree.orientation = o;
    }
  }
}

/** Go's `directOptions`. */
export interface DirectOptions {
  checkEdgeLength?: boolean;
}

/** Nothing of the level may be mirrored: a pin inside, or a sequence with abductions. */
function mayMirror(graph: Graph, nodes: readonly Node[]): boolean {
  for (const node of nodes) {
    if (hasFixedDescendant(node)) return false;
    const sequence = graph.sequences.get(node);
    if (sequence !== undefined && sequence.edgeAbductions.length > 0) return false;
    if (node.sequence !== undefined && node.sequence.edgeAbductions.length > 0) return false;
  }
  return true;
}

/** The transforms, with the selected-seed trial's distinct-direction alternative. */
function chooseTransforms(
  ctx: RunContext,
  graph: Graph,
  nodes: readonly Node[],
  container: Node | undefined
): DirectionTransforms {
  const dir = graphDirection(graph, container);
  const trial = ctx.orientationTrial;
  const { counts, counted } = containerEdgeDirections(graph, container);
  let transforms = transformsTo(counts, dir);
  // A connected tree cannot contain parallel returns; an uncontested axis votes the same.
  const contested =
    (isHorizontal(dir) && counts.left > 0 && counts.right > 0) ||
    (isVertical(dir) && counts.top > 0 && counts.bottom > 0);
  if (
    trial !== undefined &&
    (trial.distinctDirections || !trial.directionEligible) &&
    dir !== Orientation.NONE &&
    counted.size >= nodes.length &&
    contested
  ) {
    const alternative = transformsTo(distinctEdgeDirections(counted), dir);
    if (
      (isHorizontal(dir) && alternative.mirrorX !== transforms.mirrorX) ||
      (isVertical(dir) && alternative.mirrorY !== transforms.mirrorY)
    ) {
      trial.directionEligible = true;
      if (trial.distinctDirections) transforms = alternative;
    }
  }
  return transforms;
}

const MIRROR_LENGTH = {
  edgeAbductions: undefined,
  includeNodeSizes: true,
  enforceMinimumGap: false,
  penalizeDirection: true,
};

/**
 * Go's `direct`: mirrors a placed level toward its dominant edge direction; with
 * `checkEdgeLength`, only when that does not lengthen the edges.
 */
export function direct(
  ctx: RunContext,
  graph: Graph,
  nodes: readonly Node[],
  container: Node | undefined,
  options: DirectOptions
): void {
  const first = nodes[0];
  if (first === undefined || first.hierarchy !== undefined) return;
  if (!mayMirror(graph, nodes)) return;
  const transforms = chooseTransforms(ctx, graph, nodes, container);
  if (!transforms.mirrorX && !transforms.mirrorY) return;
  if (options.checkEdgeLength !== true) {
    mirrorAxes(graph, transforms.mirrorX, transforms.mirrorY);
    return;
  }
  const currentLength = edgeLength(graph, MIRROR_LENGTH);
  const transaction = newRequestTransaction(graph, ctx, { affectContainers: true });
  addOp(transaction, () => mirrorAxes(graph, transforms.mirrorX, transforms.mirrorY));
  if (commitTransaction(transaction) !== undefined) return;
  let newLength: number;
  try {
    newLength = edgeLength(graph, MIRROR_LENGTH);
  } catch (error) {
    rollbackTransaction(transaction);
    throw error;
  }
  if (precisionCompare(newLength, currentLength, PRECISION) > 0) rollbackTransaction(transaction);
}
