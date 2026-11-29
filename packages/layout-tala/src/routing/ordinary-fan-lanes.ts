// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ordinary_fan_lanes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ordinary_fan_lanes.go (d2 411e9ce52):
// `arrivalTrack`, `ordinaryArrival`, `RefineOrdinaryFanLanes`, `splitArrivalTrack` and
// `arrivalLaneClear`. Go's `ctx.Err()` polls have no counterpart (no cancellation), and Go's
// `ctx == nil || g == nil` branch has none either: both are always set here.
//
// Go keys its groups by the `arrivalTrack` value in a map, but only to find a group again; the
// groups themselves are a slice in first-seen order. The port keys them by node and a string of
// the other fields, which is equal exactly when Go's keys are (a track of -0 is the key of 0,
// as in Go), and walks the same slice.
// cspell:ignore copysign

import { Orientation } from '../geo/orientation.ts';
import { getOpposite, isVertical } from '../geo/orientation-methods.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { copysign } from '../go-math/index.ts';
import { hasTableColumn } from '../layoutgraph/edge-arrows.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode, isDescendantOf } from '../layoutgraph/node-geometry.ts';
import { hasArrowTo } from '../layoutgraph/node-placement-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isRectangular } from '../shape/fit.ts';
import { atCorridorCoordinate, clearHierarchyCorridor } from './hierarchy-corridors.ts';
import {
  FAN_CORNER_RADIUS,
  FAN_MARKER_PITCH,
  fanFace,
  fanFaceSpan,
  hierarchyRouteObstacles,
  obstacleGraph,
  routePoint,
} from './hierarchy-fan-clearance-obstacles.ts';
import type { FanObstacles } from './hierarchy-fan-clearance-obstacles.ts';
import { channelCoordinate } from './nudge-channels.ts';
import { ordinaryRectangle } from './ordinary-detours.ts';
import {
  MAX_ROUTE_STAGE_WORK_UNITS,
  RouteStageWorkLimitError,
  runAtomicRouteStage,
  stableSortRouteValues,
} from './route-stage-guard.ts';
import {
  SHORTCUT_EPSILON,
  shortcutLength,
  shortcutOrthogonal,
  shortcutSegmentsMeet,
} from './shortcut-routes-geometry.ts';
import { shortcutInputTooLarge } from './shortcut-routes.ts';

/** Go's `arrivalTrack`: the target, its face, the middle track and its direction. */
interface ArrivalTrack {
  readonly target: Node;
  readonly face: Orientation;
  readonly track: number;
  readonly increasing: boolean;
}

/** Go's `ordinaryArrival`: the track of a plain two-bend arrow between facing sides. */
function ordinaryArrival(e: Edge): ArrivalTrack | undefined {
  if (
    e.points.length !== 4 ||
    e.isInvisible ||
    isLoop(e) ||
    e.isCurve ||
    hasTableColumn(e) ||
    e.label !== undefined ||
    e.sourceArrowheadLabel !== undefined ||
    e.targetArrowheadLabel !== undefined ||
    e.targetArrowhead !== TRIANGLE_ARROWHEAD ||
    hasArrowTo(e, e.from) ||
    !shortcutOrthogonal(e.points)
  ) {
    return undefined;
  }
  if (!ordinaryRectangle(e.from) || !ordinaryRectangle(e.to)) return undefined;
  const p = e.points as [Point, Point, Point, Point];
  const face = fanFace(e.to, p[3], p[2]);
  if (face === Orientation.NONE || fanFace(e.from, p[0], p[1]) !== getOpposite(face)) {
    return undefined;
  }
  const axis = isVertical(face);
  return {
    target: e.to,
    face,
    track: channelCoordinate(p[1], !axis),
    increasing: channelCoordinate(p[2], axis) > channelCoordinate(p[1], axis),
  };
}

