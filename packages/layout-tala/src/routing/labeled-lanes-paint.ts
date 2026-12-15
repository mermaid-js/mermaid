// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/labeled_lanes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/labeled_lanes.go (d2 411e9ce52): the
// paint of a bundle of labelled lanes (`labeledLane`, `laneBoxes`, `boxInterval`, `moveLane`,
// `installLanes` and `laneLabelsClear`), which reciprocal_lanes.go and the selected-route
// refinements also use. `routeLabelBox` is in labeled-lanes-box.ts and the bundle refinement
// in labeled-lanes.ts.

import type { Box } from '../geo/box.ts';
import { boxesOverlap } from '../geo/box.ts';
import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { UNSET } from '../label/position.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { sourcePort, targetPort } from '../layoutgraph/routing-access.ts';
import { fanEndpoint, hierarchyMarkerBox, shaftBox } from './hierarchy-fan-clearance-obstacles.ts';
import { routeLabelBox } from './labeled-lanes-box.ts';

/** Go's `labeledLane`: an edge, the lane it runs on and its label boxes. */
export interface LabeledLane {
  readonly edge: Edge;
  readonly slot: number;
  readonly labels: readonly Box[];
}

/** Go's `laneBoxes`: the painted label box and the arrowhead label boxes of `e`. */
export function laneBoxes(e: Edge): Box[] {
  const boxes: Box[] = [];
  if (e.label !== undefined && e.label.position !== UNSET) boxes.push(routeLabelBox(e, true));
  for (const target of [false, true]) {
    const end = positionArrowheadLabel(e, target, e.points);
    if (end !== undefined)
      boxes.push({ topLeft: end.topLeft, width: end.width, height: end.height });
  }
  return boxes;
}

/** Go's `boxInterval`: the box's extent along x (or y). */
export function boxInterval(b: Box, x: boolean): [lo: number, hi: number] {
  const topLeft = b.topLeft as Point;
  if (x) return [topLeft.x, topLeft.x + b.width];
  return [topLeft.y, topLeft.y + b.height];
}

/** Go's `moveLane`: the lane's route with every point's x (or y) at `slot`, as new points. */
function moveLane(lane: LabeledLane, slot: number, x: boolean): Point[] {
  return lane.edge.points.map((p) => {
    const q = copyPoint(p);
    if (x) q.x = slot;
    else q.y = slot;
    return q;
  });
}

/** Go's `installLanes`: moves each lane whose slot changed. */
export function installLanes(
  lanes: readonly LabeledLane[],
  slots: readonly number[],
  x: boolean
): void {
  for (const [i, a] of lanes.entries()) {
    const slot = slots[i] as number;
    if (a.slot !== slot) a.edge.points = moveLane(a, slot, x);
  }
}

interface Obstacle {
  readonly owner: number;
  readonly box: Box;
}

function lanePaint(
  lanes: readonly LabeledLane[],
  slots: readonly number[],
  x: boolean
): { text: Obstacle[]; ink: Obstacle[] } {
  const text: Obstacle[] = [];
  const ink: Obstacle[] = [];
  for (const [i, a] of lanes.entries()) {
    const e: Edge = { ...a.edge, points: moveLane(a, slots[i] as number, x) };
    for (const b of laneBoxes(e)) text.push({ owner: i, box: b });
    ink.push({ owner: i, box: shaftBox(sourcePort(e) as Point, targetPort(e) as Point) });
    for (const node of [e.from, e.to]) {
      const [tip, next] = fanEndpoint(e, node);
      const [marker] = hierarchyMarkerBox(e, node, tip, next);
      if (marker !== undefined) ink.push({ owner: i, box: marker });
    }
  }
  return { text, ink };
}

/**
 * Go's `laneLabelsClear`: with each lane at its slot, no label overlaps another label, another
 * lane's shaft or marker, or a node.
 */
export function laneLabelsClear(
  lanes: readonly LabeledLane[],
  slots: readonly number[],
  x: boolean,
  g: Graph
): boolean {
  const { text, ink } = lanePaint(lanes, slots, x);
  return text.every((t, i) => textClear(t, text.slice(0, i), ink, g));
}

/** Label `t` overlaps no earlier label, no other lane's ink and no node. */
function textClear(
  t: Obstacle,
  earlier: readonly Obstacle[],
  ink: readonly Obstacle[],
  g: Graph
): boolean {
  if (earlier.some((other) => boxesOverlap(t.box, other.box))) return false;
  if (ink.some((other) => t.owner !== other.owner && boxesOverlap(t.box, other.box))) return false;
  return !g.nodes.some((node) => boxesOverlap(t.box, node));
}
