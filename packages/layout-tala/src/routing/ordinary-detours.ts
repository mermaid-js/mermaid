// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ordinary_detours.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ordinary_detours.go (d2 411e9ce52):
// `RefineOrdinaryDetours`, `detourEdge`, `wallTransitions`, `repairBoundaryDetour`,
// `detourBands`, `detourClear`, `ordinaryRectangle`, `repairCrossedDogleg` and
// `crossOnStraightRuns`. Go's `ctx.Err()` polls have no counterpart (no cancellation).

import type { Box } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import { isHorizontal } from '../geo/orientation-methods.ts';
import type { Point } from '../geo/point.ts';
import { hypot, round } from '../go-math/index.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { MIN_ARROWHEAD_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode, isDescendantOf } from '../layoutgraph/node-geometry.ts';
import { hasArrowTo } from '../layoutgraph/node-placement-access.ts';
import { shapeType } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { portsByOrientation } from '../layoutgraph/routing-access.ts';
import { SHAPE_TYPES } from '../nodeshape/shape-types.ts';
import { isRectangular } from '../shape/fit.ts';
import { sortOrdered } from '../xsort/xsort.ts';
import {
  atCorridorCoordinate,
  clearHierarchyCorridor,
  corridorSideRange,
} from './hierarchy-corridors.ts';
import {
  FAN_CORNER_RADIUS,
  FAN_MARKER_PITCH,
  fanEndpoint,
  hierarchyRouteObstacles,
  obstacleGraph,
} from './hierarchy-fan-clearance-obstacles.ts';
import type { FanObstacles } from './hierarchy-fan-clearance-obstacles.ts';
import { boxInterval } from './labeled-lanes-paint.ts';
import { channelCoordinate } from './nudge-channels.ts';
import { changedRouteIsClear } from './port-interior-balance.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  runAtomicRouteStage,
} from './route-stage-guard.ts';
import {
  shortcutBends,
  shortcutLength,
  shortcutOrthogonal,
  shortcutSegmentsMeet,
} from './shortcut-routes-geometry.ts';
import { shortcutInputTooLarge } from './shortcut-routes.ts';
import { SEGMENT_SPACING_BUFFER } from './tuning.ts';

/** Go's `slices.Compact` on floats: consecutive equal values once. */
export function compactFloats(values: readonly number[]): number[] {
  return values.filter((value, i) => i === 0 || value !== values[i - 1]);
}

/**
 * Go's `RefineOrdinaryDetours`: repairs unnecessary wall crossings on the selected layout. On
 * flat undirected diagrams it can also take an outside lane when doing so removes several
 * independent crossings without adding bends. A stage work limit leaves the drawing as it was.
 */
export function refineOrdinaryDetours(g: Graph): void {
  if (shortcutInputTooLarge(g) || !g.edges.some(detourEdge)) return;
  try {
    runAtomicRouteStage('RefineOrdinaryDetours', g, [], MAX_ROUTE_STAGE_WORK_UNITS, (guard) => {
      const env = hierarchyRouteObstacles(g, guard);
      if (env === undefined) return;
      for (const e of g.edges) {
        if (!detourEdge(e) || g.nodeToTree.has(e.from) || g.nodeToTree.has(e.to)) continue;
        if (e.from.container !== undefined || e.to.container !== undefined) {
          repairBoundaryDetour(env, e);
        } else {
          repairCrossedDogleg(env, e);
        }
      }
    });
  } catch (error) {
    if (error instanceof RouteStageWorkLimitError) return;
    throw error;
  }
}

/** Go's `detourEdge`. */
function detourEdge(e: Edge): boolean {
  return (
    !e.isInvisible &&
    !e.isCurve &&
    !isLoop(e) &&
    e.from.hierarchy === undefined &&
    e.to.hierarchy === undefined &&
    !hasTableColumn(e) &&
    e.label === undefined &&
    e.sourceArrowheadLabel === undefined &&
    e.targetArrowheadLabel === undefined &&
    e.points.length >= 4 &&
    e.points.length <= 6 &&
    (e.from.container !== undefined ||
      e.to.container !== undefined ||
      (e.points.length === 4 && !hasArrowTo(e, e.from) && !hasArrowTo(e, e.to)))
  );
}

/**
 * Go's `wallTransitions`: the strict transitions of the route through the node's rectangular
 * wall. A corner contact or a bend exactly on the wall is ambiguous (`false`) and left to the
 * main router.
 */
