// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/graphbounds/bounds.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/graphbounds/bounds.go (d2 411e9ce52): the
// packing-compatible bounds of a node and of a set of nodes (`BodyExtrema`, `NodeBoundingBox`,
// `nodeBounds`, `BoundingBox`, `containerLevel`, `fixedOrigin`, `FixedBoundingBox`).
//
// Ported by #1476 for `routeStageGraphBoundingBox`; bin packing (#1473) builds on it. Go's
// `WorkStepper.Finish` only polls a context, which the port does not have.

import { round } from '../go-math/index.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import { isOutside } from '../label/geometry.ts';
import { PADDING } from '../label/position.ts';
import { isImage } from '../layoutgraph/labeling-access.ts';
import { labelTopLeft, nodeFixedOrigin, outsideIconReserve } from '../layoutgraph/node-fit.ts';
import type { Bounds } from '../layoutgraph/node-fit.ts';
import { owningContainer } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { modifierElementAdjustments } from '../layoutgraph/nodes-bounds.ts';
import type { WorkStepper } from '../layoutgraph/work.ts';

/**
 * Go's `BodyExtrema`: the outermost body coordinates of one unchanged set of peers. Every
 * outside caption of a bounding-box calculation is compared with the same coordinates.
 */
export interface BodyExtrema {
  left: number;
  top: number;
  right: number;
  bottom: number;
  measured: boolean;
}

/** Go's zero `BodyExtrema`. */
export function newBodyExtrema(): BodyExtrema {
  return { left: 0, top: 0, right: 0, bottom: 0, measured: false };
}

/** Go's `(*BodyExtrema).Measure`: one scan of the peers; later calls do nothing. */
export function measureBodyExtrema(
  b: BodyExtrema,
  nodes: readonly (Node | undefined)[],
  guard: WorkStepper
): void {
  if (b.measured) return;
  b.left = Infinity;
  b.top = Infinity;
  b.right = -Infinity;
  b.bottom = -Infinity;
  for (const n of nodes) {
    guard.step();
    if (n?.topLeft === undefined) continue;
    // Strict comparisons, as a scan of one side makes them: equal edges share the boundary,
    // and a NaN cannot disqualify a peer.
    if (n.topLeft.x < b.left) b.left = n.topLeft.x;
    if (n.topLeft.y < b.top) b.top = n.topLeft.y;
    if (n.topLeft.x + n.width > b.right) b.right = n.topLeft.x + n.width;
    if (n.topLeft.y + n.height > b.bottom) b.bottom = n.topLeft.y + n.height;
  }
  b.measured = true;
}

/**
 * Go's `NodeBoundingBox`: the bounds of one placed node. With `allNodes`, outside labels and
 * icons reserve their room, and the scan for the outermost bodies is charged to the guard.
 */
export function nodeBoundingBox(
  node: Node | undefined,
  allNodes: readonly Node[] | undefined,
  guard: WorkStepper
): Bounds {
  return nodeBounds(node, allNodes, newBodyExtrema(), guard);
}

/** The room an outside label takes beyond the body, more when a peer lies further out. */
function reserveOutsideLabel(
  bounds: Bounds,
  node: Node,
  topLeft: Point,
  extrema: BodyExtrema
): void {
  const label = node.label;
  if (label === undefined) return;
  const labelTL = labelTopLeft(node, label.position, label.width, label.height);
  const boundaryPadding = PADDING;
  const outsidePadding = 2 * PADDING;
  if (labelTL.x < bounds.tl.x) {
    const padding = extrema.left < topLeft.x ? outsidePadding : boundaryPadding;
    bounds.tl.x = Math.floor(labelTL.x - padding);
  }
  if (labelTL.y < bounds.tl.y) {
    const padding = extrema.top < topLeft.y ? outsidePadding : boundaryPadding;
    bounds.tl.y = Math.floor(labelTL.y - padding);
  }
  if (labelTL.x + label.width > bounds.br.x) {
    const padding = extrema.right > topLeft.x + node.width ? outsidePadding : boundaryPadding;
    bounds.br.x = Math.ceil(labelTL.x + label.width + padding);
  }
  if (labelTL.y + label.height > bounds.br.y) {
    const padding = extrema.bottom > topLeft.y + node.height ? outsidePadding : boundaryPadding;
    bounds.br.y = Math.ceil(labelTL.y + label.height + padding);
  }
}