/** The selected edges grouped by arrival track, in first-seen order. */
function arrivalGroups(selected: readonly Edge[]): Edge[][] {
  const groups: Edge[][] = [];
  const index = new Map<Node, Map<string, number>>();
  for (const e of selected) {
    const key = ordinaryArrival(e);
    if (key === undefined) continue;
    let byTarget = index.get(key.target);
    if (byTarget === undefined) {
      byTarget = new Map();
      index.set(key.target, byTarget);
    }
    const name = `${key.face}|${String(key.track)}|${String(key.increasing)}`;
    let i = byTarget.get(name);
    if (i === undefined) {
      i = groups.length;
      byTarget.set(name, i);
      groups.push([]);
    }
    (groups[i] as Edge[]).push(e);
  }
  // All proposed tracks must overlap before this pass. Two doglegs with disjoint middle
  // segments simply happen to use the same coordinate.
  return groups.filter((es) => {
    if (es.length < 2 || es.length > 8) return false;
    const key = ordinaryArrival(es[0] as Edge) as ArrivalTrack;
    let lo = -Infinity;
    let hi = Infinity;
    for (const e of es) {
      const a = channelCoordinate(e.points[1] as Point, isVertical(key.face));
      const b = channelCoordinate(e.points[2] as Point, isVertical(key.face));
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
    }
    return !(hi - lo < 2 * FAN_CORNER_RADIUS);
  });
}

/**
 * Go's `RefineOrdinaryFanLanes`: splits coincident two-bend arrivals without moving any shape.
 * Only `selected` routes can move; other routes remain obstacles, including existing
 * connections restored by a nested layout. A stage work limit leaves the drawing as it was.
 */
export function refineOrdinaryFanLanes(g: Graph, selected: readonly Edge[]): void {
  if (
    selected.length < 2 ||
    selected.length > g.edges.length ||
    shortcutInputTooLarge(g) ||
    g.isRootHierarchy ||
    g.nodes.some((n) => n.forceHierarchy || n.hierarchy !== undefined)
  ) {
    return;
  }
  const groups = arrivalGroups(selected);
  if (groups.length === 0) return;
  try {
    runAtomicRouteStage(
      'RefineOrdinaryFanLanes',
      g,
      selected,
      MAX_ROUTE_STAGE_WORK_UNITS,
      (guard) => {
        const env = hierarchyRouteObstacles(g, guard);
        if (env === undefined) return;
        for (const es of groups) splitArrivalTrack(env, es);
      }
    );
  } catch (error) {
    if (error instanceof RouteStageWorkLimitError) return;
    throw error;
  }
}

/** What every lane of one split shares. */
interface Split {
  /** The obstacles: every node and the routes that do not move. */
  readonly env: FanObstacles;
  readonly key: ArrivalTrack;
  readonly axis: boolean;
  readonly count: number;
  readonly normal: number;
  readonly order: number;
  readonly lo: number;
  readonly hi: number;
  readonly anchor: number;
  readonly sharedTip: boolean;
  readonly pitch: number;
  readonly sourceCount: Map<Node, number>;
  readonly sourceRank: Map<Node, number>;
  lastTarget: number;
}