function wallTransitions(points: readonly Point[], n: Node): [count: number, ok: boolean] {
  let count = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const horizontal = a.y === b.y;
    const [lo, hi] = corridorSideRange(n, horizontal);
    const [near, far] = corridorSideRange(n, !horizontal);
    const track = channelCoordinate(a, !horizontal);
    const p = channelCoordinate(a, horizontal);
    const q = channelCoordinate(b, horizontal);
    const start = Math.min(p, q);
    const end = Math.max(p, q);
    if (track < near || track > far || end < lo || start > hi) continue;
    if (
      track === near ||
      track === far ||
      start === lo ||
      end === lo ||
      start === hi ||
      end === hi
    ) {
      return [0, false];
    }
    if (start < lo && lo < end) count++;
    if (start < hi && hi < end) count++;
  }
  return [count, true];
}

interface BoundaryDetour {
  readonly env: FanObstacles;
  /** The obstacles without the ancestor containers, whose walls are scored instead. */
  readonly paint: FanObstacles;
  readonly e: Edge;
  readonly ancestors: readonly Node[];
  readonly old: readonly number[];
  readonly obstacles: number;
}

/** Whether a candidate crosses no ancestor's wall more often, and `i`'s strictly less often. */
function crossesFewerWalls(d: BoundaryDetour, candidate: readonly Point[], i: number): boolean {
  for (const [at, ancestor] of d.ancestors.entries()) {
    const [crossings, ok] = wallTransitions(candidate, ancestor);
    const old = d.old[at] as number;
    if (!ok || crossings > old || (at === i && crossings >= old)) return false;
  }
  return true;
}

/** Tries the free bands for segment j..j+1 of the route outside ancestor `i`. */
function tryBoundaryLane(d: BoundaryDetour, i: number, n: Node, j: number): boolean {
  const { env, e } = d;
  const p = e.points[j] as Point;
  const q = e.points[j + 1] as Point;
  const xAxis = p.x === q.x;
  const [lo, hi] = corridorSideRange(n, xAxis);
  const lane = channelCoordinate(p, xAxis);
  if (lo <= lane && lane <= hi) return false;
  env.guard.add(1 + d.obstacles + env.labels.length);
  const bands = detourBands(d.paint, p, q, n, xAxis);
  for (let k = 1; k < bands.length; k++) {
    env.guard.add(1 + d.ancestors.length * e.points.length);
    const below = bands[k - 1] as number;
    const above = bands[k] as number;
    if (Math.abs(above - below) < FAN_MARKER_PITCH) continue;
    const mid = round((above + below) / 2);
    const candidate = [...e.points];
    candidate[j] = atCorridorCoordinate(p, xAxis, mid);
    candidate[j + 1] = atCorridorCoordinate(q, xAxis, mid);
    if (!shortcutOrthogonal(candidate) || shortcutLength(candidate) >= shortcutLength(e.points)) {
      continue;
    }
    if (!crossesFewerWalls(d, candidate, i)) continue;
    if (detourClear(d.paint, e, candidate, true)) {
      e.points = candidate;
      return true;
    }
  }
  return false;
}

/** Whether `n` is a container around one of `e`'s ends, other than the ends themselves. */
function endpointAncestor(e: Edge, n: Node): boolean {
  return (
    n !== e.from &&
    n !== e.to &&
    isContainerNode(n) &&
    (isDescendantOf(e.from, n) || isDescendantOf(e.to, n))
  );
}

/** The ends' ancestors and the other nodes, or `undefined` when an ancestor is not modelled. */
function splitAncestors(env: FanObstacles, e: Edge): [Node[], Node[]] | undefined {
  const ancestors: Node[] = [];
  const obstacles: Node[] = [];
  for (const n of env.g.nodes) {
    env.guard.add(1 + 2 * env.g.nodes.length);
    if (!endpointAncestor(e, n)) {
      obstacles.push(n);
      continue;
    }
    if (n.isInvisible || !isRectangular(n.shape)) return undefined;
    ancestors.push(n);
  }
  return [ancestors, obstacles];
}

/** Each ancestor's wall transitions, or `undefined` when one is ambiguous. */
function wallCounts(points: readonly Point[], ancestors: readonly Node[]): number[] | undefined {
  const old: number[] = [];
  for (const n of ancestors) {
    const [count, ok] = wallTransitions(points, n);
    if (!ok) return undefined;
    old.push(count);
  }
  return old;
}

