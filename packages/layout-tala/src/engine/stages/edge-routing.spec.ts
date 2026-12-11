// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline_correctness_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/engine/pipeline_correctness_test.go
// (d2 411e9ce52), the tests of the EdgeRouting stage that are not about a context or routing
// snapshots: `TestEdgeRoutingStageRejectsPartiallyRoutedGraph`,
// `TestEdgeRoutingStageValidatesEveryExistingRoute`,
// `TestEdgeRoutingStageSkipsOnlyWhenEveryEdgeIsRouted`,
// `TestEdgeRoutingStageValidatesCompleteExistingRouteGeometry` (without its capacity case: an
// array has no spare capacity), and the completion flag of
// edge_routing_stage_atomicity_test.go. The stage's rollback is in routing/graph-stage.spec.ts.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../../geo/point.ts';
import { OUTSIDE_BOTTOM_CENTER, UNLOCKED_TOP } from '../../label/edge-positions.ts';
import type { Edge } from '../../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../../layoutgraph/graph.ts';
import type { Graph } from '../../layoutgraph/graph.ts';
import {
  graphCrossingCost,
  restoreRoutingCosts,
  storeEdgeLengthCost,
} from '../../layoutgraph/graph-costs.ts';
import { newNode } from '../../layoutgraph/node.ts';
import type { Node } from '../../layoutgraph/node.ts';
import { newRunContext } from '../../layoutgraph/run-context.ts';
import { routeGraph } from '../../routing/graph-stage.ts';
import { newPipeline } from '../pipeline.ts';
import type { Pipeline } from '../pipeline.ts';
import { edgeRouting } from './edge-routing.ts';

function add(g: Graph, id: number, x: number, y: number): Node {
  const node = newNode(id, 10, 10);
  node.topLeft = newPoint(x, y);
  addNewNodeToContainer(g, undefined, node);
  return node;
}

function runStage(pipeline: Pipeline): void {
  edgeRouting(pipeline, newRunContext('AutolayoutTransactions'));
}

/** Go's `edgeRoutingStageMutationGraph`. */
function mutationGraph(): { g: Graph; edge: Edge } {
  const g = newGraph();
  const edge = connect(g, add(g, 1, 0, 0), add(g, 2, 100, 0));
  g.cellSize = 17;
  return { g, edge };
}

describe('the EdgeRouting stage', () => {
  it('refuses a graph that is routed in part (TestEdgeRoutingStageRejectsPartiallyRoutedGraph)', () => {
    const g = newGraph();
    const a = add(g, 1, 0, 0);
    const b = add(g, 2, 100, 0);
    const c = add(g, 3, 200, 0);
    connect(g, a, b).points = [newPoint(10, 5), newPoint(100, 5)];
    connect(g, b, c);
    const pipeline = newPipeline(g, 1);
    pipeline.edgeRoutingComplete = true;
    expect(() => runStage(pipeline)).toThrow('partially routed');
  });

  it('refuses a route of one point (TestEdgeRoutingStageValidatesEveryExistingRoute)', () => {
    const g = newGraph();
    connect(g, add(g, 1, 0, 0), add(g, 2, 100, 0)).points = [newPoint(10, 5)];
    const pipeline = newPipeline(g, 1);
    pipeline.edgeRoutingComplete = true;
    expect(() => runStage(pipeline)).toThrow('incomplete route');
  });

  it('keeps complete routes after the first pass (TestEdgeRoutingStageSkipsOnlyWhenEveryEdgeIsRouted)', () => {
    const g = newGraph();
    const a = add(g, 1, 0, 0);
    const b = add(g, 2, 100, 0);
    const c = add(g, 3, 200, 0);
    const first = connect(g, a, b);
    first.points = [newPoint(10, 5), newPoint(20, 5)];
    first.label = {
      text: 'first',
      position: UNLOCKED_TOP,
      width: 20,
      height: 10,
      positionFixed: false,
    };
    first.labelPercentage = 0.1;
    first.isCurve = true;
    const second = connect(g, b, c);
    second.points = [newPoint(30, 5), newPoint(40, 5)];
    second.label = {
      text: 'second',
      position: OUTSIDE_BOTTOM_CENTER,
      width: 30,
      height: 10,
      positionFixed: false,
    };
    second.labelPercentage = 0.9;
    second.isCurve = true;
    restoreRoutingCosts(g, { crossing: 11, turn: 13, nonCenterPort: 17 });
    storeEdgeLengthCost(g, 19n, 23);
    const want = [first, second].map((edge) => ({
      edge,
      points: [...edge.points],
      position: edge.label?.position,
      percentage: edge.labelPercentage,
    }));

    const pipeline = newPipeline(g, 1);
    pipeline.edgeRoutingComplete = true;
    let completed = 0;
    const complete = routeGraph(g, {
      forceReroute: false,
      routesPreviouslyCompleted: true,
      completionObserver: () => {
        completed++;
      },
    });
    expect(complete).toBe(true);
    expect(completed).toBe(1);
    runStage(pipeline);
    expect(pipeline.edgeRoutingComplete).toBe(true);
    for (const state of want) {
      expect(state.edge.points).toHaveLength(state.points.length);
      state.edge.points.forEach((point, index) => expect(point).toBe(state.points[index]));
      expect(state.edge.label?.position).toBe(state.position);
      expect(state.edge.labelPercentage).toBe(state.percentage);
      expect(state.edge.isCurve).toBe(true);
    }
    expect(graphCrossingCost(g)).toBe(11);

    // A forced reroute replaces them.
    pipeline.forceReroute = true;
    runStage(pipeline);
    expect(first.points[0]).not.toBe(want[0]?.points[0]);
    expect(first.points).toEqual([newPoint(10, 5), newPoint(100, 5)]);
  });

  it('refuses a route with a point that is not finite (TestEdgeRoutingStageValidatesCompleteExistingRouteGeometry)', () => {
    const { g, edge } = mutationGraph();
    edge.points = [newPoint(Number.NaN, 5), newPoint(100, 5)];
    const pipeline = newPipeline(g, 1);
    expect(() => runStage(pipeline)).toThrow('non-finite route point');
    expect(pipeline.edgeRoutingComplete).toBe(false);
  });

  it('keeps the completion flag when the stage fails (TestEdgeRoutingStageLateCancellationRestoresCompletionFlag)', () => {
    const { g, edge } = mutationGraph();
    edge.points = [newPoint(Number.POSITIVE_INFINITY, 5), newPoint(100, 5)];
    const pipeline = newPipeline(g, 1);
    expect(() => runStage(pipeline)).toThrow(/EdgeRouting edge 0 has a non-finite/);
    expect(pipeline.edgeRoutingComplete).toBe(false);
  });
});
