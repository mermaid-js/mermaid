// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/atomicity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/atomicity_test.go (d2 411e9ce52).
//
// Go makes these operations fail part way by cancelling their context, which the port does not
// have. Here the same moment is caught by a property hook on a node (its `hierarchy`,
// `topLeft` or `graph`), which throws once the state Go's context watched for appears; the
// assertions are Go's. Go's panic variant throws a sentinel that is not an `Error`. Go calls the
// unexported `(Placement).place` for the external-owner tests; `placeHierarchies` runs it inside
// its own rollback, which those tests do not reach (both nodes share the hierarchy, so no near is
// detached).

import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Hierarchy } from '../layoutgraph/hierarchy.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { addNear, newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { assign } from './discovery.ts';
import { candidates } from './eligibility.ts';
import { place, placeHierarchies } from './placement.ts';
import { newHierarchyWithLevels } from './testing/discovery-graphs.ts';

/** Go's `hierarchyComponent`: a placed chain of three. */
function hierarchyComponent(g: Graph, base: number): Node[] {
  const nodes = [0, 1, 2].map((i) => newNode(base + i, 20, 20));
  nodes.forEach((node, i) => {
    node.topLeft = newPoint(base * 10 + i * 30, base);
    addNewNodeToContainer(g, undefined, node);
  });
  for (let i = 1; i < nodes.length; i++) {
    connect(g, nodes[i - 1] as Node, nodes[i] as Node).targetArrowhead = TRIANGLE_ARROWHEAD;
  }
  return nodes;
}

/** Replaces `node[key]` with an accessor that calls `onSet` after each write. */
function hook<K extends keyof Node>(node: Node, key: K, onSet: (value: Node[K]) => void): void {
  let current = node[key];
  Object.defineProperty(node, key, {
    configurable: true,
    enumerable: true,
    get: () => current,
    set: (value: Node[K]) => {
      current = value;
      onSet(value);
    },
  });
}

const allHierarchy = (nodes: readonly Node[], assigned: boolean): boolean =>
  nodes.every((node) => (node.hierarchy !== undefined) === assigned);

class Cancelled extends Error {}

describe('hierarchy atomicity', () => {
  it('TestAssignNodeHierarchyLateCancellationRollsBackAllComponents', () => {
    const g = newGraph();
    g.isRootHierarchy = true;
    const components = [hierarchyComponent(g, 10), hierarchyComponent(g, 20)] as const;
    const graphRefs = new Map(g.nodes.map((node) => [node, node.graph]));
    const adjacency = new Map(g.nodes.map((node) => [node, [...node.edges]]));
    const endpoints = new Map(g.edges.map((edge) => [edge, [edge.from, edge.to]]));
    let fired = false;
    const check = (): void => {
      const [a, b] = components;
      const one =
        (allHierarchy(a, true) && allHierarchy(b, false)) ||
        (allHierarchy(b, true) && allHierarchy(a, false));
      if (one && !fired) {
        fired = true;
        throw new Cancelled('canceled');
      }
    };
    for (const node of g.nodes)
      hook(node, 'hierarchy', (value: Hierarchy | undefined) => {
        if (value !== undefined) check();
      });
    expect(() => assign(newRunContext('test'), g, undefined, candidates(g))).toThrow(Cancelled);
    for (const node of g.nodes) {
      expect(node.hierarchy, `node ${node.id}`).toBeUndefined();
      expect(node.graph).toBe(graphRefs.get(node));
      expect(node.edges).toEqual(adjacency.get(node));
    }
    for (const edge of g.edges) expect([edge.from, edge.to]).toEqual(endpoints.get(edge));
  });

  it('TestPlaceHierarchiesLateCancellationRollsBackGeometryRoutesAndTopology', () => {
    const g = newGraph();
    g.isRootHierarchy = true;
    hierarchyComponent(g, 10);
    hierarchyComponent(g, 20);
    const ctx = newRunContext('test');
    assign(ctx, g, undefined, candidates(g));
    const positions = new Map(g.nodes.map((node) => [node, { ...(node.topLeft as Point) }]));
    const pointers = new Map(g.nodes.map((node) => [node, node.topLeft]));
    const graphRefs = new Map(g.nodes.map((node) => [node, node.graph]));
    const routes = new Map<Edge, { array: Point[]; points: Point[]; values: Point[] }>();
    for (const edge of g.edges) {
      edge.points = [{ ...(edge.from.topLeft as Point) }, { ...(edge.to.topLeft as Point) }];
      routes.set(edge, {
        array: edge.points,
        points: [...edge.points],
        values: edge.points.map((p) => ({ ...p })),
      });
    }
    let fired = false;
    for (const node of g.nodes) {
      hook(node, 'topLeft', (value) => {
        const before = positions.get(node) as Point;
        if (fired || value === undefined || (value.x === before.x && value.y === before.y)) return;
        fired = true;
        throw new Cancelled('canceled');
      });
    }
    expect(() => place(ctx, g, undefined, new GoRand(1))).toThrow(Cancelled);
    for (const node of g.nodes) {
      expect(node.topLeft, `node ${node.id}`).toBe(pointers.get(node));
      expect({ ...(node.topLeft as Point) }).toEqual(positions.get(node));
      expect(node.graph).toBe(graphRefs.get(node));
    }
    for (const edge of g.edges) {
      const route = routes.get(edge);
      expect(edge.points, `edge ${edge.id} route`).toBe(route?.array);
      expect(edge.points).toEqual(route?.points);
      edge.points.forEach((point, i) => {
        expect(point).toBe(route?.points[i]);
        expect({ ...point }).toEqual(route?.values[i]);
      });
    }
  });
});

