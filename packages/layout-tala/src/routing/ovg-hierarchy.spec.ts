// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/routing/ovg_scopes_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/routing/ovg_scopes_test.go (d2 411e9ce52):
// `TestHierarchyRoutingLanes`, `TestHierarchyLanesUseOuterRankDirection` and
// `TestOVGCandidateBudgetDoesNotSelectDifferentRoutes`.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { Orientation } from '../geo/orientation.ts';
import { isHorizontal } from '../geo/orientation-methods.ts';
import {
  addNewNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { newNode, setNodeNumColumns, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { buildOVGFromGraphWithGuard } from './ovg-build.ts';
import { newOVGForHierarchy, routingHierarchies } from './ovg-hierarchy.ts';
import { defaultOVGBuildLimits, OVGBuildGuard, OVGResourceLimitError } from './ovg-resource.ts';
import { newTestGuard, placedNode } from './spec-helpers.ts';
import { passesThrough } from '../layoutgraph/node-geometry.ts';
import { search } from './ovg-edge-router-search.ts';
import { newSharingOVGEdgeRouter } from './ovg-edge-router.ts';
import { MAX_ROUTE_SEARCH_WORK_UNITS, RouteSearchWorkGuard } from './route-search-guard.ts';

describe('routing hierarchies', () => {
  it('keeps compact lanes and gives wide ones local lanes per container', () => {
    const g = newGraph();
    const h = newHierarchy();
    const node = (id: number, parent: Node | undefined, level: number) => {
      const n = placedNode(g, id, [40, 40], [0, 0]);
      n.container = parent;
      n.hierarchy = h;
      h.levels.set(n, level);
      return n;
    };
    const left = node(1, undefined, 0);
    const right = node(2, undefined, 2);
    const a = node(3, left, 1);
    const b = node(4, left, 4);
    const c = node(5, right, 1);
    const d = node(6, right, 4);
    connect(g, a, b);
    connect(g, b, c);
    let scopes = routingHierarchies(g, newTestGuard());
    for (const n of g.nodes) expect(scopes.get(n)).toBe(h);
    // Spread out far enough that the whole grid is too dear: only the siblings linked inside
    // their container share lanes.
    d.topLeft = newPoint(50_000, 50_000);
    scopes = routingHierarchies(g, newTestGuard());
    expect(scopes.get(a)).toBeDefined();
    expect(scopes.get(a)).toBe(scopes.get(b));
    for (const n of [c, d, left, right]) expect(scopes.get(n)).toBeUndefined();
    connect(g, c, d);
    scopes = routingHierarchies(g, newTestGuard());
    expect(scopes.get(a)).toBeDefined();
    expect(scopes.get(c)).toBeDefined();
    expect(scopes.get(a)).toBe(scopes.get(b));
    expect(scopes.get(c)).toBe(scopes.get(d));
    expect(scopes.get(a)).not.toBe(scopes.get(c));
    for (const n of g.nodes) n.container = undefined;
    scopes = routingHierarchies(g, newTestGuard());
    for (const n of g.nodes) expect(scopes.get(n)).toBe(h);
  });

  it.each([Orientation.Right, Orientation.Left, Orientation.Top, Orientation.Bottom])(
    'lays lanes along the outer rank direction (%i)',
    (flow) => {
      const g = newGraph();
      g.directions.set(undefined, flow);
      const h = newHierarchy();
      const add = (
        id: number,
        parent: Node | undefined,
        level: number,
        at: [number, number],
        size: number
      ) => {
        const n = newNode(id, size, size);
        n.topLeft = newPoint(at[0], at[1]);
        addNewNodeToContainer(g, parent, n);
        h.levels.set(n, level);
        n.hierarchy = h;
        return n;
      };
      let [startX, startY, boxX, boxY] = [0, 0, 0, 238];
      if (isHorizontal(flow)) [boxX, boxY] = [boxY, boxX];
      if (flow === Orientation.Left || flow === Orientation.Top) {
        [startX, boxX] = [boxX, startX];
        [startY, boxY] = [boxY, startY];
      }
      const start = add(2, undefined, 0, [startX, startY], 40);
      const block = add(3, undefined, 1, [boxX, boxY], 40);
      // The descendant sorts before both rank nodes; a nested table must not turn vertical
      // ranks horizontal.
      const child = add(1, block, 1, [boxX + 10, boxY + 10], 20);
      if (!isHorizontal(flow)) {
        setShape(child, 'Table');
        setNodeNumColumns(child, 1);
      }
      connect(g, start, child);
      const ovg = newOVGForHierarchy(g, h, newTestGuard());
      // One edge between the ranks: a lane halfway across the gap, in line with the port at
      // the center of the start node's side.
      const want = isHorizontal(flow) ? newPoint(139, 20) : newPoint(20, 139);
      expect(ovg.nodes.some((n) => n.point.x === want.x && n.point.y === want.y)).toBe(true);
    }
  );
});

describe('OVG candidate budget', () => {
  it('builds with exactly the candidates it needs, and fails with one fewer', () => {
    const graph = newGraph();
    const source = placedNode(graph, 1, [40, 40], [0, 0]);
    const target = placedNode(graph, 2, [40, 40], [400, 0]);
    const edge = connect(graph, source, target);
    const obstacle = newNode(3, 80, 140);
    obstacle.topLeft = newPoint(160, -50);
    addNodeUnchecked(graph, obstacle);
    for (let i = 0; i < 16; i++) {
      const node = placedNode(graph, i + 4, [40, 40], [550 + i * 90, 250 + i * 100]);
      connect(graph, target, node);
    }
    const guard = new OVGBuildGuard(defaultOVGBuildLimits());
    const ovg = buildOVGFromGraphWithGuard(graph, [], guard);
    const tight = buildOVGFromGraphWithGuard(
      graph,
      [],
      new OVGBuildGuard({ ...defaultOVGBuildLimits(), intersectionCandidates: guard.candidates })
    );
    expect(tight.nodes.map((n) => n.point)).toEqual(ovg.nodes.map((n) => n.point));
    // Go's route half: the search detours round the obstacle, and the tight budget finds the
    // same route.
    const searched = (o: typeof ovg) =>
      search(
        newSharingOVGEdgeRouter(
          new RouteSearchWorkGuard('Default', MAX_ROUTE_SEARCH_WORK_UNITS),
          o,
          graph,
          [],
          [],
          undefined
        ),
        edge
      ).nodes;
    const nodes = searched(ovg);
    expect(nodes.length).toBeGreaterThanOrEqual(4);
    expect(nodes[0]).toBe(ovg.centers.get(source));
    expect(nodes.at(-1)).toBe(ovg.centers.get(target));
    for (let i = 1; i < nodes.length; i++) {
      expect(passesThrough(obstacle, nodes[i - 1]?.point, nodes[i]?.point)).toBe(false);
    }
    expect(searched(tight).map((n) => n.point)).toStrictEqual(nodes.map((n) => n.point));
    expect(() =>
      buildOVGFromGraphWithGuard(
        graph,
        [],
        new OVGBuildGuard({
          ...defaultOVGBuildLimits(),
          intersectionCandidates: guard.candidates - 1,
        })
      )
    ).toThrow(OVGResourceLimitError);
  });
});
