// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/post_route_atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/post_route_atomicity_test.go
// (d2 411e9ce52): `exactRouteTestSnapshot` (`captureExactRouteTest` and `changed`; Go's
// `assertRestored` is `expect(routeChanged(snapshot)).toBe(false)`), for the specs of the
// post-processing stages of coordinator.go (#1477).
// Go's tests watch a stage through its context, which every guard step polls; here a
// `ProbeGuard` runs a probe after every charge instead. Only specs import this file.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { RouteWorkGuard } from './route-stage-guard.ts';

/** Go's `exactRouteTestSnapshot`: the route array, its point objects and their values. */
export interface ExactRouteSnapshot {
  readonly edge: Edge;
  readonly route: Point[];
  readonly points: Point[];
  readonly values: { x: number; y: number }[];
}

/** Go's `captureExactRouteTest`. */
export function captureExactRoute(edge: Edge): ExactRouteSnapshot {
  return {
    edge,
    route: edge.points,
    points: [...edge.points],
    values: edge.points.map((p) => ({ x: p.x, y: p.y })),
  };
}

/** Go's `changed`: another array, other point objects or other values. */
export function routeChanged(snapshot: ExactRouteSnapshot): boolean {
  const points = snapshot.edge.points;
  if (points !== snapshot.route || points.length !== snapshot.points.length) return true;
  return points.some((point, index) => {
    const value = snapshot.values[index];
    return point !== snapshot.points[index] || point.x !== value?.x || point.y !== value.y;
  });
}

/** A stage guard that runs `probe` after each charge, where Go's guard polls the context. */
export class ProbeGuard extends RouteWorkGuard {
  constructor(
    location: string,
    private readonly probe: () => void
  ) {
    super(location, Number.MAX_SAFE_INTEGER);
  }

  override add(units: number): void {
    super.add(units);
    this.probe();
  }
}

/** The thrown value of a probe, which the stage must rethrow unchanged (Go's panic value). */
export class ProbeError extends Error {}
