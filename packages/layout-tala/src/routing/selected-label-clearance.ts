// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/selected_label_clearance.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/selected_label_clearance.go
// (d2 411e9ce52): `labelInk`, `edgeLabelInk`, `nodeTextBox`, `textClearanceGain`,
// `overlapArea`, `RefineOrdinaryLabelRoutes`, `labelLoopCorners` and `labelPortLanes`. Go's
// `ctx.Err()` polls have no counterpart (no cancellation). The pass has no work guard in Go
// either: its inventory is at most 32 nodes and 32 edges.
// cspell:ignore copysign

import type { Box } from '../geo/box.ts';
import { boxesOverlap } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import { isVertical } from '../geo/orientation-methods.ts';
import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { copysign, round } from '../go-math/index.ts';
import { isOutside } from '../label/geometry.ts';
import { PADDING, UNSET } from '../label/position.ts';
import { positionArrowheadLabel } from '../labeling/arrowhead.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { labelTopLeft } from '../layoutgraph/node-fit.ts';
import { center, isContainerNode } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sortOrdered } from '../xsort/xsort.ts';
import { sameRouteDirection } from './edge-simplify.ts';
import { atCorridorCoordinate } from './hierarchy-corridors.ts';
import {
  FAN_CORNER_RADIUS,
  FAN_MARKER_PITCH,
  fanCornerBounds,
  fanEndpoint,
  fanFace,
  fanFaceSpan,
  markerClearanceBox,
  routePoint,
  shaftBox,
} from './hierarchy-fan-clearance-obstacles.ts';
import { boxInterval, laneBoxes } from './labeled-lanes-paint.ts';
import { channelCoordinate } from './nudge-channels.ts';
import { compactFloats, ordinaryRectangle } from './ordinary-detours.ts';
import { shortcutBends, shortcutLength, shortcutOrthogonal } from './shortcut-routes-geometry.ts';
import { shortcutInputTooLarge } from './shortcut-routes.ts';

/**
 * Go's `labelInk`: one part of an edge's paint, indexed the same before and after a trial,
 * which keeps ownership when a board already has unrelated overlaps.
 */
export interface LabelInk {
  readonly box: Box;
  readonly text: boolean;
}

/**
 * Go's `edgeLabelInk`: the edge's label boxes, painted shafts, rounded corners and markers;
 * `undefined` when an end's marker is not modelled.
 */
function edgeLabelInk(e: Edge): LabelInk[] | undefined {
  const ink: LabelInk[] = laneBoxes(e).map((box) => ({ box, text: true }));
  const p = e.points;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1] as Point;
    const b = p[i] as Point;
    ink.push({ box: shaftBox(a, b), text: false });
    const corner = fanCornerBounds(p, i);
    if (corner !== undefined) ink.push({ box: corner, text: false });
  }
  const last = p.length - 1;
  const ends = [
    { arrow: e.sourceArrowhead, tip: routePoint(p, 0), next: routePoint(p, 1) },
    { arrow: e.targetArrowhead, tip: routePoint(p, last), next: routePoint(p, last - 1) },
  ];
  for (const end of ends) {
    const [marker, ok] = markerClearanceBox(e, end.arrow, end.tip, end.next);
    if (!ok) return undefined;
    if (marker !== undefined) ink.push({ box: marker, text: false });
  }
  return ink;
}

/** Go's `nodeTextBox`: the box of the node's label. */
function nodeTextBox(n: Node): Box {
  const l = n.label as Label;
  return {
    topLeft: labelTopLeft(n, l.position, l.width, l.height),
    width: l.width,
    height: l.height,
  };
}

function sameBox(a: Box, b: Box): boolean {
  const s = a.topLeft as Point;
  const t = b.topLeft as Point;
  return s.x === t.x && s.y === t.y && a.width === b.width && a.height === b.height;
}

/**
 * Go's `textClearanceGain`: how many text contacts a candidate clears, or -1 when it adds or
 * deepens a contact. Each marker, rounded corner and painted shaft is compared separately, and
 * unrelated conflicts elsewhere on the board cannot pay for a move.
 */
