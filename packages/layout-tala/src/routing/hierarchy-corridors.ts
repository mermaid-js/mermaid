// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/hierarchy_corridors.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/hierarchy_corridors.go (d2 411e9ce52):
// `RefineHierarchyCorridors` with `refineHierarchyCorridors`, `hierarchyCorridorEdge`,
// `atCorridorCoordinate`, `corridorSideRange`, `corridorSlidingPort`, `straightHierarchyLanes`,
// `contractExteriorLane`, `shortenSharedExit` and `clearHierarchyCorridor`. Go's `ctx.Err()`
// polls have no counterpart (no cancellation).
// cspell:ignore copysign multiway

import { newPoint, samePoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { copysign, isInf, round } from '../go-math/index.ts';
import { NO_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sameRouteDirection } from './edge-simplify.ts';
import {
  automaticFanFace,
  FAN_MARKER_PITCH,
  fanCornerBounds,
  fanEndpoint,
  fanObstaclesClear,
  freeFanEdge,
  hierarchyMarkerBox,
  hierarchyRouteObstacles,
  routePoint,
  shaftBox,
} from './hierarchy-fan-clearance-obstacles.ts';
import type { FanObstacles } from './hierarchy-fan-clearance-obstacles.ts';
import { channelCoordinate } from './nudge-channels.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  runAtomicRouteStage,
} from './route-stage-guard.ts';
import type { RouteWorkGuard } from './route-stage-guard.ts';
import {
  SHORTCUT_EPSILON,
  shortcutLength,
  shortcutOrthogonal,
} from './shortcut-routes-geometry.ts';
import { shortcutInputTooLarge } from './shortcut-routes.ts';
import { shortcutGeometrySafe } from './shortcut-routes-safety.ts';
import { isEdgeSShaped, isEdgeUShaped } from './swap-ports-points.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

/**
 * Go's `RefineHierarchyCorridors`: shortens short orthogonal routes on a completed hierarchy.
 * Node positions and terminal faces stay fixed. The candidate and all obstacles must fit the
 * bounded shortcut stage's geometry inventory. A stage work limit leaves the drawing as it was.
 */
export function refineHierarchyCorridors(g: Graph): void {
  if (shortcutInputTooLarge(g) || !g.edges.some(hierarchyCorridorEdge)) return;
  try {
    runAtomicRouteStage('RefineHierarchyCorridors', g, [], MAX_ROUTE_STAGE_WORK_UNITS, (guard) => {
      refineHierarchyCorridorsGuarded(g, guard);
    });
  } catch (error) {
    if (error instanceof RouteStageWorkLimitError) return;
    throw error;
  }
}

/** Go's `hierarchyCorridorEdge`: a free hierarchy edge of one or two bends between siblings. */
function hierarchyCorridorEdge(e: Edge): boolean {
  return (
    (e.points.length === 3 || e.points.length === 4) &&
    freeFanEdge(e) &&
    !e.isCurve &&
    e.from.container === e.to.container
  );
}

function corridorCandidates(g: Graph, e: Edge, guard: RouteWorkGuard): Point[][] {
  if (e.points.length === 3) {
    const p = shortenSharedExit(e, guard);
    return p === undefined ? [] : [p];
  }
  if (isEdgeUShaped(e)) {
    const p = contractExteriorLane(g, e, guard);
    return p === undefined ? [] : [p];
  }
  if (isEdgeSShaped(e)) return straightHierarchyLanes(e);
  return [];
}

/** Whether `points` is a shorter route of `e` that keeps both terminal directions. */
function shorterWithSameEnds(e: Edge, points: readonly Point[]): boolean {
  if (
    !shortcutOrthogonal(points) ||
    shortcutLength(points) >= shortcutLength(e.points) - SHORTCUT_EPSILON
  ) {
    return false;
  }
  const old = e.points;
  const n = points.length;
  return (
    sameRouteDirection(old[0] as Point, old[1] as Point, points[0] as Point, points[1] as Point) &&
    sameRouteDirection(
      old[old.length - 2] as Point,
      old[old.length - 1] as Point,
      points[n - 2] as Point,
      points[n - 1] as Point
    )
  );
}

