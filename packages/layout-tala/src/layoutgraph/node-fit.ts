// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/node.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/node.go, graph.go and
// quality_api.go (d2 411e9ce52): how a container fits its children. `wrapChildren`,
// `positionContainerChildren`, `containerPadding` (with `reserveCenteredTitle` and
// `fitAuthoredGutters`), `fitToBoundingBox`, `fittedDimensions`, `boundingBoxValues` and
// `Nodes.boundingBox` with their outside label and icon parts (`modifierElementAdjustments`
// is in nodes-bounds.ts, #1470),
// `fixedBoundsValues`, `fixedBounds`, `fixedOrigin` (of nodes and of a node),
// `subgraphContainer`, `expandForLabels`, `NeedsAutomaticCaptionRoom`,
// `HasWideCaptionWithFixedIcon`, `NeedsCenteredLabelWidth`, `InsidePlacement`, `InnerBox`,
// `LabelTopLeft`, `OutsideIconReserve`, `IconSize`, `HasIconDecoration`, `Leftmost`,
// `Topmost`, `Rightmost` and `Bottommost`. A transaction re-wraps the containers after each
// operation (#1488); node placement (#1471) uses the same functions.

import { round } from '../go-math/index.ts';
import { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import { GoPanic } from '../go-runtime/panic.ts';
import type { WorkGuard } from '../limits/work.ts';
import { getPointOnBox, isBorder, isOutside } from '../label/geometry.ts';
import { PADDING, positionFromString } from '../label/position.ts';
import { KIND_TYPES } from '../nodeshape/shape.ts';
import {
  aspectRatio1,
  getBox,
  getDimensionsToFit,
  getInnerBox,
  getInsidePlacement,
  isRectangular,
} from '../shape/fit.ts';
import type { ShapeBox } from '../shape/fit.ts';
import { CONTAINER_PADDING, MAX_ICON_SIZE, NODE_GAP } from './geometry-gaps.ts';
import type { Graph } from './graph.ts';
import { containerLevel } from './node-geometry.ts';
import { moveNodeWithChildren, translate } from './node-overlap.ts';
import { modifierElementAdjustments } from './nodes-bounds.ts';
import { owningContainer } from './node.ts';
import type { Node, Spacing } from './node.ts';
import { graphOf, placedTopLeft } from './node-deref.ts';

const CIRCLE_KIND = KIND_TYPES.indexOf('Circle');
const IMAGE_KIND = KIND_TYPES.indexOf('Image');
const DEFAULT_ICON_SIZE = 32;
const INSIDE_TOP = new Set(
  ['INSIDE_TOP_LEFT', 'INSIDE_TOP_CENTER', 'INSIDE_TOP_RIGHT'].map(positionFromString)
);
const INSIDE_BOTTOM = new Set(
  ['INSIDE_BOTTOM_LEFT', 'INSIDE_BOTTOM_CENTER', 'INSIDE_BOTTOM_RIGHT'].map(positionFromString)
);
const INSIDE_MIDDLE_LEFT = positionFromString('INSIDE_MIDDLE_LEFT');
const INSIDE_MIDDLE_CENTER = positionFromString('INSIDE_MIDDLE_CENTER');
const INSIDE_MIDDLE_RIGHT = positionFromString('INSIDE_MIDDLE_RIGHT');

/** A copied point pair, Go's `tl, br`. */
export interface Bounds {
  tl: Point;
  br: Point;
}

/** Go's `(*Node).HasIconDecoration`: an icon that is not drawn into an image's body. */
export function hasIconDecoration(node: Node): boolean {
  return node.icon !== undefined && node.shape.kind !== IMAGE_KIND;
}

/** Go's `(*Node).InnerBox`: the shape's content box, rounded. */
export function innerBox(node: Node): ShapeBox {
  const box = getInnerBox(node.shape);
  return {
    topLeft: { x: round(box.topLeft.x), y: round(box.topLeft.y) },
    width: round(box.width),
    height: round(box.height),
  };
}

/** Go's `(*Node).LabelTopLeft`: where a label of this size at `position` starts. */
export function labelTopLeft(node: Node, position: number, width: number, height: number): Point {
  const box = isOutside(position) ? getBox(node.shape) : innerBox(node);
  return getPointOnBox(position, box, PADDING, width, height);
}

/** Go's `(*Node).IconSize`: the icon's size at `position`. */
export function iconSize(node: Node, position: number): number {
  const minDimension = Math.min(node.width, node.height);
  let size =
    position === INSIDE_MIDDLE_CENTER
      ? 0.5 * minDimension
      : Math.min(minDimension, Math.max(DEFAULT_ICON_SIZE, 0.5 * minDimension));
  size = Math.min(size, MAX_ICON_SIZE);
  if (!isOutside(position)) {
    const box = innerBox(node);
    size = Math.min(Math.max(0, box.width - 2 * PADDING), size);
    size = Math.min(Math.max(0, box.height - 2 * PADDING), size);
  }
  return size;
}

/** Go's `(*Node).OutsideIconReserve`. */
export function outsideIconReserve(node: Node): number {
  const icon = node.icon;
  if (
    icon?.positionFixed === true &&
    node.graph !== undefined &&
    (node.graph.containers.get(owningContainer(node))?.length ?? 0) === 1
  ) {
    return Math.ceil(iconSize(node, icon.position));
  }
  return MAX_ICON_SIZE;
}

type Extreme = (other: Node, node: Node, otherTopLeft: Point, topLeft: Point) => boolean;

function isExtreme(nodes: readonly Node[], node: Node, beyond: Extreme): boolean {
  const topLeft = placedTopLeft(node);
  for (const other of nodes) {
    if (other === node || other.topLeft === undefined) continue;
    if (beyond(other, node, other.topLeft, topLeft)) return false;
  }
  return true;
}

/** Go's `Nodes.Leftmost`, `Topmost`, `Rightmost` and `Bottommost`. */
export const leftmost = (nodes: readonly Node[], node: Node): boolean =>
  isExtreme(nodes, node, (_o, _n, o, n) => o.x < n.x);
export const topmost = (nodes: readonly Node[], node: Node): boolean =>
  isExtreme(nodes, node, (_o, _n, o, n) => o.y < n.y);
export const rightmost = (nodes: readonly Node[], node: Node): boolean =>
  isExtreme(nodes, node, (other, self, o, n) => o.x + other.width > n.x + self.width);
export const bottommost = (nodes: readonly Node[], node: Node): boolean =>
  isExtreme(nodes, node, (other, self, o, n) => o.y + other.height > n.y + self.height);

function growForOutsideLabel(node: Node, allNodes: readonly Node[], bounds: Bounds): void {
  const label = node.label;
  if (label === undefined) return;
  const { tl, br } = bounds;
  const labelTL = labelTopLeft(node, label.position, label.width, label.height);
  const boundary = PADDING;
  const outside = 2 * PADDING;
  if (labelTL.x < tl.x) {
    tl.x = Math.floor(labelTL.x - (leftmost(allNodes, node) ? boundary : outside));
  }
  if (labelTL.y < tl.y) {
    tl.y = Math.floor(labelTL.y - (topmost(allNodes, node) ? boundary : outside));
  }
  if (labelTL.x + label.width > br.x) {
    br.x = Math.ceil(labelTL.x + label.width + (rightmost(allNodes, node) ? boundary : outside));
  }
  if (labelTL.y + label.height > br.y) {
    br.y = Math.ceil(labelTL.y + label.height + (bottommost(allNodes, node) ? boundary : outside));
  }
}

function growForOutsideIcon(node: Node, position: number, bounds: Bounds): void {
  const { tl, br } = bounds;
  const size = outsideIconReserve(node);
  const iconTL = labelTopLeft(node, position, size, size);
  const outside = 2 * PADDING;
  const left = Math.floor(iconTL.x - outside);
  if (left < tl.x) tl.x = left;
  const top = Math.floor(iconTL.y - outside);
  if (top < tl.y) tl.y = top;
  const right = Math.ceil(iconTL.x + size + outside);
  if (right > br.x) br.x = right;
  const bottom = Math.ceil(iconTL.y + size + outside);
  if (bottom > br.y) br.y = bottom;
}

/**
 * Go's `(*Node).boundingBoxValues` with every part: the box with its 3D or multiple style and
 * loop offsets and, among `allNodes`, its outside label and icon. It is the only port of Go's
 * `boundingBoxValues`: #1478 removed #1470's copy without the label parts.
 */
export function labelledBoundingBoxValues(
  node: Node,
  allNodes: readonly Node[] | undefined,
  roundDimensions: boolean
): Bounds {
  const topLeft = placedTopLeft(node);
  const tl = { x: topLeft.x, y: topLeft.y };
  const br = { x: tl.x + node.width, y: tl.y + node.height };
  if (roundDimensions) {
    br.x = round(br.x);
    br.y = round(br.y);
  }
  const { dx, dy } = modifierElementAdjustments(node);
  if (dx !== 0 || dy !== 0) {
    tl.y -= dy;
    br.x += dx;
  }
  const loops = node.loopOffsets;
  tl.x -= loops?.get(Orientation.Left) ?? 0;
  tl.y -= loops?.get(Orientation.Top) ?? 0;
  br.x += loops?.get(Orientation.Right) ?? 0;
  br.y += loops?.get(Orientation.Bottom) ?? 0;
  const bounds = { tl, br };
  if (node.label !== undefined && isOutside(node.label.position) && allNodes !== undefined) {
    growForOutsideLabel(node, allNodes, bounds);
  }
  const icon = node.icon;
  if (
    icon !== undefined &&
    node.shape.kind !== IMAGE_KIND &&
    isOutside(icon.position) &&
    allNodes !== undefined
  ) {
    growForOutsideIcon(node, icon.position, bounds);
  }
  return bounds;
}

/** Expands `acc` in place to enclose `(tl, br)`. */
export function includeBounds(acc: Bounds, tl: Point, br: Point): void {
  acc.tl.x = Math.min(acc.tl.x, tl.x);
  acc.tl.y = Math.min(acc.tl.y, tl.y);
  acc.br.x = Math.max(acc.br.x, br.x);
  acc.br.y = Math.max(acc.br.y, br.y);
}

function chargeOutsideLabelWork(guard: WorkGuard, node: Node, nodeCount: number): void {
  if (node.label !== undefined && isOutside(node.label.position)) {
    guard.add(2 * nodeCount);
  }
}

function chargeNodeBoundsWork(guard: WorkGuard | undefined, node: Node, nodeCount: number): void {
  if (guard === undefined) return;
  guard.step();
  if (node.topLeft === undefined) return;
  chargeOutsideLabelWork(guard, node, nodeCount);
}

/**
 * Go's `Nodes.boundingBox` (`bounds` with rounding) with the outside labels and icons: the box
 * around `nodes`, or `undefined` when one is not placed. No nodes give the inverted infinite
 * box. When `guard` is given, charges one unit per node and two per peer for an outside label.
 */
export function labelledNodesBoundingBox(
  nodes: readonly Node[],
  roundDimensions: boolean,
  guard?: WorkGuard
): Bounds | undefined {
  if (nodes.length === 0) {
    return { tl: { x: -Infinity, y: -Infinity }, br: { x: Infinity, y: Infinity } };
  }
  const acc: Bounds = { tl: { x: Infinity, y: Infinity }, br: { x: -Infinity, y: -Infinity } };
  for (const node of nodes) {
    chargeNodeBoundsWork(guard, node, nodes.length);
    if (node.topLeft === undefined) return undefined;
    const { tl, br } = labelledBoundingBoxValues(node, nodes, roundDimensions);
    includeBounds(acc, tl, br);
  }
  return acc;
}

/** Go's `Nodes.subgraphContainer`: the container of the least nested node. */
function subgraphContainer(nodes: readonly Node[]): Node | undefined {
  let root: Node | undefined;
  let minLevel = Number.MAX_SAFE_INTEGER;
  for (const node of nodes) {
    const container = owningContainer(node);
    if (container === undefined) return undefined;
    const level = containerLevel(container);
    if (level < minLevel) {
      minLevel = level;
      root = container;
    }
  }
  return root;
}

/** Go's `(*Node).fixedOrigin`: where the node's pinned top-left puts its container's origin. */
export function nodeFixedOrigin(node: Node): Point | undefined {
  if (node.topLeft === undefined || node.fixedTopLeft === undefined) return undefined;
  return { x: node.topLeft.x - node.fixedTopLeft.x, y: node.topLeft.y - node.fixedTopLeft.y };
}

/** Go's `Nodes.fixedOrigin`: the origin of the first pinned node in the subgraph's container. */
export function nodesFixedOrigin(nodes: readonly Node[]): Point | undefined {
  const container = subgraphContainer(nodes);
  for (const child of nodes) {
    if (owningContainer(child) !== container) continue;
    const origin = nodeFixedOrigin(child);
    if (origin !== undefined) return origin;
  }
  return undefined;
}

/**
 * Go's `Nodes.fixedBounds` (and `fixedBoundsValues`, which computes the same): the bounds of
 * nodes in one container, starting at their fixed origin when one is pinned; `undefined` when
 * a node is not placed.
 */
export function fixedBounds(nodes: readonly Node[]): Bounds | undefined {
  const bounds = labelledNodesBoundingBox(nodes, true);
  if (bounds === undefined) return undefined;
  const origin = nodes.some((node) => node.fixedTopLeft !== undefined)
    ? nodesFixedOrigin(nodes)
    : undefined;
  return origin === undefined ? bounds : { tl: origin, br: bounds.br };
}

/** Go's `(*Node).NeedsCenteredLabelWidth`. */
export function needsCenteredLabelWidth(node: Node, wideAutomatic: boolean): boolean {
  const label = node.label;
  return (
    label !== undefined &&
    label.width > node.width &&
    (wideAutomatic || !(label.positionFixed && isOutside(label.position)))
  );
}

/** Go's `(*Node).HasWideCaptionWithFixedIcon`. */
export function hasWideCaptionWithFixedIcon(node: Node): boolean {
  return (
    hasIconDecoration(node) &&
    node.icon?.positionFixed === true &&
    node.label !== undefined &&
    !node.label.positionFixed &&
    node.label.width > node.width
  );
}

/** Go's `(*Node).NeedsAutomaticCaptionRoom`. */
export function needsAutomaticCaptionRoom(frame: Node, nodes: readonly Node[]): boolean {
  if (
    !isRectangular(frame.shape) ||
    frame.fixedTopLeft !== undefined ||
    frame.desiredWidth !== undefined ||
    frame.desiredHeight !== undefined
  ) {
    return false;
  }
  let found = false;
  for (const node of nodes) {
    if (!hasWideCaptionWithFixedIcon(node)) continue;
    if (found) return false;
    found = true;
  }
  return found;
}

/** Go's `(*Node).expandForLabels`: widens the bounds for children's wide centred labels. */
export function expandForLabels(node: Node, bounds: Bounds): void {
  const children = graphOf(node).containers.get(node) ?? [];
  const wideAutomatic = needsAutomaticCaptionRoom(node, children);
  const { tl, br } = bounds;
  for (const child of children) {
    const label = child.label;
    if (label === undefined || !needsCenteredLabelWidth(child, wideAutomatic)) continue;
    const childTL = placedTopLeft(child);
    if (childTL.x !== tl.x && childTL.x + child.width !== br.x) continue;
    tl.x = Math.min(tl.x, Math.floor(childTL.x + (child.width / 2 - label.width / 2)));
    br.x = Math.max(br.x, Math.ceil(childTL.x + child.width - (child.width / 2 - label.width / 2)));
  }
}

/** Go's `(*Node).fittedDimensions`: the size that holds content of this size with padding. */
export function fittedDimensions(
  node: Node,
  width: number,
  height: number,
  padding: Spacing
): [number, number] {
  let w = width;
  let h = height;
  const label = node.label;
  if (label !== undefined && !isOutside(label.position)) {
    const minWidth = label.width - padding.left - padding.right + PADDING * 4;
    const minHeight = label.height - padding.top - padding.bottom + PADDING * 4;
    if (node.desiredWidth === undefined) w = Math.max(w, minWidth);
    if (node.desiredHeight === undefined) h = Math.max(h, minHeight);
  }
  let [fitWidth, fitHeight] = getDimensionsToFit(
    node.shape,
    w,
    h,
    padding.left + padding.right,
    padding.top + padding.bottom
  );
  if (node.desiredWidth !== undefined) fitWidth = Math.max(fitWidth, node.desiredWidth);
  if (node.desiredHeight !== undefined) fitHeight = Math.max(fitHeight, node.desiredHeight);
  if (aspectRatio1(node.shape)) {
    const side = Math.max(fitWidth, fitHeight);
    return [side, side];
  }
  return [fitWidth, fitHeight];
}

/** Go's `(*Node).fitToBoundingBox`. */
export function fitToBoundingBox(node: Node, bounds: Bounds, padding: Spacing): void {
  [node.width, node.height] = fittedDimensions(
    node,
    bounds.br.x - bounds.tl.x,
    bounds.br.y - bounds.tl.y,
    padding
  );
}

/** Go's `(*Node).InsidePlacement`: where content of this size and padding starts in `node`. */
export function insidePlacement(
  node: Node,
  width: number,
  height: number,
  padding: Spacing
): Point {
  const padX = padding.left + padding.right;
  const padY = padding.top + padding.bottom;
  const p = getInsidePlacement(node.shape, width, height, padX, padY);
  if (node.shape.kind === CIRCLE_KIND) {
    const totalWidth = width + padX;
    const totalHeight = height + padY;
    const inner = getInnerBox(node.shape);
    if (inner.width > totalWidth) p.x += (inner.width - totalWidth) / 2;
    if (inner.height > totalHeight) p.y += (inner.height - totalHeight) / 2;
  }
  p.x = round(p.x);
  p.y = round(p.y);
  p.x -= round(padX / 2) - padding.left;
  p.y -= round(padY / 2) - padding.top;
  return p;
}

function centeredTitleOverlapsChild(
  s: Spacing,
  child: Node,
  titleX: number,
  titleY: number,
  title: { readonly width: number; readonly height: number }
): boolean {
  return (
    titleX < s.left + child.width &&
    titleX + title.width > s.left &&
    titleY < s.top + child.height &&
    titleY + title.height > s.top
  );
}

function fitsBelowCenteredTitle(
  hasSiblings: boolean,
  height: number,
  belowTitle: number,
  childHeight: number
): boolean {
  return hasSiblings && height - belowTitle - childHeight >= PADDING;
}

/** Go's `(Spacing).reserveCenteredTitle`. */
function reserveCenteredTitle(
  s: Spacing,
  container: Node,
  child: Node,
  hasSiblings: boolean
): void {
  const title = container.label;
  if (title === undefined) return;
  const [width, height] = fittedDimensions(container, child.width, child.height, { ...s });
  const titleX = (width - title.width) / 2;
  const titleY = (height - title.height) / 2;
  if (!centeredTitleOverlapsChild(s, child, titleX, titleY, title)) return;
  const belowTitle = Math.ceil(titleY + title.height + PADDING);
  if (fitsBelowCenteredTitle(hasSiblings, height, belowTitle, child.height)) {
    s.top = belowTitle;
    s.bottom = height - belowTitle - child.height;
    return;
  }
  s.top = Math.max(child.height + s.bottom + title.height + 2 * PADDING, belowTitle);
}

function plainChild(child: Node): boolean {
  return (
    isRectangular(child.shape) &&
    !child.isContainer &&
    child.fixedTopLeft === undefined &&
    child.icon === undefined &&
    !child.isMultiple &&
    !child.is3D
  );
}

/** Go's `(Spacing).fitAuthoredGutters`. */
function fitAuthoredGutters(s: Spacing, container: Node, child: Node): void {
  const frameLabel = container.label;
  if (
    !isRectangular(container.shape) ||
    aspectRatio1(container.shape) ||
    container.icon !== undefined ||
    container.edges.length > 0 ||
    container.nears.size > 0 ||
    (frameLabel !== undefined && !isOutside(frameLabel.position))
  ) {
    return;
  }
  if (!plainChild(child) || child.edges.length > 0 || child.nears.size > 0) return;
  const l = child.label;
  if (
    l !== undefined &&
    (isOutside(l.position) ||
      isBorder(l.position) ||
      l.width > child.width ||
      l.height > child.height)
  ) {
    return;
  }
  if (container.desiredWidth !== undefined) {
    const gap = Math.max(NODE_GAP, Math.floor((container.desiredWidth - child.width) / 2));
    s.left = Math.min(s.left, gap);
    s.right = Math.min(s.right, gap);
  }
  if (container.desiredHeight !== undefined) {
    const gap = Math.max(NODE_GAP, Math.floor((container.desiredHeight - child.height) / 2));
    s.top = Math.min(s.top, gap);
    s.bottom = Math.min(s.bottom, gap);
  }
}

function reserveInsideLabel(container: Node, spacing: Spacing): void {
  const label = container.label;
  if (label === undefined || isOutside(label.position)) return;
  const labelWidth = label.width + 2 * PADDING;
  const labelHeight = label.height + 2 * PADDING;
  if (INSIDE_TOP.has(label.position)) spacing.top = Math.max(spacing.top, labelHeight);
  else if (INSIDE_BOTTOM.has(label.position))
    spacing.bottom = Math.max(spacing.bottom, labelHeight);
  else if (label.position === INSIDE_MIDDLE_LEFT) spacing.left = Math.max(spacing.left, labelWidth);
  else if (label.position === INSIDE_MIDDLE_RIGHT) {
    spacing.right = Math.max(spacing.right, labelWidth);
  }
  const minContainerWidth = labelWidth + spacing.left + spacing.right;
  if (container.width < minContainerWidth) {
    const extra = Math.ceil((minContainerWidth - container.width) / 2);
    spacing.left = Math.max(spacing.left, extra);
    spacing.right = Math.max(spacing.right, extra);
  }
  const minContainerHeight = labelHeight + spacing.top + spacing.bottom;
  if (container.height < minContainerHeight) {
    const extra = Math.ceil((minContainerHeight - container.height) / 2);
    spacing.top = Math.max(spacing.top, extra);
    spacing.bottom = Math.max(spacing.bottom, extra);
  }
}

/** The `considerChildren` part of `containerPadding`; returns the padding it leaves. */
function considerChildMargins(
  graph: Graph,
  container: Node,
  spacing: Spacing,
  padding: number
): number {
  let hasChildWithIcon = false;
  const margin = { left: 0, right: 0, top: 0, bottom: 0 };
  for (const child of graph.containers.get(container) ?? []) {
    if (
      !hasChildWithIcon &&
      child.icon !== undefined &&
      child.shape.kind !== IMAGE_KIND &&
      !child.icon.positionFixed
    ) {
      hasChildWithIcon = true;
    }
    margin.left = Math.max(margin.left, child.margin.left);
    margin.right = Math.max(margin.right, child.margin.right);
    margin.top = Math.max(margin.top, child.margin.top);
    margin.bottom = Math.max(margin.bottom, child.margin.bottom);
  }
  spacing.left = Math.max(spacing.left, container.padding.left + margin.left);
  spacing.right = Math.max(spacing.right, container.padding.right + margin.right);
  spacing.top = Math.max(spacing.top, container.padding.top + margin.top);
  spacing.bottom = Math.max(spacing.bottom, container.padding.bottom + margin.bottom);
  return hasChildWithIcon ? MAX_ICON_SIZE + 2 * PADDING : padding;
}

function centeredTitleChild(graph: Graph, container: Node): Node | undefined {
  const children = graph.containers.get(container) ?? [];
  const child = children[0];
  const title = container.label;
  if (
    children.length !== 1 ||
    child === undefined ||
    !isRectangular(container.shape) ||
    container.icon !== undefined ||
    title === undefined ||
    !title.positionFixed ||
    title.position !== INSIDE_MIDDLE_CENTER
  ) {
    return undefined;
  }
  if (!plainChild(child) || (child.label !== undefined && isOutside(child.label.position))) {
    return undefined;
  }
  return child;
}

/**
 * Go's `(*Graph).containerPadding`: the padding on each side of `container` (more for icons
 * and inside labels). The root has the plain padding.
 */
export function containerPadding(
  graph: Graph,
  container: Node | undefined,
  considerChildren: boolean
): Spacing {
  let padding = CONTAINER_PADDING;
  const spacing: Spacing = { top: padding, bottom: padding, left: padding, right: padding };
  if (container === undefined) return spacing;
  const circle = container.shape.kind === CIRCLE_KIND;
  if (circle) padding /= 4;
  const icon = container.icon;
  if (
    icon !== undefined &&
    container.shape.kind !== IMAGE_KIND &&
    !(icon.positionFixed && isOutside(icon.position))
  ) {
    padding = MAX_ICON_SIZE + 2 * PADDING;
  }
  reserveInsideLabel(container, spacing);
  if (considerChildren) padding = considerChildMargins(graph, container, spacing, padding);
  if (circle) {
    spacing.top /= 4;
    spacing.left /= 4;
    spacing.bottom /= 4;
    spacing.right /= 4;
  }
  spacing.left = Math.max(spacing.left, Math.max(container.padding.left, padding));
  spacing.right = Math.max(spacing.right, Math.max(container.padding.right, padding));
  spacing.top = Math.max(spacing.top, Math.max(container.padding.top, padding));
  spacing.bottom = Math.max(spacing.bottom, Math.max(container.padding.bottom, padding));
  const titled = centeredTitleChild(graph, container);
  if (titled !== undefined) {
    const parent = owningContainer(container);
    reserveCenteredTitle(
      spacing,
      container,
      titled,
      (graph.containers.get(parent)?.length ?? 0) > 1
    );
  }
  const children = graph.containers.get(container) ?? [];
  const only = children[0];
  if (
    children.length === 1 &&
    only !== undefined &&
    (container.desiredWidth !== undefined || container.desiredHeight !== undefined)
  ) {
    fitAuthoredGutters(spacing, container, only);
  }
  return spacing;
}

/**
 * Go's `(*Node).wrapChildren`: fits a container around its children and moves it so they sit
 * inside its padding. A container with a child that is not placed fails, as in Go.
 */
export function wrapChildren(node: Node): void {
  if (!node.isContainer) return;
  const graph = graphOf(node);
  const children = graph.containers.get(node) ?? [];
  const padding = containerPadding(graph, node, false);
  const bounds = fixedBounds(children);
  if (bounds === undefined) {
    throw new GoPanic(`TALA container ${String(node.id)} has a child without a position`);
  }
  expandForLabels(node, bounds);
  fitToBoundingBox(node, bounds, padding);
  const innerTL = insidePlacement(
    node,
    bounds.br.x - bounds.tl.x,
    bounds.br.y - bounds.tl.y,
    padding
  );
  translate(node, bounds.tl.x - innerTL.x, bounds.tl.y - innerTL.y);
}

/**
 * Go's `(*Node).positionContainerChildren`: moves a container's children inside it, with its
 * padding or without.
 */
export function positionContainerChildren(node: Node, withPadding: boolean): void {
  if (!node.isContainer) return;
  const graph = graphOf(node);
  const children = graph.containers.get(node) ?? [];
  const padding = withPadding
    ? containerPadding(graph, node, false)
    : { top: 0, bottom: 0, left: 0, right: 0 };
  const bounds = fixedBounds(children);
  if (bounds === undefined) {
    throw new GoPanic(`TALA container ${String(node.id)} has a child without a position`);
  }
  expandForLabels(node, bounds);
  const innerTL = insidePlacement(
    node,
    bounds.br.x - bounds.tl.x,
    bounds.br.y - bounds.tl.y,
    padding
  );
  const dx = innerTL.x - bounds.tl.x;
  const dy = innerTL.y - bounds.tl.y;
  for (const child of children) moveNodeWithChildren(child, dx, dy);
}