export function textClearanceGain(
  before: readonly LabelInk[],
  after: readonly LabelInk[],
  obstacles: readonly LabelInk[]
): number {
  if (before.length !== after.length) return -1;
  let gain = 0;
  for (const [i, a] of after.entries()) {
    const b = before[i] as LabelInk;
    if (deepensOwnContact(before, after, i)) return -1;
    if (sameBox(a.box, b.box)) continue;
    const cleared = obstacleGain(b, a, obstacles);
    if (cleared < 0) return -1;
    gain += cleared;
  }
  return gain;
}

/**
 * An endpoint annotation follows the changed route. It must also clear its own opposite
 * terminal and any newly adjacent turn: whether part `i` overlaps an earlier part of its own
 * edge more than it did.
 */
function deepensOwnContact(
  before: readonly LabelInk[],
  after: readonly LabelInk[],
  i: number
): boolean {
  const a = after[i] as LabelInk;
  const b = before[i] as LabelInk;
  for (const [j, other] of after.slice(0, i).entries()) {
    if (
      (a.text || other.text) &&
      overlapArea(a.box, other.box) > overlapArea(b.box, (before[j] as LabelInk).box)
    ) {
      return true;
    }
  }
  return false;
}

/** The text contacts moving part `b` to `a` clears, or -1 when it deepens one. */
function obstacleGain(b: LabelInk, a: LabelInk, obstacles: readonly LabelInk[]): number {
  let gain = 0;
  for (const o of obstacles) {
    const was = overlapArea(b.box, o.box);
    const now = overlapArea(a.box, o.box);
    if (now > was) return -1;
    if (was > 0 && now === 0 && (a.text || o.text)) gain++;
  }
  return gain;
}

/** Go's `overlapArea`: the area the two open boxes share. */
function overlapArea(a: Box, b: Box): number {
  if (!boxesOverlap(a, b)) return 0;
  const s = a.topLeft as Point;
  const t = b.topLeft as Point;
  const x = Math.min(s.x + a.width, t.x + b.width) - Math.max(s.x, t.x);
  const y = Math.min(s.y + a.height, t.y + b.height) - Math.max(s.y, t.y);
  return x * y;
}

/**
 * The node ink of a flat drawing of plain rectangles whose edges have text to clear, or
 * `undefined` when the pass does not apply.
 */
function labelRouteNodes(g: Graph): LabelInk[] | undefined {
  let hasLabels = false;
  const nodes: LabelInk[] = [];
  for (const n of g.nodes) {
    if (
      !ordinaryRectangle(n) ||
      isContainerNode(n) ||
      n.sequence !== undefined ||
      n.icon !== undefined
    ) {
      return undefined;
    }
    nodes.push({ box: n, text: false });
    if (n.label !== undefined && n.label.position !== UNSET) {
      nodes.push({ box: nodeTextBox(n), text: true });
      hasLabels = hasLabels || isOutside(n.label.position);
    }
  }
  for (const e of g.edges) {
    if (
      e.isInvisible ||
      e.isCurve ||
      hasTableColumn(e) ||
      !shortcutOrthogonal(e.points) ||
      e.style.borderRadius !== undefined
    ) {
      return undefined;
    }
    hasLabels =
      hasLabels ||
      e.sourceArrowheadLabel !== undefined ||
      e.targetArrowheadLabel !== undefined ||
      (isLoop(e) && e.label !== undefined);
  }
  return hasLabels ? nodes : undefined;
}

/** The candidate route that clears the most text, the shorter on a tie. */
function bestLabelRoute(
  e: Edge,
  candidates: readonly Point[][],
  before: readonly LabelInk[],
  obstacles: readonly LabelInk[]
): { points: Point[]; ink: LabelInk[] } | undefined {
  let bestGain = 0;
  let bestLength = Infinity;
  let best: { points: Point[]; ink: LabelInk[] } | undefined;
  for (const p of candidates) {
    const paint = edgeLabelInk({ ...e, points: p });
    if (paint === undefined) continue;
    const gain = textClearanceGain(before, paint, obstacles);
    const length = shortcutLength(p);
    if (gain > 0 && (gain > bestGain || (gain === bestGain && length < bestLength))) {
      bestGain = gain;
      bestLength = length;
      best = { points: p, ink: paint };
    }
  }
  return best;
}

/**
 * Go's `RefineOrdinaryLabelRoutes`: on a flat, rectangular drawing whose paint inventory fits
 * a bounded local search, slide a labelled terminal run (or flip a labelled loop) to clear
 * text, keeping the bends, endpoint faces and directions of the selected layout.
 */
