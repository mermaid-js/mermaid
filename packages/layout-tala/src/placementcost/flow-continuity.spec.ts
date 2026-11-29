// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/flow_continuity_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/flow_continuity_test.go
// (d2 411e9ce52). The allocation count of TestFlowContinuityPreservesBoundedAllocationFreeEvaluation
// has no counterpart; its functional assertions are ported.

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { graphTurnCost } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { flowContinuityCost } from './flow-continuity.ts';
import { appendFlowFixtureEdge, flowFixture } from './testing/flow-continuity.ts';
import { nodeEdgeLength } from './edge-length.ts';
import { newNodeEdgeLengthScorer } from './edge-length-scorer.ts';

const FLOW_SPINE_WEIGHT = 1.0;
const FLOW_BRANCH_WEIGHT = 1.0;

const pt = (x: number, y: number): Point => newPoint(x, y);
const turn = (g: Graph | undefined): number => graphTurnCost(g as Graph);

describe('flow continuity', () => {
  it('recognizes a directed path under rotation', () => {
    for (let rotation = 0; rotation < 4; rotation++) {
      const rotate = (p: Point): Point => {
        let { x, y } = p;
        for (let i = 0; i < rotation; i++) [x, y] = [-y, x];
        return pt(x, y);
      };
      const costs: number[] = [];
      for (const outgoing of [pt(0, 160), pt(160, 0), pt(40, -160)]) {
        const { node: n, s } = flowFixture([rotate(pt(0, -160)), rotate(outgoing)], [true, false]);
        const cost = flowContinuityCost(n, s);
        costs.push(cost);
        for (const e of n.edges) {
          [e.from, e.to] = [e.to, e.from];
          [e.sourceArrowhead, e.targetArrowhead] = [e.targetArrowhead, e.sourceArrowhead];
        }
        expect(Math.abs(flowContinuityCost(n, s) - cost)).toBeLessThanOrEqual(1e-8);
      }
      expect(costs[0]).toBe(0);
      expect(costs[0] as number).toBeLessThan(costs[1] as number);
      expect(costs[1] as number).toBeLessThan(costs[2] as number);
    }
  });

  it('rewards angular room for fan-in and fan-out', () => {
    let crowded = 0;
    let separated = 0;
    for (const inward of [false, true]) {
      const { node: n, s } = flowFixture([pt(0, 160), pt(40, 160)], [inward, inward]);
      const cost = flowContinuityCost(n, s);
      if (crowded !== 0) expect(cost).toBe(crowded);
      crowded = cost;
      (s.aRepl[1] as { topLeft: Point | undefined }).topLeft = pt(140, -20);
      separated = flowContinuityCost(n, s);
    }
    expect(crowded).toBeGreaterThan(0);
    expect(separated).toBe(0);
  });

  it.each([
    'undirected',
    'bidirectional',
    'invisible',
    'table-port',
    'sequence',
    'cluster',
    'abducted',
    'different-container',
  ])('leaves special endpoints (%s) to the existing placement', (name) => {
    const { node: n, s } = flowFixture([pt(0, -160), pt(160, 0)], [true, false]);
    switch (name) {
      case 'undirected':
        for (const e of n.edges) e.targetArrowhead = NO_ARROWHEAD;
        break;
      case 'bidirectional':
        for (const e of n.edges) e.sourceArrowhead = TRIANGLE_ARROWHEAD;
        break;
      case 'invisible':
        (n.edges[0] as { isInvisible: boolean }).isInvisible = true;
        break;
      case 'table-port':
        (n.edges[0] as { fromTableColumnIndex: number | undefined }).fromTableColumnIndex = 1;
        break;
      case 'sequence':
        n.sequence = {
          vessel: n,
          nodes: [],
          graph: undefined,
          edgeAbductions: [],
          container: undefined,
        };
        break;
      case 'cluster':
        n.cluster = {
          vessel: n,
          nodes: [],
          arrangement: '',
          desiredArrangement: '',
          graph: undefined,
          edgeAbductions: [],
          padding: 0,
          fixedSize: false,
          container: undefined,
        };
        break;
      case 'abducted':
        s.nRepl[0] = s.aRepl[0] as typeof n;
        break;
      default:
        (s.aRepl[0] as typeof n).container = newNode(99, 40, 40);
    }
    expect(flowContinuityCost(n, s)).toBe(0);
  });

  it('ignores declaration order of reciprocal directions', () => {
    const orders = [
      [0, 1, 2],
      [0, 2, 1],
      [1, 0, 2],
      [1, 2, 0],
      [2, 0, 1],
      [2, 1, 0],
    ] as const;
    for (const order of orders) {
      // Every edge can independently be written using a source arrow while retaining its
      // semantic direction. Check all eight representations.
      for (let sourceArrows = 0; sourceArrows < 8; sourceArrows++) {
        const { node: n, s } = flowFixture([pt(0, -160), pt(160, 0)], [true, false]);
        appendFlowFixtureEdge(n, s, s.aRepl[0] as typeof n, false);
        const edges = [...n.edges];
        const adjacent = [...s.aRepl];
        order.forEach((index, i) => {
          const e = edges[index] as (typeof edges)[number];
          if ((sourceArrows & (1 << index)) !== 0) {
            [e.from, e.to] = [e.to, e.from];
            [e.sourceArrowhead, e.targetArrowhead] = [e.targetArrowhead, e.sourceArrowhead];
          }
          n.edges[i] = e;
          s.aRepl[i] = adjacent[index] as typeof n;
        });
        // The reciprocal neighbor supplies an incoming continuation into the right-angle
        // outgoing edge. Their shared outgoing role incurs no branch penalty because the
        // rays are 90 degrees apart.
        const want = FLOW_SPINE_WEIGHT * turn(n.graph);
        expect(Math.abs(flowContinuityCost(n, s) - want)).toBeLessThanOrEqual(1e-8);
        const options = { includeNodeSizes: true, penalizeDirection: true };
        const direct = nodeEdgeLength(n, options);
        const scorer = newNodeEdgeLengthScorer(n, options);
        const prepared = scorer.score();
        scorer.close();
        expect(prepared).toBe(direct);
      }
    }
  });

  it('gives a reciprocal pair both roles', () => {
    const { node: n, s } = flowFixture([pt(0, 160), pt(96, 128)], [true, false]);
    appendFlowFixtureEdge(n, s, s.aRepl[0] as typeof n, false);
    appendFlowFixtureEdge(n, s, s.aRepl[1] as typeof n, true);
    // The rays have dot product 0.8. Both neighbors are reciprocal, so this one geometric pair
    // has a 1.8 continuation cost and a 0.6 branch cost.
    const want = turn(n.graph) * (1.8 * FLOW_SPINE_WEIGHT + 0.6 * FLOW_BRANCH_WEIGHT);
    expect(Math.abs(flowContinuityCost(n, s) - want)).toBeLessThanOrEqual(1e-8);
    for (let i = 0; i < 2; i++) {
      appendFlowFixtureEdge(n, s, s.aRepl[0] as typeof n, true);
      appendFlowFixtureEdge(n, s, s.aRepl[1] as typeof n, false);
    }
    expect(Math.abs(flowContinuityCost(n, s) - want)).toBeLessThanOrEqual(1e-8);
  });

  it('never pairs a neighbor with itself', () => {
    const { node: n, s } = flowFixture([pt(0, 160)], [true]);
    for (let i = 1; i < 8; i++) {
      appendFlowFixtureEdge(n, s, s.aRepl[0] as typeof n, i % 2 === 0);
      expect(flowContinuityCost(n, s)).toBe(0);
    }
  });

  it('does not reweight branches for parallel edges', () => {
    const { node: n, s } = flowFixture(
      [pt(0, 160), pt(96, 128), pt(-160, 0)],
      [false, false, false]
    );
    // Only the first two of the three neighbor pairs crowd each other. Repeating that
    // neighbor must not increase its share of the average.
    const want = turn(n.graph) * FLOW_BRANCH_WEIGHT * 0.2;
    for (let i = 0; i < 6; i++) {
      expect(Math.abs(flowContinuityCost(n, s) - want)).toBeLessThanOrEqual(1e-8);
      if (i < 5) appendFlowFixtureEdge(n, s, s.aRepl[0] as typeof n, false);
    }
  });

  it('is bounded for eight edges and zero beyond', () => {
    const { node: n, s } = flowFixture([pt(0, 160), pt(96, 128)], [true, false]);
    for (let i = 0; i < 3; i++) {
      appendFlowFixtureEdge(n, s, s.aRepl[0] as typeof n, false);
      appendFlowFixtureEdge(n, s, s.aRepl[1] as typeof n, true);
    }
    const got = flowContinuityCost(n, s);
    expect(got).toBeGreaterThan(0);
    expect(got).toBeLessThanOrEqual(3 * turn(n.graph));
    appendFlowFixtureEdge(n, s, s.aRepl[0] as typeof n, false);
    // More than eight incident edges return before consulting the replacements.
    expect(flowContinuityCost(n, { nRepl: [], aRepl: [] })).toBe(0);
  });
});
