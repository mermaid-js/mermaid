// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/hierarchy_fan_clearance.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/hierarchy_fan_clearance.go
// (d2 411e9ce52): `RefineHierarchyFanPorts` with `refineHierarchyFanPorts`, `fanLane`,
// `refineFace`, `fanStripClear` and `slideStraightFanLane`. What the other refinements share
// of that file is in hierarchy-fan-clearance-obstacles.ts. Go's `ctx.Err()` polls have no
// counterpart (no cancellation); Go's `ctx` and `g` nil checks have none either, since both
// are always set here.

import type { Box } from '../geo/box.ts';
import { boxesOverlap } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import { getOpposite, isVertical } from '../geo/orientation-methods.ts';
import { copyPoint, newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { adjacent } from '../layoutgraph/node-geometry.ts';
import { arrowheadTo, hasArrowTo } from '../layoutgraph/node-placement-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import { equivalentStyles } from '../layoutgraph/routing-access.ts';
import { sortOrdered } from '../xsort/xsort.ts';
import {
  automaticFanFace,
  FAN_CORNER_RADIUS,
  FAN_MARKER_PITCH,
  fanEndpoint,
  fanFace,
  fanFaceSpan,
  fanObstaclesClear,
  freeFanEdge,
  hierarchyMarkerBox,
  hierarchyRouteObstacles,
} from './hierarchy-fan-clearance-obstacles.ts';
import type { FanObstacles } from './hierarchy-fan-clearance-obstacles.ts';
import { channelCoordinate } from './nudge-channels.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  runAtomicRouteStage,
  stableSortRouteValues,
} from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import { SHORTCUT_EPSILON } from './shortcut-routes-geometry.ts';
import { pointsAt } from './swap-ports-points.ts';

const FACES = [Orientation.Top, Orientation.Right, Orientation.Bottom, Orientation.Left];

