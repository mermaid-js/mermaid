// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/quality/scoring_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/quality/scoring_test.go (d2 411e9ce52).
// Not ported:
// - `TestEvaluateCanceledBeforeWork` and `TestScoreExistingLabelPlacementsCanceledBeforeWork`
//   cancel a context, which the port does not have.
// - `TestEvaluateWorkLimitCoversLayoutCorpus` reads TALA's testdata. The conformance package
//   covers it: it checks the penalty and the area of every golden.
// Go returns the units of a rejected pass beside its error; the port reads them from the error
// with `unitsOfFailure`. The last case is the port's own: `inspectWithLimit` puts its units on
// its error in the same way.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { positionFromString, UNSET } from '../label/position.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import {
  addNewNodeToContainer,
  addNodeUnchecked,
  connect,
  newGraph,
} from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_NODES, WorkGuard, WorkLimitError } from '../limits/work.ts';
import { countNonSharedCrossings } from './crossings.ts';
import { MAX_EVALUATION_WORK_UNITS } from './evaluation-guard.ts';
import { inspectWithLimit } from './inspection.ts';
import { evaluateWithArea, evaluateWithAreaLimit } from './scoring.ts';
import { unitsOfFailure } from './units.ts';

const P = newPoint;
const WORK_LIMIT_MESSAGE = 'TALA Evaluate work exceeds limit';

function placed(g: Graph, id: number, x: number, y: number, w: number, h: number): Node {
  const node = newNode(id, w, h);
  addNodeUnchecked(g, node);
  node.topLeft = P(x, y);
  return node;
}

function label(text: string, width: number, height: number, position = ''): Label {
  return {
    text,
    width,
    height,
    position: position === '' ? UNSET : positionFromString(position),
    positionFixed: false,
  };
}

/** The error `run` throws, which must be a work limit of the evaluation. */
function workLimitFailure(run: () => unknown): WorkLimitError {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(WorkLimitError);
    expect((error as Error).message).toContain(WORK_LIMIT_MESSAGE);
    return error as WorkLimitError;
  }
  throw new Error('the evaluation did not reach its work limit');
}

/** Go's exact-limit checks: the measured units are enough, and one unit less is rejected there. */
function expectExactWorkLimit(graph: Graph, floor: number): void {
  const [wantScore, wantArea, required] = evaluateWithAreaLimit(graph, MAX_EVALUATION_WORK_UNITS);
  expect(required).toBeGreaterThanOrEqual(floor);
  expect(evaluateWithAreaLimit(graph, required)).toStrictEqual([wantScore, wantArea, required]);
  const failure = workLimitFailure(() => evaluateWithAreaLimit(graph, required - 1));
  expect(unitsOfFailure(failure)).toBe(required);
}

function crossingRoutesGraph(): Graph {
  const graph = newGraph();
  const nodes = [0, 1, 2, 3].map((index) => placed(graph, index + 1, index * 40, 0, 20, 20));
  const first = connect(graph, nodes[0] as Node, nodes[2] as Node);
  first.points = [P(0, 0), P(100, 100)];
  const second = connect(graph, nodes[1] as Node, nodes[3] as Node);
  second.points = [P(0, 100), P(100, 0)];
  return graph;
}

function scoringKernelsGraph(): Graph {
  const graph = newGraph();
  const container = newNode(1, 240, 180);
  container.topLeft = P(-40, -40);
  addNewNodeToContainer(graph, undefined, container);
  const a = newNode(2, 40, 40);
  a.topLeft = P(0, 0);
  a.label = label('A', 20, 12, 'OUTSIDE_TOP_CENTER');
  const b = newNode(3, 40, 40);
  b.topLeft = P(120, 80);
  b.label = label('B', 20, 12, 'INSIDE_MIDDLE_CENTER');
  addNewNodeToContainer(graph, container, a);
  addNewNodeToContainer(graph, container, b);

  const first = connect(graph, a, b);
  first.points = [P(20, 20), P(70, 20), P(140, 100)];
  first.label = label('first', 28, 12, 'INSIDE_MIDDLE_CENTER');
  first.labelPercentage = 0.5;
  first.sourceArrowheadLabel = label('source', 32, 12);
  const second = connect(graph, a, b);
  second.points = [P(20, 20), P(70, 20), P(140, 60)];
  second.label = label('second', 36, 12, 'INSIDE_MIDDLE_CENTER');
  second.labelPercentage = 0.5;
  return graph;
}

