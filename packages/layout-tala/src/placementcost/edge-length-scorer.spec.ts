// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/edge_length_scorer_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length_scorer_test.go
// (d2 411e9ce52): `TestNodeEdgeLengthScorerReadsLiveGeometry`, the closed scorer and the retry
// of a fresh sweep. Not ported: the cancellation checkpoints, the released scratch references
// and the benchmark (the port has no context and no pooled scratch), and the sweep and
// `ScoreUnlessAbove` tests of edge_length_inline_test.go, whose early exits Go runs only for a
// context that can be cancelled. Here `scoreUnlessAbove` must give `score`.
import { describe, expect, it } from 'vitest';
import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { addNewNodeToContainer } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import { addNear } from '../layoutgraph/node.ts';
import { nodeEdgeLength } from './edge-length.ts';
import type { EdgeLengthOptions } from './edge-length.ts';
import { newNodeEdgeLengthScorer, newNodeEdgeLengthSweepScorer } from './edge-length-scorer.ts';
import { newParallelLabeledEdgeLengthGraph, placed } from './testing/scoring.ts';

/** Go's `newScorerFixture`. */
function newScorerFixture(
  edgeCount: number,
  abducted: boolean
): { node: Node; adjacent: Node; options: EdgeLengthOptions } {
  const { graph: g, from: node, options } = newParallelLabeledEdgeLengthGraph(edgeCount);
  const adjacent = (node.edges[0] as { to: Node }).to;
  // Exercise the direction inferred from parallel labels.
  g.directions.delete(undefined);
  const obstacle = placed(3, 15, 20, 15, 50);
  addNewNodeToContainer(g, undefined, obstacle);
  addNear(node, obstacle);
  if (abducted) {
    const abductions: EdgeAbduction[] = [];
    for (let i = 0; i < edgeCount; i++) {
      abductions.push({
        edge: node.edges[0]!,
        originallyFrom: undefined,
        originallyTo: undefined,
        currentFrom: node,
        currentTo: adjacent,
      });
    }
    return { node, adjacent, options: { ...options, edgeAbductions: abductions } };
  }
  return { node, adjacent, options };
}

describe('NodeEdgeLengthScorer', () => {
  const flags = [false, true];
  for (const includeSizes of flags) {
    for (const direction of flags) {
      for (const abducted of flags) {
        it(`reads live geometry (sizes=${includeSizes}, direction=${direction}, abducted=${abducted})`, () => {
          const { node, adjacent, options: base } = newScorerFixture(7, abducted);
          const options = {
            ...base,
            includeNodeSizes: includeSizes,
            penalizeDirection: direction,
            enforceMinimumGap: true,
          };
          const scorer = newNodeEdgeLengthScorer(node, options);
          const sweep = newNodeEdgeLengthSweepScorer(node, options);
          const points = [
            [0, 0],
            [-90, 100],
            [200, 300],
            [20, 30],
            [0, 0],
          ] as const;
          points.forEach(([x, y], i) => {
            const topLeft = node.topLeft as { x: number; y: number };
            topLeft.x = x;
            topLeft.y = y;
            node.width = 10 + i;
            node.height = 15 + i;
            const adjacentTopLeft = adjacent.topLeft as { x: number; y: number };
            adjacentTopLeft.x = 10 * i;
            adjacentTopLeft.y = 90 - 10 * i;
            const want = nodeEdgeLength(node, options);
            expect(Object.is(scorer.score(), want)).toBe(true);
            expect(Object.is(sweep.score(), want)).toBe(true);
            // The port always computes the full score.
            expect(Object.is(scorer.scoreUnlessAbove(0, 1), want)).toBe(true);
            expect(Object.is(scorer.scoreUnlessAbove(5, Infinity), want)).toBe(true);
          });
          scorer.close();
          sweep.close();
        });
      }
    }
  }

  it('is unusable after close, and close can be repeated', () => {
    const { node, options } = newScorerFixture(7, true);
    const scorer = newNodeEdgeLengthScorer(node, options);
    scorer.score();
    scorer.close();
    scorer.close();
    expect(() => scorer.score()).toThrow('scorer is closed');
  });

  it('a fresh scorer sees a label edit that the previous sweep did not', () => {
    const { node, options } = newScorerFixture(7, true);
    const first = newNodeEdgeLengthScorer(node, options);
    first.score();
    first.close();
    for (const edge of node.edges) edge.label = undefined;
    const scorer = newNodeEdgeLengthScorer(node, options);
    expect(Object.is(scorer.score(), nodeEdgeLength(node, options))).toBe(true);
    scorer.close();
  });
});
