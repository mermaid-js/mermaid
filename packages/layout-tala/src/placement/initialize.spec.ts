// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placement/initialize_nears_test.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placement/initialize_nears_test.go
// (TestInitializeNodesHandlesNearCycle) and graph_test.go (TestGraphInitialization) (d2
// 411e9ce52). graph_test.go's BenchmarkPlaceNodes is a benchmark, not ported.
import { describe, expect, it } from 'vitest';
import { computeCellSize } from '../layoutgraph/graph-cell-size.ts';
import { addNode } from '../layoutgraph/graph-validation.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import { addNear, newNode } from '../layoutgraph/node.ts';
import { newRunContext } from '../layoutgraph/run-context.ts';
import { initializeNodes } from './initialize.ts';

describe('initializeNodes', () => {
  it('handles a cycle of nears (TestInitializeNodesHandlesNearCycle)', () => {
    const graph = newGraph();
    const first = newNode(1, 10, 10);
    const second = newNode(2, 10, 10);
    const third = newNode(3, 10, 10);
    for (const node of [first, second, third]) addNewNodeToContainer(graph, undefined, node);
    addNear(first, second);
    addNear(second, third);
    addNear(third, first);

    computeCellSize(graph);
    initializeNodes(newRunContext('Test'), graph);
    for (const node of [first, second, third]) expect(node.topLeft).toBeDefined();
  });

  it('initializes a connected pair (TestGraphInitialization)', () => {
    const graph = newGraph();
    const first = addNode(graph, newNode(1, 5, 5));
    const second = addNode(graph, newNode(2, 2, 5));
    connect(graph, first, second);
    expect(() => initializeNodes(newRunContext('Test'), graph)).not.toThrow();
  });
});
