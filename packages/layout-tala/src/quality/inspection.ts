// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/inspection.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/inspection.go (d2 411e9ce52):
// `Metrics` and `Inspect`, the diagnostics of a positioned drawing that routing's repairs
// compare before and after a change. Go's `Inspect` takes a context only for cancellation,
// which the port does not have, so `inspect` takes the graph alone. Go returns the guard's
// units beside the metrics, also on failure; `inspectWithLimit` returns both, and a failure's
// units are on its error (`unitsOfFailure`).

import type { Point } from '../geo/point.ts';
import { hypot } from '../go-math/hypot.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { validatePositionedGraphSelection } from '../layoutgraph/positioned-validation.ts';
import { WorkGuard } from '../limits/work.ts';
import { countRouteCrossings } from './crossings.ts';
import { QualityError } from './errors.ts';
import { MAX_EVALUATION_WORK_UNITS } from './evaluation-guard.ts';
import { measureGeometry } from './inspection-geometry.ts';
import { measureLabels } from './inspection-labels.ts';
import type { LoopInspection } from './loop-inspection.ts';
import { finite } from './score.ts';
import { withUnits } from './units.ts';

/**
 * Go's `Metrics`: what bounded repairs and safety checks read of a positioned drawing. They
 * are not part of the layout score. Obstructions cover rectangular shapes and polygonal routes.
 */
export interface Metrics {
  nodeOverlaps: number;
  routeObstructions: number;
  textOcclusions: number;
  /** Intersections strictly inside both straight route segments. */
  interiorCrossings: number;
  crossings: number;
  detour: number;
  routeLength: number;
}

/** Go's `Inspect`: reads the diagnostics without changing the graph. */
export function inspect(graph: Graph | undefined): Metrics {
  return inspectWithLimit(graph, MAX_EVALUATION_WORK_UNITS)[0];
}

/** Go's `inspectWithLimit`: the metrics and the units charged. */
export function inspectWithLimit(graph: Graph | undefined, workLimit: number): [Metrics, number] {
  return inspectWithIssues(graph, workLimit, undefined);
}

/** Typical dimensions of nodes that are not containers, rather than drawing bounds, normalize the route lengths. */
function routeScale(graph: Graph, guard: WorkGuard): number {
  let scale = 0;
  let nodeCount = 0;
  for (const node of graph.nodes) {
    guard.step();
    if (!node.isContainer && !node.isInvisible) {
      scale += (node.width + node.height) / 2;
      nodeCount++;
    }
  }
  return Math.max(1, scale / Math.max(1, nodeCount));
}

/** The route's length, a step for each segment, summed from the first. */
function polylineLength(points: readonly Point[], guard: WorkGuard): number {
  let length = 0;
  let previous = points[0];
  for (const point of points.slice(1)) {
    guard.step();
    const a = previous as Point;
    length += hypot(point.x - a.x, point.y - a.y);
    previous = point;
  }
  return length;
}

function measureRoute(score: Metrics, edge: Edge, scale: number, guard: WorkGuard): void {
  const length = polylineLength(edge.points, guard);
  score.routeLength += length / scale;
  if (edge.points.length < 2 || isLoop(edge)) return;
  const first = edge.points[0] as Point;
  const last = edge.points[edge.points.length - 1] as Point;
  const direct = Math.abs(last.x - first.x) + Math.abs(last.y - first.y);
  score.detour += Math.max(0, length - direct) / Math.max(scale, direct);
}

/**
 * Go's `inspectWithIssues`: the metrics and the units charged, with each conflict's pair of
 * items added to `issues` when it is given.
 */
export function inspectWithIssues(
  graph: Graph | undefined,
  workLimit: number,
  issues: LoopInspection | undefined
): [Metrics, number] {
  if (graph === undefined) throw new QualityError('cannot evaluate a nil graph');
  validatePositionedGraphSelection('Inspect', graph);
  const guard = new WorkGuard('Inspect', workLimit, graph.renderBudget);
  return withUnits(guard, () => measure(graph, guard, issues));
}

/** The measuring of `inspectWithIssues`; an error it throws carries the units charged. */
function measure(
  graph: Graph,
  guard: WorkGuard,
  issues: LoopInspection | undefined
): [Metrics, number] {
  const score: Metrics = {
    nodeOverlaps: 0,
    routeObstructions: 0,
    textOcclusions: 0,
    interiorCrossings: 0,
    crossings: 0,
    detour: 0,
    routeLength: 0,
  };
  const scale = routeScale(graph, guard);
  const visible: Edge[] = [];
  for (const edge of graph.edges) {
    guard.step();
    if (edge.isInvisible) continue;
    visible.push(edge);
    measureRoute(score, edge, scale, guard);
  }
  const crossings = countRouteCrossings(visible, guard, issues);
  score.crossings = crossings.scored;
  score.interiorCrossings = crossings.interior;
  measureGeometry(graph, score, guard, issues);
  measureLabels(graph, score, guard, issues);
  if (!finite(score.routeLength) || !finite(score.detour)) {
    throw new QualityError('TALA Inspect produced non-finite geometry');
  }
  return [score, guard.used];
}
