// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/labeled_lanes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/labeled_lanes.go (d2 411e9ce52):
// `CanRefineLabeledLanes` and `RefineLabeledLanes`. The lanes' paint is in
// labeled-lanes-paint.ts and `routeLabelBox` in labeled-lanes-box.ts.
// cspell:ignore pmax qmin

import type { Box } from '../geo/box.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import { isOutside } from '../label/geometry.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { shapeType } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sourcePort, targetPort } from '../layoutgraph/routing-access.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';
import { search } from '../go-sort/search.ts';
import { sortSliceStable } from '../go-sort/sort.ts';
import {
  FAN_MARKER_PITCH,
  fanEndpoint,
  hierarchyMarkerBox,
} from './hierarchy-fan-clearance-obstacles.ts';
import { boxInterval, installLanes, laneBoxes, laneLabelsClear } from './labeled-lanes-paint.ts';
import type { LabeledLane } from './labeled-lanes-paint.ts';
import { channelCoordinate } from './nudge-channels.ts';
import { straightenLabeledReciprocal } from './reciprocal-lanes.ts';

/** The least room between a lane and the next one's labels. */
const LANE_PADDING = 2.0;

function plainLaneNode(n: Node): boolean {
  const type = shapeType(n);
  return !(
    isContainerNode(n) ||
    n.isInvisible ||
    n.is3D ||
    n.isMultiple ||
    n.icon !== undefined ||
    n.sequence !== undefined ||
    (n.label !== undefined && isOutside(n.label.position)) ||
    (type !== '' && type !== SHAPE_TYPES.Square && type !== SHAPE_TYPES.RealSquare)
  );
}

/**
 * Go's `CanRefineLabeledLanes`: a single parallel bundle of 2 to 16 edges between two plain
 * nodes, with a label, whose entire obstacle inventory is known.
 */
export function canRefineLabeledLanes(g: Graph): boolean {
  if (g.nodes.length !== 2 || g.edges.length < 2 || g.edges.length > 16) return false;
  if (!g.nodes.every(plainLaneNode)) return false;
  const [first, second] = g.edges as [Edge, Edge];
  const reciprocal = g.edges.length === 2 && first.from === second.to && first.to === second.from;
  let labeled = false;
  for (const e of g.edges) {
    if (
      isLoop(e) ||
      e.isInvisible ||
      e.isCurve ||
      hasTableColumn(e) ||
      (e.points.length !== 2 && !(reciprocal && e.points.length === 4)) ||
      e.style.strokeWidth !== undefined ||
      e.style.borderRadius !== undefined
    ) {
      return false;
    }
    labeled =
      labeled ||
      e.label !== undefined ||
      e.sourceArrowheadLabel !== undefined ||
      e.targetArrowheadLabel !== undefined;
  }
  return labeled;
}

interface Bundle {
  readonly g: Graph;
  readonly lanes: LabeledLane[];
  readonly x: boolean;
  readonly lo: number;
  readonly hi: number;
}

/** Whether `e` runs straight across the bundle and both its ends are modelled. */
function laneEndsFit(e: Edge, x: boolean, start: number, end: number): boolean {
  const flow = (p: Point) => channelCoordinate(p, !x);
  const a = sourcePort(e) as Point;
  const b = targetPort(e) as Point;
  if (
    channelCoordinate(a, x) !== channelCoordinate(b, x) ||
    Math.min(flow(a), flow(b)) !== Math.min(start, end) ||
    Math.max(flow(a), flow(b)) !== Math.max(start, end)
  ) {
    return false;
  }
  for (const n of [e.from, e.to]) {
    const [tip, next] = fanEndpoint(e, n);
    const [near, far] = boxInterval(n, !x);
    if ((flow(tip) !== near || flow(next) >= near) && (flow(tip) !== far || flow(next) <= far)) {
      return false;
    }
    if (!hierarchyMarkerBox(e, n, tip, next)[1]) return false;
  }
  return true;
}

