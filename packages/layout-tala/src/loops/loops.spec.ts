// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/loops/loops_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/loops/loops_test.go (d2 411e9ce52): all four
// tests, `TestEdgesInOrderPreservesEqualLabelOrder`, `TestEdgesInOrderPreservesOneSidedArrowOrder`,
// `TestEdgesInOrderPreservesNaNLabelTie` and `TestUpdateOffsetsAfterLastLoopIsReconnected`.
import { describe, expect, it } from 'vitest';
import { newPoint } from '../geo/point.ts';
import { UNSET } from '../label/position.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { newEdge, reconnect } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { connect, newGraph } from '../layoutgraph/graph.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { newNode } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { edgesInOrder, updateOffsets } from './loops.ts';

function labeledEdge(node: Node, width: number, height: number): Edge {
  const edge = newEdge(node, node);
  edge.label = { text: '', position: UNSET, width, height, positionFixed: false };
  return edge;
}

describe('edgesInOrder', () => {
  it('keeps equal label areas in input order (TestEdgesInOrderPreservesEqualLabelOrder)', () => {
    const node = newNode(1, 10, 10);
    const firstEqual = labeledEdge(node, 10, 10);
    const larger = labeledEdge(node, 20, 10);
    const secondEqual = labeledEdge(node, 20, 5);
    const smaller = labeledEdge(node, 5, 10);
    const input = [firstEqual, larger, secondEqual, smaller];

    const got = edgesInOrder(input);

    expect(got).toEqual([smaller, firstEqual, secondEqual, larger]);
    expect(got[0]).toBe(smaller);
    expect(got[1]).toBe(firstEqual);
    expect(got[2]).toBe(secondEqual);
    expect(got[3]).toBe(larger);
    expect(input).toStrictEqual([firstEqual, larger, secondEqual, smaller]);
    expect(input[0]).toBe(firstEqual);
    expect(input[3]).toBe(smaller);
  });

  it('keeps one-sided arrows in input order (TestEdgesInOrderPreservesOneSidedArrowOrder)', () => {
    const node = newNode(1, 10, 10);
    const targetOnly = newEdge(node, node);
    targetOnly.targetArrowhead = TRIANGLE_ARROWHEAD;
    const sourceOnly = newEdge(node, node);
    sourceOnly.sourceArrowhead = TRIANGLE_ARROWHEAD;
    const plain = newEdge(node, node);

    const got = edgesInOrder([targetOnly, plain, sourceOnly]);

    expect(got[0]).toBe(targetOnly);
    expect(got[1]).toBe(sourceOnly);
    expect(got[2]).toBe(plain);
  });

  it('treats a NaN label area as equal to a finite one (TestEdgesInOrderPreservesNaNLabelTie)', () => {
    const node = newNode(1, 10, 10);
    const nonFinite = labeledEdge(node, Number.NaN, 10);
    const finite = labeledEdge(node, 10, 10);

    const got = edgesInOrder([nonFinite, finite]);

    expect(got[0]).toBe(nonFinite);
    expect(got[1]).toBe(finite);
  });
});

describe('updateOffsets', () => {
  it('clears the offsets once the last loop is reconnected (TestUpdateOffsetsAfterLastLoopIsReconnected)', () => {
    const graph = newGraph();
    const host = addNode(graph, newNode(1, 100, 70));
    const other = addNode(graph, newNode(2, 80, 60));
    const loop = connect(graph, host, host);
    updateOffsets(host);
    expect(host.loopOffsets?.size ?? 0).toBeGreaterThan(0);
    expect(host.topLeft).toBeUndefined();

    reconnect(loop, other, true);
    loop.points = [newPoint(5, 8), newPoint(55, 8)];
    updateOffsets(host);
    expect(host.loopOffsets?.size ?? 0).toBe(0);
    expect(host.topLeft).toBeUndefined();
    expect(loop.points).toHaveLength(2);
  });
});
