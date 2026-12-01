// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/guard.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/guard.go (d2 411e9ce52): the guarded
// helpers of bin packing. Here: `newWorkGuard`, `binPackContainerTopLeft`,
// `binPackIsDescendantOf`, `binPackHasExternalConnection`, `binPackOrderedNears` (#1471, for
// `CombineSubgraphs`), `binPackHierarchyBox`, `binPackHierarchyBoxes`,
// `binPackPointInHierarchy` and `binPackSmallestDeltas`. The geometry syncs are in
// guard-sync.ts and `allEdgesHaveCompleteRoutesGuarded` in guard-routes.ts.
//
// Go's helpers return an error; these throw it. Go's `guard.Finish()` only polls the context,
// which the port does not have.

import { fixedBoundingBox } from '../graphbounds/bounds.ts';
import type { Point } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { allDescendantNodesWithWorkGuard } from '../layoutgraph/graph-placement.ts';
import { ancestryParent } from '../layoutgraph/graph-walk.ts';
import { containerPadding, insidePlacement } from '../layoutgraph/node-fit.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { sortNodesById } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_NODES, MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import type { RenderWorkBudget } from '../limits/work.ts';
import { packBoundingBox } from './bounds.ts';

/** Go's `newWorkGuard`: a `BinPack` guard with the engine's default limit, then `limit`. */
export function newWorkGuard(limit: number, renderBudget?: RenderWorkBudget): WorkGuard {
  const guard = new WorkGuard('BinPack', MAX_ENGINE_WORK_UNITS, renderBudget);
  guard.setLimit(limit);
  return guard;
}

/**
 * Go's `binPackContainerTopLeft`: where packing starts in `container`, the top left of
 * `children` at the root.
 */
export function binPackContainerTopLeft(
  g: Graph,
  container: Node | undefined,
  children: readonly Node[],
  guard: WorkGuard
): Point {
  const { tl, br } = fixedBoundingBox(children, guard);
  if (container === undefined) return tl;
  const padding = containerPadding(g, container, false);
  return insidePlacement(container, br.x - tl.x, br.y - tl.y, padding);
}

/**
 * Go's `binPackIsDescendantOf`: whether `descendant` lies under `ancestor` through containers,
 * cluster vessels and sequence vessels; every node lies under the root (`undefined`).
 */
export function binPackIsDescendantOf(
  descendant: Node | undefined,
  ancestor: Node | undefined,
  guard: WorkGuard
): boolean {
  const seen = new Set<Node>();
  let current = descendant;
  for (;;) {
    guard.step();
    if (current === ancestor) return true;
    if (current === undefined) return false;
    if (seen.has(current)) throw new InvariantError('BinPack found a cycle in node ancestry');
    seen.add(current);
    // Go also checks for a nil vessel, which a cluster or sequence record never has here.
    const parent = ancestryParent(current);
    if (parent === undefined) return ancestor === undefined;
    current = parent;
  }
}

/** Part of Go's `binPackHasExternalConnection`: a near of `current` outside `container`. */
function hasExternalNear(current: Node, container: Node, guard: WorkGuard): boolean {
  for (const near of binPackOrderedNears(current, guard)) {
    if (!binPackIsDescendantOf(near, container, guard)) return true;
  }
  return false;
}

/** Part of Go's `binPackHasExternalConnection`: an edge of `current` leaving `container`. */
function hasExternalEdge(
  current: Node,
  container: Node,
  containerIsExternal: boolean,
  guard: WorkGuard
): boolean {
  for (const edge of current.edges) {
    guard.step();
    const other = adjacent(current, edge);
    // Once routes exist, moving a descendant connected to this container translates the
    // whole route and pulls the container's end off its fixed border: treat that attachment
    // as a cross-container constraint.
    if (containerIsExternal && other === container) return true;
    if (!binPackIsDescendantOf(other, container, guard)) return true;
  }
  return false;
}

/** Go's `binPackHasExternalConnection`: options in an object (Go's two booleans). */
export interface ExternalConnection {
  near: boolean;
  containerIsExternal: boolean;
}

/**
 * Go's `binPackHasExternalConnection`: whether `node` or a descendant has an edge (or, with
 * `near`, a near) to a node outside `container`. Nothing is external to the root.
 */
export function binPackHasExternalConnection(
  g: Graph,
  node: Node,
  container: Node | undefined,
  options: ExternalConnection,
  guard: WorkGuard
): boolean {
  if (container === undefined) return false;
  const descendants = allDescendantNodesWithWorkGuard(g, node, true, guard);
  const toVisit: Node[] = [node];
  for (const descendant of descendants) {
    guard.step();
    toVisit.push(descendant);
  }
  for (const current of toVisit) {
    guard.step();
    const external = options.near
      ? hasExternalNear(current, container, guard)
      : hasExternalEdge(current, container, options.containerIsExternal, guard);
    if (external) return true;
  }
  return false;
}

/**
 * Go's `binPackOrderedNears`: the node's nears by id, with the sort's comparisons charged
 * first so that every bin packing helper uses the same stage budget.
 */
export function binPackOrderedNears(node: Node | undefined, guard: WorkGuard): Node[] {
  if (node === undefined) throw new InvariantError('BinPack cannot order nears for a nil node');
  if (node.nears.size > MAX_ENGINE_NODES) {
    throw new InvariantError('BinPack node near count exceeds node limit');
  }
  const nears: Node[] = [];
  for (const near of node.nears) {
    guard.step();
    nears.push(near);
  }
  for (let width = nears.length; width > 1; width = Math.trunc((width + 1) / 2)) {
    nears.forEach(() => guard.step());
  }
  sortNodesById(nears);
  return nears;
}

/** Go's `binPackHierarchyBox`. */
export interface BinPackHierarchyBox {
  topLeft: Point;
  bottomRight: Point;
}

/** Go's `binPackHierarchyBoxes`: the bounds of each packed subgraph that is a hierarchy. */
export function binPackHierarchyBoxes(
  packed: readonly (readonly Node[])[],
  guard: WorkGuard
): BinPackHierarchyBox[] {
  const boxes: BinPackHierarchyBox[] = [];
  for (const nodes of packed) {
    guard.step();
    const first = nodes[0];
    if (first === undefined) throw new InvariantError('BinPack contains an empty packed subgraph');
    if (first.hierarchy === undefined) continue;
    const { tl, br } = packBoundingBox(nodes, guard);
    boxes.push({ topLeft: tl, bottomRight: br });
  }
  return boxes;
}

/** Go's `binPackPointInHierarchy`: whether the point lies in one of the closed boxes. */
export function binPackPointInHierarchy(
  boxes: readonly BinPackHierarchyBox[],
  point: Point,
  guard: WorkGuard
): boolean {
  for (const box of boxes) {
    guard.step();
    if (
      box.topLeft.x <= point.x &&
      point.x <= box.bottomRight.x &&
      box.topLeft.y <= point.y &&
      point.y <= box.bottomRight.y
    ) {
      return true;
    }
  }
  return false;
}

/** Go's `binPackSmallestDeltas`: the narrowest width and the lowest height of the subgraphs. */
export function binPackSmallestDeltas(
  subgraphs: readonly (readonly Node[])[],
  guard: WorkGuard
): { x: number; y: number } {
  let x = Infinity;
  let y = Infinity;
  for (const subgraph of subgraphs) {
    guard.step();
    const { tl, br } = packBoundingBox(subgraph, guard);
    x = Math.min(x, br.x - tl.x);
    y = Math.min(y, br.y - tl.y);
  }
  return { x, y };
}
