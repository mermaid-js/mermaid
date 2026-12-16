// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/labeling/edge_placement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/labeling/edge_placement.go (d2 411e9ce52):
// the greedy placement of the movable edge labels, and the bounded repair that moves a label
// and the one label that blocks it together.

import type { Position } from '../label/position.ts';
import { PADDING } from '../label/position.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { labelBoxesOverlap } from '../layoutgraph/labeling-access.ts';
import { doesOverlapExact } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { findBestEdgeLabelPosition } from './edge-search.ts';
import { MAX_LABEL_PLACEMENT_WORK, sortLabelPlacementEdges } from './guard.ts';
import type { LabelPlacementWorkGuard } from './guard.ts';

/** Go's `edgeLabelLocation`: a label's position and the edge's label percentage. */
export interface EdgeLabelLocation {
  position: Position;
  percentage: number;
}

/** Go's `edgeLabelPlacement`: a scored place for an edge label. */
export interface EdgeLabelPlacement extends EdgeLabelLocation {
  box: Node | undefined;
  score: number;
  conflicts: number;
  blocker: Node | undefined;
}

/**
 * Go's `edgeLabelAlternatives`: during repair, the places blocked by exactly `conflicts`
 * labels and no shape.
 */
export interface EdgeLabelAlternatives {
  conflicts: number;
  choices: EdgeLabelPlacement[];
}

/** Go's `locationOf`. */
export function locationOf(edge: Edge): EdgeLabelLocation {
  return { position: (edge.label as Label).position, percentage: edge.labelPercentage };
}

/** Go's `(edgeLabelLocation).apply`. */
export function applyLocation(location: EdgeLabelLocation, edge: Edge): void {
  (edge.label as Label).position = location.position;
  edge.labelPercentage = location.percentage;
}

/** Thrown by the repair guard when its budget is spent: the greedy placement stays. */
class RepairExhausted extends Error {
  constructor() {
    super('edge label repair budget exhausted');
    this.name = 'RepairExhausted';
  }
}

/** Go's `edgeLabelRepair`. The obstacles after `fixed` are the edges' boxes, in order. */
interface EdgeLabelRepair {
  readonly graph: Graph;
  readonly edges: readonly Edge[];
  readonly hints: readonly EdgeLabelLocation[];
  readonly obstacles: Node[];
  readonly shared: readonly Node[];
  readonly fixed: number;
  readonly guard: LabelPlacementWorkGuard;
}

/**
 * Go's `(*edgeLabelRepair).choices`: the places for edge `index` with its own box (and
 * `partner`) taken out and the rest of the final boxes in place. A percentage chosen by the
 * greedy pass must not pin the repair, so the search starts from the edge's first location,
 * and the edge's location is put back after.
 */
function repairChoices(
  r: EdgeLabelRepair,
  index: number,
  conflicts: number,
  partner: Node | undefined
): { best: EdgeLabelPlacement; choices: EdgeLabelPlacement[] } {
  const edge = r.edges[index] as Edge;
  const current = locationOf(edge);
  try {
    applyLocation(r.hints[index] as EdgeLabelLocation, edge);
    const own = r.obstacles[r.fixed + index];
    const obstacles: Node[] = [];
    for (const obstacle of r.obstacles) {
      r.guard.step();
      if (obstacle !== own && obstacle !== partner) obstacles.push(obstacle);
    }
    const alternatives: EdgeLabelAlternatives = { conflicts, choices: [] };
    const best = findBestEdgeLabelPosition(
      edge,
      r.graph,
      obstacles,
      r.shared,
      alternatives,
      r.guard
    );
    return { best, choices: alternatives.choices };
  } finally {
    applyLocation(current, edge);
  }
}

/** Go's `bestClearLabelPair`: the pair of places, one each, that do not overlap, lowest score. */
function bestClearLabelPair(
  choices: readonly EdgeLabelPlacement[],
  other: readonly EdgeLabelPlacement[],
  guard: LabelPlacementWorkGuard
): { a: EdgeLabelPlacement | undefined; b: EdgeLabelPlacement | undefined } {
  let bestScore = Infinity;
  let a: EdgeLabelPlacement | undefined;
  let b: EdgeLabelPlacement | undefined;
  for (const prev of other) {
    for (const next of choices) {
      guard.step();
      const prevBox = prev.box as Node;
      const nextBox = next.box as Node;
      if (doesOverlapExact(prevBox, nextBox)) continue;
      let score = prev.score + next.score;
      if (labelBoxesOverlap(prevBox, nextBox, PADDING)) score++;
      if (score < bestScore) {
        bestScore = score;
        a = next;
        b = prev;
      }
    }
  }
  return { a, b };
}

/** Go's `(*edgeLabelRepair).resolve`: clears the label of edge `index` if it can. */
function resolve(r: EdgeLabelRepair, index: number): void {
  const { best, choices } = repairChoices(r, index, 1, undefined);
  if (best.conflicts === 0) {
    applyLocation(best, r.edges[index] as Edge);
    r.obstacles[r.fixed + index] = best.box as Node;
    return;
  }
  if (choices.length === 0) return;
  const blocked = new Map<Node | undefined, EdgeLabelPlacement[]>();
  for (const choice of choices) {
    const list = blocked.get(choice.blocker);
    if (list === undefined) blocked.set(choice.blocker, [choice]);
    else list.push(choice);
  }
  // The most recently placed blocker first. Fixed labels never enter this loop. Both new
  // places are kept only when both are clear.
  for (let j = r.edges.length - 1; j >= 0; j--) {
    r.guard.step();
    const options = blocked.get(r.obstacles[r.fixed + j]);
    if (options === undefined || options.length === 0) continue;
    const other = repairChoices(r, j, 0, r.obstacles[r.fixed + index]).choices;
    const { a, b } = bestClearLabelPair(options, other, r.guard);
    if (a !== undefined && b !== undefined) {
      applyLocation(a, r.edges[index] as Edge);
      applyLocation(b, r.edges[j] as Edge);
      r.obstacles[r.fixed + index] = a.box as Node;
      r.obstacles[r.fixed + j] = b.box as Node;
      return;
    }
  }
}

/**
 * Go's `placeMovableEdgeLabels`: each label in turn, shortest routes first, at its best place
 * among the boxes so far. Then, with at most 1% of the normal budget (and never past the
 * caller's), it repairs the labels that still overlap.
 */
export function placeMovableEdgeLabels(
  graph: Graph,
  movable: readonly Edge[],
  obstacles: Node[],
  shared: readonly Node[],
  guard: LabelPlacementWorkGuard
): void {
  const edges = sortLabelPlacementEdges(movable, guard);
  const fixed = obstacles.length;
  const hints: EdgeLabelLocation[] = [];
  const collisions: number[] = [];
  edges.forEach((edge, i) => {
    guard.step();
    hints[i] = locationOf(edge);
    const best = findBestEdgeLabelPosition(edge, graph, obstacles, shared, undefined, guard);
    obstacles.push(best.box as Node);
    applyLocation(best, edge);
    if (best.conflicts !== 0) collisions.push(i);
  });
  if (collisions.length === 0) return;
  const exhausted = new RepairExhausted();
  const repair = guard.copy();
  repair.limit =
    repair.used + Math.min(guard.limit - guard.used, Math.trunc(MAX_LABEL_PLACEMENT_WORK / 100));
  repair.exhaustion = exhausted;
  const search: EdgeLabelRepair = { graph, edges, hints, obstacles, shared, fixed, guard: repair };
  try {
    for (const i of collisions) resolve(search, i);
  } catch (error) {
    if (error !== exhausted) throw error;
  }
  guard.used = repair.used;
}
