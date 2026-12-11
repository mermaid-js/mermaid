// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/trees/invariants_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/trees/invariants_test.go (d2 411e9ce52):
// `TestPositionTreeEdgeLabelsValidatesBeforeMutation` and
// `TestPositionTreeEdgeLabelsRestoresOrientationOnError`.
import { describe, expect, it } from 'vitest';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { InvariantError } from '../invariant/errors.ts';
import { UNSET } from '../label/position.ts';
import { newEdge } from '../layoutgraph/edge.ts';
import { addNodeUnchecked, newGraph } from '../layoutgraph/graph.ts';
import { newNode } from '../layoutgraph/node.ts';
import { newTree } from '../layoutgraph/tree.ts';
import type { Tree } from '../layoutgraph/tree.ts';
import { positionTreeEdgeLabels } from './layout-place-tree.ts';
import { newWorkGuard } from './types.ts';

function childTree(parent: Tree, id: number, width: number, height: number): Tree {
  const child = newTree(newNode(id, width, height));
  child.parent = parent;
  return child;
}

describe('positionTreeEdgeLabels', () => {
  it('validates every orientation before it mutates a label (TestPositionTreeEdgeLabelsValidatesBeforeMutation)', () => {
    const placementTree = newTree(newNode(1, 10, 10));
    placementTree.orientation = Orientation.Bottom;
    placementTree.node.topLeft = newPoint(0, 0);
    const valid = childTree(placementTree, 2, 10, 10);
    valid.node.topLeft = newPoint(0, 20);
    const edge = newEdge(valid.node, placementTree.node);
    edge.label = { text: '', position: UNSET, width: 0, height: 0, positionFixed: false };
    edge.minHeight = 10;
    valid.sentinelEdge = edge;
    const invalid = childTree(placementTree, 3, 10, 10);
    invalid.node.topLeft = newPoint(20, 5);
    placementTree.children = [valid, invalid];

    expect(() => {
      positionTreeEdgeLabels(placementTree, true, newWorkGuard('TreeInvariantTest'));
    }).toThrow(InvariantError);
    expect(edge.label.position).toBe(UNSET);
    expect(edge.labelPercentage).toBe(0);
  });

  it('turns the tree back when validation fails (TestPositionTreeEdgeLabelsRestoresOrientationOnError)', () => {
    const graph = newGraph();
    const placementTree = newTree(newNode(1, 10, 20));
    placementTree.orientation = Orientation.Right;
    placementTree.node.topLeft = newPoint(10, 20);
    const invalid = childTree(placementTree, 2, 6, 8);
    invalid.node.topLeft = newPoint(10, 20);
    placementTree.children = [invalid];
    addNodeUnchecked(graph, placementTree.node);
    addNodeUnchecked(graph, invalid.node);

    expect(() => {
      positionTreeEdgeLabels(placementTree, true, newWorkGuard('TreeInvariantTest'));
    }).toThrow(/layout invariant violated: tree node/);
    expect(placementTree.node.topLeft).toEqual({ x: 10, y: 20 });
    expect([placementTree.node.width, placementTree.node.height]).toEqual([10, 20]);
    expect(invalid.node.topLeft).toEqual({ x: 10, y: 20 });
    expect([invalid.node.width, invalid.node.height]).toEqual([6, 8]);
  });
});
