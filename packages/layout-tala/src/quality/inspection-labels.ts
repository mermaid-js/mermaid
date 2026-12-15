// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/inspection_labels.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/inspection_labels.go (d2 411e9ce52):
// `measureLabels`, which counts rendered label and icon boxes that occlude each other, a node
// or a route, and `positionedLabel` with `onLoop`. `measureLabels` is split into the collection
// of the boxes and the three checks of each box.

import type { Point } from '../geo/point.ts';
import { isOutside } from '../label/geometry.ts';
import { UNSET } from '../label/position.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isImage } from '../layoutgraph/labeling-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import { iconSize, labelTopLeft } from '../layoutgraph/node-fit.ts';
import type { WorkGuard } from '../limits/work.ts';
import { isRectangular } from '../shape/fit.ts';
import { chargeEvaluationWork, evaluationIsDescendantOf } from './evaluation-guard.ts';
import type { Metrics } from './inspection.ts';
import { endpointAncestor, segmentEntersBox } from './inspection-geometry.ts';
import { arrowheadBox, boxCovers, boxesOverlapWithPadding, labelBox } from './labels.ts';
import type { QualityBox } from './labels.ts';
import {
  EDGE_TEXT,
  NODE_ICON,
  NODE_TEXT,
  nodeItem,
  routeItem,
  SOURCE_TEXT,
  TARGET_TEXT,
} from './loop-inspection.ts';
import type { InspectionItem, LoopInspection } from './loop-inspection.ts';

/** Go's `positionedLabel`: a label or icon box and the node or edge it belongs to. */
interface PositionedLabel {
  readonly box: QualityBox;
  readonly node: Node | undefined;
  readonly edge: Edge | undefined;
  readonly item: InspectionItem;
}

/** Go's `(positionedLabel).onLoop`. */
function onLoop(p: PositionedLabel): boolean {
  return (
    (p.edge !== undefined && isLoop(p.edge)) ||
    (p.node?.loopOffsets !== undefined && p.node.loopOffsets.size !== 0)
  );
}

interface Collection {
  readonly labels: PositionedLabel[];
  readonly guard: WorkGuard;
}

function appendLabel(
  c: Collection,
  box: QualityBox,
  node: Node | undefined,
  edge: Edge | undefined,
  item: InspectionItem
): void {
  if (box.width > 0 && box.height > 0) c.labels.push({ box, node, edge, item });
}

function collectNodeLabels(c: Collection, g: Graph, node: Node): void {
  if (node.label !== undefined && node.label.position !== UNSET) {
    const { position, width, height } = node.label;
    if (isOutside(position)) chargeEvaluationWork(c.guard, 4 * g.nodes.length);
    const topLeft = labelTopLeft(node, position, width, height);
    appendLabel(c, { topLeft, width, height }, node, undefined, { id: node.id, part: NODE_TEXT });
  }
  if (node.icon !== undefined && !isImage(node)) {
    const position = node.icon.position;
    if (isOutside(position)) chargeEvaluationWork(c.guard, 4 * g.nodes.length);
    const size = iconSize(node, position);
    const topLeft = labelTopLeft(node, position, size, size);
    appendLabel(c, { topLeft, width: size, height: size }, node, undefined, {
      id: node.id,
      part: NODE_ICON,
    });
  }
}

function collectEdgeLabels(c: Collection, edge: Edge): void {
  if (edge.label !== undefined && edge.label.position !== UNSET) {
    chargeEvaluationWork(c.guard, edge.points.length);
    appendLabel(c, labelBox(edge), undefined, edge, { id: edge.id, part: EDGE_TEXT });
  }
  if (edge.sourceArrowheadLabel !== undefined) {
    chargeEvaluationWork(c.guard, edge.points.length);
    const box = arrowheadBox(positionArrowheadLabel(edge, false, edge.points));
    appendLabel(c, box, undefined, edge, { id: edge.id, part: SOURCE_TEXT });
  }
  if (edge.targetArrowheadLabel !== undefined) {
    chargeEvaluationWork(c.guard, edge.points.length);
    const box = arrowheadBox(positionArrowheadLabel(edge, true, edge.points));
    appendLabel(c, box, undefined, edge, { id: edge.id, part: TARGET_TEXT });
  }
}

