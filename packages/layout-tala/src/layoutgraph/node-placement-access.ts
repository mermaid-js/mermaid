// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph (d2 411e9ce52): the small node,
// edge, label and tree questions node placement asks. From node.go: `deltaToGuarded`,
// `doesOverlapAt` (exported as `DoesOverlapAt`), `isAdjacentTo`, `distanceBetweenCenters`,
// `distance`, `isMajorityTarget` and `DebugID`; from edge.go: `isBidirectional`,
// `isUndirected`, `hasArrowTo`, `arrowheadTo` and `isTargetedTo`; from label.go and icon.go:
// `PositionFixed` and `FixPosition`; from tree.go: `root`; from cluster.go:
// `ClusterArrangement.Flip` and `(*Cluster).DebugID`; from sequence.go: `(*Sequence).DebugID`;
// from placement_access.go: `IsClass`; from tree_access.go: `AddIncidentEdgeUnchecked`.

import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import { KIND_TYPES } from '../nodeshape/shape.ts';
import { COLUMN, ROW } from './cluster.ts';
import type { Cluster, ClusterArrangement } from './cluster.ts';
import { hasSourceArrow, hasTargetArrow, isDirected } from './edge-arrows.ts';
import type { Arrowhead } from './edge-style.ts';
import type { Edge } from './edge.ts';
import type { Icon, Label } from './label.ts';
import { distanceTo } from './node-geometry.ts';
import { boxesOverlapWithPadding, deltaTo, deltaToCounted } from './node-overlap.ts';
import { addEdgeToNode } from './node.ts';
import type { Node } from './node.ts';
import type { Sequence } from './sequence.ts';
import type { Tree } from './tree.ts';
import type { WorkStepper } from './work.ts';

const CLASS_KIND = KIND_TYPES.indexOf('Class');

/**
 * Go's `(*Node).deltaToGuarded`: `deltaTo`, then one guard step per edge it inspected. The
 * spacing has no side effects, so charging afterwards fails where Go's interleaved steps do.
 */
export function deltaToGuarded(
  n1: Node,
  n2: Node,
  atPoint: Point,
  guard: WorkStepper | undefined
): number {
  const { delta, units } = deltaToCounted(n1, n2, atPoint);
  if (guard !== undefined) {
    for (let i = 0; i < units; i++) guard.step();
  }
  return delta;
}

/** Go's `(*Node).doesOverlapAt` (`DoesOverlapAt`): `n1`, placed at `p`, overlaps `n2`. */
export function doesOverlapAt(n1: Node, n2: Node, p: Point): boolean {
  const delta = deltaTo(n1, n2, p);
  const b1 = { topLeft: p, width: n1.width, height: n1.height };
  return boxesOverlapWithPadding(
    b1,
    { topLeft: placed(n2), width: n2.width, height: n2.height },
    delta
  );
}

/**
 * Go's `(*Node).isAdjacentTo` (`IsAdjacentTo`): within a cell (with sizes) or a unit (as
 * points).
 */
export function isAdjacentTo(nodeA: Node, nodeB: Node, includeSizes: boolean): boolean {
  const d = distanceTo(nodeA, nodeB, includeSizes);
  if (includeSizes) {
    const graph = nodeA.graph;
    if (graph === undefined) throw new GoPanic(`TALA node ${String(nodeA.id)} has no graph`);
    return d <= graph.cellSize;
  }
  return d <= 1.0;
}

