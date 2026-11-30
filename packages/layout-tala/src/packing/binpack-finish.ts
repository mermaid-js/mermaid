// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/binpack.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/binpack.go (d2 411e9ce52): the end of
// `packGuarded`. The packed level is kept only when it scores no worse than before and leaves
// every fixed route clear; a container is then fitted to its packed children, within what its
// routes allow, or everything goes back.

import type { Box } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { allDescendantNodesWithWorkGuard } from '../layoutgraph/graph-placement.ts';
import { isBadState } from '../layoutgraph/graph-validation.ts';
import { labelBoxFits } from '../layoutgraph/labeling-access.ts';
import { innerBox } from '../layoutgraph/node-fit.ts';
import type { Node } from '../layoutgraph/node.ts';
import { aspectRatio1 } from '../shape/fit.ts';
import { packedLeavesBlockFixedRoutes } from './binpack-segments.ts';
import type { PackLevel } from './binpack-state.ts';
import { binPackWrapChildren, binPackSyncClusters, binPackSyncSequences } from './guard-sync.ts';
import {
  binPackCanUseRoutedContainerBox,
  ROUTED_CONTAINER_DEFER_TO_SIDE_CONSTRAINTS,
  ROUTED_CONTAINER_KEEP_ORIGINAL_BOX,
} from './routed-container.ts';
import { compareScores, frameScore, WORST_PACKING_SCORE } from './score.ts';
import { packingSnapshotPointer } from './snapshot.ts';

/** Puts every node saved for the level back where it was. */
function restorePositions(level: PackLevel): void {
  for (const node of level.originalPosOrder) {
    level.run.guard.step();
    node.topLeft = level.originalPos.get(node)?.restore();
  }
}

/** Saves the descendants of the root not saved yet, so that a failed fit can restore them. */
function saveDescendants(level: PackLevel, root: Node): void {
  const { g, guard } = level.run;
  for (const node of allDescendantNodesWithWorkGuard(g, root, true, guard)) {
    guard.step();
    if (level.originalPos.has(node)) continue;
    level.originalPos.set(node, packingSnapshotPointer(node.topLeft));
    level.originalPosOrder.push(node);
  }
}

/** The root's box before the fit. */
function rootBox(root: Node): Box {
  const topLeft = root.topLeft as Point;
  return { topLeft: newPoint(topLeft.x, topLeft.y), width: root.width, height: root.height };
}

function setRootBox(root: Node, box: Box): void {
  const topLeft = root.topLeft as Point;
  const original = box.topLeft as Point;
  topLeft.x = original.x;
  topLeft.y = original.y;
  root.width = box.width;
  root.height = box.height;
}

/**
 * Part of Go's fit: keeps each side of the original box that a route at the root fixes. A
 * circle or another square shape keeps its larger side on both axes, as the wrap does; the
 * checks after the fit still refuse an unsafe growth.
 */
function applySideConstraints(level: PackLevel, root: Node, original: Box): void {
  const topLeft = root.topLeft as Point;
  const was = original.topLeft as Point;
  const { left, top, right, bottom } = level.canMove;
  if (!left) topLeft.x = was.x;
  if (!top) topLeft.y = was.y;
  if (!right) root.width = original.width;
  if (!bottom) root.height = original.height;
  if (aspectRatio1(root.shape)) {
    const size = Math.max(root.width, root.height);
    root.width = size;
    root.height = size;
  }
}

/** Part of Go's fit: the routed container's decision; `true` when it settled the box. */
function routedContainerSettles(level: PackLevel, root: Node, original: Box): boolean {
  if (!level.edgesPlaced) return false;
  const { g, guard } = level.run;
  const decision = binPackCanUseRoutedContainerBox(
    g,
    root,
    original,
    level.graphIncidentEdges,
    guard
  );
  if (decision === ROUTED_CONTAINER_DEFER_TO_SIDE_CONSTRAINTS) return false;
  // Unsupported shapes, detached ends and routes the shrink would cut keep the routed box.
  if (decision === ROUTED_CONTAINER_KEEP_ORIGINAL_BOX) setRootBox(root, original);
  return true;
}

/** Part of Go's fit: every child of the root lies in its inside. */
function childrenFit(level: PackLevel, root: Node): boolean {
  const inside = innerBox(root);
  for (const child of level.run.g.containers.get(root) ?? []) {
    level.run.guard.step();
    // Go's `layoutgraph.Covers`, which `labelBoxFits` is.
    if (!labelBoxFits(inside, child)) return false;
  }
  return true;
}

/**
 * Part of Go's `packGuarded`: fits a container (not a cluster vessel) round its packed
 * children. When the children do not fit it or the graph is left in a bad state, everything
 * goes back and the level fails.
 */
function fitRoot(level: PackLevel, root: Node): void {
  saveDescendants(level, root);
  const original = rootBox(root);
  binPackWrapChildren(root, level.run.guard);
  if (!routedContainerSettles(level, root, original)) {
    applySideConstraints(level, root, original);
  }
  const fits = childrenFit(level, root);
  const bad = isBadState(level.run.g, root, undefined, false, level.run.guard);
  if (fits && !bad) return;
  restorePositions(level);
  setRootBox(root, original);
  level.failed = true;
}

/** Part of Go's `packGuarded`: the score after packing, the worst when the level failed. */
function packedScore(level: PackLevel): ReturnType<typeof frameScore> {
  if (level.failed) return WORST_PACKING_SCORE;
  return frameScore(level.frame, level.run.g.containers.get(level.root) ?? [], level.run.guard);
}

/**
 * Part of Go's `packGuarded`: keeps the packed level, fitting the root to it, or puts it back.
 * Transactions do not restore the routes here, so a failed level restores them by hand.
 */
export function finishLevel(level: PackLevel): void {
  const { g, guard } = level.run;
  const { root } = level;
  const after = packedScore(level);
  if (
    !level.failed &&
    level.edgesPlaced &&
    root !== undefined &&
    compareScores(after, level.originalScore) <= 0
  ) {
    // A route can cross this container, or the room it grows into, with both ends elsewhere.
    // Its geometry stays fixed during this pack.
    level.failed = packedLeavesBlockFixedRoutes(
      g,
      level.originalPosOrder,
      level.originalPos,
      level.originalRoute,
      guard
    );
  }
  if (level.failed || compareScores(level.originalScore, after) < 0) {
    restorePositions(level);
    binPackSyncClusters(g, guard);
    binPackSyncSequences(g, guard);
    level.failed = true;
  } else if (root !== undefined && root.cluster === undefined) {
    fitRoot(level, root);
  }
  if (!level.failed) return;
  for (const edge of level.originalRouteOrder) {
    guard.step();
    (level.originalRoute.get(edge) ?? []).forEach((p, i) => {
      guard.step();
      const point = edge.points[i] as Point;
      point.x = p.x;
      point.y = p.y;
    });
  }
}