/**
 * Go's `(fanObstacles).repairBoundaryDetour`. Wall scores own the endpoints' ancestors; the
 * ordinary paint checks still include their captions and every unrelated container and child.
 */
function repairBoundaryDetour(env: FanObstacles, e: Edge): void {
  const split = splitAncestors(env, e);
  if (split === undefined) return;
  const [ancestors, obstacles] = split;
  const old = wallCounts(e.points, ancestors);
  if (old === undefined) return;
  const paint = { ...env, g: obstacleGraph(obstacles, env.g.edges) };
  const d: BoundaryDetour = { env, paint, e, ancestors, old, obstacles: obstacles.length };
  for (const [i, n] of ancestors.entries()) {
    if ((old[i] as number) < 2) continue;
    for (let j = 1; j + 2 < e.points.length; j++) {
      if (tryBoundaryLane(d, i, n, j)) return;
    }
  }
}

/**
 * Go's `(fanObstacles).detourBands`: each candidate lane bounded by the container wall and the
 * projected node and label boxes. The geometric checks reject occupied bands as well as corners
 * and terminal approaches that would collide outside the projected segment.
 */
function detourBands(env: FanObstacles, p: Point, q: Point, n: Node, xAxis: boolean): number[] {
  const [lo, hi] = corridorSideRange(n, xAxis);
  let bands = [lo, hi];
  const a = channelCoordinate(p, !xAxis);
  const b = channelCoordinate(q, !xAxis);
  const addBox = (box: Box) => {
    const [l, r] = boxInterval(box, !xAxis);
    if (Math.min(a, b) <= r && l <= Math.max(a, b)) {
      const [u, v] = boxInterval(box, xAxis);
      bands.push(Math.min(hi, Math.max(lo, u)), Math.min(hi, Math.max(lo, v)));
    }
  };
  for (const other of env.g.nodes) addBox(other);
  for (const box of env.labels) addBox(box);
  sortOrdered(bands);
  bands = compactFloats(bands);
  if (channelCoordinate(p, xAxis) > hi) bands.reverse();
  return bands;
}

/** A marked end keeps an approach as long as the arrowhead needs, or as long as it had. */
function keepsArrowheadRoom(e: Edge, proposed: Edge): boolean {
  for (const endpoint of [e.from, e.to]) {
    if (!hasArrowTo(e, endpoint)) continue;
    const [tip, next] = fanEndpoint(proposed, endpoint);
    const [old, second] = fanEndpoint(e, endpoint);
    if (
      hypot(tip.x - next.x, tip.y - next.y) <
      Math.min(MIN_ARROWHEAD_CLEARANCE, hypot(old.x - second.x, old.y - second.y))
    ) {
      return false;
    }
  }
  return true;
}

/** Go's `(fanObstacles).detourClear`. */
function detourClear(
  env: FanObstacles,
  e: Edge,
  candidate: readonly Point[],
  fixed: boolean
): boolean {
  const proposed: Edge = { ...e, points: [...candidate] };
  if (!keepsArrowheadRoom(e, proposed)) return false;
  for (let i = 1; i < candidate.length; i++) {
    for (let j = i + 2; j < candidate.length; j++) {
      if (
        shortcutSegmentsMeet(
          candidate[i - 1] as Point,
          candidate[i] as Point,
          candidate[j - 1] as Point,
          candidate[j] as Point
        )
      ) {
        return false;
      }
    }
  }
  if (!changedRouteIsClear(env.g, proposed, e.points, fixed, env.guard)) return false;
  return clearHierarchyCorridor(env, e, candidate);
}

/** Go's `ordinaryRectangle`: a placed plain rectangle outside any hierarchy. */
export function ordinaryRectangle(n: Node): boolean {
  const type = shapeType(n);
  return (
    n.topLeft !== undefined &&
    n.hierarchy === undefined &&
    !n.isInvisible &&
    !n.is3D &&
    !n.isMultiple &&
    (type === '' || type === SHAPE_TYPES.Square || type === SHAPE_TYPES.RealSquare)
  );
}

function plainDogleg(e: Edge): boolean {
  return (
    e.points.length === 4 &&
    shortcutBends(e.points) === 2 &&
    !hasArrowTo(e, e.from) &&
    !hasArrowTo(e, e.to) &&
    !isContainerNode(e.from) &&
    !isContainerNode(e.to) &&
    ordinaryRectangle(e.from) &&
    ordinaryRectangle(e.to)
  );
}

