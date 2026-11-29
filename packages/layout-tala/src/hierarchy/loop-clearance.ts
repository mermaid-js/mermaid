// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/loop_clearance.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/loop_clearance.go (d2 411e9ce52):
// `clearLoopRanks`.

import { Orientation } from '../geo/orientation.ts';
import { MIN_PORT_CLEARANCE } from '../layoutgraph/geometry-policy.ts';
import { allDescendantNodesWithWorkGuard } from '../layoutgraph/graph-placement.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { labelledBoundingBoxValues } from '../layoutgraph/node-fit.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { WorkGuard } from '../limits/work.ts';
import { levelNodes } from './crossing.ts';
import type { ByLevel } from './crossing.ts';
import { isHorizontalHierarchy } from './orientation.ts';
import { graphNodeOf } from './placement-node.ts';

/** The extent of a level along the rank axis, and whether one of its nodes has a self-loop. */
function levelExtent(
  byLevel: ByLevel,
  level: number,
  horizontal: boolean,
  reverse: boolean,
  guard: WorkGuard
): { start: number; end: number; hasLoops: boolean } {
  let start = Infinity;
  let end = -Infinity;
  let hasLoops = false;
  for (const pn of levelNodes(byLevel, level)) {
    guard.step();
    if (pn.isDummy) continue;
    const node = graphNodeOf(pn);
    const { tl, br } = labelledBoundingBoxValues(node, undefined, true);
    let lo = horizontal ? tl.x : tl.y;
    let hi = horizontal ? br.x : br.y;
    if (reverse) [lo, hi] = [-hi, -lo];
    start = Math.min(start, lo);
    end = Math.max(end, hi);
    hasLoops = hasLoops || (node.loopOffsets?.size ?? 0) > 0;
  }
  return { start, end, hasLoops };
}

function moveLevel(
  g: Graph,
  byLevel: ByLevel,
  level: number,
  delta: { dx: number; dy: number },
  guard: WorkGuard
): void {
  for (const pn of levelNodes(byLevel, level)) {
    guard.step();
    if (pn.isDummy) continue;
    const node = graphNodeOf(pn);
    translate(node, delta.dx, delta.dy);
    if (!node.isContainer) continue;
    for (const child of allDescendantNodesWithWorkGuard(g, node, true, guard)) {
      guard.step();
      translate(child, delta.dx, delta.dy);
    }
  }
}

/**
 * Go's `clearLoopRanks`, in drawing coordinates after transposition and mirroring: moves the
 * later ranks just far enough that a rank with self-loops, or the rank after one, clears its
 * neighbour by the port clearance. Order and contents of each rank stay.
 */
export function clearLoopRanks(
  g: Graph,
  levels: ByLevel,
  direction: Orientation,
  guard: WorkGuard
): void {
  const horizontal = isHorizontalHierarchy(g.nodes);
  const reverse =
    (horizontal && direction === Orientation.Left) ||
    (!horizontal && direction === Orientation.Top);
  let previousEnd = -Infinity;
  let previousHadLoops = false;
  let shift = 0.0;
  for (let level = 0; level < levels.size; level++) {
    const { start, end, hasLoops } = levelExtent(levels, level, horizontal, reverse, guard);
    if (start === Infinity) continue;
    if (hasLoops || previousHadLoops) {
      shift = Math.max(shift, previousEnd + MIN_PORT_CLEARANCE - start);
    }
    previousEnd = end + shift;
    previousHadLoops = hasLoops;
    if (shift === 0) continue;
    let dx = 0.0;
    let dy = reverse ? -shift : shift;
    if (horizontal) [dx, dy] = [dy, 0];
    moveLevel(g, levels, level, { dx, dy }, guard);
  }
}
