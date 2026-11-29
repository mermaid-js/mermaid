// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/inspection_geometry.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/inspection_geometry.go
// (d2 411e9ce52): `measureGeometry`, which counts occupied rectangular interiors, and its
// helpers `relatedNodes`, `endpointAncestor` and `segmentEntersBox`.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { WorkGuard } from '../limits/work.ts';
import { isRectangular } from '../shape/fit.ts';
import { evaluationIsDescendantOf } from './evaluation-guard.ts';
import type { Metrics } from './inspection.ts';
import { boxesOverlapWithPadding, corner } from './labels.ts';
import type { QualityBox } from './labels.ts';
import { nodeItem, routeItem } from './loop-inspection.ts';
import type { LoopInspection } from './loop-inspection.ts';

function hasLoopOffsets(node: Node): boolean {
  return node.loopOffsets !== undefined && node.loopOffsets.size !== 0;
}

/** The node pairs of `node` and the nodes after it. */
function measureNodeOverlaps(
  g: Graph,
  i: number,
  score: Metrics,
  guard: WorkGuard,
  issues: LoopInspection | undefined
): void {
  const node = g.nodes[i] as Node;
  const rectangular = isRectangular(node.shape);
  for (const other of g.nodes.slice(i + 1)) {
    guard.step();
    const known = rectangular && isRectangular(other.shape);
    if (
      other.isInvisible ||
      (!known && issues === undefined) ||
      !boxesOverlapWithPadding(node as QualityBox, other as QualityBox, 0)
    ) {
      continue;
    }
    if (relatedNodes(node, other, guard)) continue;
    if (known) score.nodeOverlaps++;
    issues?.add(
      nodeItem(node),
      nodeItem(other),
      1,
      known && (hasLoopOffsets(node) || hasLoopOffsets(other))
    );
  }
}

/** Whether a segment of `edge` enters `node`, a step per segment up to the first that does. */
function routeEntersNode(edge: Edge, node: Node, guard: WorkGuard): boolean {
  const last = edge.points.length - 1;
  for (let i = 1; i < edge.points.length; i++) {
    guard.step();
    // The first and last approach may begin inside a shape before border tracing.
    const approach = (i === 1 && edge.from === node) || (i === last && edge.to === node);
    if (approach) continue;
    const a = edge.points[i - 1] as Point;
    // One obstruction per edge and node, independent of subdivision.
    if (segmentEntersBox(node as QualityBox, a, edge.points[i] as Point)) return true;
  }
  return false;
}

/** The routes that enter `node`, at most one obstruction per edge. */
function measureRouteObstructions(
  g: Graph,
  node: Node,
  score: Metrics,
  guard: WorkGuard,
  issues: LoopInspection | undefined
): void {
  const rectangular = isRectangular(node.shape);
  for (const edge of g.edges) {
    guard.step();
    if (edge.isInvisible || edge.isCurve) continue;
    const ancestor = endpointAncestor(edge, node, guard);
    if (ancestor && edge.from !== node && edge.to !== node) continue;
    if (!routeEntersNode(edge, node, guard)) continue;
    if (rectangular) score.routeObstructions++;
    const concernsLoop = rectangular && (isLoop(edge) || hasLoopOffsets(node));
    issues?.add(nodeItem(node), routeItem(edge), 1, concernsLoop);
  }
}

/**
 * Go's `measureGeometry`: overlapping nodes and routes through nodes. Container containment is
 * intended, and an edge may cross a boundary enclosing either endpoint. Shapes that are
 * not rectangles only count toward `issues`.
 */
export function measureGeometry(
  g: Graph,
  score: Metrics,
  guard: WorkGuard,
  issues: LoopInspection | undefined
): void {
  g.nodes.forEach((node, i) => {
    guard.step();
    const rectangular = isRectangular(node.shape);
    if (node.isInvisible || (!rectangular && issues === undefined)) return;
    measureNodeOverlaps(g, i, score, guard, issues);
    measureRouteObstructions(g, node, score, guard, issues);
  });
}

/** Go's `relatedNodes`: one node is the other's ancestor. */
export function relatedNodes(a: Node, b: Node, guard: WorkGuard): boolean {
  return evaluationIsDescendantOf(a, b, guard) || evaluationIsDescendantOf(b, a, guard);
}

/** Go's `endpointAncestor`: `node` is an ancestor of one of the edge's ends. */
export function endpointAncestor(edge: Edge, node: Node, guard: WorkGuard): boolean {
  return (
    evaluationIsDescendantOf(edge.from, node, guard) ||
    evaluationIsDescendantOf(edge.to, node, guard)
  );
}

/**
 * Go's `segmentEntersBox`: an open-rectangle slab intersection. Touching or following a border
 * does not occlude the interior.
 */
export function segmentEntersBox(box: QualityBox, a: Point, b: Point): boolean {
  if (box.width <= 0 || box.height <= 0 || (a.x === b.x && a.y === b.y)) return false;
  const tl = corner(box);
  let low = 0;
  let high = 1;
  const axes: [number, number, number, number][] = [
    [a.x, b.x - a.x, tl.x, tl.x + box.width],
    [a.y, b.y - a.y, tl.y, tl.y + box.height],
  ];
  for (const [start, delta, minValue, maxValue] of axes) {
    if (delta === 0) {
      if (start <= minValue || start >= maxValue) return false;
      continue;
    }
    let first = (minValue - start) / delta;
    let last = (maxValue - start) / delta;
    if (first > last) [first, last] = [last, first];
    low = Math.max(low, first);
    high = Math.min(high, last);
    if (low >= high) return false;
  }
  return low < high;
}