describe('evaluateWithArea', () => {
  it('keeps the area as a separate tie-breaker (TestEvaluateKeepsAreaAsSeparateTieBreaker)', () => {
    const makeGraph = (width: number): Graph => {
      const graph = newGraph();
      placed(graph, 1, 0, 0, width, 1);
      return graph;
    };
    const [score99, area99] = evaluateWithArea(makeGraph(99));
    const [score100, area100] = evaluateWithArea(makeGraph(100));
    expect(score99).toBe(score100);
    expect(area99).toBe(99);
    expect(area100).toBe(100);
  });

  describe('TestEvaluateWithAreaPreservesLargeFractionalArea', () => {
    it.each([
      ['fractional', 12.5, 3.25],
      ['large', 1_000_000_000, 1_000_000_000],
    ] as const)('%s', (name, width, height) => {
      const graph = newGraph();
      placed(graph, 1, 0.25, 0.5, width, height);
      const [, area] = evaluateWithArea(graph);
      expect(area).toBe(width * height);
      if (name === 'large') expect(area).toBeGreaterThan(2 ** 31 - 1);
    });
  });

  it('checks the engine limits first (TestEvaluatePreflightsEngineResources)', () => {
    const graph = newGraph();
    for (let i = 0; i < MAX_ENGINE_NODES + 1; i++) {
      const node = newNode(i + 1, 1, 1);
      node.topLeft = P(i, 0);
      graph.nodes.push(node);
    }
    expect(() => evaluateWithArea(graph)).toThrow(
      /TALA engine unique node count exceeds limit 10000/
    );
  });
});

describe('countNonSharedCrossings', () => {
  it('counts one crossing of two routes (TestNonSharedCrossingCountUsesFixedWidthAccumulator)', () => {
    const route = (from: readonly [number, number], to: readonly [number, number]): Edge => {
      const edge = newEdge(newNode(1, 1, 1), newNode(2, 1, 1));
      edge.points = [P(...from), P(...to)];
      return edge;
    };
    const edges = [route([0, 0], [10, 10]), route([0, 10], [10, 0])];
    expect(countNonSharedCrossings(edges, new WorkGuard('Evaluate', 100))).toBe(1);
  });
});

describe('evaluateWithAreaLimit', () => {
  describe('TestEvaluateWorkLimitChargesEdgesWithoutCompleteRoutes', () => {
    it.each([0, 1])('%d route points', (routePoints) => {
      const graph = newGraph();
      const from = placed(graph, 1, 0, 0, 10, 10);
      const to = placed(graph, 2, 20, 0, 10, 10);
      for (let i = 0; i < 1_000; i++) {
        const edge = connect(graph, from, to);
        if (routePoints === 1) edge.points = [P(10, 5)];
      }
      const limit = 1_500;
      const failure = workLimitFailure(() => evaluateWithAreaLimit(graph, limit));
      expect(unitsOfFailure(failure)).toBe(limit + 1);
    });
  });

  it('has an exact limit (TestEvaluateWorkLimitIsExact)', () => {
    expectExactWorkLimit(crossingRoutesGraph(), 2);
  });

  it('charges labels, crossings, ancestry and shared segments (TestEvaluateWorkLimitCoversScoringKernels)', () => {
    expectExactWorkLimit(scoringKernelsGraph(), 100);
  });
});

describe('unitsOfFailure', () => {
  it('reads the units of a rejected inspection from its error', () => {
    const graph = scoringKernelsGraph();
    const [, required] = inspectWithLimit(graph, MAX_EVALUATION_WORK_UNITS);
    expect(required).toBeGreaterThan(1);
    let failure: unknown;
    try {
      inspectWithLimit(graph, required - 1);
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(WorkLimitError);
    expect(unitsOfFailure(failure)).toBe(required);
    expect(unitsOfFailure(new Error('not from a guarded pass'))).toBe(0);
  });
});
