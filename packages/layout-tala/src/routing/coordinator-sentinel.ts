// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/coordinator.go (d2 411e9ce52): a tree
// edge's route (`routeSentinelEdge`, `routeInSShape`). Between a parent and its child the
// ideal route is a straight line or an S-shaped bend:
//
//          ┌───┐        ┌───┐
//          │   │        │   │
//          └─▲─┘        └─▲─┘
//        ┌───┴───┐        │
//      ┌─┴─┐   ┌─┴─┐    ┌─┴─┐
//      │   │   │   │    │   │
//      └───┘   └───┘    └───┘

import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { isDescendantOf } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { RoutingError } from './errors.ts';
import { nonNilEquals } from './ovg-edge.ts';
import { adjacentOVGNode, isPort, portOwners } from './ovg-node.ts';
import type { OVGNode } from './ovg-node.ts';
import type { Route } from './route.ts';
import { treeEdgePath } from './tree-routes.ts';
import type { TreeEdgePath } from './tree-routes.ts';

/** A port on the way belongs to one of the edge's ends or to something around one. */
function hasValidOwner(n: OVGNode, edge: Edge): boolean {
  for (const owner of portOwners(n).keys()) {
    if (isDescendantOf(edge.from, owner) || isDescendantOf(edge.to, owner)) return true;
  }
  return false;
}

/**
 * Go's `routeSentinelEdge`: the route of the tree's sentinel edge, from its parent to the
 * tree's node (the child). Throws, where Go returns an error, when the S shape is not in the
 * OVG or runs through another node's port.
 */
export function routeSentinelEdge(
  tree: Tree,
  portNodes: ReadonlyMap<Node, readonly OVGNode[]>,
  centers: ReadonlyMap<Node, OVGNode>,
  portArrowheads: ReadonlyMap<OVGNode, ReadonlySet<Arrowhead>>
): Route {
  const edge = tree.sentinelEdge as Edge;
  const treePath = treeEdgePath(tree, portNodes, portArrowheads);
  const nodesFromSourcePortToTargetPort = routeInSShape(treePath);
  for (const n of nodesFromSourcePortToTargetPort) {
    if (isPort(n) && !hasValidOwner(n, edge)) {
      throw new RoutingError("routing through other node's port");
    }
  }
  return {
    gEdge: edge,
    ovgNodes: [
      centers.get(edge.from) as OVGNode,
      ...nodesFromSourcePortToTargetPort,
      centers.get(edge.to) as OVGNode,
    ],
    fromPort: { ...treePath.sourcePortNode.point },
    toPort: { ...treePath.targetPortNode.point },
  };
}

/** `adjacent` lies on from `current`, on its line, in the direction of the orientation. */
function isAhead(current: Point, adjacent: Point, toAdjacent: Orientation): boolean {
  // Current is left of the adjacent node: look to the right.
  if (toAdjacent === Orientation.Left) return current.y === adjacent.y && adjacent.x > current.x;
  if (toAdjacent === Orientation.Right) return current.y === adjacent.y && adjacent.x < current.x;
  if (toAdjacent === Orientation.Top) return current.x === adjacent.x && adjacent.y > current.y;
  return current.x === adjacent.x && adjacent.y < current.y;
}

/** `candidate` is nearer than `closest` in the direction of the orientation. */
function isNearer(candidate: Point, closest: Point, toAdjacent: Orientation): boolean {
  if (toAdjacent === Orientation.Left) return candidate.x < closest.x;
  if (toAdjacent === Orientation.Right) return candidate.x > closest.x;
  if (toAdjacent === Orientation.Top) return candidate.y < closest.y;
  return candidate.y > closest.y;
}

/** Go's `getAdjInDirection`: the closest neighbour of `current` on its line in a direction. */
function adjacentInDirection(
  current: OVGNode,
  currentOrientationToAdjacent: Orientation
): OVGNode | undefined {
  let closest: OVGNode | undefined;
  for (const e of current.edges ?? []) {
    const adjNode = adjacentOVGNode(current, e);
    if (!isAhead(current.point, adjNode.point, currentOrientationToAdjacent)) continue;
    if (
      closest === undefined ||
      isNearer(adjNode.point, closest.point, currentOrientationToAdjacent)
    ) {
      closest = adjNode;
    }
  }
  return closest;
}

/** Go's cross direction of step 2: from the source's port line to the target's. */
function crossDirectionOf(treePath: TreeEdgePath): Orientation {
  const source = treePath.sourcePortNode.point;
  const target = treePath.targetPortNode.point;
  const o = treePath.sourceOrientationToTarget;
  if (o === Orientation.Left || o === Orientation.Right) {
    return source.y < target.y ? Orientation.Top : Orientation.Bottom;
  }
  return source.x < target.x ? Orientation.Left : Orientation.Right;
}

/**
 * Go's `routeInSShape`: the OVG nodes of the straight line or S-shaped route from the source
 * port to the target port, both included, in three steps:
 *
 *                  ┌───┐
 *                  │ T │
 *                  └─┬─┘
 *                    3
 *       ┌──────2─────┘
 *       1
 *     ┌─┴─┐
 *     │ S │
 *     └───┘
 */
export function routeInSShape(treePath: TreeEdgePath): OVGNode[] {
  const steps: [Point, Orientation, string][] = [
    [treePath.sourceMidpoint, treePath.sourceOrientationToTarget, 'source port to source midpoint'],
    [treePath.targetMidpoint, crossDirectionOf(treePath), 'source midpoint to target midpoint'],
    [
      treePath.targetPortNode.point,
      treePath.sourceOrientationToTarget,
      'target midpoint to target port',
    ],
  ];
  let current = treePath.sourcePortNode;
  const nodes = [current];
  for (const [goal, direction, name] of steps) {
    while (!nonNilEquals(current.point, goal)) {
      const next = adjacentInDirection(current, direction);
      if (next === undefined) {
        throw new InvariantError(`couldn't find s shaped route (${name})`);
      }
      current = next;
      nodes.push(current);
    }
  }
  return nodes;
}
