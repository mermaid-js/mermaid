// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout (d2 411e9ce52), the tests of the EdgeRouting stage that
// are not about a context: internal/routing/edge_routing_stage_resource_test.go
// (`TestEdgeRoutingSplitConsumesStageAggregate`, `TestEdgeRoutingSplitChargesEveryTopLevelNodeScan`)
// and the rollback of internal/engine/edge_routing_stage_atomicity_test.go, whose cancellation
// and panic probes are a work limit here: the stage's only way to stop. The engine's tests of
// the stage are in engine/stages/edge-routing.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { splitSubgraphsTracked } from '../layoutgraph/subgraph-split.ts';
import { routeGraph, routeGraphWithWorkLimit } from './graph-stage.ts';
import type { OVG } from './ovg.ts';
import { RouteStageWorkLimitError, RouteWorkGuard } from './route-stage-guard.ts';

function add(g: Graph, id: number, x: number, y: number): Node {
  const node = newNode(id, 10, 10);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
  return node;
}

const SPLIT = { includeContainers: true, includeNears: true, traverseTrees: false };

/** Go's `edgeRoutingStageMutationGraph`. */
function mutationGraph(): { g: Graph; edge: Edge } {
  const g = newGraph();
  const edge = connect(g, add(g, 1, 0, 0), add(g, 2, 100, 0));
  g.cellSize = 17;
  return { g, edge };
}

describe('the split of the EdgeRouting stage', () => {
  it("charges the stage's budget and restores owners on a failure (TestEdgeRoutingSplitConsumesStageAggregate)", () => {
    const g = newGraph();
    const node = add(g, 1, 0, 0);
    const external = newNode(2, 10, 10);
    external.topLeft = newPoint(100, 0);
    node.nears.add(external);
    const guard = new RouteWorkGuard('EdgeRouting', 1);
    expect(() => splitSubgraphsTracked(g, SPLIT, guard)).toThrow(RouteStageWorkLimitError);
    expect(external.graph).toBeUndefined();
  });

  it('charges every scan of a top-level node (TestEdgeRoutingSplitChargesEveryTopLevelNodeScan)', () => {
    const g = newGraph();
    add(g, 1, 0, 0);
    const guard = new RouteWorkGuard('EdgeRouting', Number.MAX_SAFE_INTEGER);
    splitSubgraphsTracked(g, SPLIT, guard);
    // One node is charged by the ownership capture, the fixed-node discovery, the outer
    // discovery, the reachability dequeue, the container membership and the assignment.
    expect(guard.used).toBe(6);
  });
});

describe('routeGraph', () => {
  it('routes every subgraph, tells its observers, and gives the nodes their graph back', () => {
    const g = newGraph();
    const first = connect(g, add(g, 1, 0, 0), add(g, 2, 100, 0));
    const second = connect(g, add(g, 3, 0, 300), add(g, 4, 100, 300));
    add(g, 5, 300, 0);
    const ovgs: OVG[] = [];
    let completed = 0;
    const complete = routeGraph(g, {
      forceReroute: false,
      routesPreviouslyCompleted: false,
      observer: (ovg) => {
        ovgs.push(ovg);
      },
      completionObserver: () => {
        completed++;
      },
    });
    expect(complete).toBe(true);
    expect(completed).toBe(1);
    // One OVG for each subgraph with edges; the lone node's subgraph is not routed.
    expect(ovgs).toHaveLength(2);
    expect(first.points).toEqual([newPoint(10, 5), newPoint(100, 5)]);
    expect(second.points).toEqual([newPoint(10, 305), newPoint(100, 305)]);
    for (const node of g.nodes) expect(node.graph).toBe(g);
  });

  it('routes round a node of another subgraph (the nearby nodes)', () => {
    const g = newGraph();
    const edge = connect(g, add(g, 1, 0, 0), add(g, 2, 200, 0));
    const blocker = add(g, 3, 100, 0);
    routeGraph(g, { forceReroute: false, routesPreviouslyCompleted: false });
    expect(edge.points.length).toBeGreaterThan(2);
    expect(blocker.graph).toBe(g);
  });

  it('does nothing on a graph without edges and keeps the flag', () => {
    const g = newGraph();
    add(g, 1, 0, 0);
    for (const previously of [false, true]) {
      expect(routeGraph(g, { forceReroute: false, routesPreviouslyCompleted: previously })).toBe(
        previously
      );
    }
  });

  it('restores routes, owners, the cell size and the flag when the stage runs out of work', () => {
    const { g, edge } = mutationGraph();
    const options = { forceReroute: false, routesPreviouslyCompleted: false };
    // Every budget up to the first that is enough fails, wherever in the stage it ends.
    let enough = 0;
    for (let limit = 1; enough === 0; limit *= 2) {
      const trial = mutationGraph();
      try {
        routeGraphWithWorkLimit(trial.g, options, limit);
        enough = limit;
        expect(trial.edge.points).toHaveLength(2);
      } catch (error) {
        expect(error).toBeInstanceOf(RouteStageWorkLimitError);
        expect(trial.edge.points).toEqual([]);
        expect(trial.g.cellSize).toBe(17);
        for (const node of trial.g.nodes) expect(node.graph).toBe(trial.g);
      }
    }
    expect(enough).toBeGreaterThan(1);
    // Late failures too: the observer runs after the subgraph's routes are set.
    let observed: number | undefined;
    const points = edge.points;
    expect(() =>
      routeGraph(g, {
        forceReroute: false,
        routesPreviouslyCompleted: false,
        observer: () => {
          observed = edge.points.length;
          throw new RouteStageWorkLimitError('EdgeRouting', 0);
        },
      })
    ).toThrow(RouteStageWorkLimitError);
    expect(observed).toBe(2);
    expect(edge.points).toBe(points);
    expect(edge.points).toEqual([]);
    expect(g.cellSize).toBe(17);
    for (const node of g.nodes) expect(node.graph).toBe(g);
  });
});
