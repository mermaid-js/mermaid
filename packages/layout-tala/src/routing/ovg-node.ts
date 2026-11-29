// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_node.go (d2 411e9ce52).

import { euclideanDistance } from '../geo/route.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OVGEdge } from './ovg-edge.ts';

/**
 * Go's `portDirectionSet`: the sides a port serves, one bit per `Orientation`. A rounded point
 * can be the port of more than one side of one node (a 1x1 square's top and left ports
 * coincide), so every role is kept.
 */
export type PortDirectionSet = number;

/** Go's `ovgPortMetadata`: a port's role for one owner. */
export interface OVGPortMetadata {
  directions: PortDirectionSet;
  isCenterPort: boolean;
}

/**
 * Go's `OVGNode`. Go embeds a `*geo.Point`: `point` is that pointer, shared where Go shares it,
 * and Go's `node.X` is `node.point.x` here.
 */
export interface OVGNode {
  point: Point;
  /** The node's edges; unset until the first one, as Go's nil slice. */
  edges: OVGEdge[] | undefined;
  /** The graph nodes whose ports this point lies close to, on one of their lines. */
  isNearPort: Set<Node> | undefined;
  /**
   * Port metadata by owner. More than one graph node can have a port at one point (two shapes
   * whose borders touch); the OVG keeps one node per point, so it keeps every owner.
   */
  portOwnersByNode: Map<Node, OVGPortMetadata> | undefined;
  /** The innermost container whose box holds the point. */
  container: Node | undefined;
  index: number;
  isNodeCenter: boolean;
  isTunnel: boolean;
}

/** Go's `NewOVGNode`. */
export function newOVGNode(point: Point): OVGNode {
  return {
    point,
    edges: undefined,
    isNearPort: undefined,
    portOwnersByNode: undefined,
    container: undefined,
    index: 0,
    isNodeCenter: false,
    isTunnel: false,
  };
}

/** Every orientation, in Go's `iota` order: the order `any` tries a set's members in. */
export const ORIENTATIONS: readonly Orientation[] = [
  Orientation.TopLeft,
  Orientation.TopRight,
  Orientation.BottomLeft,
  Orientation.BottomRight,
  Orientation.Top,
  Orientation.Right,
  Orientation.Bottom,
  Orientation.Left,
  Orientation.NONE,
];

/** Go's `newPortDirectionSet`. */
export function newPortDirectionSet(direction: Orientation): PortDirectionSet {
  if (direction < Orientation.TopLeft || direction > Orientation.NONE) return 0;
  return 1 << direction;
}

/** Go's `(portDirectionSet).has`. */
export function hasDirection(directions: PortDirectionSet, direction: Orientation): boolean {
  return (directions & newPortDirectionSet(direction)) !== 0;
}

/**
 * Go's `(portDirectionSet).any`: whether `predicate` accepts a direction of the set, tried in
 * increasing order. An empty set is unrestricted and behaves as `NONE`.
 */
export function anyDirection(
  directions: PortDirectionSet,
  predicate: (direction: Orientation) => boolean
): boolean {
  if (directions === 0) return predicate(Orientation.NONE);
  return ORIENTATIONS.some(
    (direction) => hasDirection(directions, direction) && predicate(direction)
  );
}

/** Go's `(portDirectionSet).transformed`. */
export function transformedDirections(
  directions: PortDirectionSet,
  transform: (direction: Orientation) => Orientation
): PortDirectionSet {
  let transformed = 0;
  anyDirection(directions, (direction) => {
    transformed |= newPortDirectionSet(transform(direction));
    return false;
  });
  return transformed;
}

/** Go's `(*OVGNode).addPortMetadata`: merges `added` into the owner's role. */
export function addPortMetadata(
  node: OVGNode,
  owner: Node | undefined,
  added: OVGPortMetadata
): void {
  if (owner === undefined) return;
  node.portOwnersByNode ??= new Map();
  const metadata = node.portOwnersByNode.get(owner) ?? { directions: 0, isCenterPort: false };
  node.portOwnersByNode.set(owner, {
    directions: metadata.directions | added.directions,
    isCenterPort: metadata.isCenterPort || added.isCenterPort,
  });
}