/** Go's `newHierarchyExternalNearOwnerFixture`. */
function externalNearOwnerFixture(withHierarchy: boolean) {
  const graph = newGraph();
  const local = newNode(1, 10, 10);
  addNewNodeToContainer(graph, undefined, local);
  const externalOwner = newGraph();
  const external = newNode(2, 10, 10);
  addNewNodeToContainer(externalOwner, undefined, external);
  addNear(local, external);
  if (withHierarchy) {
    local.hierarchy = newHierarchyWithLevels(
      new Map([
        [local, 0],
        [external, 0],
      ])
    );
    external.hierarchy = local.hierarchy;
  }
  return { graph, local, externalOwner, external };
}

/**
 * Throws `failure` at the first write of `local.topLeft` after the split pointed `external`
 * at another graph, as Go's fixture fails the hierarchy work after the redirect.
 */
function failAfterRedirect(local: Node, external: Node, externalOwner: Graph, failure: unknown) {
  const seen = { redirect: false };
  hook(external, 'graph', (value) => {
    if (value !== externalOwner) seen.redirect = true;
  });
  hook(local, 'topLeft', () => {
    if (seen.redirect && external.graph !== externalOwner) throw failure;
  });
  return seen;
}

describe('hierarchy near owners', () => {
  it('TestPlaceHierarchiesRestoresExternalNearOwnerOnSuccess', () => {
    const { graph, local, externalOwner, external } = externalNearOwnerFixture(false);
    place(newRunContext('test'), graph, undefined, new GoRand(1));
    expect(local.graph).toBe(graph);
    expect(external.graph).toBe(externalOwner);
  });

  for (const [name, failure] of [
    ['TestPlaceHierarchyComponentRestoresExternalNearOwnerOnError', new Cancelled('canceled')],
    ['TestPlaceHierarchyComponentRestoresExternalNearOwnerOnPanic', { sentinel: true }],
  ] as const) {
    it(name, () => {
      const { graph, local, externalOwner, external } = externalNearOwnerFixture(true);
      const seen = failAfterRedirect(local, external, externalOwner, failure);
      const p = { random: new GoRand(1), compactSpacing: false, clearLoopRanks: false };
      let caught: unknown;
      try {
        placeHierarchies(p, newRunContext('test'), graph, undefined);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBe(failure);
      expect(seen.redirect, 'the fixture saw the temporary owner').toBe(true);
      expect(local.graph).toBe(graph);
      expect(external.graph).toBe(externalOwner);
    });
  }
});
