// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/kernel_test_helpers_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/kernel_test_helpers_test.go and
// ovg_assertions_test.go (d2 411e9ce52): what the routing specs share. Only specs import it.

import { newPoint } from '../geo/point.ts';
import { addNodeUnchecked } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { OVG } from './ovg.ts';
import type { OVGNode } from './ovg-node.ts';
import { defaultOVGBuildLimits, OVGBuildGuard } from './ovg-resource.ts';
import type { WorkBudget } from './work.ts';

/** Go's `newBackgroundOVGBuildGuardForTest`: a guard with the default limits. */
export function newTestGuard(): OVGBuildGuard {
  return new OVGBuildGuard(defaultOVGBuildLimits());
}

/** Go's `newHierarchyWithLevels`. */
export function hierarchyWithLevels(levels: Iterable<[Node, number]>): Hierarchy {
  const hierarchy = newHierarchy();
  hierarchy.levels = new Map(levels);
  return hierarchy;
}

/** A placed node added to `graph`, as the Go tests make them (`AddNode` and a `TopLeft`). */
export function placedNode(
  graph: Graph | undefined,
  id: number,
  size: [number, number],
  at: [number, number],
  shape?: string
): Node {
  const node = newNode(id, size[0], size[1]);
  node.topLeft = newPoint(at[0], at[1]);
  if (shape !== undefined) setShape(node, shape);
  if (graph !== undefined) addNodeUnchecked(graph, node);
  return node;
}

/** Go's `(*Point).FormattedCoordinates`: the point at whole units, truncated. */
function formatted(node: OVGNode): string {
  return `${Math.trunc(node.point.x)},${Math.trunc(node.point.y)}`;
}

/**
 * Go's `(*OVG).Equals` (ovg_assertions_test.go): the same number of nodes and edges, the same
 * points and the same edges in either direction, at whole units.
 */
export function ovgEquals(g: OVG, other: OVG): boolean {
  if (g.nodes.length !== other.nodes.length || g.edges.length !== other.edges.length) {
    return false;
  }
  const points = new Set(g.nodes.map(formatted));
  for (const node of other.nodes) points.delete(formatted(node));
  if (points.size > 0) return false;
  const edges = new Set(g.edges.map((e) => `${formatted(e.from)}:${formatted(e.to)}`));
  for (const e of other.edges) {
    edges.delete(`${formatted(e.from)}:${formatted(e.to)}`);
    edges.delete(`${formatted(e.to)}:${formatted(e.from)}`);
  }
  return edges.size === 0;
}

/**
 * A budget that charges as Go's `routeWorkGuard` does (route_stage_guard.go): `add` refuses a
 * batch that does not fit and leaves `used` as it was, with a location of the spec's choice.
 * The guards themselves are `RouteWorkGuard` and `RouteSearchWorkGuard` (#1475).
 */
export class TestBudget implements WorkBudget {
  used = 0;

  constructor(
    readonly limit: number,
    private readonly location = 'EdgeRouting'
  ) {}

  step(): void {
    this.add(1);
  }

  add(units: number): void {
    if (this.used > this.limit || units > this.limit - this.used) {
      throw new Error(`TALA ${this.location} work exceeds limit ${this.limit}`);
    }
    this.used += units;
  }

  remaining(): number {
    return Math.max(0, this.limit - this.used);
  }
}
