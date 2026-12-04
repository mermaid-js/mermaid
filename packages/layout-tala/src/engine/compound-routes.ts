// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/compound_routes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/engine/compound_routes.go (d2 411e9ce52):
// `PreserveCompoundRoutes`, `preserveCompoundInteriors`, `compoundRoot` and
// `compoundEnclosedRoute`. Go's context checks are cancellation, which the port does not have.

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { UNSET } from '../label/position.ts';
import { place } from '../labeling/placement.ts';
import { clone } from '../layoutgraph/clone.ts';
import { arrowheadLabelTopLeft, edgeLabelTopLeft } from '../layoutgraph/edge-labels.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { resetPlacementCosts } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { containsPointOnBox } from '../layoutgraph/node-routing.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { placementNormalize } from '../placement/stages.ts';

/**
 * Go's `PreserveCompoundRoutes`: refines a compound drawing that was already selected. It is
 * kept apart from the placement's selection: a cheaper reroute could otherwise promote an
 * unrelated, much wider outer arrangement.
 */
export function preserveCompoundRoutes(before: Graph, selected: Graph): Graph {
  const candidate = clone(selected);
  // The selected proposal has complete external routes. Their curve state stays too; `clone`
  // resets it for an ordinary full layout.
  candidate.edges.forEach((edge, index) => {
    edge.isCurve = (selected.edges[index] as Edge).isCurve;
  });
  preserveCompoundInteriors(before, candidate);
  return candidate;
}

/** `clone` resets placement bookkeeping; this trial keeps the authored label and icon places. */
function keepAuthoredNodeLabels(before: Graph, after: Graph): void {
  after.nodes.forEach((node, index) => {
    const original = before.nodes[index] as Node;
    if (original.label?.positionFixed === true) node.label = { ...original.label };
    if (original.icon?.positionFixed === true) node.icon = { ...original.icon };
  });
}

/** The route of `original`, moved with its block, on `edge`. */
function carryEnclosedRoute(original: Edge, edge: Edge, guard: WorkGuard): void {
  const oldRoot = compoundRoot(original.from).topLeft as Point;
  const newRoot = compoundRoot(edge.from).topLeft as Point;
  const dx = newRoot.x - oldRoot.x;
  const dy = newRoot.y - oldRoot.y;
  edge.points = original.points.map((point) => {
    guard.step();
    return newPoint(point.x + dx, point.y + dy);
  });
  edge.isCurve = original.isCurve;
  edge.labelPercentage = original.labelPercentage;
  if (original.label !== undefined) edge.label = { ...original.label };
}

/**
 * Go's `preserveCompoundInteriors`: a compound trial moves each outer block rigidly, and the
 * routes and labels inside a block belong to it. Redrawing them could break a shared fan
 * though none of its ends or obstacles moved against one another.
 */
function preserveCompoundInteriors(before: Graph, after: Graph): void {
  const guard = new WorkGuard(
    'CompoundRoutes',
    MAX_ENGINE_WORK_UNITS,
    after.renderBudget ?? before.renderBudget
  );
  keepAuthoredNodeLabels(before, after);
  // `clone` and `placeCompound` keep the order of the edges. Ids may be unset in a graph an
  // engine caller built, so they cannot pair the two.
  after.edges.forEach((edge, index) => {
    const original = before.edges[index] as Edge;
    if (original.label?.positionFixed === true) {
      edge.label = { ...original.label };
      edge.labelPercentage = original.labelPercentage;
    }
    if (compoundEnclosedRoute(original, guard)) carryEnclosedRoute(original, edge, guard);
  });
  resetPlacementCosts(after);
  // The selected external routes can use a side of an interior node that was free before:
  // automatic labels and icons are placed again against them.
  place(after);
  placementNormalize(after);
}

function compoundRoot(node: Node): Node {
  let root = node;
  while (root.container !== undefined) root = root.container;
  return root;
}

/** Whether a box of this size at `point` lies inside `root`; a missing or NaN point does not. */
function insideRoot(root: Node, point: Point | undefined, width: number, height: number): boolean {
  const tl = root.topLeft as Point;
  return (
    point !== undefined &&
    !Number.isNaN(point.x) &&
    !Number.isNaN(point.y) &&
    point.x >= tl.x &&
    point.y >= tl.y &&
    point.x + width <= tl.x + root.width &&
    point.y + height <= tl.y + root.height
  );
}

/** An end on its node's box border. A port recessed inside an outline is left to the router. */
function attached(node: Node, point: Point): boolean {
  const tl = node.topLeft as Point;
  return (
    containsPointOnBox(node, point) &&
    (point.x === tl.x ||
      point.x === tl.x + node.width ||
      point.y === tl.y ||
      point.y === tl.y + node.height)
  );
}

/** Whether the edge's labels, where it has them, lie inside `root`. */
function labelsInsideRoot(edge: Edge, root: Node, guard: WorkGuard): boolean {
  const label = edge.label;
  if (label !== undefined) {
    if (label.position === UNSET) return false;
    guard.add(edge.points.length);
    const point = edgeLabelTopLeft(edge, label.position, label.width, label.height);
    if (!insideRoot(root, point, label.width, label.height)) return false;
  }
  for (const [arrowLabel, isTarget] of [
    [edge.sourceArrowheadLabel, false],
    [edge.targetArrowheadLabel, true],
  ] as const) {
    if (arrowLabel === undefined) continue;
    guard.add(edge.points.length);
    const point = arrowheadLabelTopLeft(edge, edge.points, isTarget, arrowLabel);
    if (!insideRoot(root, point, arrowLabel.width, arrowLabel.height)) return false;
  }
  return true;
}

/**
 * Go's `compoundEnclosedRoute`: the edge joins two nodes of one outer container, and its
 * route, its ends on their boxes and its labels all lie inside that container.
 */
function compoundEnclosedRoute(edge: Edge, guard: WorkGuard): boolean {
  const root = compoundRoot(edge.from);
  if (!root.isContainer || root !== compoundRoot(edge.to) || edge.points.length < 2) return false;
  for (const point of edge.points) {
    guard.step();
    if (!insideRoot(root, point, 0, 0)) return false;
  }
  const first = edge.points[0] as Point;
  const last = edge.points[edge.points.length - 1] as Point;
  if (!attached(edge.from, first) || !attached(edge.to, last)) return false;
  return labelsInsideRoot(edge, root, guard);
}