function placed(node: Node): Point {
  const topLeft = node.topLeft;
  if (topLeft === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no position`);
  return topLeft;
}

/** Go's `(*Node).distanceBetweenCenters`: a twentieth of the smaller centre offset. */
export function distanceBetweenCenters(nodeA: Node, nodeB: Node, includeSizes: boolean): number {
  const c = 1.0 / 20.0;
  const a = placed(nodeA);
  const b = placed(nodeB);
  let xCenter = Math.abs(a.x - b.x);
  let yCenter = Math.abs(a.y - b.y);
  if (includeSizes) {
    const nodeAWidth = nodeA.width;
    const nodeAHeight = nodeA.height;
    const nodeBWidth = nodeB.width;
    const nodeBHeight = nodeB.height;
    xCenter = Math.abs(a.x + nodeAWidth / 2 - (b.x + nodeBWidth / 2)) / (nodeAWidth + nodeBWidth);
    yCenter =
      Math.abs(a.y + nodeAHeight / 2 - (b.y + nodeBHeight / 2)) / (nodeAHeight + nodeBHeight);
  }
  return c * Math.min(xCenter, yCenter);
}

/** Go's `(*Node).distance`: the box distance plus the centre term. */
export function nodeDistance(nodeA: Node, nodeB: Node, includeSizes: boolean): number {
  return (
    distanceTo(nodeA, nodeB, includeSizes) + distanceBetweenCenters(nodeA, nodeB, includeSizes)
  );
}

/** Go's `(*Node).isMajorityTarget` (`IsMajorityTarget`): more directed edges arrive than leave. */
export function isMajorityTarget(n: Node): boolean {
  let counter = 0;
  for (const e of n.edges) {
    if (isDirected(e)) {
      if (isTargetedTo(e, n)) counter++;
      else counter--;
    }
  }
  return counter > 0;
}

/** Go's `(*Node).IsClass`. */
export function isClass(node: Node | undefined): boolean {
  return node !== undefined && node.shape.kind === CLASS_KIND;
}

/** Go's `(*Node).AddIncidentEdgeUnchecked`: puts a graph-owned edge back on the node. */
export function addIncidentEdgeUnchecked(node: Node, edge: Edge): void {
  addEdgeToNode(node, edge);
}

/** Go's `(*Edge).isBidirectional` (`IsBidirectional`). */
export function isBidirectional(edge: Edge): boolean {
  return hasSourceArrow(edge) && hasTargetArrow(edge);
}

/** Go's `(*Edge).isUndirected` (`IsUndirected`). */
export function isUndirected(edge: Edge): boolean {
  return !hasSourceArrow(edge) && !hasTargetArrow(edge);
}

/** Go's `(*Edge).hasArrowTo` (`HasArrowTo`): the edge has an arrowhead at `node`. */
export function hasArrowTo(edge: Edge, node: Node): boolean {
  return (node === edge.from && hasSourceArrow(edge)) || (node === edge.to && hasTargetArrow(edge));
}

/** Go's `(*Edge).arrowheadTo` (`ArrowheadTo`): the arrowhead at `node`'s end. */
export function arrowheadTo(edge: Edge, node: Node): Arrowhead {
  return node === edge.from ? edge.sourceArrowhead : edge.targetArrowhead;
}

/** Go's `(*Edge).isTargetedTo`. */
export function isTargetedTo(edge: Edge, n: Node): boolean {
  return hasArrowTo(edge, n);
}

/** Go's `(*Label).PositionFixed`. */
export function labelPositionFixed(l: Label): boolean {
  return l.positionFixed;
}

/** Go's `(*Label).FixPosition`. */
export function fixLabelPosition(l: Label): void {
  l.positionFixed = true;
}

/** Go's `(*Icon).PositionFixed`. */
export function iconPositionFixed(i: Icon): boolean {
  return i.positionFixed;
}

/** Go's `(*Icon).FixPosition`. */
export function fixIconPosition(i: Icon): void {
  i.positionFixed = true;
}

/** Go's `(*Tree).root`: the top of the tree's parent chain. */
export function treeRoot(tree: Tree): Tree {
  let current = tree;
  while (current.parent !== undefined) current = current.parent;
  return current;
}

/** Go's `(ClusterArrangement).Flip`: `Row` for anything but `Row`, which gives `Column`. */
export function flipClusterArrangement(ca: ClusterArrangement): ClusterArrangement {
  return ca === ROW ? COLUMN : ROW;
}

/** Go's `(*Node).DebugID`: the D2 id, the group it stands for, or the number. */
export function nodeDebugId(n: Node | undefined): string {
  if (n === undefined) return 'nil';
  if (n.d2Id !== undefined) return n.d2Id;
  if (n.isClusterVessel) {
    const cluster = n.graph?.clusters.get(n);
    if (cluster === undefined) throw new GoPanic('TALA cluster vessel has no cluster');
    return 'Cluster vessel of: ' + clusterDebugId(cluster);
  }
  if (n.graph !== undefined && n.graph.sequences.size > 0) {
    const s = n.graph.sequences.get(n);
    if (s !== undefined) return 'Sequence vessel of: ' + sequenceDebugId(s);
  }
  return String(n.id);
}

/** Go's `(*Cluster).DebugID`. */
export function clusterDebugId(cluster: Cluster): string {
  return '[' + cluster.nodes.map(nodeDebugId).join(', ') + ']; Arrangement: ' + cluster.arrangement;
}

/** Go's `(*Sequence).DebugID`. */
export function sequenceDebugId(s: Sequence): string {
  return '[' + s.nodes.map(nodeDebugId).join(', ') + ']';
}
