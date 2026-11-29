// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/edge_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/edge_test.go
// (TestIsTargetedToSourceArrowEndpoint) and node_test.go (TestIsMajorityTarget)
// (d2 411e9ce52). Go has no unit test in layoutgraph of `DebugID`.
import { describe, expect, it } from 'vitest';
import { newEdge } from './edge.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from './edge-style.ts';
import { addNodeUnchecked, connect, newGraph } from './graph.ts';
import type { Graph } from './graph.ts';
import { newNode } from './node.ts';
import type { Node } from './node.ts';
import { isMajorityTarget, isTargetedTo } from './node-placement-access.ts';

function addNode(g: Graph, id: number): Node {
  const node = newNode(id, 10, 10);
  addNodeUnchecked(g, node);
  return node;
}

describe('isTargetedTo', () => {
  it('targets the From end of a source-arrow-only edge (TestIsTargetedToSourceArrowEndpoint)', () => {
    const from = newNode(1, 10, 10);
    const to = newNode(2, 10, 10);
    const other = newNode(3, 10, 10);
    const edge = newEdge(from, to);
    edge.sourceArrowhead = TRIANGLE_ARROWHEAD;
    edge.targetArrowhead = NO_ARROWHEAD;

    expect(isTargetedTo(edge, from)).toBe(true);
    expect(isTargetedTo(edge, to)).toBe(false);
    expect(isTargetedTo(edge, other)).toBe(false);
  });
});

describe('isMajorityTarget', () => {
  it('counts directed edges in and out, ignoring bidirectional ones (TestIsMajorityTarget)', () => {
    const g = newGraph();
    const a = addNode(g, 1);
    const b = addNode(g, 2);
    connect(g, a, b).targetArrowhead = TRIANGLE_ARROWHEAD;
    expect(isMajorityTarget(a)).toBe(false);
    expect(isMajorityTarget(b)).toBe(true);

    // a -> b - c
    const c = addNode(g, 3);
    connect(g, b, c);
    expect(isMajorityTarget(b)).toBe(true);
    expect(isMajorityTarget(c)).toBe(false);

    // c is a target of d and e, though with d it is bidirectional.
    const d = addNode(g, 4);
    const e = addNode(g, 5);
    const dc = connect(g, d, c);
    dc.sourceArrowhead = TRIANGLE_ARROWHEAD;
    dc.targetArrowhead = TRIANGLE_ARROWHEAD;
    connect(g, e, c).targetArrowhead = TRIANGLE_ARROWHEAD;
    expect(isMajorityTarget(c)).toBe(true);
    expect(isMajorityTarget(d)).toBe(false);
  });
});
