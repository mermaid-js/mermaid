// Ported from d2 d2layouts/d2talalayout/internal/routing/labeled_lanes.go (d2 411e9ce52): the
// paint of a bundle of labelled lanes (`labeledLane`, `laneBoxes`, `boxInterval`, `moveLane`,
// `installLanes` and `laneLabelsClear`), which reciprocal_lanes.go and the selected-route
// refinements also use. `routeLabelBox` is in labeled-lanes-box.ts and the bundle refinement
// in labeled-lanes.ts.

import type { Box } from '../geo/box.ts';
import { boxesOverlap } from '../geo/box.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { UNSET } from '../label/position.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { sourcePort, targetPort } from '../layoutgraph/routing-access.ts';
import { fanEndpoint, hierarchyMarkerBox } from './hierarchy-fan-clearance-obstacles.ts';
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
    const p = sourcePort(e) as Point;
    const q = targetPort(e) as Point;
    ink.push({
      owner: i,
      box: {
        topLeft: newPoint(Math.min(p.x, q.x) - 1, Math.min(p.y, q.y) - 1),
        width: Math.abs(p.x - q.x) + 2,
        height: Math.abs(p.y - q.y) + 2,
      },
    });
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
  for (const [i, t] of text.entries()) {
    for (const other of text.slice(0, i)) if (boxesOverlap(t.box, other.box)) return false;
    for (const other of ink) {
      if (t.owner !== other.owner && boxesOverlap(t.box, other.box)) return false;
    }
    for (const node of g.nodes) if (boxesOverlap(t.box, node)) return false;
  }
  return true;
}