function reserveOutsideIcon(bounds: Bounds, node: Node): void {
  const icon = node.icon;
  if (icon === undefined) return;
  const iconSize = outsideIconReserve(node);
  const iconTL = labelTopLeft(node, icon.position, iconSize, iconSize);
  const outsidePadding = 2 * PADDING;
  bounds.tl.x = Math.min(bounds.tl.x, Math.floor(iconTL.x - outsidePadding));
  bounds.tl.y = Math.min(bounds.tl.y, Math.floor(iconTL.y - outsidePadding));
  bounds.br.x = Math.max(bounds.br.x, Math.ceil(iconTL.x + iconSize + outsidePadding));
  bounds.br.y = Math.max(bounds.br.y, Math.ceil(iconTL.y + iconSize + outsidePadding));
}

/** Go's `nodeBounds`: the body, its modifiers, its loops, then outside label and icon. */
function nodeBounds(
  node: Node | undefined,
  allNodes: readonly Node[] | undefined,
  extrema: BodyExtrema,
  guard: WorkStepper
): Bounds {
  guard.step();
  const topLeft = node?.topLeft;
  if (node === undefined || topLeft === undefined) {
    throw new InvariantError('BinPack bounding box contains an unplaced node');
  }
  const tl = { x: topLeft.x, y: topLeft.y };
  const br = { x: round(tl.x + node.width), y: round(tl.y + node.height) };
  const { dx, dy } = modifierElementAdjustments(node);
  if (dx !== 0 || dy !== 0) {
    tl.y -= dy;
    br.x += dx;
  }
  tl.x -= node.loopOffsets?.get(Orientation.Left) ?? 0;
  tl.y -= node.loopOffsets?.get(Orientation.Top) ?? 0;
  br.x += node.loopOffsets?.get(Orientation.Right) ?? 0;
  br.y += node.loopOffsets?.get(Orientation.Bottom) ?? 0;
  const bounds = { tl, br };
  if (allNodes === undefined) return bounds;
  if (node.label !== undefined && isOutside(node.label.position)) {
    measureBodyExtrema(extrema, allNodes, guard);
    reserveOutsideLabel(bounds, node, topLeft, extrema);
  }
  if (node.icon !== undefined && !isImage(node) && isOutside(node.icon.position)) {
    reserveOutsideIcon(bounds, node);
  }
  return bounds;
}

/** Go's `graphbounds.BoundingBox`: the bounds of a node set; inverted infinities for an empty one. */
export function nodesBoundingBox(nodes: readonly Node[], guard: WorkStepper): Bounds {
  if (nodes.length === 0) {
    return { tl: { x: -Infinity, y: -Infinity }, br: { x: Infinity, y: Infinity } };
  }
  const tl = { x: Infinity, y: Infinity };
  const br = { x: -Infinity, y: -Infinity };
  const extrema = newBodyExtrema();
  for (const node of nodes) {
    const bounds = nodeBounds(node, nodes, extrema, guard);
    tl.x = Math.min(tl.x, bounds.tl.x);
    tl.y = Math.min(tl.y, bounds.tl.y);
    br.x = Math.max(br.x, bounds.br.x);
    br.y = Math.max(br.y, bounds.br.y);
  }
  return { tl, br };
}

function containerLevel(node: Node, guard: WorkStepper): number {
  let level = 0;
  const seen = new Set<Node>();
  for (let current: Node | undefined = node; current !== undefined; ) {
    guard.step();
    if (seen.has(current)) throw new InvariantError('BinPack found a cycle in container ancestry');
    seen.add(current);
    level++;
    current = owningContainer(current);
  }
  return level;
}

/** The container of the nodes nearest the root; the root (`undefined`) ends the search. */
function shallowestContainer(nodes: readonly Node[], guard: WorkStepper): Node | undefined {
  let container: Node | undefined;
  let minimumLevel = Infinity;
  for (const node of nodes) {
    guard.step();
    const current = owningContainer(node);
    if (current === undefined) return undefined;
    const level = containerLevel(current, guard);
    if (level < minimumLevel) {
      minimumLevel = level;
      container = current;
    }
  }
  return container;
}

/** Go's `fixedOrigin`: the origin of the first pinned node in the shallowest container. */
function fixedOrigin(nodes: readonly Node[], guard: WorkStepper): Point | undefined {
  const container = shallowestContainer(nodes, guard);
  for (const child of nodes) {
    guard.step();
    if (owningContainer(child) !== container) continue;
    const origin = nodeFixedOrigin(child);
    if (origin !== undefined) return origin;
  }
  return undefined;
}

/**
 * Go's `FixedBoundingBox`: the bounds of a node set, with the fixed origin that packing uses
 * as its top left when one of the relevant children is pinned.
 */
export function fixedBoundingBox(nodes: readonly Node[], guard: WorkStepper): Bounds {
  const bounds = nodesBoundingBox(nodes, guard);
  const origin = fixedOrigin(nodes, guard);
  return origin === undefined ? bounds : { tl: origin, br: bounds.br };
}
