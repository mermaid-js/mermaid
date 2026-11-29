// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/domain_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/domain_test.go (d2 411e9ce52):
// TestRootsByTreeDirection. `dominantTreeEdgeDirection` is private; the test reaches it through
// `rootsByTreeDirection`, as Go's does.
import { describe, expect, it } from 'vitest';
import { newEdge } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { addIncidentEdgeUnchecked } from '../layoutgraph/node-placement-access.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { newTree } from '../layoutgraph/tree.ts';
import { addTreeChild, rootsByTreeDirection } from './preprocess-helpers.ts';
import { INWARDS, newWorkGuard } from './types.ts';

/** The test's `connect`: an edge with the arrowheads asked for, on both nodes. */
function connect(a: Node, b: Node, sourceArrowhead: boolean, targetArrowhead: boolean): Edge {
  const e = newEdge(a, b);
  if (sourceArrowhead) e.sourceArrowhead = TRIANGLE_ARROWHEAD;
  if (targetArrowhead) e.targetArrowhead = TRIANGLE_ARROWHEAD;
  addIncidentEdgeUnchecked(a, e);
  addIncidentEdgeUnchecked(b, e);
  return e;
}

describe('rootsByTreeDirection', () => {
  it('groups a root by the first directed edge below it (TestRootsByTreeDirection)', () => {
    const n5 = newNode(5, 10, 10);
    const root = newTree(newNode(1, 10, 10));
    const c1 = newTree(newNode(2, 10, 10));
    const c2 = newTree(newNode(3, 10, 10));
    const c3 = newTree(newNode(4, 10, 10));

    const guard = newWorkGuard('TreeDirection');
    addTreeChild(root, c1, guard);
    addTreeChild(root, c2, guard);
    addTreeChild(root, c3, guard);

    root.sentinelEdge = connect(n5, root.node, true, true);
    c1.sentinelEdge = connect(root.node, c1.node, false, false);
    c2.sentinelEdge = connect(root.node, c2.node, false, true);
    c3.sentinelEdge = connect(c2.node, c3.node, false, true);

    const byDirection = rootsByTreeDirection([root], guard);
    expect(byDirection.has(INWARDS)).toBe(true);
    expect(byDirection.size).toBe(1);
  });
});
