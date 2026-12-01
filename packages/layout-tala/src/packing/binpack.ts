// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/packing/binpack.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/packing/binpack.go (d2 411e9ce52): `Pack`,
// `packAtomic` and `packGuarded`, with `packWithWorkLimit` of binpack_test_helpers_test.go.
// The rest of the file: the subgraph kinds in binpack-discovery.ts, the greedy loop and
// `placementCandidatesGuarded` in binpack-place.ts, the end of a level in binpack-finish.ts,
// the route segments in binpack-segments.ts and the constants in binpack-constants.ts.
//
// `packGuarded` is one Go function of about 600 lines; here its locals are one record
// (`PackLevel`, binpack-state.ts) and its parts are functions, each in Go's order with Go's
// guard steps.

import { copyPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import { translate } from '../layoutgraph/node-overlap.ts';
import type { Node } from '../layoutgraph/node.ts';
import { contextWithTransactionWorkGuard } from '../layoutgraph/run-context.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { restoreGraphState } from '../layoutgraph/transaction.ts';
import { newGraphStateSnapshot, updateGraphState } from '../layoutgraph/transaction-state.ts';
import { MAX_BIN_PACK_WORK_UNITS } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';
import { levelSubgraphs } from './binpack-discovery.ts';
import { finishLevel } from './binpack-finish.ts';
import {
  addEstimatedSegments,
  addRoutedSegments,
  collectEdgesInsideRoot,
  moveRoutesWith,
  placeNextSubgraph,
} from './binpack-place.ts';
import { PointSet } from './binpack-state.ts';
import type { MoveSides, PackLevel, PackRun } from './binpack-state.ts';
import { packBoundingBox } from './bounds.ts';
import { newCandidateOrdering } from './candidate-order.ts';
import { binPackContainerTopLeft, binPackSmallestDeltas, newWorkGuard } from './guard.ts';
import { allEdgesHaveCompleteRoutesGuarded } from './guard-routes.ts';
import { frameScore, newPackingFrame } from './score.ts';
import { packingSnapshotPointer } from './snapshot.ts';

/** Where the movable subgraphs wait while the level is packed. */
const OUT_OF_THE_WAY = 100000;

/** Test switches of `Pack` (Go's package variables, which only tests set). */
export interface PackOptions {
  /** Go's `candidateOrderingDisabled`: validate every candidate in the plain loop. */
  candidateOrderingDisabled?: boolean;
}

/**
 * Go's `Pack`: packs the disconnected subgraphs of `root` (the whole graph when `undefined`)
 * and of every container under it, innermost first, into compact containers. Containers may
 * shrink and never grow; subgraphs may interleave, edge lengths are kept, and hierarchies stay
 * apart so that they block no route. Atomic: on a throw the graph is as it was.
 */
export function pack(
  ctx: RunContext,
  g: Graph,
  root: Node | undefined,
  options: PackOptions = {}
): void {
  packAtomic(
    ctx,
    g,
    root,
    newWorkGuard(MAX_BIN_PACK_WORK_UNITS, ctx.renderBudget ?? g.renderBudget),
    options
  );
}

/** Go's `packWithWorkLimit` (a test helper): `pack` with a lower work limit. */
export function packWithWorkLimit(
  ctx: RunContext,
  g: Graph,
  root: Node | undefined,
  workLimit: number
): void {
  packAtomic(ctx, g, root, newWorkGuard(workLimit, ctx.renderBudget ?? g.renderBudget));
}

/**
 * Go's `packAtomic`: the stage's guard becomes the context's transaction guard, and a
 * snapshot of the geometry and routes rolls everything back on any throw. Exported for the
 * specs, which pass a guard that probes the run.
 */
export function packAtomic(
  ctx: RunContext,
  g: Graph,
  root: Node | undefined,
  guard: WorkGuard,
  options: PackOptions = {}
): void {
  const stageCtx = contextWithTransactionWorkGuard(ctx, guard);
  const state = newGraphStateSnapshot({ captureEdgeRoutes: true });
  updateGraphState(state, g, guard);
  const run: PackRun = {
    ctx: stageCtx,
    g,
    guard,
    ordering: newCandidateOrdering(options.candidateOrderingDisabled === true),
  };
  try {
    packGuarded(run, root);
  } catch (error) {
    restoreGraphState(g, state);
    throw error;
  }
}

/** Go's `packGuarded`: the containers under `root` first, then `root`'s own level. */
function packGuarded(run: PackRun, root: Node | undefined): void {
  const { g, guard } = run;
  guard.step();
  const inventory = allEdgesHaveCompleteRoutesGuarded(g, root, guard);
  // Pack more nested before less nested.
  for (const n of g.containers.get(root) ?? []) {
    guard.step();
    if (isContainerNode(n)) packGuarded(run, n);
  }
  const level = newLevel(run, root, inventory);
  if (level === undefined) {
    guard.step();
    return;
  }
  while (level.toPack.length > 0) {
    if (!placeNextSubgraph(level)) {
      level.failed = true;
      break;
    }
  }
  guard.step();
  finishLevel(level);
}

/** The level's subgraphs and its state before anything moves; `undefined` with none to pack. */
function newLevel(
  run: PackRun,
  root: Node | undefined,
  inventory: { edgesPlaced: boolean; incidentEdges: Edge[] }
): PackLevel | undefined {
  const { g, guard } = run;
  const kinds = levelSubgraphs(g, root, inventory.edgesPlaced, guard);
  const toPack = kinds.contained;
  const first = toPack[0];
  if (first === undefined) return undefined;
  const packed = kinds.crossContainer;
  if (kinds.fixedNodes.length > 0) packed.push(kinds.fixedNodes);
  const rootTL = binPackContainerTopLeft(g, root, first, guard);
  const children = g.containers.get(root) ?? [];
  const frame = newPackingFrame(root, children, g.edges.length === 0, guard);
  const level: PackLevel = {
    run,
    root,
    edgesPlaced: inventory.edgesPlaced,
    graphIncidentEdges: inventory.incidentEdges,
    packed,
    toPack,
    rootTL,
    frame,
    originalScore: frameScore(frame, children, guard),
    originalPos: new Map(),
    originalPosOrder: [],
    originalRoute: new Map(),
    originalRouteOrder: [],
    packedRootChildren: [],
    packedSegments: [],
    occupied: new PointSet(),
    canMove: { left: true, right: true, top: true, bottom: true },
    failed: false,
  };
  moveOutOfTheWay(level);
  if (level.packed.length === 0) placeFirstSubgraph(level);
  guard.step();
  if (level.edgesPlaced) routedPackedSegments(level);
  else estimatedPackedSegments(level);
  level.canMove = movableSides(level);
  return level;
}

/** Go's "move out of the way": saves and moves every movable node away, and saves its routes. */
function moveOutOfTheWay(level: PackLevel): void {
  const { guard } = level.run;
  for (const ns of level.toPack) {
    guard.step();
    for (const n of ns) {
      guard.step();
      if (!level.originalPos.has(n)) {
        level.originalPos.set(n, packingSnapshotPointer(n.topLeft));
        level.originalPosOrder.push(n);
      }
      translate(n, OUT_OF_THE_WAY, OUT_OF_THE_WAY);
      if (level.edgesPlaced) saveRoutes(level, n);
    }
  }
}

/** Part of `moveOutOfTheWay`: a copy of the route of each of `n`'s edges not saved yet. */
function saveRoutes(level: PackLevel, n: Node): void {
  const { guard } = level.run;
  for (const e of n.edges) {
    guard.step();
    if (level.originalRoute.has(e)) continue;
    const route: Point[] = [];
    for (const p of e.points) {
      guard.step();
      route.push(copyPoint(p));
    }
    level.originalRoute.set(e, route);
    level.originalRouteOrder.push(e);
  }
}

/** With nothing packed yet, the first subgraph goes to the root's top left, its routes along. */
function placeFirstSubgraph(level: PackLevel): void {
  const { guard } = level.run;
  const first = level.toPack[0] as Node[];
  const currTL = packBoundingBox(first, guard).tl;
  const offsetX = level.rootTL.x - currTL.x;
  const offsetY = level.rootTL.y - currTL.y;
  for (const n of first) {
    guard.step();
    translate(n, offsetX, offsetY);
  }
  if (level.edgesPlaced) {
    const moved = new Set<Edge>();
    for (const n of first) {
      guard.step();
      moveRoutesWith(level, n, moved);
    }
  }
  level.packed = [first];
  level.toPack = level.toPack.slice(1);
}

/** The packed children directly in the root. */
function addRootChildren(level: PackLevel, ns: readonly Node[]): void {
  for (const n of ns) {
    level.run.guard.step();
    if (n.container === level.root) level.packedRootChildren.push(n);
  }
}

/** With routes, the packed segments are the routes' actual segments. */
function routedPackedSegments(level: PackLevel): void {
  const { guard } = level.run;
  const found = { edges: [] as Edge[], unique: new Set<Edge>() };
  for (const ns of level.packed) {
    guard.step();
    collectEdgesInsideRoot(level, ns, found);
  }
  addRoutedSegments(level, found.edges);
  for (const ns of level.packed) {
    guard.step();
    addRootChildren(level, ns);
  }
}

/** Without routes, the packed segments are the likely routes of the packed subgraphs. */
function estimatedPackedSegments(level: PackLevel): void {
  const { guard } = level.run;
  for (const ns of level.packed) {
    guard.step();
    addRootChildren(level, ns);
    const deltas = binPackSmallestDeltas(level.toPack, guard);
    // Only segments of packed nodes under the root matter: a subgraph cannot collide with a
    // node nested more or less deeply.
    addEstimatedSegments(level, ns, deltas);
  }
}

/** The way a route leaves the root: its first segment at the root's end. */
function rootSegment(root: Node, e: Edge): { start: Point; end: Point } {
  const points = e.points;
  if (e.from === root) return { start: points[0] as Point, end: points[1] as Point };
  return { start: points.at(-1) as Point, end: points.at(-2) as Point };
}

/**
 * The sides the root may move: a route leaving it along one axis fixes the side it leaves
 * from, and a diagonal one fixes them all.
 */
function movableSides(level: PackLevel): MoveSides {
  const sides = { left: true, right: true, top: true, bottom: true };
  const { root } = level;
  if (!level.edgesPlaced || root === undefined) return sides;
  for (const e of root.edges) {
    level.run.guard.step();
    // A diagonal line: no movement is safe.
    if (!fixSide(sides, rootSegment(root, e))) {
      return { left: false, right: false, top: false, bottom: false };
    }
  }
  return sides;
}

/** Fixes the side a segment leaves the root from; `false` for a diagonal segment. */
function fixSide(sides: MoveSides, { start, end }: { start: Point; end: Point }): boolean {
  if (start.y === end.y) {
    if (start.x < end.x) sides.right = false;
    if (start.x > end.x) sides.left = false;
    return true;
  }
  if (start.x !== end.x) return false;
  if (start.y < end.y) sides.bottom = false;
  if (start.y > end.y) sides.top = false;
  return true;
}
