// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/selected_routes_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/selected_routes_test.go (d2 411e9ce52): the first half
// of `TestSelectedRouteCancellationAtCommitRestoresWinner`, a run that is accepted. Its second
// half cancels Go's context at the last check of that run, and the port has no context.
// `TestBidirectionalPeerRingKeepsCenteredArrivals` compiles a D2 diagram and is not ported.
import { describe, expect, it } from 'vitest';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import { newHierarchy } from '../layoutgraph/hierarchy.ts';
import { placeNode, testPoints } from '../routing/refinement-spec-helpers.ts';
import { refineSelectedRoutes } from './selected-routes.ts';

function corridorGraph() {
  const g = newGraph();
  const h = newHierarchy();
  const from = placeNode(g, 1, { x: 290, y: 624, w: 63, h: 66 }, h);
  const to = placeNode(g, 2, { x: 260, y: 780, w: 62, h: 66 }, h);
  const e = connect(g, from, to);
  e.points = testPoints(313, 690, 313, 735, 286, 735, 286, 780);
  return { g, e };
}

describe('refineSelectedRoutes', () => {
  it('straightens a hierarchy corridor (TestSelectedRouteCancellationAtCommitRestoresWinner)', () => {
    const { g, e } = corridorGraph();
    refineSelectedRoutes(g);
    expect(e.points.map((p) => [p.x, p.y])).toEqual([
      [313, 690],
      [313, 780],
    ]);
  });

  it('keeps the route array when no refinement applies', () => {
    const { g, e } = corridorGraph();
    // Outside a hierarchy no refinement applies to a lone dogleg that crosses nothing.
    for (const n of g.nodes) n.hierarchy = undefined;
    const original = e.points;
    refineSelectedRoutes(g);
    expect(e.points).toBe(original);
  });
});
