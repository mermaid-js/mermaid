// Ported from d2 d2layouts/d2talalayout/internal/packing/combine_test.go (d2 411e9ce52):
// `TestCombineNearRespectsFixedAndAncestorObstacles`.
//
// Not ported: `TestCombineSubgraphsValidatesNodeOwnedTopologyAcrossSharedNilMaps` needs Go's
// topology preflight (`layoutgraph.Validate`), which #1479 ports, and
// `TestCombineSubgraphsMidLoopCancellationRestoresExactGeometry` tests cancellation, which the
// port does not have (README, "Context").
import { describe, expect, it } from 'vitest';
import type { Box } from '../geo/box.ts';
import { newPoint } from '../geo/point.ts';
import { newGraph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNear, newNode } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { combineSubgraphs } from './combine.ts';

describe('combineSubgraphs', () => {
  it("places a near node on its target's only free side (TestCombineNearRespectsFixedAndAncestorObstacles)", () => {
    const fixed = newGraph();
    const moving = newGraph();
    const addFixed = (id: number, x: number, y: number) => {
      const node = addNode(fixed, newNode(id, 40, 40));
      node.fixedTopLeft = newPoint(x, y);
      node.topLeft = newPoint(x, y);
      return node;
    };
    const target = addFixed(1, 200, 200);
    addFixed(2, 260, 200);
    addFixed(3, 200, 260);
    const note = addNode(moving, newNode(4, 40, 40));
    note.topLeft = newPoint(0, 0);
    addNear(note, target);
    const above: Box = { topLeft: newPoint(200, 140), width: 40, height: 40 };

    combineSubgraphs(newRunContext('CombineSubgraphs'), newGraph(), [fixed, moving], [above]);

    expect(note.topLeft).toEqual({ x: 140, y: 200 });
    for (const node of fixed.nodes) expect(node.topLeft).toEqual(node.fixedTopLeft);
  });
});
