// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/sibling_order.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/sibling_order.go (d2 411e9ce52):
// `orderEquivalentBranchSlots` and `equivalentBranchSlot`. Go reads three things of D2's records,
// which the Mermaid adapter has on TALA's own (D785):
//
// - **Declaration order**: Go walks `source.Objects`; the port walks the seed input's nodes, which
//   the in pass makes in the `LayoutGraph`'s order (node `i` is `i + 1`).
// - **An edge authored in reverse** (`SrcArrow && !DstArrow`): the in pass turned it round and
//   marked it `reversedForLayout`.
// - **What makes an object not interchangeable**: children (a container), a pin (`Top`/`Left`,
//   here `fixedTopLeft`, which `equivalentBranchSlot` checks too), a `near` key, a tooltip
//   position, and four styles. Mermaid has no `near`, tooltip position or such styles on TALA's
//   records, and no link, tooltip or z-index on its nodes or edges either, so those parts of the
//   key are always unset.
//
// Go ranges over a map of groups; a node belongs to one group at most and no two groups share
// an edge (each member's hubs are part of its key), so the order does not change the result. The
// port goes through the groups in the order they were found.

import type { Point } from '../geo/point.ts';
import { isBorder, isOutside } from '../label/geometry.ts';
import { UNSET } from '../label/position.ts';
import type { Position } from '../label/position.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { labelTopLeft } from '../layoutgraph/node-fit.ts';
import { adjacent, isContainerNode, isTable } from '../layoutgraph/node-geometry.ts';
import { isClass } from '../layoutgraph/node-placement-access.ts';
import { hierarchyLevel } from '../layoutgraph/node-routing.ts';
import { shapeType } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';

/** Go's `branchConnection`: a neighbour on an earlier or a later rank. */
interface BranchConnection {
  readonly hub: Node;
  readonly fromBranch: boolean;
  readonly sourceArrow: Arrowhead;
  readonly targetArrow: Arrowhead;
  readonly curve: boolean;
  readonly reversed: boolean;
}

/** Go's `branchSlot`: a member, its place and its two routes. */
interface BranchSlot {
  readonly node: Node;
  readonly position: Point;
  readonly edges: [Edge | undefined, Edge | undefined];
  readonly routes: [Point[] | undefined, Point[] | undefined];
}

/** Go's `branchSlotKey`, without the parts Mermaid never sets (link, tooltip, z-index). */
interface BranchSlotKey {
  hierarchy: Hierarchy | undefined;
  container: Node | undefined;
  level: number;
  shape: string;
  width: number;
  height: number;
  labelPosition: Position;
  connections: [BranchConnection | undefined, BranchConnection | undefined];
}

/** The positions of Go's `Position.IsShapePosition`: inside, outside and border ones. */
const isShapePosition = (position: Position): boolean => position >= 1 && position <= 33;

/**
 * Go's map key equality: one key for each distinct value. Objects (the hierarchy, the container,
 * the hubs) are told apart by identity, as Go compares pointers.
 */
function keyText(key: BranchSlotKey, ids: Map<object, number>): string {
  const idOf = (o: object | undefined): number => {
    if (o === undefined) return 0;
    let id = ids.get(o);
    if (id === undefined) {
      id = ids.size + 1;
      ids.set(o, id);
    }
    return id;
  };
  const connection = (c: BranchConnection | undefined): string =>
    c === undefined
      ? '-'
      : [idOf(c.hub), c.fromBranch, c.sourceArrow, c.targetArrow, c.curve, c.reversed].join(',');
  return [
    idOf(key.hierarchy),
    idOf(key.container),
    key.level,
    key.shape,
    key.width,
    key.height,
    key.labelPosition,
    connection(key.connections[0]),
    connection(key.connections[1]),
  ].join('|');
}

/** The part of Go's `equivalentBranchSlot` that rules a node out before its edges are read. */
function excluded(n: Node): boolean {
  return (
    n.edges.length < 1 ||
    n.edges.length > 2 ||
    isContainerNode(n) ||
    isTable(n) ||
    isClass(n) ||
    n.sequence !== undefined ||
    n.cluster !== undefined ||
    n.herdAssignment !== undefined ||
    n.isInvisible ||
    n.fixedTopLeft !== undefined ||
    n.nears.size !== 0 ||
    n.icon !== undefined ||
    n.is3D ||
    n.isMultiple
  );
}

/** Whether the label rules the node out; otherwise it sets the key's label position. */
function labelExcludes(n: Node, key: BranchSlotKey): boolean {
  const l = n.label;
  if (l === undefined) return false;
  if (!isShapePosition(l.position) || isOutside(l.position) || isBorder(l.position)) return true;
  const p = labelTopLeft(n, l.position, l.width, l.height);
  const at = n.topLeft as Point;
  if (
    p.x < at.x ||
    p.y < at.y ||
    p.x + l.width > at.x + n.width ||
    p.y + l.height > at.y + n.height
  )
    return true;
  key.labelPosition = l.position;
  return false;
}