/** The straight bundle, its transverse axis and the common part of its facing sides. */
function straightBundle(g: Graph): Bundle | undefined {
  const first = g.edges[0] as Edge;
  const source = sourcePort(first) as Point;
  const target = targetPort(first) as Point;
  const x = source.x === target.x; // transverse coordinate
  const start = channelCoordinate(source, !x);
  const end = channelCoordinate(target, !x);
  if (start === end) return undefined;
  const [fromLo, fromHi] = boxInterval(first.from, x);
  const [l, r] = boxInterval(first.to, x);
  const lo = Math.max(fromLo, l);
  const hi = Math.min(fromHi, r);
  const lanes: LabeledLane[] = [];
  for (const e of g.edges) {
    if (!laneEndsFit(e, x, start, end)) return undefined;
    lanes.push({
      edge: e,
      slot: channelCoordinate(sourcePort(e) as Point, x),
      labels: laneBoxes(e),
    });
  }
  return { g, lanes, x, lo, hi };
}

function selfLaneGap(a: LabeledLane, b: LabeledLane, x: boolean): number {
  let gap = FAN_MARKER_PITCH;
  for (const box of a.labels) gap = Math.max(gap, boxInterval(box, x)[1] - a.slot + LANE_PADDING);
  for (const box of b.labels) gap = Math.max(gap, b.slot - boxInterval(box, x)[0] + LANE_PADDING);
  return gap;
}

function labelAgainstLaneGap(a: LabeledLane, b: LabeledLane, p: Box, x: boolean): number {
  let gap = 0;
  const pmax = boxInterval(p, x)[1];
  const [p0, p1] = boxInterval(p, !x);
  for (const q of b.labels) {
    const qmin = boxInterval(q, x)[0];
    const [q0, q1] = boxInterval(q, !x);
    if (Math.min(p1, q1) + LANE_PADDING > Math.max(p0, q0)) {
      gap = Math.max(gap, pmax - a.slot - qmin + b.slot + LANE_PADDING);
    }
  }
  return gap;
}

/** The least distance between shafts `i < j` that keeps their projected labels apart. */
function laneGap(a: LabeledLane, b: LabeledLane, x: boolean): number {
  let gap = selfLaneGap(a, b, x);
  for (const p of a.labels) gap = Math.max(gap, labelAgainstLaneGap(a, b, p, x));
  return Math.ceil(gap);
}

interface Packing {
  readonly gaps: number[][];
  readonly left: number;
  readonly right: number;
}

/** The pairwise gaps and the extent of every label across the bundle. */
function lanePacking(bundle: Bundle): Packing {
  const { lanes, x } = bundle;
  const n = lanes.length;
  const gaps: number[][] = [];
  let left = bundle.lo;
  let right = bundle.hi;
  for (const [i, a] of lanes.entries()) {
    const row: number[] = Array.from({ length: n }, () => 0);
    gaps.push(row);
    for (const box of a.labels) {
      const [u, v] = boxInterval(box, x);
      left = Math.min(left, u);
      right = Math.max(right, v);
    }
    for (let j = i + 1; j < n; j++) row[j] = laneGap(a, lanes[j] as LabeledLane, x);
  }
  return { gaps, left, right };
}

function packLaneBackward(
  bundle: Bundle,
  packing: Packing,
  slots: number[],
  lower: number[],
  growth: number,
  i: number
): boolean {
  const a = bundle.lanes[i] as LabeledLane;
  let minimum = bundle.lo + FAN_MARKER_PITCH / 2 + LANE_PADDING;
  let upper = bundle.hi - FAN_MARKER_PITCH / 2 - LANE_PADDING;
  for (const box of a.labels) {
    const [u, v] = boxInterval(box, bundle.x);
    minimum = Math.max(minimum, packing.left - growth - u + a.slot);
    upper = Math.min(upper, packing.right + growth - v + a.slot);
  }
  const row = packing.gaps[i] as number[];
  for (let j = i + 1; j < bundle.lanes.length; j++) {
    upper = Math.min(upper, (slots[j] as number) - (row[j] as number));
  }
  const low = Math.ceil(minimum);
  const high = Math.floor(upper);
  lower[i] = low;
  slots[i] = high;
  return high >= low;
}