/** Go's `(*OVGNode).addPortOwner`. */
export function addPortOwner(
  node: OVGNode,
  owner: Node,
  direction: Orientation,
  isCenterPort: boolean
): void {
  addPortMetadata(node, owner, { directions: newPortDirectionSet(direction), isCenterPort });
}

/** Go's `(*OVGNode).setCenterPort`: marks the point a center port of `owner`, if it is a port. */
export function setCenterPort(node: OVGNode, owner: Node): void {
  const metadata = node.portOwnersByNode?.get(owner);
  if (metadata === undefined) return;
  addPortMetadata(node, owner, { directions: metadata.directions, isCenterPort: true });
}

/** Go's `(*OVGNode).isPort`. */
export function isPort(node: OVGNode): boolean {
  return (node.portOwnersByNode?.size ?? 0) > 0;
}

/** Go's `(*OVGNode).isPortOf`. */
export function isPortOf(node: OVGNode, owner: Node | undefined): boolean {
  return owner !== undefined && node.portOwnersByNode?.has(owner) === true;
}

/** Go's `(*OVGNode).portDirectionsFor`: the owner's directions, 0 when it is not an owner. */
export function portDirectionsFor(node: OVGNode, owner: Node): PortDirectionSet {
  return node.portOwnersByNode?.get(owner)?.directions ?? 0;
}

/** Go's `(*OVGNode).hasPortDirection`. */
export function hasPortDirection(node: OVGNode, owner: Node, direction: Orientation): boolean {
  const metadata = node.portOwnersByNode?.get(owner);
  return metadata !== undefined && hasDirection(metadata.directions, direction);
}

/** Go's `(*OVGNode).setPortDirections`: replaces the owner's directions, if it is an owner. */
export function setPortDirections(node: OVGNode, owner: Node, directions: PortDirectionSet): void {
  const metadata = node.portOwnersByNode?.get(owner);
  if (metadata === undefined) return;
  node.portOwnersByNode?.set(owner, { directions, isCenterPort: metadata.isCenterPort });
}

/** Go's `(*OVGNode).isCenterPortOf`. */
export function isCenterPortOf(node: OVGNode, owner: Node): boolean {
  return node.portOwnersByNode?.get(owner)?.isCenterPort === true;
}

/** Go's `(*OVGNode).portOwners`: the owners and their roles (none: an empty map). */
export function portOwners(node: OVGNode): ReadonlyMap<Node, OVGPortMetadata> {
  return node.portOwnersByNode ?? EMPTY_OWNERS;
}

const EMPTY_OWNERS: ReadonlyMap<Node, OVGPortMetadata> = new Map();

/** Go's `(*OVGNode).sharesPortOwner`. */
export function sharesPortOwner(node: OVGNode | undefined, other: OVGNode | undefined): boolean {
  if (node === undefined || other === undefined) return false;
  for (const owner of portOwners(node).keys()) {
    if (isPortOf(other, owner)) return true;
  }
  return false;
}

/** Go's `(*OVGNode).addEdge`. */
export function addOVGNodeEdge(node: OVGNode, e: OVGEdge): void {
  (node.edges ??= []).push(e);
}

/** Go's `(*OVGNode).adjacent` (and `Adjacent`): the other end of `e`. */
export function adjacentOVGNode(node: OVGNode, e: OVGEdge): OVGNode {
  return node === e.from ? e.to : e.from;
}

/** Go's `(*OVGNode).distanceToBoundary`: from the point to the box of `nodeB`. */
export function distanceToBoundary(nodeA: OVGNode, nodeB: Node): number {
  const { x: x1, y: y1 } = nodeA.point;
  const t = nodeB.topLeft as Point;
  const x2 = t.x;
  const y2 = t.y;
  const x2b = t.x + nodeB.width;
  const y2b = t.y + nodeB.height;
  const left = x2b < x1;
  const right = x1 < x2;
  const top = y2b < y1;
  const bottom = y1 < y2;
  if (top && left) return euclideanDistance(x1, y1, x2b, y2b);
  if (left && bottom) return euclideanDistance(x1, y1, x2b, y2);
  if (bottom && right) return euclideanDistance(x1, y1, x2, y2);
  if (right && top) return euclideanDistance(x1, y1, x2, y2b);
  if (left) return x1 - x2b;
  if (right) return x2 - x1;
  if (bottom) return y2 - y1;
  if (top) return y1 - y2b;
  return 0;
}
