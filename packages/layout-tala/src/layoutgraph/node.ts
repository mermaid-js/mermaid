// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go (d2 411e9ce52): the node
// record, `NewNode`, `SetShape`, `ShapeType`, `NumColumns`, `SetNumColumns`, `AddNear`,
// `entityID`, `orderedNears`, `sortNodesByID`, `addEdge` and `container`. `StepPaint` is from
// sequence.go, `HerdAssignment` from herding.go and `LongDistanceNeighborRequirements` from
// neighbor_requirements.go. The node's geometry (moves, fits, overlaps, distances) comes with
// the stage tickets that call it.

import type { Box } from '../geo/box.ts';
import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { newShape, setNumColumns } from '../nodeshape/shape.ts';
import type { Shape } from '../nodeshape/shape.ts';
import type { Cluster } from './cluster.ts';
import type { Edge } from './edge.ts';
import type { Graph } from './graph.ts';
import type { Hierarchy } from './hierarchy.ts';
import { compareEntityIds, ROOT_ID } from './id.ts';
import type { EntityId } from './id.ts';
import type { Icon, Label } from './label.ts';
import { isActiveCluster } from './cluster.ts';
import { isActiveSequence } from './sequence.ts';
import type { Sequence } from './sequence.ts';

/** Go's `layoutgraph.Spacing`: room on each side of a node. */
export interface Spacing {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Go's `layoutgraph.StepPaint`: how D2 paints a sequence step. Mermaid never sets it. */
export interface StepPaint {
  order: number;
  zIndex: number;
  opaque: boolean;
}

/** Go's `layoutgraph.HerdAssignment`: the side of a container a node is herded to (#1467). */
export interface HerdAssignment {
  oppositeSidePaired: Set<Node>;
  sameSidePaired: Set<Node>;
  orientation: Orientation;
  val: number;
}

/** Go's `layoutgraph.LongDistanceNeighborRequirements`. */
export interface LongDistanceNeighborRequirements {
  edgeCount: number;
  maxWidth: number;
  maxHeight: number;
}

/**
 * Go's `layoutgraph.Node`. Go embeds a `geo.Box`, so the node is its own box (`topLeft`,
 * `width`, `height`), and its shape keeps the node as its box.
 *
 * Fields that Go leaves unexported (`isContainer`, `isClusterVessel`, `margin`, `padding`) are
 * plain fields here. Outside `layoutgraph`, write them only where Go has an exported function
 * for it (`SetContainer`, `UnmarkClusterVessel`, `MarkDecodedContainer`). Go's slot hints
 * (`snapSlot`, `overlapSlot`, `imageSlot`, `memoSlot`, `preflightSlot`) are lookup caches that
 * never change a layout; a ticket that ports the code they speed up adds what it needs.
 */
export interface Node extends Box {
  d2Id: string | undefined;
  id: EntityId;
  edges: Edge[];
  /** Nodes this node wants to be near one of. The relation is symmetric. */
  nears: Set<Node>;
  /** The graph that owns the node. A vessel that is not active has none. */
  graph: Graph | undefined;
  fontSize: number | undefined;
  shape: Shape;
  stepPaint: StepPaint | undefined;
  forceHierarchy: boolean;
  /** The container the node sits in; unset at the top level. */
  container: Node | undefined;
  cluster: Cluster | undefined;
  sequence: Sequence | undefined;
  herdAssignment: HerdAssignment | undefined;
  hierarchy: Hierarchy | undefined;
  label: Label | undefined;
  icon: Icon | undefined;
  /** Where the author pinned the node's top-left corner (D784). */
  fixedTopLeft: Point | undefined;
  desiredWidth: number | undefined;
  desiredHeight: number | undefined;
  loopOffsets: Map<Orientation, number> | undefined;
  separateLoopCorners: boolean;
  margin: Spacing;
  padding: Spacing;
  isClusterVessel: boolean;
  isContainer: boolean;
  is3D: boolean;
  isMultiple: boolean;
  isInvisible: boolean;
  longDistanceNeighborRequirements: Map<Node, LongDistanceNeighborRequirements> | undefined;
}

const noSpacing = (): Spacing => ({ top: 0, bottom: 0, left: 0, right: 0 });

/** Go's `NewNode`: a node with the empty shape type, which behaves as a square. */
export function newNode(id: EntityId, width: number, height: number): Node {
  const node = {
    d2Id: undefined,
    id,
    topLeft: undefined,
    width,
    height,
    edges: [],
    nears: new Set<Node>(),
    graph: undefined,
    fontSize: undefined,
    stepPaint: undefined,
    forceHierarchy: false,
    container: undefined,
    cluster: undefined,
    sequence: undefined,
    herdAssignment: undefined,
    hierarchy: undefined,
    label: undefined,
    icon: undefined,
    fixedTopLeft: undefined,
    desiredWidth: undefined,
    desiredHeight: undefined,
    loopOffsets: undefined,
    separateLoopCorners: false,
    margin: noSpacing(),
    padding: noSpacing(),
    isClusterVessel: false,
    isContainer: false,
    is3D: false,
    isMultiple: false,
    isInvisible: false,
    longDistanceNeighborRequirements: undefined,
  } as Omit<Node, 'shape'> as Node;
  setShape(node, '');
  return node;
}

/** Go's `(*Node).SetShape`: a type `nodeshape` does not know leaves the shape as it was. */
export function setShape(node: Node, type: string): void {
  const shape = newShape(type, node);
  if (shape !== undefined) node.shape = shape;
}

/** Go's `(*Node).ShapeType`: the D2 shape type, which may be the empty string. */
export function shapeType(node: Node): string {
  return node.shape.type;
}

/** Go's `(*Node).SetNumColumns`. Go's `nodeshape.SetNumColumns` keeps the plain name. */
export function setNodeNumColumns(node: Node, numColumns: number): void {
  setNumColumns(node.shape, numColumns);
}

/** Go's `(*Node).AddNear`: joins the two nodes both ways. */
export function addNear(node: Node | undefined, other: Node | undefined): void {
  if (node === undefined || other === undefined || node === other) return;
  node.nears.add(other);
  other.nears.add(node);
}

/** Go's `(*Node).entityID`: the id, or 0 for the root (no node). */
export function nodeEntityId(node: Node | undefined): EntityId {
  return node === undefined ? ROOT_ID : node.id;
}

/**
 * Go's `sortNodesByID`: in place, by id. Go's `sort.Slice` is not stable, and TALA only calls
 * it on nodes with distinct ids, so the order is the same.
 */
export function sortNodesById(nodes: (Node | undefined)[]): void {
  nodes.sort((a, b) => compareEntityIds(nodeEntityId(a), nodeEntityId(b)));
}

/** Go's `(*Node).orderedNears`. */
export function orderedNears(node: Node): Node[] {
  const nears = [...node.nears];
  sortNodesById(nears);
  return nears;
}

/** Go's `(*Node).addEdge`. */
export function addEdgeToNode(node: Node, edge: Edge): void {
  node.edges.push(edge);
}

/** Go's `(*Node).removeEdge`: drops the first occurrence of `edge`. */
export function removeEdgeFromNode(node: Node, edge: Edge): void {
  const index = node.edges.indexOf(edge);
  if (index !== -1) node.edges.splice(index, 1);
}

/**
 * Go's `(*Node).container` (exported as `OwningContainer`): the container of the node's active
 * cluster or sequence vessel, else its own.
 */
export function owningContainer(node: Node): Node | undefined {
  if (isActiveCluster(node.cluster)) return node.cluster?.vessel.container;
  if (isActiveSequence(node.sequence)) return node.sequence?.vessel.container;
  return node.container;
}
