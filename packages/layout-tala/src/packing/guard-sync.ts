// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/guard.go (d2 411e9ce52): the guarded
// geometry of bin packing. `binPackWrapChildren`, `binPackMoveNodeWithChildren`,
// `binPackPositionContainerChildren`, `binPackClusterGeometryWork`, `binPackRDFSFrame`,
// `binPackReverseDFSWalk`, `binPackSyncClusters` and `binPackSyncSequences`.

import { GoPanic } from '../go-runtime/panic.ts';
import { fixedBoundingBox } from '../graphbounds/bounds.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { ClusterGeometryWork } from '../layoutgraph/cluster-geometry.ts';
import { syncClusterGeometry } from '../layoutgraph/cluster-geometry.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { allDescendantNodesWithWorkGuard } from '../layoutgraph/graph-placement.ts';
import type { Bounds } from '../layoutgraph/node-fit.ts';
import {
  containerPadding,
  fitToBoundingBox,
  insidePlacement,
  needsAutomaticCaptionRoom,
  needsCenteredLabelWidth,
} from '../layoutgraph/node-fit.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { syncSequenceGeometry } from '../layoutgraph/sequence-geometry.ts';
import type { WorkGuard } from '../limits/work.ts';

/** The children of a container, which must all be placed. */
function placedChildren(graph: Graph, node: Node): Node[] {
  return graph.containers.get(node) ?? [];
}

/**
 * The loop `binPackWrapChildren` and `binPackPositionContainerChildren` share: widens
 * `bounds` for the wide centred captions of the children on its left or right edge.
 */
function widenForCenteredLabels(
  node: Node,
  children: readonly Node[],
  bounds: Bounds,
  guard: WorkGuard
): void {
  guard.add(children.length);
  const wideAutomatic = needsAutomaticCaptionRoom(node, children);
  const { tl, br } = bounds;
  for (const child of children) {
    guard.step();
    const topLeft = child.topLeft;
    if (topLeft === undefined) {
      throw new InvariantError('BinPack container contains an unplaced child');
    }
    const label = child.label;
    if (label === undefined || !needsCenteredLabelWidth(child, wideAutomatic)) continue;
    if (topLeft.x !== tl.x && topLeft.x + child.width !== br.x) continue;
    tl.x = Math.min(tl.x, Math.floor(topLeft.x + (child.width / 2 - label.width / 2)));
    br.x = Math.max(br.x, Math.ceil(topLeft.x + child.width - (child.width / 2 - label.width / 2)));
  }
}

/** Go's `binPackWrapChildren`: fits a container round its children, which keep their place. */
export function binPackWrapChildren(root: Node, guard: WorkGuard): void {
  if (!isContainerNode(root)) return;
  const graph = root.graph as Graph;
  const children = placedChildren(graph, root);
  const padding = containerPadding(graph, root, false);
  const bounds = fixedBoundingBox(children, guard);
  widenForCenteredLabels(root, children, bounds, guard);
  fitToBoundingBox(root, bounds, padding);
  const { tl, br } = bounds;
  const inside = insidePlacement(root, br.x - tl.x, br.y - tl.y, padding);
  translate(root, tl.x - inside.x, tl.y - inside.y);
}

/** Go's `binPackMoveNodeWithChildren`: moves a node and every descendant. */
export function binPackMoveNodeWithChildren(
  node: Node,
  dx: number,
  dy: number,
  guard: WorkGuard
): void {
  guard.step();
  if (dx === 0 && dy === 0) return;
  const graph = node.graph;
  if (node.topLeft === undefined || graph === undefined) {
    throw new InvariantError('BinPack cannot move an unplaced node or a node without a graph');
  }
  translate(node, dx, dy);
  for (const child of allDescendantNodesWithWorkGuard(graph, node, true, guard)) {
    guard.step();
    if (child.topLeft === undefined) {
      throw new InvariantError('BinPack cannot move an unplaced descendant');
    }
    translate(child, dx, dy);
  }
}

