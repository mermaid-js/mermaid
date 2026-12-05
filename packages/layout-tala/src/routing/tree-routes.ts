// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/tree_routes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/tree_routes.go (d2 411e9ce52): a tree
// edge's S-shaped path, `TreeEdgePath`, `isSentinelEdgeSource`, `treeEdgePath`,
// `treeEdgePathForBuild`, `alignedPortNodeForBuild` and `treeEdgeMidpoints`.

import { euclideanDistance } from '../geo/route.ts';
import { Orientation } from '../geo/orientation.ts';
import { getOpposite, isHorizontal, isVertical } from '../geo/orientation-methods.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sentinelNode } from '../layoutgraph/node-routing.ts';
import { TREE_PARENT_SPACING } from '../layoutgraph/geometry-policy.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { centerPortIndex, portIndices } from '../nodeshape/ports.ts';
import { nonNilEquals } from './ovg-edge.ts';
import { newOVGNode } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { OVGBuildGuard } from './ovg-resource.ts';
import { TREE_CHILD_ALIGNMENT_TOLERANCE } from './tuning.ts';

/** Go's `TreeEdgePath`: the two ports and two bends of a tree edge's S-shaped route. */
export interface TreeEdgePath {
  sourcePortNode: OVGNode;
  targetPortNode: OVGNode;
  sourceMidpoint: Point;
  targetMidpoint: Point;
  sourceOrientationToTarget: Orientation;
}

/** Go's routing `isSentinelEdgeSource`: the tree's node is its sentinel edge's source. */
export function isSentinelEdgeSourceTree(tree: Tree | undefined): boolean {
  return tree?.sentinelEdge !== undefined && tree.sentinelEdge.from === tree.node;
}

/** Go's `treeEdgePath`: the path, outside a build (nothing is charged). */
export function treeEdgePath(
  t: Tree,
  portNodes: ReadonlyMap<Node, readonly OVGNode[]>,
  portArrowheads: ReadonlyMap<OVGNode, ReadonlySet<Arrowhead>>
): TreeEdgePath {
  return treeEdgePathForBuild(t, portNodes, portArrowheads, undefined);
}

/**
 * Go's `treeEdgePathForBuild`: the path from the parent's center port on the tree's side to
 * the child's opposite one. When the parent port already carries other arrowheads, the
 * nearest parent port of that side that matches this edge's arrowhead is taken instead.
 */
export function treeEdgePathForBuild(
  t: Tree,
  portNodes: ReadonlyMap<Node, readonly OVGNode[]>,
  portArrowheads: ReadonlyMap<OVGNode, ReadonlySet<Arrowhead>>,
  guard: OVGBuildGuard | undefined
): TreeEdgePath {
  guard?.step();
  const parent = sentinelNode(t);
  const child = t.node;
  const parentPortIndex = centerPortIndex(parent.shape, t.orientation);
  const childPortIndex = centerPortIndex(child.shape, getOpposite(t.orientation));
  const parentPorts = portNodes.get(parent) ?? [];
  const centerPort = childPortsOf(portNodes, child)[childPortIndex] as OVGNode;
  const choice = { parentPorts, portArrowheads, guard };
  const parentPortNode = parentPortFor(t, parentPortIndex, centerPort.point, choice);
  const aligned = alignedPortNodeForBuild(t, parentPortNode, centerPort, guard);
  // An aligned port may be new; resolve it to the child's port at that point, which the build
  // made an OVG node (addTreeNodes), so that later lookups find the canonical node.
  const childPortNode = canonicalPort(childPortsOf(portNodes, child), aligned, guard);
  const [parentMidpoint, childMidpoint] = treeEdgeMidpoints(
    parent,
    t.orientation,
    parentPortNode.point,
    childPortNode.point
  );
  if (isSentinelEdgeSourceTree(t)) {
    return {
      sourcePortNode: childPortNode,
      targetPortNode: parentPortNode,
      sourceMidpoint: childMidpoint,
      targetMidpoint: parentMidpoint,
      sourceOrientationToTarget: t.orientation,
    };
  }
  return {
    sourcePortNode: parentPortNode,
    targetPortNode: childPortNode,
    sourceMidpoint: parentMidpoint,
    targetMidpoint: childMidpoint,
    sourceOrientationToTarget: getOpposite(t.orientation),
  };
}

function childPortsOf(
  portNodes: ReadonlyMap<Node, readonly OVGNode[]>,
  child: Node
): readonly OVGNode[] {
  return portNodes.get(child) ?? [];
}

/** The child's port at the point of `port`, or `port` when the child has none there. */
function canonicalPort(
  ports: readonly OVGNode[],
  port: OVGNode,
  guard: OVGBuildGuard | undefined
): OVGNode {
  for (const portNode of ports) {
    guard?.step();
    if (nonNilEquals(portNode.point, port.point)) return portNode;
  }
  return port;
}

