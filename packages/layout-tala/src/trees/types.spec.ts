// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/direction_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/direction_test.go (d2 411e9ce52):
// TestTreeEdgeDirectionOwnsPolicy.
import { describe, expect, it } from 'vitest';
import { newEdge } from '../layoutgraph/edge.ts';
import { TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { newNode } from '../layoutgraph/node.ts';
import { BIDIRECTIONAL, INWARDS, OUTWARDS, treeEdgeDirection, UNDIRECTED } from './types.ts';

describe('treeEdgeDirection', () => {
  it('reads the direction from the arrowheads and the node (TestTreeEdgeDirectionOwnsPolicy)', () => {
    const from = newNode(1, 10, 10);
    const to = newNode(2, 10, 10);
    const edge = newEdge(from, to);

    expect(treeEdgeDirection(from, edge)).toBe(UNDIRECTED);
    edge.targetArrowhead = TRIANGLE_ARROWHEAD;
    expect(treeEdgeDirection(from, edge)).toBe(OUTWARDS);
    expect(treeEdgeDirection(to, edge)).toBe(INWARDS);
    edge.sourceArrowhead = TRIANGLE_ARROWHEAD;
    expect(treeEdgeDirection(from, edge)).toBe(BIDIRECTIONAL);
  });
});