export function refineOrdinaryLabelRoutes(g: Graph): void {
  if (g.nodes.length > 32 || g.edges.length > 32 || shortcutInputTooLarge(g)) return;
  const nodes = labelRouteNodes(g);
  if (nodes === undefined) return;
  const ink = allEdgeInk(g);
  if (ink === undefined) return;
  // Repair a singleton at its own corner before moving a neighbouring port.
  for (const loops of [true, false]) {
    for (const [i, e] of g.edges.entries()) {
      if (isLoop(e) === loops) repairLabelRoute(e, i, loops, nodes, ink);
    }
  }
}

/** Every edge's ink, or `undefined` when one has a marker the model does not hold. */
function allEdgeInk(g: Graph): LabelInk[][] | undefined {
  const ink: LabelInk[][] = [];
  for (const e of g.edges) {
    const paint = edgeLabelInk(e);
    if (paint === undefined) return undefined;
    ink.push(paint);
  }
  return ink;
}

/** Edge `i`'s best candidate against the nodes and every other edge's ink, installed. */
function repairLabelRoute(
  e: Edge,
  i: number,
  loops: boolean,
  nodes: readonly LabelInk[],
  ink: LabelInk[][]
): void {
  const candidates = loops ? labelLoopCorners(e) : labelPortLanes(e);
  if (candidates.length === 0) return;
  const obstacles = [...nodes];
  for (const [j, other] of ink.entries()) if (i !== j) obstacles.push(...other);
  const best = bestLabelRoute(e, candidates, ink[i] as LabelInk[], obstacles);
  if (best !== undefined) {
    e.points = best.points;
    ink[i] = best.ink;
  }
}

/**
 * A turn near a long annotation can use up the space beside the final approach. Give that side
 * one more corner radius, keeping both attachment points and their directions.
 */
function extendedLoopCorner(e: Edge, p: Point[], target: boolean): Point[] | undefined {
  const [first, elbow] = target ? [4, 3] : [0, 1];
  if (
    (target && e.targetArrowheadLabel === undefined) ||
    (!target && e.sourceArrowheadLabel === undefined)
  ) {
    return undefined;
  }
  const x = routePoint(p, first).y === routePoint(p, elbow).y;
  let lane = channelCoordinate(routePoint(p, elbow), x);
  lane += copysign(FAN_CORNER_RADIUS, lane - channelCoordinate(routePoint(p, first), x));
  const extended = [...p];
  extended[elbow] = atCorridorCoordinate(routePoint(p, elbow), x, lane);
  extended[2] = atCorridorCoordinate(routePoint(p, 2), x, lane);
  return extended;
}

/** Go's `labelLoopCorners`: a labelled loop mirrored to the node's other corners. */
function labelLoopCorners(e: Edge): Point[][] {
  if (
    e.points.length !== 5 ||
    shortcutBends(e.points) !== 3 ||
    (e.label === undefined &&
      e.sourceArrowheadLabel === undefined &&
      e.targetArrowheadLabel === undefined)
  ) {
    return [];
  }
  for (const other of e.from.edges) if (other !== e && isLoop(other)) return [];
  const c = center(e.from);
  const candidates: Point[][] = [];
  const flips: [boolean, boolean][] = [
    [false, true],
    [true, false],
    [true, true],
  ];
  for (const flip of flips) {
    const p = e.points.map((old) => {
      const q = copyPoint(old);
      if (flip[0]) q.x = 2 * c.x - old.x;
      if (flip[1]) q.y = 2 * c.y - old.y;
      return q;
    });
    candidates.push(p);
    for (const target of [false, true]) {
      const extended = extendedLoopCorner(e, p, target);
      if (extended !== undefined) candidates.push(extended);
    }
  }
  return candidates;
}

function hasOutsideLabel(n: Node): boolean {
  return n.label !== undefined && isOutside(n.label.position);
}

function slotInBand(slot: number, lo: number, hi: number): boolean {
  return slot >= lo && slot <= hi;
}

function overlapsInterval(a: number, b: number, lo: number, hi: number): boolean {
  return Math.min(a, b) < hi && Math.max(a, b) > lo;
}