/** Go's `slices.Equal` on two float slices. */
function sameFloats(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/**
 * Go's `RefineHierarchyFanPorts`, on the selected, fully routed graph: try ordering existing
 * slots before creating new ones. Crowded faces can often lose their crossings even when there
 * is no room to separate every marker. A stage work limit leaves the drawing as it was.
 */
export function refineHierarchyFanPorts(g: Graph): void {
  if (g.nodes.length > 256 || g.edges.length > 256) return;
  let points = 0;
  for (const e of g.edges) {
    points += e.points.length;
    if (points > 1024) return;
  }
  try {
    runAtomicRouteStage('RefineHierarchyFanPorts', g, [], MAX_ROUTE_STAGE_WORK_UNITS, (guard) => {
      refineHierarchyFanPortsGuarded(g, guard);
    });
  } catch (error) {
    if (error instanceof RouteStageWorkLimitError) return;
    throw error;
  }
}

/** Go's unexported `refineHierarchyFanPorts`. */
function refineHierarchyFanPortsGuarded(g: Graph, guard: RouteWorkGuard): void {
  if (!g.nodes.some((n) => n.hierarchy !== undefined && n.edges.length >= 2)) return;
  const env = hierarchyRouteObstacles(g, guard);
  if (env === undefined) return;
  for (const n of g.nodes) {
    if (!automaticFanFace(n) || n.edges.length < 2) continue;
    for (const face of FACES) refineFace(env, n, face);
  }
  for (const e of g.edges) slideStraightFanLane(env, e);
}

/** Go's `fanLane`: the points are copies, as Go's values are. */
interface FanLane {
  readonly edge: Edge;
  readonly tip: Point;
  readonly elbow: Point;
  readonly end: Point;
  readonly positive: boolean;
  readonly distance: number;
}

interface FaceLanes {
  readonly lanes: FanLane[];
  readonly slots: number[];
  readonly marked: boolean;
}

/** The one-bend lanes leaving `face`, or `undefined` when one of them does not qualify. */
function faceLanes(env: FanObstacles, n: Node, face: Orientation): FaceLanes | undefined {
  const lanes: FanLane[] = [];
  const slots: number[] = [];
  let marked = false;
  const vertical = isVertical(face);
  for (const e of n.edges) {
    env.guard.step();
    const [p, q] = fanEndpoint(e, n);
    if (fanFace(n, p, q) !== face) continue;
    if (!freeFanEdge(e) || e.points.length !== 3) return undefined;
    const end = pointsAt(e, n)[2];
    const t = channelCoordinate(p, vertical);
    const u = channelCoordinate(end, vertical);
    if (u === t || channelCoordinate(end, !vertical) !== channelCoordinate(q, !vertical)) {
      return undefined;
    }
    const first = lanes[0];
    if (
      first !== undefined &&
      (arrowheadTo(e, n) !== arrowheadTo(first.edge, n) || !equivalentStyles(e, first.edge))
    ) {
      return undefined;
    }
    lanes.push({
      edge: e,
      tip: copyPoint(p),
      elbow: copyPoint(q),
      end: copyPoint(end),
      positive: u > t,
      distance: Math.abs(q.x - p.x) + Math.abs(q.y - p.y),
    });
    slots.push(t);
    marked = hasArrowTo(e, n);
  }
  return { lanes, slots, marked };
}

/** Within each turning direction, the longer exit leaves farther from the leaves. */
function laneBefore(a: FanLane, b: FanLane): boolean {
  if (a.positive !== b.positive) return !a.positive;
  if (a.positive) return a.distance > b.distance;
  return a.distance < b.distance;
}

/** Distinct slots spaced by a marker pitch, when repeated slots fit the face. */
function spacedSlots(n: Node, face: Orientation, found: FaceLanes): number[] | undefined {
  const { lanes, slots, marked } = found;
  const [lo, hi] = fanFaceSpan(n, face);
  let gap = FAN_MARKER_PITCH / 2;
  if (marked) gap = FAN_MARKER_PITCH;
  const width = (lanes.length - 1) * gap;
  if (!(width + FAN_MARKER_PITCH <= hi - lo)) return undefined;
  let start = lo + (hi - lo - width) / 2;
  if ((lanes[0] as FanLane).positive) start = hi - FAN_MARKER_PITCH / 2 - width;
  else if (!(lanes[lanes.length - 1] as FanLane).positive) start = lo + FAN_MARKER_PITCH / 2;
  const spaced: number[] = [];
  for (let i = 0; i < slots.length; i++) spaced.push(start + i * gap);
  return spaced;
}

function installFanSlots(
  n: Node,
  face: Orientation,
  lanes: readonly FanLane[],
  proposed: number[]
) {
  for (const [i, l] of lanes.entries()) {
    const points = [...l.edge.points];
    const tip = copyPoint(l.tip);
    const elbow = copyPoint(l.elbow);
    const slot = proposed[i] as number;
    if (isVertical(face)) {
      tip.x = slot;
      elbow.x = slot;
    } else {
      tip.y = slot;
      elbow.y = slot;
    }
    const idx = l.edge.to === n ? 2 : 0;
    points[idx] = tip;
    points[1] = elbow;
    l.edge.points = points;
  }
}

/** Whether two of the sorted values are equal. */
function hasRepeat(sorted: readonly number[]): boolean {
  let repeated = false;
  for (let i = 1; i < sorted.length; i++) repeated = repeated || sorted[i] === sorted[i - 1];
  return repeated;
}

/**
 * Coincident final tracks in the same turning direction would require separating both ends of
 * a route. Those are left to the general router.
 */
function coincidentTracks(lanes: readonly FanLane[]): boolean {
  for (let i = 1; i < lanes.length; i++) {
    const a = lanes[i] as FanLane;
    const b = lanes[i - 1] as FanLane;
    if (a.positive === b.positive && a.distance === b.distance) return true;
  }
  return false;
}

/**
 * Go's `(fanObstacles).refineFace`. A one-bend face consists of parallel exits and
 * perpendicular turns to the leaves. Within each turning direction, the longer exit must leave
 * farther from those leaves. This orders even the lanes that currently share a port.
 */
function refineFace(env: FanObstacles, n: Node, face: Orientation): void {
  const found = faceLanes(env, n, face);
  if (found === undefined || found.lanes.length < 2) return;
  const { lanes, slots, marked } = found;
  sortOrdered(slots);
  const repeated = hasRepeat(slots);
  stableSortRouteValues(lanes, laneBefore, env.guard);
  if (coincidentTracks(lanes)) return;
  const original = lanes.map((l) => channelCoordinate(l.tip, isVertical(face)));
  if (!repeated && sameFloats(slots, original)) return;
  const candidates = [slots];
  if (repeated) {
    const spaced = spacedSlots(n, face, found);
    if (spaced !== undefined) candidates.push(spaced);
  }
  // Evaluate in order of preference. If the distinct allocation cannot fit safely, a
  // permutation retains the original ports, including duplicates.
  for (let j = candidates.length - 1; j >= 0; j--) {
    const proposed = candidates[j] as number[];
    if (sameFloats(original, proposed)) continue;
    if (!fanStripClear(env, n, face, lanes, proposed, marked)) continue;
    installFanSlots(n, face, lanes, proposed);
    return;
  }
}

/** The running extent and balance of `fanStripClear`. */
interface Strip {
  tlo: number;
  thi: number;
  nlo: number;
  nhi: number;
  delta: number;
  beforeShared: number;
  afterShared: number;
}

/** One proposal of `fanStripClear`: the hub's face, its lanes and their new slots. */
interface StripTrial {
  readonly n: Node;
  readonly face: Orientation;
  readonly lanes: readonly FanLane[];
  readonly slots: readonly number[];
  readonly marked: boolean;
}

/** One lane of `fanStripClear`: false when it vetoes the whole proposal. */
function stripLane(s: Strip, trial: StripTrial, i: number): boolean {
  const { n, face, lanes, slots, marked } = trial;
  const vertical = isVertical(face);
  const l = lanes[i] as FanLane;
  const t = channelCoordinate(l.tip, vertical);
  const u = channelCoordinate(l.end, vertical);
  const v = slots[i] as number;
  // Equal-radius turns on ordered lanes stay nested. A short exit or final leg can clip that
  // corner or its neighbouring arrowhead.
  if (
    l.distance < FAN_CORNER_RADIUS ||
    Math.min(Math.abs(u - v), Math.abs(u - t)) < 2 * FAN_CORNER_RADIUS ||
    (marked && l.distance < FAN_MARKER_PITCH)
  ) {
    return false;
  }
  for (const [j, m] of lanes.slice(0, i).entries()) {
    if (channelCoordinate(m.tip, vertical) === t)
      s.beforeShared += Math.min(m.distance, l.distance);
    if (slots[j] === v) s.afterShared += Math.min(m.distance, l.distance);
  }
  if ((u - v) * (u - t) <= 0) return false;
  // Keep enough room on the last leg for the unchanged far marker.
  if (
    hasArrowTo(l.edge, adjacent(n, l.edge)) &&
    Math.abs(u - v) < Math.min(FAN_MARKER_PITCH, Math.abs(u - t))
  ) {
    return false;
  }
  s.delta += Math.abs(u - v) - Math.abs(u - t);
  s.tlo = Math.min(s.tlo, t, v);
  s.thi = Math.max(s.thi, t, v);
  const a = channelCoordinate(l.tip, !vertical);
  const b = channelCoordinate(l.elbow, !vertical);
  s.nlo = Math.min(s.nlo, a, b);
  s.nhi = Math.max(s.nhi, a, b);
  return true;
}

/**
 * Go's `(fanObstacles).fanStripClear`. All changed geometry lies in this strip between the
 * hub and its elbows. Foreign geometry intersecting the strip is a conservative veto, which
 * avoids introducing a crossing even when a nearby edge lies outside the hierarchy.
 */
function fanStripClear(
  env: FanObstacles,
  n: Node,
  face: Orientation,
  lanes: readonly FanLane[],
  slots: readonly number[],
  marked: boolean
): boolean {
  const s: Strip = {
    tlo: Infinity,
    thi: -Infinity,
    nlo: Infinity,
    nhi: -Infinity,
    delta: 0,
    beforeShared: 0,
    afterShared: 0,
  };
  const ignore = new Set<Edge>();
  env.guard.add(lanes.length * lanes.length);
  const trial: StripTrial = { n, face, lanes, slots, marked };
  for (let i = 0; i < lanes.length; i++) {
    if (!stripLane(s, trial, i)) return false;
    ignore.add((lanes[i] as FanLane).edge);
  }
  if (s.delta > SHORTCUT_EPSILON || s.afterShared > s.beforeShared + SHORTCUT_EPSILON) {
    return false;
  }
  const padding = FAN_CORNER_RADIUS + 1; // rounded elbow and half of its stroke
  s.tlo -= padding;
  s.thi += padding;
  let [x, y, w, h] = [s.nlo, s.tlo, s.nhi - s.nlo, s.thi - s.tlo];
  if (isVertical(face)) [x, y, w, h] = [s.tlo, s.nlo, s.thi - s.tlo, s.nhi - s.nlo];
  const strip: Box = { topLeft: newPoint(x, y), width: w, height: h };
  for (const l of lanes) {
    const [box] = hierarchyMarkerBox(l.edge, adjacent(n, l.edge), l.end, l.elbow);
    if (box !== undefined && boxesOverlap(box, strip)) return false;
  }
  return fanObstaclesClear(env, strip, n, undefined, ignore);
}

/** The other ports on the faces of a straight delivery, and whether its target port is shared. */
function straightLaneSlots(
  env: FanObstacles,
  e: Edge,
  face: Orientation,
  lo: number,
  hi: number
): { slots: number[]; shared: boolean } {
  const slots = [lo, hi];
  let shared = false;
  for (const n of [e.from, e.to]) {
    const side = n === e.to ? getOpposite(face) : face;
    for (const other of n.edges) {
      env.guard.step();
      if (other === e) continue;
      shared = faceSlot(e, n, other, side, slots, { lo, hi }) || shared;
    }
  }
  return { slots, shared };
}

/**
 * Adds the port of `other` on `side` of `n` to `slots` when it is strictly inside lo..hi;
 * whether it arrives with an arrow through `e`'s target port.
 */
function faceSlot(
  e: Edge,
  n: Node,
  other: Edge,
  side: Orientation,
  slots: number[],
  span: { lo: number; hi: number }
): boolean {
  const [a, b] = fanEndpoint(other, n);
  if (fanFace(n, a, b) !== side) return false;
  const t = channelCoordinate(a, isVertical(side));
  if (t > span.lo && t < span.hi) slots.push(t);
  const q = e.points[1] as Point;
  return n === e.to && a.x === q.x && a.y === q.y && hasArrowTo(other, n);
}

/**
 * Go's `(fanObstacles).slideStraightFanLane`. Slide a straight delivery only when another arrow
 * arrives through exactly the same port. A free midpoint of the overlapping rectangular faces
 * must clear every other route, node, label and marker along the entire corridor.
 */
function slideStraightFanLane(env: FanObstacles, e: Edge): void {
  if (e.points.length !== 2 || !freeFanEdge(e) || !automaticFanFace(e.from)) return;
  if (!automaticFanFace(e.to) || !hasArrowTo(e, e.to) || e.to.edges.length < 2) return;
  const p = e.points[0] as Point;
  const q = e.points[1] as Point;
  const face = fanFace(e.from, p, q);
  if (face === Orientation.NONE || fanFace(e.to, q, p) !== getOpposite(face)) return;
  const [fromLo, fromHi] = fanFaceSpan(e.from, face);
  const [toLo, toHi] = fanFaceSpan(e.to, face);
  const lo = Math.max(fromLo, toLo);
  const hi = Math.min(fromHi, toHi);
  if (hi - lo < FAN_MARKER_PITCH) return;
  const { slots, shared } = straightLaneSlots(env, e, face, lo, hi);
  if (!shared) return;
  sortOrdered(slots);
  for (let i = 1; i < slots.length; i++) {
    const below = slots[i - 1] as number;
    const above = slots[i] as number;
    if (above - below < FAN_MARKER_PITCH * 2) continue;
    const [a, b, box] = slidLane(p, q, face, (above + below) / 2);
    if (fanObstaclesClear(env, box, e.from, e.to, new Set([e]))) {
      e.points = [a, b];
      return;
    }
  }
}

/** The straight delivery p→q moved to lane `t`, and the marker-wide corridor it sweeps. */
function slidLane(p: Point, q: Point, face: Orientation, t: number): [Point, Point, Box] {
  const a = copyPoint(p);
  const b = copyPoint(q);
  if (isVertical(face)) {
    a.x = t;
    b.x = t;
  } else {
    a.y = t;
    b.y = t;
  }
  let x = Math.min(a.x, b.x);
  let y = Math.min(a.y, b.y);
  let w = Math.abs(a.x - b.x);
  let h = Math.abs(a.y - b.y);
  if (isVertical(face)) {
    x -= FAN_MARKER_PITCH / 2;
    w = FAN_MARKER_PITCH;
  } else {
    y -= FAN_MARKER_PITCH / 2;
    h = FAN_MARKER_PITCH;
  }
  return [a, b, { topLeft: newPoint(x, y), width: w, height: h }];
}
