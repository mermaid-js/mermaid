// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/selected_routes.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/selected_routes.go (d2 411e9ce52): `refineSelectedRoutes`.
// Its gate, `supportsRouteRefinements` with `supportsRefinementStyles`, reads D2's records and
// is the caller's.
//
// Go's `ctx` here is the caller's context, which has no transaction guard: each refinement
// makes its own stage guard, and `quality.Inspect` its own. Go's deferred function sets the
// result to `ctx.Err()` and recovers any panic, so every error a refinement or an inspection
// returns, and every panic, only restores the routes; only a cancelled context fails. The port
// has no cancellation, so it never fails: what `isAttemptFailure` counts as Go's (an error Go
// returns, `GoPanic`) restores the routes and is dropped. A `TypeError`, `RangeError` or
// `ReferenceError` is a mistake in the port (D786): the routes are restored and it is thrown.

import type { Point } from '../geo/point.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { inspect } from '../quality/inspection.ts';
import { refineHierarchyCorridors } from '../routing/hierarchy-corridors.ts';
import { refineHierarchyFanPorts } from '../routing/hierarchy-fan-clearance.ts';
import { canRefineLabeledLanes, refineLabeledLanes } from '../routing/labeled-lanes.ts';
import { refineOrdinaryDetours } from '../routing/ordinary-detours.ts';
import { refineOrdinaryFanLanes } from '../routing/ordinary-fan-lanes.ts';
import { refineOrdinaryLabelRoutes } from '../routing/selected-label-clearance.ts';
import { isAttemptFailure } from './seeds.ts';

/** Go's `slices.Equal` on two routes: the same point objects, in order. */
function sameRoute(a: readonly Point[], b: readonly Point[]): boolean {
  return a.length === b.length && a.every((p, i) => p === b[i]);
}

/** The refinements, then the inspection; whether the refined routes are kept. */
function refine(
  g: Graph,
  hierarchy: boolean,
  pair: boolean,
  original: readonly Point[][],
  restore: () => void
): boolean {
  if (hierarchy) {
    refineHierarchyCorridors(g);
    refineHierarchyFanPorts(g);
  } else if (!g.isRootHierarchy && !g.nodes.some((n) => n.forceHierarchy)) {
    refineOrdinaryLabelRoutes(g);
    refineOrdinaryDetours(g);
    refineOrdinaryFanLanes(g, g.edges);
  }
  if (pair) refineLabeledLanes(g);
  if (g.edges.every((e, i) => sameRoute(original[i] as Point[], e.points))) return true;
  const after = inspect(g);
  const refined = g.edges.map((e) => e.points);
  restore();
  const before = inspect(g);
  if (
    after.crossings <= before.crossings &&
    after.interiorCrossings <= before.interiorCrossings &&
    after.routeObstructions <= before.routeObstructions &&
    after.textOcclusions <= before.textOcclusions
  ) {
    g.edges.forEach((e, i) => {
      e.points = refined[i] as Point[];
    });
    return true;
  }
  return false;
}

/**
 * Go's `refineSelectedRoutes`: the optional route refinements of the selected layout, kept
 * only when no crossing, obstruction or text occlusion gets worse. Each refinement installs a
 * new array when it changes a route, so the old arrays restore the layout after a failed or
 * rejected attempt.
 */
export function refineSelectedRoutes(g: Graph): void {
  // Go decides these before it defers the restore, so they are outside the error boundary.
  const hierarchy = g.nodes.some((n) => n.hierarchy !== undefined);
  const pair = canRefineLabeledLanes(g);
  const original = g.edges.map((e) => e.points);
  const restore = () => {
    g.edges.forEach((e, i) => {
      e.points = original[i] as Point[];
    });
  };
  let accepted = false;
  try {
    accepted = refine(g, hierarchy, pair, original, restore);
  } catch (error) {
    if (!isAttemptFailure(error)) {
      restore();
      throw error;
    }
  }
  if (!accepted) restore();
}