/** Go's unexported `refineHierarchyCorridors`. */
function refineHierarchyCorridorsGuarded(g: Graph, guard: RouteWorkGuard): void {
  const env = hierarchyRouteObstacles(g, guard);
  if (env === undefined) return;
  for (const e of g.edges) {
    guard.step();
    if (!hierarchyCorridorEdge(e) || g.nodeToTree.has(e.from) || g.nodeToTree.has(e.to)) continue;
    const points = firstClearCorridor(g, env, e, corridorCandidates(g, e, guard));
    if (points !== undefined) e.points = points;
  }
}

/** The first candidate that is shorter, keeps both ends' directions and clears all ink. */
function firstClearCorridor(
  g: Graph,
  env: FanObstacles,
  e: Edge,
  candidates: readonly Point[][]
): Point[] | undefined {
  for (const points of candidates) {
    if (!shorterWithSameEnds(e, points)) continue;
    if (!shortcutGeometrySafe(g, e, points, env.labels, false, env.guard)) continue;
    if (clearHierarchyCorridor(env, e, points)) return points;
  }
  return undefined;
}

/** Go's `atCorridorCoordinate`: a new point with x (or y) set to `coordinate`. */
export function atCorridorCoordinate(p: Point, xAxis: boolean, coordinate: number): Point {
  if (xAxis) return newPoint(coordinate, p.y);
  return newPoint(p.x, coordinate);
}

/** Go's `corridorSideRange`: the node's extent along x (or y). */
export function corridorSideRange(n: Node, xAxis: boolean): [lo: number, hi: number] {
  const topLeft = n.topLeft as Point;
  if (xAxis) return [topLeft.x, topLeft.x + n.width];
  return [topLeft.y, topLeft.y + n.height];
}

/**
 * Go's `corridorSlidingPort`. Automatic ports may slide along a flat face. Row ports, clipped
 * outlines and layered drawing styles have different attachment geometry.
 */
function corridorSlidingPort(n: Node, p: Point, xAxis: boolean, coordinate: number): boolean {
  if (!automaticFanFace(n)) return false;
  const [lo, hi] = corridorSideRange(n, xAxis);
  const [near, far] = corridorSideRange(n, !xAxis);
  const face = channelCoordinate(p, !xAxis);
  // Half a standard 16px attachment lane leaves room for a default arrowhead.
  return (
    (face === near || face === far) &&
    coordinate >= lo + FAN_MARKER_PITCH / 2 &&
    coordinate <= hi - FAN_MARKER_PITCH / 2
  );
}

/**
 * Go's `straightHierarchyLanes`. The two terminal runs of a dogleg already point the same way.
 * Try keeping one existing port, then the middle of the two facing edges' common interval if
 * neither existing port projects to an available lane.
 */
function straightHierarchyLanes(e: Edge): Point[][] {
  const p = routePoint(e.points, 0);
  const q = routePoint(e.points, 3);
  const xAxis = p.x === routePoint(e.points, 1).x;
  const [a, b] = corridorSideRange(e.from, xAxis);
  const [c, d] = corridorSideRange(e.to, xAxis);
  const lo = Math.max(a, c);
  const hi = Math.min(b, d);
  if (lo >= hi) return [];
  const result: Point[][] = [];
  const lanes = [channelCoordinate(p, xAxis), channelCoordinate(q, xAxis), round((lo + hi) / 2)];
  for (const lane of lanes) {
    if (corridorSlidingPort(e.from, p, xAxis, lane) && corridorSlidingPort(e.to, q, xAxis, lane)) {
      result.push([atCorridorCoordinate(p, xAxis, lane), atCorridorCoordinate(q, xAxis, lane)]);
    }
  }
  return result;
}

/**
 * Go's `contractExteriorLane`. When a perimeter run has no wall on its outer side, the final
 * channel nudge leaves it fixed. Move it inward only as far as the outermost box under that
 * run, with the ordinary 40px balancing clearance.
 */
