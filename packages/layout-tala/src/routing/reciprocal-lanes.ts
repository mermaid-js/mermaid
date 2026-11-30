// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/reciprocal_lanes.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/reciprocal_lanes.go (d2 411e9ce52):
// `straightenLabeledReciprocal`, which `RefineLabeledLanes` (labeled-lanes.ts) calls.

import { boxesOverlap } from '../geo/box.ts';
import { Orientation } from '../geo/orientation.ts';
import { getOpposite, isVertical } from '../geo/orientation-methods.ts';
import type { Point } from '../geo/point.ts';
import { round } from '../go-math/index.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { sourcePort, targetPort } from '../layoutgraph/routing-access.ts';
import {
  FAN_MARKER_PITCH,
  fanEndpoint,
  fanFace,
  fanFaceSpan,
  hierarchyMarkerBox,
} from './hierarchy-fan-clearance-obstacles.ts';
import { installLanes, laneBoxes, laneLabelsClear } from './labeled-lanes-paint.ts';
import type { LabeledLane } from './labeled-lanes-paint.ts';
import { channelCoordinate } from './nudge-channels.ts';
import { shortcutOrthogonal } from './shortcut-routes-geometry.ts';
import { isEdgeUShaped } from './swap-ports-points.ts';

/** The straight peer of `bent` in a reciprocal pair, or `undefined`. */
function straightPeer(g: Graph, bent: Edge): Edge | undefined {
  if (g.edges.length !== 2 || !shortcutOrthogonal(bent.points) || !isEdgeUShaped(bent)) {
    return undefined;
  }
  let straight = g.edges[0] as Edge;
  if (bent === straight) straight = g.edges[1] as Edge;
  if (
    straight.points.length !== 2 ||
    !shortcutOrthogonal(straight.points) ||
    bent.from !== straight.to ||
    bent.to !== straight.from
  ) {
    return undefined;
  }
  return straight;
}

function modelledEnds(edges: readonly Edge[]): boolean {
  for (const edge of edges) {
    for (const n of [edge.from, edge.to]) {
      const [tip, next] = fanEndpoint(edge, n);
      if (!hierarchyMarkerBox(edge, n, tip, next)[1]) return false;
    }
  }
  return true;
}

/**
 * Go's `straightenLabeledReciprocal`. A reciprocal edge can be routed around the outside of
 * two boxes with an approach shorter than its endpoint text. Reuse its straight peer's facing
 * sides if both labels and both shafts clear on a pair of parallel lanes.
 */
export function straightenLabeledReciprocal(g: Graph, bent: Edge): void {
  const straight = straightPeer(g, bent);
  if (straight === undefined) return;
  let conflict = false;
  for (const box of laneBoxes(bent)) {
    conflict = conflict || boxesOverlap(box, bent.from) || boxesOverlap(box, bent.to);
  }
  if (!conflict) return;
  const a = sourcePort(straight) as Point;
  const b = targetPort(straight) as Point;
  const face = fanFace(straight.from, a, b);
  if (face === Orientation.NONE || fanFace(straight.to, b, a) !== getOpposite(face)) return;
  const x = isVertical(face);
  const [fromLo, fromHi] = fanFaceSpan(straight.from, face);
  const [u, v] = fanFaceSpan(straight.to, getOpposite(face));
  const lo = Math.ceil(Math.max(fromLo, u) + FAN_MARKER_PITCH / 2);
  const hi = Math.floor(Math.min(fromHi, v) - FAN_MARKER_PITCH / 2);
  if (hi - lo < FAN_MARKER_PITCH) return;
  const slot = channelCoordinate(a, x);
  const proposal: Edge = { ...bent, points: [b, a] };
  if (!modelledEnds([straight, proposal])) return;
  const lanes: LabeledLane[] = [
    { edge: straight, slot, labels: [] },
    { edge: proposal, slot, labels: [] },
  ];
  // Try to keep the straight edge's ports, then roomier symmetric assignments if a label on
  // that edge also lacks clearance.
  const third = round((hi - lo) / 3);
  const pairs: [number, number][] = [
    [slot, lo],
    [slot, hi],
    [lo + third, hi - third],
    [hi - third, lo + third],
    [lo, hi],
    [hi, lo],
  ];
  for (const pair of pairs) {
    if (
      Math.min(pair[0], pair[1]) < lo ||
      Math.max(pair[0], pair[1]) > hi ||
      Math.abs(pair[0] - pair[1]) < FAN_MARKER_PITCH
    ) {
      continue;
    }
    if (laneLabelsClear(lanes, pair, x, g)) {
      installLanes(lanes, pair, x);
      bent.points = proposal.points;
      return;
    }
  }
}