function newSplit(env: FanObstacles, es: Edge[]): Split | undefined {
  const key = ordinaryArrival(es[0] as Edge) as ArrivalTrack;
  const axis = isVertical(key.face);
  const sourceCount = new Map<Node, number>();
  const moving = new Set<Edge>();
  for (const e of es) {
    sourceCount.set(e.from, (sourceCount.get(e.from) ?? 0) + 1);
    moving.add(e);
  }
  // Each lane checks all stationary ink. The moving lanes are checked against one another at
  // their proposed positions, not their old shared track.
  const stationary = obstacleGraph(
    env.g.nodes,
    env.g.edges.filter((other) => !moving.has(other))
  );
  const first = es[0] as Edge;
  // Nest the turns. For a downward route turning right, the leftmost departure takes the
  // lowest track; reflecting either axis flips the order.
  const normal =
    channelCoordinate(routePoint(first.points, 3), !axis) -
    channelCoordinate(routePoint(first.points, 0), !axis);
  let order = copysign(1, normal);
  if (key.increasing) order = -order;
  const [lo, hi] = fanFaceSpan(key.target, key.face);
  // When all tips coincide, keep the existing port as an anchor and spread toward the leaves
  // on a wide face. An already distinct set of tips instead packs from the near end, to leave
  // room around captions.
  const anchor = channelCoordinate(routePoint(first.points, 3), axis);
  let sharedTip = true;
  for (const e of es.slice(1)) {
    sharedTip = sharedTip && channelCoordinate(routePoint(e.points, 3), axis) === anchor;
  }
  const pitch = Math.min(3 * FAN_MARKER_PITCH, (hi - lo - FAN_MARKER_PITCH) / (es.length - 1));
  if (pitch < FAN_MARKER_PITCH) return undefined;
  return {
    env: { ...env, g: stationary },
    key,
    axis,
    count: es.length,
    normal,
    order,
    lo,
    hi,
    anchor,
    sharedTip,
    pitch,
    sourceCount,
    sourceRank: new Map(),
    lastTarget: -Infinity,
  };
}

/** The lane's departure along the source face, or `undefined` when its slot does not fit. */
function departure(s: Split, e: Edge): number | undefined {
  const rank = s.sourceRank.get(e.from) ?? 0;
  const count = s.sourceCount.get(e.from) ?? 0;
  s.sourceRank.set(e.from, rank + 1);
  let src = channelCoordinate(routePoint(e.points, 0), s.axis);
  if (count > 1) {
    const [low, high] = fanFaceSpan(e.from, s.key.face);
    const width = (count - 1) * FAN_MARKER_PITCH;
    const firstSlot = Math.max(
      low + FAN_MARKER_PITCH / 2,
      Math.min(src - width / 2, high - FAN_MARKER_PITCH / 2 - width)
    );
    src = firstSlot + rank * FAN_MARKER_PITCH;
    if (src > high - FAN_MARKER_PITCH / 2) return undefined;
  }
  return src;
}

const ARRIVAL_OFFSETS = [0, 4, 8, 12, 16, 24, 32];

/** Turns too close to an end or a lane that does not move the right way. */
function cramped(s: Split, start: Point, end: Point, src: number, dst: number, track: number) {
  const sign = copysign(1, s.normal);
  return (
    dst > src !== s.key.increasing ||
    Math.abs(dst - src) < 2 * FAN_CORNER_RADIUS ||
    sign * (track - channelCoordinate(start, !s.axis)) < 2 * FAN_CORNER_RADIUS ||
    sign * (channelCoordinate(end, !s.axis) - track) < 2 * FAN_CORNER_RADIUS
  );
}

/**
 * Where lane `i` would like to arrive within low..high. When all tips coincide it spreads from
 * the shared anchor; otherwise it packs from the near end.
 */
function desiredTarget(s: Split, i: number, low: number, high: number): number {
  let desired = high;
  if (s.key.increasing) desired = low;
  if (s.sharedTip) {
    let steps = i;
    if (s.key.increasing) steps -= s.count - 1;
    desired = Math.max(low, Math.min(high, s.anchor + steps * s.pitch));
  }
  return desired;
}

/**
 * Lane `i`'s new route: the first offset inside its slot that clears the stationary ink, or
 * `undefined`, which abandons the whole split.
 */