/** The lanes beside the node's outside label that the terminal run may slide to. */
function captionSlots(n: Node, tip: Point, next: Point, x: boolean, slot: number): number[] {
  if (!hasOutsideLabel(n)) return [];
  const box = nodeTextBox(n);
  const [lo, hi] = boxInterval(box, x);
  const [perpendicularLo, perpendicularHi] = boxInterval(box, !x);
  const clear =
    slotInBand(slot, lo - FAN_MARKER_PITCH / 2, hi + FAN_MARKER_PITCH / 2) &&
    overlapsInterval(
      channelCoordinate(tip, !x),
      channelCoordinate(next, !x),
      perpendicularLo,
      perpendicularHi
    );
  return clear ? [lo - FAN_MARKER_PITCH / 2 - 1, hi + FAN_MARKER_PITCH / 2 + 1] : [];
}

/**
 * The lanes that move this end's arrowhead label clear of each overlapping label of another
 * edge at the node. Only one other label needs to establish each boundary; a disjoint label or
 * the unlabelled end of an edge adds no trial.
 */
function arrowheadLabelSlots(e: Edge, n: Node, x: boolean, slot: number): number[] {
  const own = positionArrowheadLabel(e, n === e.to, e.points);
  if (own === undefined) return [];
  const slots: number[] = [];
  const [a, b] = boxInterval(own, x);
  for (const other of n.edges) {
    if (e === other || isLoop(other)) continue;
    const text = positionArrowheadLabel(other, n === other.to, other.points);
    if (text === undefined || !boxesOverlap(own, text)) continue;
    const [lo, hi] = boxInterval(text, x);
    slots.push(slot + lo - b - PADDING, slot + hi - a + PADDING);
  }
  return slots;
}

function onFace(n: Node, face: Orientation, lane: number): boolean {
  const [lo, hi] = fanFaceSpan(n, face);
  return !(lane < lo + FAN_MARKER_PITCH / 2 || lane > hi - FAN_MARKER_PITCH / 2);
}

function terminalIndices(length: number, isTarget: boolean): [number, number] {
  return isTarget ? [length - 1, length - 2] : [0, 1];
}

function twoPointLaneValid(
  e: Edge,
  n: Node,
  p: readonly Point[],
  first: number,
  second: number,
  lane: number
): boolean {
  const other = n === e.from ? e.to : e.from;
  const otherFace = fanFace(other, routePoint(p, second), routePoint(p, first));
  return otherFace !== Orientation.NONE && onFace(other, otherFace, lane);
}

function multiPointLaneValid(
  orig: readonly Point[],
  p: readonly Point[],
  first: number,
  second: number
): boolean {
  const i = 2 * second - first;
  return sameRouteDirection(
    routePoint(orig, second),
    routePoint(orig, i),
    routePoint(p, second),
    routePoint(p, i)
  );
}

/** The route with `n`'s terminal run moved to `lane`, or `undefined` when that breaks it. */
function laneRoute(
  e: Edge,
  n: Node,
  face: Orientation,
  x: boolean,
  lane: number
): Point[] | undefined {
  if (!onFace(n, face, lane)) return undefined;
  const p = [...e.points];
  const [first, second] = terminalIndices(p.length, n === e.to);
  p[first] = atCorridorCoordinate(routePoint(p, first), x, lane);
  p[second] = atCorridorCoordinate(routePoint(p, second), x, lane);
  const valid =
    p.length === 2
      ? twoPointLaneValid(e, n, p, first, second, lane)
      : multiPointLaneValid(e.points, p, first, second);
  return valid ? p : undefined;
}

/** Go's `labelPortLanes`: each end's terminal run slid clear of nearby text. */
function labelPortLanes(e: Edge): Point[][] {
  const candidates: Point[][] = [];
  for (const n of [e.from, e.to]) {
    const [tip, next] = fanEndpoint(e, n);
    const face = fanFace(n, tip, next);
    if (face === Orientation.NONE) continue;
    const x = isVertical(face);
    const slot = channelCoordinate(tip, x);
    const slots = [...captionSlots(n, tip, next, x, slot), ...arrowheadLabelSlots(e, n, x, slot)];
    sortOrdered(slots);
    for (const s of compactFloats(slots)) {
      const p = laneRoute(e, n, face, x, round(s));
      if (p !== undefined) candidates.push(p);
    }
  }
  return candidates;
}