function packBackward(
  bundle: Bundle,
  packing: Packing,
  slots: number[],
  lower: number[],
  growth: number
): boolean {
  for (let i = bundle.lanes.length - 1; i >= 0; i--) {
    if (!packLaneBackward(bundle, packing, slots, lower, growth, i)) return false;
  }
  return true;
}

function predecessorMinimum(
  i: number,
  minimum: number,
  slots: readonly number[],
  gaps: readonly (readonly number[])[]
): number {
  let min = minimum;
  for (let j = 0; j < i; j++) {
    min = Math.max(min, (slots[j] as number) + ((gaps[j] as readonly number[])[i] as number));
  }
  return min;
}

function packForward(
  lanes: readonly LabeledLane[],
  gaps: readonly (readonly number[])[],
  slots: number[],
  lower: readonly number[]
): void {
  for (let i = 0; i < lanes.length; i++) {
    const a = lanes[i] as LabeledLane;
    const minimum = predecessorMinimum(i, lower[i] as number, slots, gaps);
    slots[i] = Math.min(slots[i] as number, Math.max(minimum, round(a.slot)));
  }
}

/**
 * Go's `pack` closure: the slots of a feasible bundle with `growth` units of outward room. A
 * reverse sweep bounds each lane by its successors, then a forward sweep keeps it as close to
 * its incumbent position as possible. It writes `slots` and `lower` also when it fails.
 */
function pack(
  bundle: Bundle,
  packing: Packing,
  slots: number[],
  lower: number[],
  growth: number
): boolean {
  if (!packBackward(bundle, packing, slots, lower, growth)) return false;
  packForward(bundle.lanes, packing.gaps, slots, lower);
  return true;
}

function bentReciprocalEdge(g: Graph): Edge | undefined {
  for (const e of g.edges) {
    if (e.points.length !== 2) return e;
  }
  return undefined;
}

function trySwapReciprocalSlots(
  lanes: readonly LabeledLane[],
  slots: number[],
  x: boolean,
  g: Graph
): boolean {
  if (
    lanes.length !== 2 ||
    (lanes[0] as LabeledLane).edge.from === (lanes[1] as LabeledLane).edge.from
  ) {
    return false;
  }
  [slots[0], slots[1]] = [slots[1] as number, slots[0] as number];
  if (!laneLabelsClear(lanes, slots, x, g)) return false;
  installLanes(lanes, slots, x);
  return true;
}

function packWithGrowth(bundle: Bundle, slots: number[], g: Graph): void {
  const { lanes, x, lo, hi } = bundle;
  // The projected label intervals constrain the distance between every pair of shafts. Find
  // the least outward growth that leaves the bundle feasible.
  const packing = lanePacking(bundle);
  const lower = Array.from({ length: lanes.length }, () => 0);
  const maxGrowth = Math.ceil(hi - lo);
  const fits = (step: number) => pack(bundle, packing, slots, lower, step);
  const growth = search(maxGrowth + 1, fits);
  if (growth <= maxGrowth && fits(growth) && laneLabelsClear(lanes, slots, x, g)) {
    installLanes(lanes, slots, x);
  }
}

function refineStraightBundle(g: Graph, bundle: Bundle): void {
  const { lanes, x, lo, hi } = bundle;
  sortSliceStable(lanes, (a, b) => a.slot < b.slot);
  const slots = lanes.map((lane) => lane.slot);
  if (laneLabelsClear(lanes, slots, x, g)) return;
  if (trySwapReciprocalSlots(lanes, slots, x, g)) return;
  if (hi > lo) packWithGrowth(bundle, slots, g);
}

/**
 * Go's `RefineLabeledLanes`: packs up to sixteen straight routes on the common part of two
 * facing sides. End labels may also exchange lanes on a reciprocal pair. All geometry is
 * checked before replacement routes are installed.
 */
export function refineLabeledLanes(g: Graph): void {
  if (!canRefineLabeledLanes(g)) return;
  const bent = bentReciprocalEdge(g);
  if (bent !== undefined) {
    straightenLabeledReciprocal(g, bent);
    return;
  }
  const bundle = straightBundle(g);
  if (bundle !== undefined) refineStraightBundle(g, bundle);
}