function contractExteriorLane(g: Graph, e: Edge, guard: RouteWorkGuard): Point[] | undefined {
  const p = e.points;
  const p0 = routePoint(p, 0);
  const p1 = routePoint(p, 1);
  const p2 = routePoint(p, 2);
  const xAxis = p0.x !== p1.x;
  const sign = copysign(1, channelCoordinate(p1, xAxis) - channelCoordinate(p0, xAxis));
  const u = channelCoordinate(p1, !xAxis);
  const v = channelCoordinate(p2, !xAxis);
  let outer = -Infinity;
  for (const n of g.nodes) {
    guard.step();
    const [across, along] = corridorSideRange(n, !xAxis);
    if (across > Math.max(u, v) || along < Math.min(u, v)) continue;
    const [lo, hi] = corridorSideRange(n, xAxis);
    outer = Math.max(outer, Math.max(sign * lo, sign * hi));
  }
  const lane = sign * (outer + SEGMENT_SPACING_BUFFER);
  if (isInf(lane, 0) || sign * (channelCoordinate(p1, xAxis) - lane) <= SHORTCUT_EPSILON) {
    return undefined;
  }
  return [
    p0,
    atCorridorCoordinate(p1, xAxis, lane),
    atCorridorCoordinate(p2, xAxis, lane),
    routePoint(p, 3),
  ];
}

/**
 * The one other edge leaving `e`'s first port the same way on a longer stem, or `undefined`
 * when there is none or the departure does not qualify.
 */
function sharingExit(e: Edge, guard: RouteWorkGuard): Edge | undefined {
  const p = e.points;
  const p0 = routePoint(p, 0);
  let sharing: Edge | undefined;
  for (const other of e.from.edges) {
    guard.step();
    if (other === e) continue;
    const o = other.points;
    if (other.to === e.from && samePoint(routePoint(o, o.length - 1), p0)) return undefined;
    if (other.from !== e.from || !samePoint(routePoint(o, 0), p0)) continue;
    if (
      sharing !== undefined ||
      other.to === e.to ||
      isLoop(other) ||
      other.sourceArrowhead !== NO_ARROWHEAD ||
      !sameRouteDirection(p0, routePoint(p, 1), routePoint(o, 0), routePoint(o, 1)) ||
      shortcutLength(o.slice(0, 2)) <= shortcutLength(p.slice(0, 2))
    ) {
      return undefined;
    }
    sharing = other;
  }
  return sharing;
}

/**
 * Go's `shortenSharedExit`. Separate a shared, unmarked departure when two arrows to distinct
 * nodes share a substantial stem and one turns earlier toward an available lane. A multiway
 * fan has a different ordering problem and is handled as a group.
 */
function shortenSharedExit(e: Edge, guard: RouteWorkGuard): Point[] | undefined {
  const p = e.points;
  if (
    e.sourceArrowhead !== NO_ARROWHEAD ||
    shortcutLength(p.slice(0, 2)) < SEGMENT_SPACING_BUFFER
  ) {
    return undefined;
  }
  if (sharingExit(e, guard) === undefined) return undefined;
  const p0 = routePoint(p, 0);
  const p1 = routePoint(p, 1);
  const p2 = routePoint(p, 2);
  const xAxis = p0.x === p1.x;
  // Keep a full segment-spacing buffer between the now-distinct shafts.
  const lane =
    channelCoordinate(p0, xAxis) +
    copysign(SEGMENT_SPACING_BUFFER, channelCoordinate(p2, xAxis) - channelCoordinate(p1, xAxis));
  if (!corridorSlidingPort(e.from, p0, xAxis, lane)) return undefined;
  return [atCorridorCoordinate(p0, xAxis, lane), atCorridorCoordinate(p1, xAxis, lane), p2];
}

/**
 * Go's `clearHierarchyCorridor`. Candidate centrelines already satisfy the wall and spacing
 * checks; this also tests the painted shaft and any moved arrowhead against nearby ink.
 * Crossed corridors are deliberately left in place, even when the same crossing could be kept.
 */
export function clearHierarchyCorridor(
  env: FanObstacles,
  e: Edge,
  points: readonly Point[]
): boolean {
  const ignore = new Set([e]);
  const proposal: Edge = { ...e, points: [...points] };
  for (const endpoint of [e.from, e.to]) {
    const [old] = fanEndpoint(e, endpoint);
    const [tip, next] = fanEndpoint(proposal, endpoint);
    if (samePoint(tip, old)) continue;
    const [marker, supported] = hierarchyMarkerBox(e, endpoint, tip, next);
    if (!supported) return false;
    if (marker !== undefined && !fanObstaclesClear(env, marker, endpoint, undefined, ignore)) {
      return false;
    }
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    if (!fanObstaclesClear(env, shaftBox(a, b), e.from, e.to, ignore)) return false;
    const corner = fanCornerBounds(points, i);
    if (corner !== undefined && !fanObstaclesClear(env, corner, e.from, e.to, ignore)) return false;
  }
  return true;
}