/** Whether an edge rules its branch out. */
function edgeExcludes(edge: Edge, n: Node, hub: Node, level: number): boolean {
  return (
    hub.hierarchy !== n.hierarchy ||
    edge.label !== undefined ||
    hasTableColumn(edge) ||
    edge.sourceArrowheadLabel !== undefined ||
    edge.targetArrowheadLabel !== undefined ||
    edge.isInvisible ||
    edge.style.strokeWidth !== undefined ||
    edge.style.borderRadius !== undefined ||
    edge.points.length < 2 ||
    hierarchyLevel(hub) === level
  );
}

/** Go's `equivalentBranchSlot`: the node's key and slot, or undefined when it has none. */
function equivalentBranchSlot(n: Node): { key: BranchSlotKey; slot: BranchSlot } | undefined {
  if (excluded(n)) return undefined;
  const slot: BranchSlot = {
    node: n,
    position: n.topLeft as Point,
    edges: [undefined, undefined],
    routes: [undefined, undefined],
  };
  const key: BranchSlotKey = {
    hierarchy: n.hierarchy,
    level: hierarchyLevel(n),
    container: n.container,
    shape: shapeType(n),
    width: n.width,
    height: n.height,
    labelPosition: UNSET,
    connections: [undefined, undefined],
  };
  if (labelExcludes(n, key)) return undefined;
  for (const edge of n.edges) {
    const hub = adjacent(n, edge);
    if (edgeExcludes(edge, n, hub, key.level)) return undefined;
    const i = hierarchyLevel(hub) > key.level ? 1 : 0;
    if (slot.edges[i] !== undefined) return undefined;
    key.connections[i] = {
      hub,
      fromBranch: edge.from === n,
      sourceArrow: edge.sourceArrowhead,
      targetArrow: edge.targetArrowhead,
      curve: edge.isCurve,
      // Go's presentation flag: the edge was authored with its arrow at the source only.
      reversed: edge.reversedForLayout,
    };
    slot.edges[i] = edge;
    slot.routes[i] = edge.points;
  }
  return { key, slot };
}

/** The members of each group of interchangeable branches, in declaration order. */
function branchGroups(input: Graph, result: Graph): BranchSlot[][] {
  const members = new Map<EntityId, Node>();
  for (const n of result.nodes) if (n.hierarchy !== undefined) members.set(n.id, n);
  if (members.size < 3) return [];
  const groups = new Map<string, BranchSlot[]>();
  const ids = new Map<object, number>();
  for (const declared of input.nodes) {
    const n = members.get(declared.id);
    // Go skips an object with children; the in pass makes such an object a container.
    if (n === undefined || isContainerNode(declared)) continue;
    const found = equivalentBranchSlot(n);
    if (found === undefined) continue;
    const text = keyText(found.key, ids);
    const peers = groups.get(text);
    if (peers === undefined) groups.set(text, [found.slot]);
    else peers.push(found.slot);
  }
  return [...groups.values()];
}

/** Puts one group's members into its slots in declaration order, along a row or a column. */
function orderGroup(peers: readonly BranchSlot[]): void {
  if (peers.length < 2) return;
  const first = peers[0] as BranchSlot;
  // Use the actual rank axis, including horizontal table hierarchies. A staggered group has no
  // single row of interchangeable slots.
  let row = true;
  let column = true;
  for (const peer of peers.slice(1)) {
    row = row && peer.position.y === first.position.y;
    column = column && peer.position.x === first.position.x;
  }
  if (!row && !column) return;
  // Go's `xsort.StableFunc` by one coordinate: JavaScript's sort is stable too.
  const slots = [...peers].sort((a, b) =>
    row ? a.position.x - b.position.x : a.position.y - b.position.y
  );
  for (const [i, peer] of peers.entries()) {
    const slot = slots[i] as BranchSlot;
    if (peer.node === slot.node) continue;
    peer.node.topLeft = slot.position;
    for (const [j, edge] of peer.edges.entries()) {
      if (edge !== undefined) edge.points = slot.routes[j] as Point[];
    }
  }
}

/**
 * Go's `orderEquivalentBranchSlots`: assigns interchangeable routed branches of a hierarchy to
 * their existing slots in declaration order, on the selected result. `input` is the seed input,
 * in declaration order; `result` the selected graph, which it changes in place.
 */
export function orderEquivalentBranchSlots(input: Graph, result: Graph): void {
  for (const peers of branchGroups(input, result)) orderGroup(peers);
}