/**
 * The parent's port for the tree edge: its center port on the tree's side, unless that port
 * already carries other arrowheads and another port of the side, nearest the child's,
 * carries this edge's or none.
 */
function parentPortFor(
  t: Tree,
  parentPortIndex: number,
  target: Point,
  choice: PortChoice
): OVGNode {
  const centerPort = choice.parentPorts[parentPortIndex] as OVGNode;
  const arrowheads = choice.portArrowheads.get(centerPort);
  if (arrowheads === undefined || arrowheads.size === 0) return centerPort;
  const edge = t.sentinelEdge as Edge;
  const arrowhead = isSentinelEdgeSourceTree(t) ? edge.targetArrowhead : edge.sourceArrowhead;
  if (arrowheads.has(arrowhead)) return centerPort;
  const parent = sentinelNode(t);
  return closestMatchingPort(t, parent, parentPortIndex, target, arrowhead, choice) ?? centerPort;
}

interface PortChoice {
  readonly parentPorts: readonly OVGNode[];
  readonly portArrowheads: ReadonlyMap<OVGNode, ReadonlySet<Arrowhead>>;
  readonly guard: OVGBuildGuard | undefined;
}

/** The parent port of the tree's side nearest the child's port whose arrowheads match. */
function closestMatchingPort(
  t: Tree,
  parent: Node,
  parentPortIndex: number,
  target: Point,
  arrowhead: Arrowhead,
  choice: PortChoice
): OVGNode | undefined {
  let closestPort: OVGNode | undefined;
  let closestDistance = Infinity;
  for (const portIndex of portIndices(parent.shape, t.orientation)) {
    choice.guard?.step();
    if (portIndex === parentPortIndex) continue;
    const port = choice.parentPorts[portIndex] as OVGNode;
    const used = choice.portArrowheads.get(port);
    if (used !== undefined && !used.has(arrowhead)) continue;
    const distance = euclideanDistance(port.point.x, port.point.y, target.x, target.y);
    if (distance < closestDistance) {
      closestPort = port;
      closestDistance = distance;
    }
  }
  return closestPort;
}

const END_OF_NODE_BUFFER = 5;

/**
 * Go's `alignedPortNodeForBuild`: when the two nodes are aligned across the tree's axis (to
 * the tolerance) but their ports are not, a child port in line with the parent's, so that the
 * edge stays straight.
 */
function alignedPortNodeForBuild(
  tree: Tree,
  parentPort: OVGNode,
  childPort: OVGNode,
  guard: OVGBuildGuard | undefined
): OVGNode {
  const parent = sentinelNode(tree);
  const child = tree.node;
  const within = (a: number, b: number) => Math.abs(a - b) <= TREE_CHILD_ALIGNMENT_TOLERANCE;
  const derived = (point: Point) =>
    guard === undefined ? newOVGNode(point) : guard.newDerivedNode(point);
  const t = child.topLeft as Point;
  const p = parentPort.point;
  const c = childPort.point;
  if (
    isVertical(tree.orientation) &&
    within(center(parent).x, center(child).x) &&
    p.x !== c.x &&
    t.x + END_OF_NODE_BUFFER < p.x &&
    p.x < t.x + child.width - END_OF_NODE_BUFFER
  ) {
    return derived(newPoint(p.x, c.y));
  }
  if (
    isHorizontal(tree.orientation) &&
    within(center(parent).y, center(child).y) &&
    p.y !== c.y &&
    t.y + END_OF_NODE_BUFFER < p.y &&
    p.y < t.y + child.height - END_OF_NODE_BUFFER
  ) {
    return derived(newPoint(c.x, p.y));
  }
  return childPort;
}

/**
 * Go's `treeEdgeMidpoints`: the two bends of a tree edge, half the tree spacing out from the
 * parent on the tree's side (also when the child is further away, for a label).
 */
export function treeEdgeMidpoints(
  parent: Node,
  treeOrientation: Orientation,
  parentPort: Point,
  childPort: Point
): [Point, Point] {
  const parentMidpoint = newPoint(0, 0);
  const childMidpoint = newPoint(0, 0);
  const t = parent.topLeft as Point;
  const half = TREE_PARENT_SPACING / 2;
  if (treeOrientation === Orientation.Left || treeOrientation === Orientation.Right) {
    parentMidpoint.y = parentPort.y;
    childMidpoint.y = childPort.y;
    const centerX = treeOrientation === Orientation.Left ? t.x - half : t.x + parent.width + half;
    parentMidpoint.x = centerX;
    childMidpoint.x = centerX;
  } else if (treeOrientation === Orientation.Top || treeOrientation === Orientation.Bottom) {
    parentMidpoint.x = parentPort.x;
    childMidpoint.x = childPort.x;
    const centerY = treeOrientation === Orientation.Top ? t.y - half : t.y + parent.height + half;
    parentMidpoint.y = centerY;
    childMidpoint.y = centerY;
  }
  return [parentMidpoint, childMidpoint];
}
