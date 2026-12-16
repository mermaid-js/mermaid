// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/flow_continuity_integration_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/flow_continuity_integration_test.go
// (d2 411e9ce52).

import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { NO_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { graphTurnCost } from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { nodeEdgeLength } from './edge-length.ts';
import type { EdgeLengthOptions } from './edge-length.ts';
import { newNodeEdgeLengthScorer } from './edge-length-scorer.ts';
import type { NodeEdgeLengthScorer } from './edge-length-scorer.ts';
import { flowFixture } from './testing/flow-continuity.ts';

describe('flow continuity in nodeEdgeLength', () => {
  it.each([
    { name: 'sized', includeSizes: true },
    { name: 'sizeless', includeSizes: false },
  ])('$name', ({ includeSizes }) => {
    const points = [newPoint(0, -160), newPoint(0, 160)];
    const { node: directed, s: directedScratch } = flowFixture(points, [true, false]);
    const { node: control, s: controlScratch } = flowFixture(points, [true, false]);
    for (const edge of control.edges) edge.targetArrowhead = NO_ARROWHEAD;
    // With direction penalties disabled and no labels or abductions, arrowheads change only
    // continuity. Subtracting the undirected control isolates the hook in the complete
    // edge-length scorer.
    const options: EdgeLengthOptions = { includeNodeSizes: includeSizes };
    const directedScorer = newNodeEdgeLengthScorer(directed, options);
    const controlScorer = newNodeEdgeLengthScorer(control, options);

    // Placement fixes this scale across a candidate sweep. Initialize both caches before
    // moving geometry to preserve the same scale.
    const turnCost = graphTurnCost(directed.graph as Graph);
    expect(turnCost).toBeGreaterThan(0);
    expect(graphTurnCost(control.graph as Graph)).toBe(turnCost);

    const candidates: { name: string; outgoing: Point; turns: number }[] = [
      { name: 'straight', outgoing: newPoint(0, 160), turns: 0 },
      { name: 'elbow', outgoing: newPoint(160, 0), turns: 1 },
      { name: 'hairpin', outgoing: newPoint(0, -320), turns: 2 },
      { name: 'straight_again', outgoing: newPoint(0, 160), turns: 0 },
    ];
    for (const candidate of candidates) {
      for (const scratch of [directedScratch, controlScratch]) {
        const outgoing = scratch.aRepl[1] as Node;
        const topLeft = outgoing.topLeft as Point;
        topLeft.x = candidate.outgoing.x - outgoing.width / 2;
        topLeft.y = candidate.outgoing.y - outgoing.height / 2;
      }
      const score = (node: Node, scorer: NodeEdgeLengthScorer): number => {
        const direct = nodeEdgeLength(node, options);
        const prepared = scorer.score();
        expect(Object.is(prepared, direct)).toBe(true);
        return direct;
      };
      const got = score(directed, directedScorer) - score(control, controlScorer);
      const want = includeSizes ? candidate.turns * turnCost : 0;
      expect(Math.abs(got - want), candidate.name).toBeLessThanOrEqual(1e-9);
    }
    directedScorer.close();
    controlScorer.close();
  });
});