function arrivalLane(s: Split, e: Edge, i: number): Point[] | undefined {
  const p = e.points;
  const src = departure(s, e);
  if (src === undefined) return undefined;
  const track = s.key.track + s.order * FAN_CORNER_RADIUS * (i - (s.count - 1) / 2);
  // Start on the side nearer the sources. Allow a few offsets inside each slot to clear
  // captions while leaving room for later arrivals.
  const low = Math.max(s.lo + FAN_MARKER_PITCH / 2, s.lastTarget + FAN_MARKER_PITCH);
  const high = s.hi - FAN_MARKER_PITCH / 2 - (s.count - 1 - i) * FAN_MARKER_PITCH;
  if (high < low) return undefined;
  const desired = desiredTarget(s, i, low, high);
  const start = atCorridorCoordinate(routePoint(p, 0), s.axis, src);
  const first = atCorridorCoordinate(start, !s.axis, track);
  for (const offset of ARRIVAL_OFFSETS) {
    const dst = s.key.increasing ? desired + offset : desired - offset;
    if (dst < low || dst > high) continue;
    const end = atCorridorCoordinate(routePoint(p, 3), s.axis, dst);
    const last = atCorridorCoordinate(end, !s.axis, track);
    const points = [start, first, last, end];
    if (cramped(s, start, end, src, dst, track)) continue;
    if (!arrivalLaneClear(s.env, e, points)) continue;
    s.lastTarget = dst;
    return points;
  }
  return undefined;
}

function meetsEarlierLane(proposed: readonly Point[][], candidate: readonly Point[]): boolean {
  for (const prev of proposed) {
    for (let j = 1; j < prev.length; j++) {
      for (let k = 1; k < candidate.length; k++) {
        if (
          shortcutSegmentsMeet(
            prev[j - 1] as Point,
            prev[j] as Point,
            candidate[k - 1] as Point,
            candidate[k] as Point
          )
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Go's `(fanObstacles).splitArrivalTrack`: nested lanes for the arrivals of one track. */
function splitArrivalTrack(env: FanObstacles, es: Edge[]): void {
  const axis = isVertical((ordinaryArrival(es[0] as Edge) as ArrivalTrack).face);
  stableSortRouteValues(
    es,
    (a, b) => {
      const x = channelCoordinate(routePoint(a.points, 0), axis);
      const y = channelCoordinate(routePoint(b.points, 0), axis);
      if (x === y) {
        return (
          channelCoordinate(routePoint(a.points, 3), axis) <
          channelCoordinate(routePoint(b.points, 3), axis)
        );
      }
      return x < y;
    },
    env.guard
  );
  const s = newSplit(env, es);
  if (s === undefined) return;
  const proposed: Point[][] = [];
  let before = 0;
  let after = 0;
  for (const [i, e] of es.entries()) {
    const candidate = arrivalLane(s, e, i);
    if (candidate === undefined || meetsEarlierLane(proposed, candidate)) return;
    proposed.push(candidate);
    before += shortcutLength(e.points);
    after += shortcutLength(candidate);
  }
  if (after <= before + SHORTCUT_EPSILON) {
    for (const [i, e] of es.entries()) e.points = proposed[i] as Point[];
  }
}

/** A bend stays in the same region of a rectangular ancestor as the old route's. */
function keepsAncestorRegions(n: Node, e: Edge, points: readonly Point[]): boolean {
  const topLeft = n.topLeft as Point;
  const bottom = newPoint(topLeft.x + n.width, topLeft.y + n.height);
  for (const [i, p] of points.entries()) {
    const b = e.points[i] as Point;
    if (
      p.x < topLeft.x !== b.x < topLeft.x ||
      p.x > bottom.x !== b.x > bottom.x ||
      p.y < topLeft.y !== b.y < topLeft.y ||
      p.y > bottom.y !== b.y > bottom.y
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Go's `(fanObstacles).arrivalLaneClear`. Ancestors can surround one or both endpoints. Each
 * bend stays in the same region of every ancestor, so all entries and exits keep their sides.
 */
function arrivalLaneClear(env: FanObstacles, e: Edge, points: readonly Point[]): boolean {
  const nodes: Node[] = [];
  for (const n of env.g.nodes) {
    env.guard.step();
    if (n === e.from || n === e.to) continue;
    if (isContainerNode(n) && (isDescendantOf(e.from, n) || isDescendantOf(e.to, n))) {
      if (!isRectangular(n.shape)) return false;
      if (!keepsAncestorRegions(n, e, points)) return false;
      continue;
    }
    nodes.push(n);
  }
  return clearHierarchyCorridor({ ...env, g: obstacleGraph(nodes, env.g.edges) }, e, points);
}