/** Go's `binPackPositionContainerChildren`: moves the children to the container's inside. */
export function binPackPositionContainerChildren(node: Node, guard: WorkGuard): void {
  guard.step();
  if (!isContainerNode(node)) return;
  const graph = node.graph;
  if (graph === undefined) throw new InvariantError('BinPack container has no graph');
  const children = placedChildren(graph, node);
  const bounds = fixedBoundingBox(children, guard);
  widenForCenteredLabels(node, children, bounds, guard);
  const { tl, br } = bounds;
  const inside = insidePlacement(node, br.x - tl.x, br.y - tl.y, {
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  });
  const dx = inside.x - tl.x;
  const dy = inside.y - tl.y;
  for (const child of children) binPackMoveNodeWithChildren(child, dx, dy, guard);
}

/** Go's `binPackClusterGeometryWork`: a cluster sync charged to the stage's guard. */
function binPackClusterGeometryWork(guard: WorkGuard): ClusterGeometryWork {
  return {
    step: () => guard.step(),
    moveNodeWithChildren: (node, dx, dy) => binPackMoveNodeWithChildren(node, dx, dy, guard),
    positionContainerChildren: (node) => binPackPositionContainerChildren(node, guard),
  };
}

/** Go's `binPackRDFSFrame`. */
interface RdfsFrame {
  node: Node;
  phase: number;
  index: number;
}

/** The children `binPackReverseDFSWalk` visits in a frame's phase, or `undefined` to apply. */
function phaseChildren(frame: RdfsFrame, graph: Graph): readonly Node[] | undefined {
  if (frame.phase === 0) {
    return isContainerNode(frame.node) ? (graph.containers.get(frame.node) ?? []) : [];
  }
  if (frame.phase === 1) {
    if (frame.node.isClusterVessel) {
      const cluster = graph.clusters.get(frame.node);
      if (cluster === undefined) {
        throw new InvariantError(
          'BinPack reverse traversal found a cluster vessel without a cluster'
        );
      }
      return cluster.nodes;
    }
    return graph.sequences.get(frame.node)?.nodes ?? [];
  }
  return undefined;
}

/**
 * Go's `binPackReverseDFSWalk`: `apply` on every node under `root`, each after its container
 * children and then its cluster or sequence members, with one unit per frame visit.
 */
export function binPackReverseDFSWalk(
  root: Node,
  apply: (node: Node) => void,
  guard: WorkGuard
): void {
  const stack: RdfsFrame[] = [{ node: root, phase: 0, index: 0 }];
  const active = new Set<Node>([root]);
  for (let frame = stack.at(-1); frame !== undefined; frame = stack.at(-1)) {
    guard.step();
    const graph = frame.node.graph;
    if (graph === undefined) {
      throw new InvariantError('BinPack reverse traversal found a node without a graph');
    }
    const children = phaseChildren(frame, graph);
    if (children === undefined) {
      apply(frame.node);
      active.delete(frame.node);
      stack.pop();
      continue;
    }
    const child = children[frame.index];
    if (child === undefined) {
      frame.phase++;
      frame.index = 0;
      continue;
    }
    frame.index++;
    if (active.has(child)) {
      throw new InvariantError('BinPack reverse traversal found a topology cycle');
    }
    active.add(child);
    stack.push({ node: child, phase: 0, index: 0 });
  }
}

/** Go's `binPackSyncClusters`: syncs every cluster, nested ones first, on the stage's guard. */
export function binPackSyncClusters(graph: Graph, guard: WorkGuard): void {
  if (graph.clusters.size === 0) return;
  const work = binPackClusterGeometryWork(guard);
  for (const root of graph.nodes) {
    guard.step();
    binPackReverseDFSWalk(
      root,
      (node) => {
        if (!node.isClusterVessel) return;
        const cluster = graph.clusters.get(node);
        // Go calls the method on the nil cluster and panics.
        if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
        syncClusterGeometry(cluster, work);
      },
      guard
    );
  }
}

/** Go's `binPackSyncSequences`: syncs every sequence, nested ones first, on the stage's guard. */
export function binPackSyncSequences(graph: Graph, guard: WorkGuard): void {
  if (graph.sequences.size === 0) return;
  for (const root of graph.nodes) {
    guard.step();
    binPackReverseDFSWalk(
      root,
      (node) => {
        const sequence = graph.sequences.get(node);
        if (sequence !== undefined) syncSequenceGeometry(sequence, guard);
      },
      guard
    );
  }
}
