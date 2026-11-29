// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/edge_length_session_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length_session_test.go
// (d2 411e9ce52): `TestEdgeLengthSessionMatchesEdgeLength` and the plain-function behaviour of a
// session. Go's session is incremental only for a cancellable context; the port's is the plain
// functions (D775), so the check is that every answer, after random moves, is the plain
// evaluation, with the same graph cache entries. `TestObstructionBoundsExcludesGeometryMatchesExcludes`
// is in obstruction-bounds.spec.ts.
import { describe, expect, it } from 'vitest';
import { GoRand } from '../go-rand/index.ts';
import {
  graphCrossingCost,
  lookupEdgeLengthCost,
  routingCosts,
} from '../layoutgraph/graph-costs.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { EdgeLengthOptions } from './edge-length.ts';
import { sumNodeEdgeLengths } from './edge-length-fanout.ts';
import { newEdgeLengthSession } from './edge-length-session.ts';
import { edgeLength, graphEdgeCrossings, placementEdgeLengthState } from './graph.ts';
import {
  moveWithChildren,
  newLargeEdgeLengthGraph,
  newRandomScoringGraph,
} from './testing/scoring.ts';

/** Go's `plainEdgeLength`: the sum, then the crossing cost, without the cache. */
function plainEdgeLength(
  g: Graph,
  options: EdgeLengthOptions
): { total: number; crossings: number } {
  const sum = sumNodeEdgeLengths(g, options);
  const crossings = graphEdgeCrossings(g);
  return { total: sum + graphCrossingCost(g) * crossings, crossings };
}

function runSessionTrials(g: Graph, options: EdgeLengthOptions, random: GoRand): void {
  // Initialize the routing costs as the first edgeLength of a layout does.
  edgeLength(g, options);
  const session = newEdgeLengthSession(g, options);
  const moved: { node: Node; x: number; y: number; width: number; height: number }[] = [];
  for (let step = 0; step < 120; step++) {
    const action = random.intn(10);
    if (action < 6) {
      const n = g.nodes[random.intn(g.nodes.length)] as Node;
      const topLeft = n.topLeft as { x: number; y: number };
      moved.push({ node: n, x: topLeft.x, y: topLeft.y, width: n.width, height: n.height });
      let dx = random.intn(200) - 100;
      const dy = random.intn(200) - 100;
      if (random.intn(8) === 0) dx *= 40;
      if (action === 5) n.width += random.intn(30) - 10;
      else moveWithChildren(g, n, dx, dy);
    } else if (action < 8) {
      for (let i = moved.length - 1; i >= 0; i--) {
        const m = moved[i] as (typeof moved)[number];
        const topLeft = m.node.topLeft as { x: number; y: number };
        moveWithChildren(g, m.node, m.x - topLeft.x, m.y - topLeft.y);
        m.node.width = m.width;
        m.node.height = m.height;
      }
      moved.length = 0;
    }
    const want = plainEdgeLength(g, options);
    const got = random.intn(4) === 0 ? session.edgeLengthBase() : session.edgeLength();
    expect(Object.is(got, want.total)).toBe(true);
    expect(session.graphEdgeCrossings()).toBe(want.crossings);
    const state = placementEdgeLengthState(g, routingCosts(g), options);
    expect(Object.is(lookupEdgeLengthCost(g, state), want.total)).toBe(true);
  }
  session.close();
  expect(() => session.edgeLength()).toThrow('session is closed');
}

describe('EdgeLengthSession', () => {
  for (const seed of [1, 2, 3]) {
    it(`matches the plain evaluation on the large graph (seed ${seed})`, () => {
      const options = {
        includeNodeSizes: true,
        penalizeDirection: seed !== 2,
        enforceMinimumGap: seed === 3,
      };
      runSessionTrials(newLargeEdgeLengthGraph(), options, new GoRand(seed));
    });

    it(`matches the plain evaluation on a clustered random graph (seed ${seed})`, () => {
      const options = {
        includeNodeSizes: true,
        penalizeDirection: seed !== 2,
        enforceMinimumGap: seed === 3,
      };
      const g = newRandomScoringGraph(new GoRand(seed), true);
      expect(g.clusters.size).toBeGreaterThan(0);
      runSessionTrials(g, options, new GoRand(seed));
    });
  }
});