/**
 * Two different obstructing wires. Touching a bend or sharing a terminal is not evidence that
 * an exterior detour is worthwhile.
 */
function crossedTwice(env: FanObstacles, e: Edge): boolean {
  let crossed = 0;
  for (const other of env.g.edges) {
    env.guard.add(e.points.length * other.points.length);
    if (
      other.isInvisible ||
      other === e ||
      other.from === e.from ||
      other.to === e.from ||
      other.from === e.to ||
      other.to === e.to
    ) {
      continue;
    }
    if (crossOnStraightRuns(e.points, other.points)) crossed++;
  }
  return crossed >= 2;
}

const DOGLEG_FACES = [Orientation.Left, Orientation.Right, Orientation.Top, Orientation.Bottom];

/** The lane just outside every node on `face`'s side. */
function exteriorLane(env: FanObstacles, e: Edge, face: Orientation): number {
  const xAxis = isHorizontal(face);
  let [lo, hi] = corridorSideRange(e.from, xAxis);
  for (const n of env.g.nodes) {
    const [l, r] = corridorSideRange(n, xAxis);
    lo = Math.min(lo, l);
    hi = Math.max(hi, r);
  }
  if (face === Orientation.Left || face === Orientation.Top) return lo - SEGMENT_SPACING_BUFFER / 2;
  return hi + SEGMENT_SPACING_BUFFER / 2;
}

/** Go's `(fanObstacles).repairCrossedDogleg`: an exterior lane for a dogleg crossed twice. */
function repairCrossedDogleg(env: FanObstacles, e: Edge): void {
  if (!plainDogleg(e) || !crossedTwice(env, e)) return;
  // Limit the extra wire to two channel spacings and one third of this route.
  const oldLength = shortcutLength(e.points);
  const best: DoglegBest = {
    points: undefined,
    length: oldLength + Math.min(2 * SEGMENT_SPACING_BUFFER, oldLength / 3),
  };
  for (const face of DOGLEG_FACES) tryExteriorFace(env, e, face, best);
  if (best.points !== undefined) e.points = best.points;
}

/** The shortest clear exterior route so far, and the length a new one must beat. */
interface DoglegBest {
  points: Point[] | undefined;
  length: number;
}

function considerExteriorDetour(
  env: FanObstacles,
  e: Edge,
  points: Point[],
  best: DoglegBest
): void {
  const length = shortcutLength(points);
  if (!shortcutOrthogonal(points) || length >= best.length) return;
  if (detourClear(env, e, points, false)) {
    best.points = points;
    best.length = length;
  }
}

/** Every pair of `face` ports joined round the outside lane on that side. */
function tryExteriorFace(env: FanObstacles, e: Edge, face: Orientation, best: DoglegBest): void {
  const xAxis = isHorizontal(face);
  const lane = exteriorLane(env, e, face);
  const from = portsByOrientation(e.from, face);
  const to = portsByOrientation(e.to, face);
  for (const p of from) {
    for (const q of to) {
      considerExteriorDetour(
        env,
        e,
        [p, atCorridorCoordinate(p, xAxis, lane), atCorridorCoordinate(q, xAxis, lane), q],
        best
      );
    }
  }
}

/**
 * Go's `crossOnStraightRuns`. The SVG rounds a bend and can join two nearby turns with one
 * cubic. A crossing on the discarded corner of the routing polyline does not justify a longer
 * exterior route, so both wires must cross on a straight run.
 */
export function crossOnStraightRuns(first: readonly Point[], second: readonly Point[]): boolean {
  const clearance = 2 * FAN_CORNER_RADIUS;
  for (let i = 1; i < first.length; i++) {
    for (let j = 1; j < second.length; j++) {
      let [a, b, c, d]: [Point, Point, Point, Point] = [
        first[i - 1] as Point,
        first[i] as Point,
        second[j - 1] as Point,
        second[j] as Point,
      ];
      if ((a.x === b.x) === (c.x === d.x)) continue;
      if (a.x === b.x) [a, b, c, d] = [c, d, a, b];
      if (
        Math.min(a.x, b.x) + clearance < c.x &&
        c.x < Math.max(a.x, b.x) - clearance &&
        Math.min(c.y, d.y) + clearance < a.y &&
        a.y < Math.max(c.y, d.y) - clearance
      ) {
        return true;
      }
    }
  }
  return false;
}