/** The boxes in Go's order: node labels and icons, then edge labels; and the visible edges. */
function collectLabels(g: Graph, guard: WorkGuard): [PositionedLabel[], Edge[]] {
  const c: Collection = { labels: [], guard };
  for (const node of g.nodes) {
    guard.step();
    if (node.isInvisible) continue;
    collectNodeLabels(c, g, node);
  }
  const visibleEdges: Edge[] = [];
  for (const edge of g.edges) {
    guard.step();
    if (edge.isInvisible) continue;
    visibleEdges.push(edge);
    if (edge.points.length < 2) continue;
    collectEdgeLabels(c, edge);
  }
  return [c.labels, visibleEdges];
}

interface Measure {
  readonly g: Graph;
  readonly score: Metrics;
  readonly guard: WorkGuard;
  readonly issues: LoopInspection | undefined;
}

function labelOverlapsNode(m: Measure, placed: PositionedLabel, node: Node): void {
  const rectangular = isRectangular(node.shape);
  if (node.isInvisible || (!rectangular && m.issues === undefined)) return;
  if (!boxesOverlapWithPadding(placed.box, node as QualityBox, 0)) return;
  let ancestor: boolean;
  if (placed.node !== undefined) {
    ancestor = evaluationIsDescendantOf(placed.node, node, m.guard);
  } else {
    const edge = placed.edge as Edge;
    ancestor = endpointAncestor(edge, node, m.guard);
    // Labels may be inside enclosing containers, but stay outside the shapes their edge joins.
    ancestor = ancestor && node !== edge.from && node !== edge.to;
  }
  if (ancestor && boxCovers(node as QualityBox, placed.box)) return;
  if (rectangular) m.score.textOcclusions++;
  const loopOffsets = node.loopOffsets !== undefined && node.loopOffsets.size !== 0;
  m.issues?.add(placed.item, nodeItem(node), 1, rectangular && (onLoop(placed) || loopOffsets));
}

function labelOverlapsRoute(m: Measure, placed: PositionedLabel, edge: Edge): void {
  if (edge === placed.edge || edge.isCurve) return;
  let overlap = false;
  for (let j = 1; j < edge.points.length; j++) {
    m.guard.step();
    if (segmentEntersBox(placed.box, edge.points[j - 1] as Point, edge.points[j] as Point)) {
      overlap = true;
      break;
    }
  }
  if (overlap) {
    m.score.textOcclusions++;
    m.issues?.add(placed.item, routeItem(edge), 1, onLoop(placed) || isLoop(edge));
  }
}

function measureLabel(
  m: Measure,
  labels: readonly PositionedLabel[],
  i: number,
  visibleEdges: readonly Edge[]
): void {
  const placed = labels[i] as PositionedLabel;
  for (const other of labels.slice(0, i)) {
    m.guard.step();
    if (boxesOverlapWithPadding(placed.box, other.box, 0)) {
      m.score.textOcclusions++;
      m.issues?.add(placed.item, other.item, 1, onLoop(placed) || onLoop(other));
    }
  }
  for (const node of m.g.nodes) {
    m.guard.step();
    labelOverlapsNode(m, placed, node);
  }
  for (const edge of visibleEdges) {
    m.guard.step();
    labelOverlapsRoute(m, placed, edge);
  }
}

/**
 * Go's `measureLabels`: every rendered label and icon box, loop and arrowhead labels included,
 * against the boxes before it, the nodes and the visible routes. Padding-only near misses do
 * not count.
 */
export function measureLabels(
  g: Graph,
  score: Metrics,
  guard: WorkGuard,
  issues: LoopInspection | undefined
): void {
  guard.step();
  const [labels, visibleEdges] = collectLabels(g, guard);
  const m: Measure = { g, score, guard, issues };
  for (let i = 0; i < labels.length; i++) {
    guard.step();
    measureLabel(m, labels, i, visibleEdges);
  }
}
